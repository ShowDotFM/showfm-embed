/**
 * A mock of the booking host's embed API (`/api/embed/v1`), for the unit
 * tests (as a `fetch`) and the browser tests (behind request routing).
 *
 * It answers the link read, the month and day reads, the request and the
 * receipt read as the contract describes them, and records what it was
 * asked. Any answer can be replaced: with a refusal, with no answer at all
 * (`drop`), or with one that never comes (`pending`).
 */
import { bookingLinkData } from './booking';
import type { BookingLinkData, BookingRequestBody } from '../../src/lib/booking/types';

export const BOOKING_ORIGIN = 'https://book.example.test';
/** Monday 21 December 2026, 10:00 in London: the tests' "now". */
export const NOW = new Date('2026-12-21T10:00:00Z');
/** The day the tests book: a Saturday, as in the booking page's own tests. */
export const DAY = '2026-12-26';

/** One answer of the mock: a JSON body with a status, or no answer at all. */
export type Answer =
	{ status: number; body: unknown; headers?: Record<string, string> } | 'drop' | 'pending';

export const refusal = (
	status: number,
	code: string,
	message = '',
	extra: Record<string, unknown> = {}
): Answer => ({ status, body: { error: { code, message, ...extra } } });

/** The answer to an accepted request. */
export const accepted = (redirect: string | null = null, failures = 0): Answer => ({
	status: 201,
	body: {
		data: {
			receipt: 'rcpt_test_reference',
			redirect_url: redirect,
			invitation_delivery_failures: failures
		}
	}
});

/**
 * One thing the stand-in check page does (browser tests). `say` posts one of
 * the check's messages to the page that framed it; `press` shows a button
 * with that name and goes on when it is pressed; `post` posts anything, to
 * any origin. `after` waits that many ms first.
 */
export type CheckStep =
	| { say: 'ready' | 'interactive' | 'error' | 'expired'; after?: number }
	| { say: 'token'; token?: string; after?: number }
	| { press: string; after?: number }
	| { post: unknown; to?: string; after?: number };

/** The token the stand-in check page gives on its nth load: as long as a real one. */
export const checkTokenOf = (load: number) => `check-${load}-`.padEnd(837, 'aZ09_-');

export interface BookingMock {
	/** The link read's data. */
	data: BookingLinkData;
	/** Replaces the link read's answer. */
	link?: Answer;
	/** The days with times in a month. By default every day after 21 December 2026. */
	dates?: (year: number, month: number) => string[];
	/** Replaces the month read's answer. */
	month?: Answer;
	/** Replaces the day read's answer. */
	day?: Answer;
	/** The answers to each send of a request, in order; the last one repeats. */
	submit: Answer[];
	/** The receipt read's answer. */
	receipt?: Answer;
	/** Every request the booking host saw: `METHOD path?query`. */
	requests: string[];
	/** The body of every request sent. */
	sent: BookingRequestBody[];
	/** What the stand-in check page does on each load. By default it says `ready`, then gives a token. */
	check?: CheckStep[];
	/** The address of every check page that was loaded (browser tests). */
	checks: string[];
	/** Requests to hosts the test did not mock (browser tests). */
	unexpected: string[];
	/** Every request to the booking host or for an image that named the page it came from (browser tests). */
	referrers: string[];
}

/** The link the tests book, as the booking host describes it. */
export function linkData(overrides: Partial<BookingLinkData['link']> = {}): BookingLinkData {
	const data = bookingLinkData({ duration_minutes: 30, custom_fields: [], ...overrides });
	return {
		...data,
		legal: {
			...data.legal,
			terms_url: `${BOOKING_ORIGIN}/terms`,
			privacy_url: `${BOOKING_ORIGIN}/privacy`
		},
		check: { request: false, required: false, url: `${BOOKING_ORIGIN}/embed/check` },
		page_url: `${BOOKING_ORIGIN}/test-signal/guest-interview`
	};
}

export function bookingMock(overrides: Partial<BookingMock> = {}): BookingMock {
	return {
		data: linkData(),
		submit: [accepted()],
		requests: [],
		sent: [],
		checks: [],
		unexpected: [],
		referrers: [],
		...overrides
	};
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Every day of a month after 21 December 2026. */
export function openDays(year: number, month: number): string[] {
	const days: string[] = [];
	const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
	for (let day = 1; day <= last; day++) {
		const key = `${year}-${pad(month)}-${pad(day)}`;
		if (key > '2026-12-21') days.push(key);
	}
	return days;
}

/** Eleven half-hour times from 09:00 UTC (09:00 in London in winter). */
export function slotsFor(date: string) {
	return Array.from({ length: 11 }, (_, index) => {
		const start = new Date(`${date}T09:00:00Z`).getTime() + index * 30 * 60_000;
		return {
			start: new Date(start).toISOString(),
			end: new Date(start + 30 * 60_000).toISOString(),
			available: true
		};
	});
}

/** What the booking host answers to one request, which it also records. */
export function answerFor(
	mock: BookingMock,
	method: string,
	address: string,
	body?: string
): Answer {
	const url = new URL(address);
	mock.requests.push(`${method} ${url.pathname}${url.search}`);
	const api = url.pathname.replace(/^\/api\/embed\/v1/, '');
	if (api === url.pathname) return { status: 404, body: {} };
	if (api === '/requests') {
		mock.sent.push(JSON.parse(body ?? '{}') as BookingRequestBody);
		return mock.submit[Math.min(mock.sent.length, mock.submit.length) - 1];
	}
	if (api.startsWith('/receipts/')) return mock.receipt ?? refusal(404, 'not_found');
	const timezone = url.searchParams.get('timezone');
	if (api.endsWith('/availability/month')) {
		const year = Number(url.searchParams.get('year'));
		const month = Number(url.searchParams.get('month'));
		return (
			mock.month ?? {
				status: 200,
				body: {
					data: {
						year,
						month,
						timezone,
						link_timezone: mock.data.link.timezone,
						bookable_from: null,
						bookable_until: null,
						available_dates: (mock.dates ?? openDays)(year, month).map((date) => ({
							date,
							slots: 11
						}))
					}
				}
			}
		);
	}
	if (api.endsWith('/availability/day')) {
		const date = url.searchParams.get('date')!;
		return (
			mock.day ?? {
				status: 200,
				body: {
					data: {
						date,
						timezone,
						link_timezone: mock.data.link.timezone,
						slots: slotsFor(date)
					}
				}
			}
		);
	}
	return mock.link ?? { status: 200, body: { data: mock.data } };
}

/** The mock as a `fetch`, for a form given one in its `fetch` property. */
export function mockFetch(mock: BookingMock): typeof fetch {
	return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
		const reply = answerFor(mock, init.method ?? 'GET', String(input), init.body as string);
		if (reply === 'drop') throw new TypeError('Failed to fetch');
		if (reply === 'pending') {
			return new Promise<Response>((_resolve, reject) => {
				init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
			});
		}
		return new Response(JSON.stringify(reply.body), {
			status: reply.status,
			headers: { 'Content-Type': 'application/json', ...reply.headers }
		});
	}) as typeof fetch;
}
