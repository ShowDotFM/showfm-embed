/**
 * The booking form's client for the booking host (`/api/embed/v1`).
 *
 * Every call carries the contract number and no cookies. Every answer is
 * classified here, so the form branches on a typed result: the data, or a
 * refusal with the host's code, or "no answer" when nothing readable came
 * back.
 *
 * Sending a request follows three rules (`createSubmitter`):
 *
 * - each attempt has its own key, 32 random bytes, which the host uses to
 *   recognise a repeat of the same request;
 * - when no answer comes back, the same request is sent again with the same
 *   key until the host answers, so the guest learns what happened to it
 *   before anything can be changed;
 * - a request that differs in any way is a new attempt with a new key.
 *
 * Pure: no DOM work at import time.
 */
import {
	BOOKING_CONTRACT,
	BOOKING_DEFAULT_HOST,
	type BookingDayAvailability,
	type BookingFieldError,
	type BookingLinkData,
	type BookingMonthAvailability,
	type BookingReceipt,
	type BookingRequestBody,
	type BookingRequestResult
} from './types.js';

/** Why a call did not return data. */
export interface BookingFailure {
	/** The host's code, or `network` when no readable answer came back. */
	code: string;
	/** The host's own sentence, when it sent one. */
	message: string;
	/** The HTTP status, or 0 when there was no answer. */
	status: number;
	/** Seconds to wait, from `Retry-After`, when the host sent it. */
	retryAfter: number | null;
	/** The fields a `validation_failed` answer names. Empty when it names none. */
	fields: BookingFieldError[];
	/**
	 * True when the request may or may not have arrived: no answer, an answer
	 * cut short, or a server error that names no code.
	 */
	uncertain: boolean;
}

export type BookingResult<T> = { ok: true; data: T } | { ok: false; error: BookingFailure };

export interface BookingClientOptions {
	/** The booking host's origin. Defaults to book.show.fm. */
	host?: string | null;
	/** A fetch implementation, for servers and tests. Defaults to the global one. */
	fetch?: typeof fetch;
}

/** The two slugs that name a booking link. */
export interface BookingSlugs {
	show: string;
	link: string;
}

/**
 * `show/link` from a booking page's address or from the two slugs written
 * as `show/link`. Null for anything else.
 */
export function parseBookingLink(link: string | null | undefined): BookingSlugs | null {
	const path = (link ?? '')
		.trim()
		.replace(/^https?:\/\/[^/]+/i, '')
		.split(/[?#]/)[0];
	const [show, name, ...rest] = path.split('/').filter(Boolean);
	return show && name && !rest.length ? { show, link: name } : null;
}

/** The booking host's origin: `host` when it is an http(s) address, else the default. */
export function bookingOrigin(host?: string | null): string {
	try {
		const url = new URL(host || BOOKING_DEFAULT_HOST);
		if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin;
	} catch {
		/* Not an address: the default. */
	}
	return BOOKING_DEFAULT_HOST;
}

/** The booking page's address for a link, which every state of the form links to. */
export function bookingPageUrl(host: string | null | undefined, slugs: BookingSlugs | null) {
	const origin = bookingOrigin(host);
	return slugs
		? `${origin}/${encodeURIComponent(slugs.show)}/${encodeURIComponent(slugs.link)}`
		: origin;
}

// A status that names what happened even when the body does not.
const STATUS_CODES: Record<number, string> = {
	404: 'not_found',
	413: 'payload_too_large',
	426: 'upgrade_required',
	429: 'rate_limited'
};

function retryAfter(header: string | null): number | null {
	if (!header) return null;
	const seconds = Number(header);
	if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
	const date = Date.parse(header);
	return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

const FIELD_CODES = ['required', 'invalid', 'too_long'];

/** The named fields of a refusal: entries of any other shape are left out. */
function fieldErrors(value: unknown): BookingFieldError[] {
	if (!Array.isArray(value)) return [];
	return value.filter(
		(entry): entry is BookingFieldError =>
			!!entry &&
			typeof entry === 'object' &&
			typeof (entry as BookingFieldError).key === 'string' &&
			FIELD_CODES.includes((entry as BookingFieldError).code)
	);
}

const noAnswer = (status = 0): BookingResult<never> => ({
	ok: false,
	error: { code: 'network', message: '', status, retryAfter: null, fields: [], uncertain: true }
});

async function call<T>(
	request: typeof fetch,
	url: string,
	init: RequestInit,
	timeout: number,
	signal?: AbortSignal
): Promise<BookingResult<T>> {
	const controller = new AbortController();
	const stop = () => controller.abort();
	signal?.addEventListener('abort', stop);
	const timer = setTimeout(stop, timeout);
	try {
		const response = await request(url, {
			...init,
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			signal: controller.signal
		});
		let body: {
			data?: T;
			error?: { code?: unknown; message?: unknown; fields?: unknown };
		} | null = null;
		try {
			body = JSON.parse(await response.text());
		} catch {
			/* Not JSON: classified by its status below. */
		}
		if (response.ok && body && typeof body === 'object' && body.data != null) {
			return { ok: true, data: body.data };
		}
		const code = typeof body?.error?.code === 'string' ? body.error.code : '';
		const named = code || STATUS_CODES[response.status];
		// An answer that says nothing the form can read: a success with no
		// data, or a server error with no code.
		if (!named && (response.ok || response.status >= 500)) return noAnswer(response.status);
		return {
			ok: false,
			error: {
				code: named || 'unknown',
				message: typeof body?.error?.message === 'string' ? body.error.message : '',
				status: response.status,
				retryAfter: retryAfter(response.headers.get('Retry-After')),
				fields: fieldErrors(body?.error?.fields),
				// `internal_error` says the booking host failed part of the way
				// through: whether the request was taken is not known.
				uncertain: named === 'internal_error'
			}
		};
	} catch {
		return noAnswer();
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener('abort', stop);
	}
}

/** How long a read and a request may take before they count as unanswered. */
const READ_TIMEOUT = 20_000;
const SUBMIT_TIMEOUT = 30_000;

export interface BookingClient {
	/** The booking host's origin. */
	readonly origin: string;
	link(slugs: BookingSlugs, signal?: AbortSignal): Promise<BookingResult<BookingLinkData>>;
	month(
		slugs: BookingSlugs,
		query: { year: number; month: number; timezone: string },
		signal?: AbortSignal
	): Promise<BookingResult<BookingMonthAvailability>>;
	day(
		slugs: BookingSlugs,
		query: { date: string; timezone: string },
		signal?: AbortSignal
	): Promise<BookingResult<BookingDayAvailability>>;
	submit(body: BookingRequestBody): Promise<BookingResult<BookingRequestResult>>;
	receipt(reference: string, signal?: AbortSignal): Promise<BookingResult<BookingReceipt>>;
}

export function createBookingClient(options: BookingClientOptions = {}): BookingClient {
	const origin = bookingOrigin(options.host);
	// Looked up on each call, so a page (or a test) that replaces the global
	// fetch after the form was made is still used.
	const request: typeof fetch = (input, init) => (options.fetch ?? fetch)(input, init);
	const base = `${origin}/api/embed/v1`;
	const linkPath = ({ show, link }: BookingSlugs) =>
		`${base}/links/${encodeURIComponent(show)}/${encodeURIComponent(link)}`;
	const query = (values: Record<string, string | number>) =>
		new URLSearchParams({
			...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)])),
			contract: String(BOOKING_CONTRACT)
		}).toString();
	return {
		origin,
		link: (slugs, signal) =>
			call(request, `${linkPath(slugs)}?${query({})}`, {}, READ_TIMEOUT, signal),
		month: (slugs, values, signal) =>
			call(
				request,
				`${linkPath(slugs)}/availability/month?${query(values)}`,
				{},
				READ_TIMEOUT,
				signal
			),
		day: (slugs, values, signal) =>
			call(
				request,
				`${linkPath(slugs)}/availability/day?${query(values)}`,
				{},
				READ_TIMEOUT,
				signal
			),
		submit: (body) =>
			call(
				request,
				`${base}/requests`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(body)
				},
				SUBMIT_TIMEOUT
			),
		receipt: (reference, signal) =>
			call(
				request,
				`${base}/receipts/${encodeURIComponent(reference)}?${query({})}`,
				{},
				READ_TIMEOUT,
				signal
			)
	};
}

/** A new key for one attempt: 32 random bytes as base64url (43 characters). */
export function newIdempotencyKey(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A request as the form builds it: the submitter adds the key and the token. */
export type BookingRequestDraft = Omit<BookingRequestBody, 'idempotency_key' | 'check_token'>;

export interface SubmitterOptions {
	send: (body: BookingRequestBody) => Promise<BookingResult<BookingRequestResult>>;
	/**
	 * Asked before every send, so a request that is sent again carries a new
	 * token. Null sends the request without one. When it rejects, a request
	 * that has not gone yet is not sent, and `submit` rejects with it; one
	 * that has gone already goes again without a token.
	 */
	token?: () => Promise<string | null>;
	/** How long to wait before each further send of an unanswered request, in ms. */
	delays?: readonly number[];
	/** Called when an unanswered request is about to be sent again. */
	onResend?: () => void;
	/** Replaces the timer, for tests. */
	wait?: (milliseconds: number) => Promise<void>;
}

export interface Submitter {
	/**
	 * Sends a request and resolves with the host's answer. An unanswered
	 * request is sent again, with the same key, after each of `delays`; if it
	 * is still unanswered the result is `uncertain`, and calling `submit`
	 * again with the same request carries on with the same key.
	 */
	submit(draft: BookingRequestDraft): Promise<BookingResult<BookingRequestResult>>;
	/** True while a request has been sent and the host has not answered it. */
	readonly unresolved: boolean;
}

export const RESEND_DELAYS: readonly number[] = [1_000, 3_000, 6_000];

export function createSubmitter(options: SubmitterOptions): Submitter {
	const delays = options.delays ?? RESEND_DELAYS;
	const wait =
		options.wait ??
		((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
	// `gone`: the request has been sent and no answer to it is known.
	let attempt: { key: string; request: string; gone: boolean } | null = null;
	return {
		get unresolved() {
			return !!attempt?.gone;
		},
		async submit(draft) {
			const request = JSON.stringify(draft);
			if (attempt?.request !== request) {
				attempt = { key: newIdempotencyKey(), request, gone: false };
			}
			const held = attempt;
			const key = held.key;
			for (let sent = 0; ; sent++) {
				let token: string | null = null;
				try {
					token = (await options.token?.()) ?? null;
				} catch (failed) {
					// Nothing has gone: the request waits, under its key, for a token.
					if (!held.gone) throw failed;
				}
				held.gone = true;
				const result = await options.send({
					...draft,
					idempotency_key: key,
					...(token ? { check_token: token } : {})
				});
				if (result.ok || !result.error.uncertain) {
					// A request that went without a token and was refused for want
					// of the check was not taken: it goes again under its key once
					// the check has passed.
					if (!result.ok && result.error.code === 'check_required' && !token) held.gone = false;
					else attempt = null;
					return result;
				}
				if (sent >= delays.length) return result;
				options.onResend?.();
				await wait(delays[sent]);
			}
		}
	};
}
