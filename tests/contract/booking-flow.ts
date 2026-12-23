/**
 * Books a time through a built booking element, in jsdom, against the mock
 * booking host: a day, a time, the details, the request. Used on v1.js and
 * on the npm root, so both are held to the same working form.
 */
import { expect, vi } from 'vitest';
import { bookingMock, mockFetch, type BookingMock } from '../fixtures/booking-host';

const pad = (value: number) => String(value).padStart(2, '0');

/** A mock whose every day has times, whenever the test runs, and the URLs it was asked for. */
export function liveMock(): { mock: BookingMock; asked: string[]; fetch: typeof fetch } {
	const mock = bookingMock();
	mock.dates = (year, month) =>
		Array.from(
			{ length: new Date(Date.UTC(year, month, 0)).getUTCDate() },
			(_, day) => `${year}-${pad(month)}-${pad(day + 1)}`
		);
	const asked: string[] = [];
	const answer = mockFetch(mock);
	return {
		mock,
		asked,
		fetch: ((input: RequestInfo | URL, init?: RequestInit) => {
			asked.push(String(input));
			return answer(input, init);
		}) as typeof fetch
	};
}

const type = (input: HTMLInputElement, value: string) => {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
};

/** Takes the form in `root` from the calendar to the screen after a request. */
export async function book(root: ShadowRoot, mock: BookingMock) {
	const find = <T extends Element>(selector: string) =>
		vi.waitFor(
			() => {
				const found = root.querySelector<T>(selector);
				expect(found, selector).not.toBeNull();
				return found!;
			},
			{ timeout: 10_000 }
		);
	// The last day of the month on show is never in the past.
	await find('[data-day]:not([disabled])');
	const days = [...root.querySelectorAll<HTMLButtonElement>('[data-day]:not([disabled])')];
	days.at(-1)!.click();
	(await find<HTMLButtonElement>('[part="slot"]')).click();
	(await find<HTMLButtonElement>('.ts-confirm button:not([disabled])')).click();
	type(await find<HTMLInputElement>('input[autocomplete="name"]'), 'Ada Lovelace');
	type(await find<HTMLInputElement>('input[autocomplete="email"]'), 'ada@example.test');
	(await find<HTMLInputElement>('input[type="checkbox"][id$="-legal"]')).click();
	(await find<HTMLButtonElement>('.fd-submit')).click();
	await find('[data-view="success"]');
	expect(mock.sent).toHaveLength(1);
	return mock.sent[0];
}
