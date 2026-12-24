/**
 * <showfm-booking> and <showfm-booking-receipt>, mounted the way v1.js
 * mounts them (booking.svelte.ts) into an element's shadow root: the
 * attributes each reads, live; the `strings` property; the language of the
 * element or the page; the events as a page hears them; and what a page's
 * own styles cannot reach.
 */
import { fireEvent, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountBooking, mountBookingReceipt } from '../booking.svelte';
import {
	BOOKING_ORIGIN,
	DAY,
	NOW,
	accepted,
	bookingMock,
	mockFetch,
	type BookingMock
} from '../../../tests/fixtures/booking-host';

process.env.TZ = 'Europe/London';

let mock: BookingMock;
let hosts: HTMLElement[] = [];

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: NOW });
	localStorage.clear();
	mock = bookingMock();
	vi.stubGlobal('fetch', mockFetch(mock));
});

afterEach(() => {
	for (const host of hosts) host.remove();
	hosts = [];
	document.documentElement.removeAttribute('lang');
	delete (window as unknown as { showfmStrings?: unknown }).showfmStrings;
	history.replaceState(null, '', '/');
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function element(tag: string, attributes: Record<string, string>) {
	const host = document.createElement(tag) as HTMLElement & { strings?: unknown };
	for (const [name, value] of Object.entries(attributes)) host.setAttribute(name, value);
	document.body.append(host);
	hosts.push(host);
	return host;
}

/** A mounted <showfm-booking>, once its link has loaded. */
async function booking(
	attributes: Record<string, string> = {},
	before?: (host: HTMLElement) => void
) {
	const host = element('showfm-booking', {
		link: 'test-signal/guest-interview',
		host: BOOKING_ORIGIN,
		...attributes
	});
	before?.(host);
	const connection = mountBooking(host);
	const root = host.shadowRoot!;
	const view = within(root as unknown as HTMLElement);
	const form = () => root.querySelector<HTMLElement>('.bk')!;
	await waitFor(() => expect(form().dataset.phase).not.toBe('loading'));
	return { host: host as HTMLElement & { strings?: unknown }, root, view, form, connection };
}

describe('<showfm-booking>', () => {
	it('draws in its own shadow root, and nothing in the page', async () => {
		const { host, root, view } = await booking();
		expect(host.children).toHaveLength(0);
		expect(root.mode).toBe('open');
		expect(await view.findByText('Choose an available date.')).toBeInTheDocument();
		expect(document.body.textContent).not.toContain('Choose an available date.');
		expect(root.querySelector('style')?.textContent).toContain(':host{display:block}');
	});

	it('starts its headings at the second level, for a form inside a page', async () => {
		const { view } = await booking();
		expect(view.getByRole('heading', { level: 2, name: 'Guest interview' })).toBeInTheDocument();
		expect(
			view.getByRole('heading', { level: 3, name: 'Select a date & time' })
		).toBeInTheDocument();
		expect(view.queryByRole('heading', { level: 1 })).toBeNull();
	});

	it('reads `link` and `host`', async () => {
		await booking();
		expect(mock.requests[0]).toBe('GET /api/embed/v1/links/test-signal/guest-interview?contract=1');
	});

	it('asks book.show.fm when no host is named', async () => {
		const asked: string[] = [];
		vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
			asked.push(String(input));
			return mockFetch(mock)(input, init);
		});
		const host = element('showfm-booking', { link: 'test-signal/guest-interview' });
		mountBooking(host);
		await waitFor(() => expect(asked.length).toBeGreaterThan(0));
		expect(asked[0]).toBe(
			'https://book.show.fm/api/embed/v1/links/test-signal/guest-interview?contract=1'
		);
	});

	it('takes the booking page’s address as its link', async () => {
		await booking({ link: `${BOOKING_ORIGIN}/test-signal/guest-interview` });
		expect(mock.requests[0]).toBe('GET /api/embed/v1/links/test-signal/guest-interview?contract=1');
	});

	it('loads another link when `link` changes', async () => {
		const { host, view } = await booking();
		await view.findByText('Choose an available date.');
		mock.data = { ...mock.data, link: { ...mock.data.link, name: 'Second link' } };
		host.setAttribute('link', 'test-signal/second-link');
		expect(await view.findByRole('heading', { name: 'Second link' })).toBeInTheDocument();
		expect(mock.requests).toContain('GET /api/embed/v1/links/test-signal/second-link?contract=1');
	});

	it('says the link was not found when it has no `link`', async () => {
		const host = element('showfm-booking', { host: BOOKING_ORIGIN });
		mountBooking(host);
		const view = within(host.shadowRoot as unknown as HTMLElement);
		expect(await view.findByRole('heading', { name: 'Booking Unavailable' })).toBeInTheDocument();
		expect(mock.requests).toEqual([]);
		expect(view.getByRole('link', { name: 'Open the booking page' })).toHaveAttribute(
			'href',
			BOOKING_ORIGIN
		);
	});

	it('speaks the element’s language, else the page’s, and follows a change of either', async () => {
		document.documentElement.setAttribute('lang', 'fr');
		const { host, view, form } = await booking();
		expect(await view.findByText('Choisissez une date disponible.')).toBeInTheDocument();
		expect(form()).toHaveAttribute('lang', 'fr');

		host.setAttribute('lang', 'de');
		expect(await view.findByText('Wählen Sie ein verfügbares Datum.')).toBeInTheDocument();

		host.removeAttribute('lang');
		expect(await view.findByText('Choisissez une date disponible.')).toBeInTheDocument();
		document.documentElement.setAttribute('lang', 'en-GB');
		expect(await view.findByText('Choose an available date.')).toBeInTheDocument();
	});

	it('reads `accent` and `theme`, live', async () => {
		const { host, form } = await booking({ theme: 'light' });
		const style = () => form().getAttribute('style') ?? '';
		expect(style()).toMatch(/--pp-bg: ?#ffffff/i);
		// The show's accent until one is pinned.
		expect(style()).toMatch(/--pp-accent: ?#7e22ce/i);
		host.setAttribute('theme', 'dark');
		await waitFor(() => expect(style()).not.toMatch(/--pp-bg: ?#ffffff/i));
		host.setAttribute('accent', '#0E7C66');
		await waitFor(() => expect(style()).not.toMatch(/--pp-accent: ?#7e22ce/i));
	});

	it('takes other wording from the page, and from its own `strings` property over that', async () => {
		(window as unknown as { showfmStrings?: unknown }).showfmStrings = {
			selectDateTime: 'Pick a day',
			openBookingPage: 'Use the full page'
		};
		// Set before the chunk arrived.
		const { host, view } = await booking({}, (early) => {
			(early as HTMLElement & { strings?: unknown }).strings = { selectDateTime: 'Choose a day' };
		});
		expect(view.getByRole('heading', { name: 'Choose a day' })).toBeInTheDocument();
		expect(view.getByRole('link', { name: 'Use the full page' })).toBeInTheDocument();
		expect(host.strings).toEqual({ selectDateTime: 'Choose a day' });

		host.strings = { selectDateTime: 'Find a day' };
		expect(await view.findByRole('heading', { name: 'Find a day' })).toBeInTheDocument();
		host.strings = undefined;
		expect(await view.findByRole('heading', { name: 'Pick a day' })).toBeInTheDocument();
	});

	it('tells the page of a request, through the shadow root, as an event on the element', async () => {
		const { host, root, view } = await booking();
		const heard: { event: CustomEvent; target: EventTarget | null }[] = [];
		const listen = (event: Event) =>
			heard.push({ event: event as CustomEvent, target: event.target });
		document.addEventListener('showfm:booking-requested', listen);
		try {
			await view.findByText('Choose an available date.');
			await fireEvent.click(root.querySelector(`[data-day="${DAY}"]`)!);
			await fireEvent.click(await view.findByRole('button', { name: '9:00 AM' }));
			await fireEvent.click(view.getByRole('button', { name: 'Confirm 9:00 AM' }));
			await fireEvent.input(view.getByRole('textbox', { name: 'Name' }), {
				target: { value: 'Ada Lovelace' }
			});
			await fireEvent.input(view.getByRole('textbox', { name: 'Email' }), {
				target: { value: 'ada@example.test' }
			});
			await fireEvent.click(view.getByRole('checkbox', { name: /^I agree to the/ }));
			await fireEvent.click(view.getByRole('button', { name: 'Schedule Interview' }));
			await view.findByRole('heading', { name: 'Booking Request Sent!' });
		} finally {
			document.removeEventListener('showfm:booking-requested', listen);
		}
		expect(heard).toHaveLength(1);
		// Outside the shadow root the event comes from the element itself.
		expect(heard[0].target).toBe(host);
		expect(heard[0].event.detail).toEqual({ receipt: 'rcpt_test_reference', redirecting: false });
		expect(mock.sent[0].embed_origin).toBe(location.origin);
	});

	it('stops when it leaves the page and starts again when it returns', async () => {
		const { host, root, view, connection } = await booking();
		await view.findByText('Choose an available date.');
		const parent = host.parentNode!;
		host.remove();
		connection(false);
		await Promise.resolve();
		expect(root.querySelector('.bk')).toBeNull();
		const before = mock.requests.length;
		host.setAttribute('lang', 'de');
		await Promise.resolve();
		expect(mock.requests).toHaveLength(before);

		parent.append(host);
		connection(true);
		expect(await view.findByText('Wählen Sie ein verfügbares Datum.')).toBeInTheDocument();
		expect(root.querySelectorAll('.bk')).toHaveLength(1);
	});
});

describe('<showfm-booking> moved within the page', () => {
	it('keeps what it shows: the same form, the chosen day, and no new reads', async () => {
		const { host, root, view, form, connection } = await booking();
		await view.findByText('Choose an available date.');
		await fireEvent.click(root.querySelector(`[data-day="${DAY}"]`)!);
		await waitFor(() => expect(root.querySelector('[part="slot"]')).not.toBeNull());
		const drawn = form();
		const before = mock.requests.length;

		// A move is a leave and a return in one go, as the browser reports it.
		const place = document.createElement('section');
		document.body.append(place);
		host.remove();
		connection(false);
		place.append(host);
		connection(true);
		await Promise.resolve();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(form()).toBe(drawn);
		expect(form().dataset.step).toBe('times');
		expect(root.querySelector('[part="slot"]')).not.toBeNull();
		expect(mock.requests).toHaveLength(before);
		// It still follows its attributes where it now is.
		host.setAttribute('lang', 'de');
		await waitFor(() => expect(root.textContent).toContain('Uhrzeit wählen'));
		expect(form()).toBe(drawn);
	});
});

describe('<showfm-booking> taken out of the page while a request is unanswered', () => {
	it('sends the request again under the same key, and stops watching the page', async () => {
		mock.submit = ['drop', accepted()];
		const watched = vi.spyOn(MutationObserver.prototype, 'observe');
		const { host, root, view, connection } = await booking();
		// The watch the element keeps on its own attributes.
		const watch = watched.mock.contexts[watched.mock.calls.findIndex(([node]) => node === host)];
		expect(watch).toBeInstanceOf(MutationObserver);
		const heard: Event[] = [];
		const listen = (event: Event) => heard.push(event);
		host.addEventListener('showfm:booking-requested', listen);
		await view.findByText('Choose an available date.');
		await fireEvent.click(root.querySelector(`[data-day="${DAY}"]`)!);
		await fireEvent.click(await view.findByRole('button', { name: '9:00 AM' }));
		await fireEvent.click(view.getByRole('button', { name: 'Confirm 9:00 AM' }));
		await fireEvent.input(view.getByRole('textbox', { name: 'Name' }), {
			target: { value: 'Ada Lovelace' }
		});
		await fireEvent.input(view.getByRole('textbox', { name: 'Email' }), {
			target: { value: 'ada@example.test' }
		});
		await fireEvent.click(view.getByRole('checkbox', { name: /^I agree to the/ }));
		await fireEvent.click(view.getByRole('button', { name: 'Schedule Interview' }));
		await waitFor(() => expect(mock.sent).toHaveLength(1));

		const stopped = vi.spyOn(MutationObserver.prototype, 'disconnect');
		host.remove();
		connection(false);
		await Promise.resolve();
		expect(root.querySelector('.bk')).toBeNull();
		expect(stopped.mock.contexts).toContain(watch);

		// The form asks again after a second, as it would in the page.
		await waitFor(() => expect(mock.sent).toHaveLength(2), { timeout: 4000 });
		expect(mock.sent[1]).toEqual(mock.sent[0]);
		const reads = mock.requests.length;

		// Out of the page it follows nothing: not its attributes, not the page's language.
		host.setAttribute('link', 'test-signal/second-link');
		document.documentElement.lang = 'de';
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(mock.requests).toHaveLength(reads);
		expect(mock.sent).toHaveLength(2);
		expect(root.querySelector('.bk')).toBeNull();
		// It has no place in the page to send its event from.
		expect(heard).toEqual([]);
		host.removeEventListener('showfm:booking-requested', listen);
	});
});

describe('<showfm-booking-receipt>', () => {
	const RECEIPT = {
		first_name: 'Ada',
		start_time: '2026-12-26T09:00:00.000Z',
		end_time: '2026-12-26T09:30:00.000Z',
		timezone: 'Europe/London',
		link_name: 'Guest interview',
		show_name: 'Test Signal',
		status: 'requested'
	};

	it('thanks the guest in its shadow root, tidies the address and tells the page', async () => {
		mock.receipt = { status: 200, body: { data: RECEIPT } };
		history.replaceState(null, '', '/thanks?showfm_receipt=rcpt_abc&page=2');
		const heard: { detail: unknown; target: EventTarget | null }[] = [];
		const listen = (event: Event) =>
			heard.push({ detail: (event as CustomEvent).detail, target: event.target });
		document.addEventListener('showfm:booking-receipt', listen);
		try {
			const host = element('showfm-booking-receipt', { host: BOOKING_ORIGIN });
			mountBookingReceipt(host);
			const view = within(host.shadowRoot as unknown as HTMLElement);
			expect(await view.findByText('Thanks, Ada.')).toBeInTheDocument();
			expect(location.search).toBe('?page=2');
			expect(mock.requests).toEqual(['GET /api/embed/v1/receipts/rcpt_abc?contract=1']);
			expect(heard).toEqual([{ detail: { state: 'shown' }, target: host }]);
			expect(document.body.textContent).not.toContain('Ada');
		} finally {
			document.removeEventListener('showfm:booking-receipt', listen);
		}
	});

	it('reads `lang`, live, and asks nothing more for it', async () => {
		history.replaceState(null, '', '/thanks');
		const host = element('showfm-booking-receipt', { host: BOOKING_ORIGIN, lang: 'de' });
		mountBookingReceipt(host);
		const view = within(host.shadowRoot as unknown as HTMLElement);
		expect(await view.findByText('Danke. Ihre Anfrage wurde gesendet.')).toBeInTheDocument();
		host.setAttribute('lang', 'fr');
		expect(await view.findByText('Merci. Votre demande a été envoyée.')).toBeInTheDocument();
		expect(mock.requests).toEqual([]);
	});

	it('takes other wording through `strings`', async () => {
		history.replaceState(null, '', '/thanks');
		const host = element('showfm-booking-receipt', { host: BOOKING_ORIGIN }) as HTMLElement & {
			strings?: unknown;
		};
		host.strings = { receiptGeneric: 'All done. We will be in touch.' };
		mountBookingReceipt(host);
		const view = within(host.shadowRoot as unknown as HTMLElement);
		expect(await view.findByText('All done. We will be in touch.')).toBeInTheDocument();
	});
});
