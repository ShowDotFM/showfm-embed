/**
 * The thank-you message, <showfm-booking-receipt>: it takes `showfm_receipt`
 * out of the address, asks the booking host what it stands for, thanks the
 * guest by first name or in general, and tells the page which.
 */
import { render, screen, waitFor } from '@testing-library/svelte';
import { axe } from 'jest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Receipt from '../booking/Receipt.svelte';
import { TIME_FORMAT_KEY } from '../booking/time';
import {
	BOOKING_ORIGIN,
	bookingMock,
	mockFetch,
	refusal,
	type Answer,
	type BookingMock
} from '../../../tests/fixtures/booking-host';

const RECEIPT = {
	first_name: 'Ada',
	start_time: '2026-12-26T09:00:00.000Z',
	end_time: '2026-12-26T09:30:00.000Z',
	timezone: 'Europe/London',
	link_name: 'Guest interview',
	show_name: 'Test Signal',
	status: 'requested'
};
const found = (overrides: Record<string, unknown> = {}): Answer => ({
	status: 200,
	body: { data: { ...RECEIPT, ...overrides } }
});

beforeEach(() => {
	localStorage.clear();
	history.replaceState(null, '', '/');
});

afterEach(() => {
	vi.restoreAllMocks();
	history.replaceState(null, '', '/');
});

/** Draws the message on a page at `address` and waits for it to settle. */
async function draw(address: string, mock: BookingMock, props: Record<string, unknown> = {}) {
	history.replaceState(history.state, '', address);
	const onreceipt = vi.fn();
	const view = render(Receipt, {
		props: { host: BOOKING_ORIGIN, fetch: mockFetch(mock), onreceipt, ...props }
	});
	await waitFor(() => expect(onreceipt).toHaveBeenCalled());
	return { ...view, onreceipt, mock };
}

describe('with a reference the booking host knows', () => {
	it('thanks the guest by first name and says what was booked', async () => {
		const { container, mock, onreceipt } = await draw(
			'/thanks?showfm_receipt=rcpt_abc',
			bookingMock({ receipt: found() })
		);
		expect(screen.getByText('Thanks, Ada.')).toBeInTheDocument();
		expect(screen.getByText('Your request has been sent.')).toBeInTheDocument();
		expect(screen.getByText('Guest interview with Test Signal')).toBeInTheDocument();
		expect(screen.getByText('Saturday 26 December 2026, 9:00 AM')).toBeInTheDocument();
		expect(mock.requests).toEqual(['GET /api/embed/v1/receipts/rcpt_abc?contract=1']);
		expect(onreceipt).toHaveBeenCalledTimes(1);
		expect(onreceipt).toHaveBeenCalledWith({ state: 'shown' });
		expect(screen.getByRole('status')).toHaveTextContent('Thanks, Ada.');
		expect(await axe(container)).toHaveNoViolations();
	});

	it('takes the reference out of the address and keeps the rest of it', async () => {
		history.replaceState({ kept: true }, '', '/');
		const replace = vi.spyOn(history, 'replaceState');
		await draw(
			'/thanks?utm=mail&showfm_receipt=rcpt_abc&page=2#top',
			bookingMock({ receipt: found() })
		);
		expect(location.pathname + location.search + location.hash).toBe('/thanks?utm=mail&page=2#top');
		expect(history.state).toEqual({ kept: true });
		// Taken out in place: the visit gains no history entry.
		const removals = replace.mock.calls.filter(
			([, , url]) => !String(url).includes('showfm_receipt')
		);
		expect(removals).toHaveLength(1);
	});

	it('leaves the other parameters exactly as they are written', async () => {
		await draw(
			'/thanks?q=a%20b&showfm_receipt=rcpt_abc&plus=1+2&empty=&flag&enc=%E2%9C%93#top',
			bookingMock({ receipt: found() })
		);
		expect(location.pathname + location.search + location.hash).toBe(
			'/thanks?q=a%20b&plus=1+2&empty=&flag&enc=%E2%9C%93#top'
		);
		expect(screen.getByRole('status')).toHaveTextContent('Thanks, Ada.');
	});

	it('takes the reference out before the booking host has answered', async () => {
		history.replaceState(null, '', '/thanks?showfm_receipt=rcpt_abc');
		render(Receipt, {
			props: { host: BOOKING_ORIGIN, fetch: mockFetch(bookingMock({ receipt: 'pending' })) }
		});
		await waitFor(() => expect(location.search).toBe(''));
		// Nothing is said until there is something to say.
		expect(screen.getByRole('status')).toBeEmptyDOMElement();
	});

	it('writes the time on the clock the visitor chose in the form, and stores nothing', async () => {
		localStorage.setItem(TIME_FORMAT_KEY, '24h');
		const set = vi.spyOn(Storage.prototype, 'setItem');
		await draw('/thanks?showfm_receipt=rcpt_abc', bookingMock({ receipt: found() }));
		expect(screen.getByText('Saturday 26 December 2026, 9:00')).toBeInTheDocument();
		expect(set).not.toHaveBeenCalled();
		expect(document.cookie).toBe('');
	});

	it('draws what the booking host sends as text', async () => {
		const markup = '<img src=x onerror="window.ran=1">';
		const { container } = await draw(
			'/thanks?showfm_receipt=rcpt_abc',
			bookingMock({
				receipt: found({ first_name: markup, link_name: markup, show_name: markup })
			})
		);
		expect(container.querySelector('img')).toBeNull();
		expect(screen.getByText(`Thanks, ${markup}.`)).toBeInTheDocument();
		expect((window as unknown as { ran?: number }).ran).toBeUndefined();
	});

	it('leaves out a time it cannot read', async () => {
		await draw(
			'/thanks?showfm_receipt=rcpt_abc',
			bookingMock({ receipt: found({ timezone: 'Mars/Olympus' }) })
		);
		expect(screen.getByText('Thanks, Ada.')).toBeInTheDocument();
		expect(screen.queryByText(/2026/)).toBeNull();
	});

	it.each([
		['de', 'Danke, Ada.', 'Guest interview mit Test Signal', 'Samstag, 26. Dezember 2026, 9:00'],
		['fr', 'Merci, Ada.', 'Guest interview avec Test Signal', 'samedi 26 décembre 2026, 9:00']
	])('speaks %s', async (lang, thanks, detail, when) => {
		const { container } = await draw(
			'/thanks?showfm_receipt=rcpt_abc',
			bookingMock({ receipt: found() }),
			{ lang }
		);
		expect(screen.getByText(thanks)).toBeInTheDocument();
		expect(screen.getByText(detail)).toBeInTheDocument();
		expect(screen.getByText(when)).toBeInTheDocument();
		expect(container.querySelector('.rc')).toHaveAttribute('lang', lang);
	});
});

describe('without one', () => {
	it('thanks the guest in general when the address has no reference, and asks nothing', async () => {
		const { container, mock, onreceipt } = await draw('/thanks?page=2', bookingMock());
		expect(screen.getByText('Thanks. Your request has been sent.')).toBeInTheDocument();
		expect(mock.requests).toEqual([]);
		expect(onreceipt).toHaveBeenCalledWith({ state: 'generic' });
		expect(location.search).toBe('?page=2');
		expect(await axe(container)).toHaveNoViolations();
	});

	it.each([
		['the booking host does not know it', refusal(404, 'not_found')],
		['the booking host is busy', refusal(429, 'rate_limited')],
		['the form is out of date', refusal(426, 'upgrade_required')],
		['there is no connection', 'drop' as const],
		['the answer is not a receipt', { status: 200, body: '<html>' } as Answer]
	])('thanks the guest in general when %s', async (_name, receipt) => {
		const { onreceipt } = await draw('/thanks?showfm_receipt=rcpt_old', bookingMock({ receipt }));
		expect(screen.getByText('Thanks. Your request has been sent.')).toBeInTheDocument();
		expect(screen.queryByText(/Ada/)).toBeNull();
		expect(onreceipt).toHaveBeenCalledWith({ state: 'generic' });
		expect(location.search).toBe('');
	});

	it('thanks the guest in general for an empty reference, and still tidies the address', async () => {
		const { mock } = await draw('/thanks?showfm_receipt=', bookingMock({ receipt: found() }));
		expect(screen.getByText('Thanks. Your request has been sent.')).toBeInTheDocument();
		expect(mock.requests).toEqual([]);
		expect(location.search).toBe('');
	});

	it('still thanks the guest on a page that may not change its address', async () => {
		vi.spyOn(history, 'replaceState').mockImplementation(() => {
			throw new DOMException('no', 'SecurityError');
		});
		history.pushState(null, '', '/thanks?showfm_receipt=rcpt_abc');
		const onreceipt = vi.fn();
		render(Receipt, {
			props: {
				host: BOOKING_ORIGIN,
				fetch: mockFetch(bookingMock({ receipt: found() })),
				onreceipt
			}
		});
		await waitFor(() => expect(onreceipt).toHaveBeenCalledWith({ state: 'shown' }));
		vi.restoreAllMocks();
	});
});

describe('what the page is told', () => {
	it('sends showfm:booking-receipt once, with the state and nothing else', async () => {
		const heard: CustomEvent[] = [];
		const listen = (event: Event) => heard.push(event as CustomEvent);
		document.addEventListener('showfm:booking-receipt', listen);
		try {
			await draw('/thanks?showfm_receipt=rcpt_abc', bookingMock({ receipt: found() }));
			expect(heard).toHaveLength(1);
			expect(heard[0].detail).toEqual({ state: 'shown' });
			expect(Object.keys(heard[0].detail)).toEqual(['state']);
			expect(heard[0].bubbles).toBe(true);
			expect(heard[0].composed).toBe(true);
			// No name, no reference.
			expect(JSON.stringify(heard[0].detail)).not.toMatch(/Ada|rcpt/);
		} finally {
			document.removeEventListener('showfm:booking-receipt', listen);
		}
	});

	it('reads the address once: a later change of attribute asks nothing more', async () => {
		const { mock, onreceipt, rerender } = await draw(
			'/thanks?showfm_receipt=rcpt_abc',
			bookingMock({ receipt: found() })
		);
		history.replaceState(null, '', '/thanks?showfm_receipt=rcpt_second');
		await rerender({ lang: 'de', theme: 'dark', accent: '#0ea5e9' });
		expect(await screen.findByText('Danke, Ada.')).toBeInTheDocument();
		expect(mock.requests).toHaveLength(1);
		expect(onreceipt).toHaveBeenCalledTimes(1);
		expect(location.search).toBe('?showfm_receipt=rcpt_second');
	});
});
