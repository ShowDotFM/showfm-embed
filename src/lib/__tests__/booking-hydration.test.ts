/**
 * The booking form and the thank-you message hydrate: the browser takes
 * over the server's HTML node for node, with no hydration warning, and each
 * works afterwards.
 */
import { fireEvent, waitFor, within } from '@testing-library/svelte';
import { flushSync, hydrate, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BookingForm from '../booking/BookingForm.svelte';
import Receipt from '../booking/Receipt.svelte';
import { BOOKING_ORIGIN, bookingMock, mockFetch } from '../../../tests/fixtures/booking-host';
import { renderOnServer } from './ssr-harness';

const FORM = '/src/lib/booking/BookingForm.svelte';
const RECEIPT = '/src/lib/booking/Receipt.svelte';

let app: Record<string, unknown> | undefined;

afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
	document.body.innerHTML = '';
	history.replaceState(null, '', '/');
	vi.restoreAllMocks();
});

/** Puts server HTML on the page and returns its root. */
function serve(body: string): HTMLElement {
	const target = document.createElement('div');
	target.innerHTML = body;
	document.body.append(target);
	return target;
}

describe('BookingForm hydration', () => {
	it('takes over the server HTML without a warning, and the form works', async () => {
		const mock = bookingMock();
		// Every day of the month on show has times, whenever the test runs.
		mock.dates = (year, month) =>
			Array.from(
				{ length: new Date(Date.UTC(year, month, 0)).getUTCDate() },
				(_, day) => `${year}-${String(month).padStart(2, '0')}-${String(day + 1).padStart(2, '0')}`
			);
		const initial = mock.data;
		const { body, browserGlobals } = renderOnServer(FORM, { initial, host: BOOKING_ORIGIN });
		expect(browserGlobals).toBe(false);
		const target = serve(body);
		const serverRoot = target.querySelector('.bk')!;
		const serverHeading = target.querySelector('h1')!;
		const serverDays = [...target.querySelectorAll('[data-day]')];
		expect(serverHeading).toHaveTextContent('Guest interview');
		expect(serverDays.length).toBeGreaterThanOrEqual(28);

		const warn = vi.spyOn(console, 'warn');
		const error = vi.spyOn(console, 'error');
		// recover: false makes a failed hydration throw instead of drawing again.
		app = hydrate(BookingForm, {
			target,
			props: { initial, host: BOOKING_ORIGIN, fetch: mockFetch(mock) },
			recover: false
		});
		flushSync();

		// The same nodes: hydrated in place, not drawn again.
		expect(target.querySelector('.bk')).toBe(serverRoot);
		expect(target.querySelector('h1')).toBe(serverHeading);
		expect([...target.querySelectorAll('[data-day]')]).toEqual(serverDays);
		expect(warn).not.toHaveBeenCalled();
		expect(error).not.toHaveBeenCalled();

		// The link's data came with the page, so only the month is asked for.
		const view = within(target);
		await view.findByText('Choose an available date.');
		expect(mock.requests).toHaveLength(1);
		expect(mock.requests[0]).toContain('/availability/month');

		const open = serverDays.filter((day) => !(day as HTMLButtonElement).disabled);
		expect(open.length).toBeGreaterThan(0);
		await fireEvent.click(open.at(-1)!);
		await waitFor(() => expect(serverRoot).toHaveAttribute('data-step', 'times'));
		expect(open.at(-1)).toHaveAttribute('aria-pressed', 'true');
		expect(warn).not.toHaveBeenCalled();
		expect(error).not.toHaveBeenCalled();
	});

	describe('the cover in the server HTML', () => {
		const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

		/** Hydrates the form over server HTML with a cover, and returns the server's image. */
		function takeOver() {
			const mock = bookingMock();
			const initial = mock.data;
			const { body } = renderOnServer(FORM, { initial, host: BOOKING_ORIGIN });
			// The server's HTML asks nothing of the browser but the image itself.
			expect(body).not.toMatch(/\son[a-z]+=/);
			const target = serve(body);
			const image = target.querySelector<HTMLImageElement>('img.bk-cover')!;
			expect(image).toHaveAttribute('src', 'https://media.example.test/cover.png');
			const warn = vi.spyOn(console, 'warn');
			const error = vi.spyOn(console, 'error');
			app = hydrate(BookingForm, {
				target,
				props: { initial, host: BOOKING_ORIGIN, fetch: mockFetch(mock) },
				recover: false
			});
			flushSync();
			expect(target.querySelector('img.bk-cover')).toBe(image);
			expect(warn).not.toHaveBeenCalled();
			expect(error).not.toHaveBeenCalled();
			return { target, image };
		}

		it('gives way to the initial when the image fails after the form has taken over', async () => {
			const { target, image } = takeOver();
			await fireEvent.error(image);
			expect(target.querySelector('img.bk-cover')).toBeNull();
			expect(target.querySelector('.bk-initial')).toHaveTextContent('T');
		});

		it('is asked for once more when it had failed before the form took over, and gives way if that fails', async () => {
			// A browser's image that has failed: complete, with nothing to draw.
			vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
			const asked: HTMLImageElement[] = [];
			const make = document.createElement.bind(document);
			const { target, image } = takeOver();
			vi.spyOn(document, 'createElement').mockImplementation(((name: string) => {
				const element = make(name);
				if (name === 'img') asked.push(element as HTMLImageElement);
				return element;
			}) as typeof document.createElement);
			await tick();
			expect(asked).toHaveLength(1);
			expect(asked[0]).toHaveAttribute('src', 'https://media.example.test/cover.png');
			expect(asked[0]).toHaveAttribute('referrerpolicy', 'no-referrer');
			expect(target.querySelector('img.bk-cover')).toBe(image);
			await fireEvent.error(asked[0]);
			expect(target.querySelector('img.bk-cover')).toBeNull();
			expect(target.querySelector('.bk-initial')).toHaveTextContent('T');
		});

		it('loads again in its place when it had failed before the form took over and the second ask loads', async () => {
			vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
			const asked: HTMLImageElement[] = [];
			const make = document.createElement.bind(document);
			const { target, image } = takeOver();
			vi.spyOn(document, 'createElement').mockImplementation(((name: string) => {
				const element = make(name);
				if (name === 'img') asked.push(element as HTMLImageElement);
				return element;
			}) as typeof document.createElement);
			const taken = vi.spyOn(image, 'removeAttribute');
			const given = vi.spyOn(image, 'setAttribute');
			await tick();
			expect(asked).toHaveLength(1);
			await fireEvent.load(asked[0]);
			// The server's image, in its place: its address taken away and given back.
			expect(taken.mock.calls).toEqual([['src']]);
			expect(given.mock.calls).toEqual([['src', 'https://media.example.test/cover.png']]);
			expect(target.querySelector('img.bk-cover')).toBe(image);
			expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
			expect(target.querySelector('.bk-initial')).toBeNull();
		});

		it('stays when it had loaded before the form took over', async () => {
			vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
			vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(600);
			const made = vi.spyOn(document, 'createElement');
			const { target, image } = takeOver();
			made.mockClear();
			await tick();
			expect(made.mock.calls.filter(([name]) => name === 'img')).toEqual([]);
			expect(target.querySelector('img.bk-cover')).toBe(image);
			expect(target.querySelector('.bk-initial')).toBeNull();
		});
	});

	it('would notice HTML the browser cannot take over', () => {
		// The control for the test above: server HTML that has lost a node
		// cannot be taken over: Svelte says so and draws the form again.
		const initial = bookingMock().data;
		const { body } = renderOnServer(FORM, { initial });
		const broken = body.replace(/<h1[^>]*>.*?<\/h1>/, '');
		expect(broken).not.toBe(body);
		const target = serve(broken);
		const serverRoot = target.querySelector('.bk')!;
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		app = hydrate(BookingForm, {
			target,
			props: { initial, fetch: mockFetch(bookingMock()) }
		});
		flushSync();
		expect(warn.mock.calls.flat().join(' ')).toMatch(/hydration_mismatch|Failed to hydrate/);
		expect(target.querySelector('.bk')).not.toBe(serverRoot);
	});
});

describe('BookingReceipt hydration', () => {
	it('takes over the server HTML, then reads the address and thanks the guest', async () => {
		const { body, browserGlobals } = renderOnServer(RECEIPT, { host: BOOKING_ORIGIN });
		expect(browserGlobals).toBe(false);
		const target = serve(body);
		const serverRoot = target.querySelector('.rc')!;
		expect(serverRoot).toBeEmptyDOMElement();
		history.replaceState(null, '', '/thanks?showfm_receipt=rcpt_abc');
		const mock = bookingMock({
			receipt: {
				status: 200,
				body: {
					data: {
						first_name: 'Ada',
						start_time: '2026-12-26T09:00:00.000Z',
						end_time: '2026-12-26T09:30:00.000Z',
						timezone: 'Europe/London',
						link_name: 'Guest interview',
						show_name: 'Test Signal',
						status: 'requested'
					}
				}
			}
		});

		const warn = vi.spyOn(console, 'warn');
		const error = vi.spyOn(console, 'error');
		app = hydrate(Receipt, {
			target,
			props: { host: BOOKING_ORIGIN, fetch: mockFetch(mock) },
			recover: false
		});
		flushSync();
		expect(target.querySelector('.rc')).toBe(serverRoot);
		expect(await within(target).findByText('Thanks, Ada.')).toBeInTheDocument();
		expect(location.search).toBe('');
		expect(warn).not.toHaveBeenCalled();
		expect(error).not.toHaveBeenCalled();
	});
});
