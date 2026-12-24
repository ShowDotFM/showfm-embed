/**
 * The keyed read: a server reads the booking request behind a thank-you
 * page's reference, with an API key. It lives apart from the form's client,
 * so a server that imports it loads nothing else of the booking form.
 */
import type { BookingReceiptDetails } from './types.js';

/** `Retry-After` in seconds: the header holds a number of them, or a date. */
function retryAfter(header: string | null): number | null {
	if (!header) return null;
	const seconds = Number(header);
	if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
	const date = Date.parse(header);
	return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

export interface ReadBookingReceiptOptions {
	/** The reference from the thank-you page's address (`showfm_receipt`). */
	ref: string;
	/** A personal API key with the `bookings:read` scope. Keep it on the server. */
	apiKey: string;
	/** A fetch implementation. Defaults to the global one. */
	fetch?: typeof fetch;
	/** The API origin. Defaults to api.show.fm. */
	api?: string;
}

export type BookingReceiptRead =
	| { status: 'ok'; data: BookingReceiptDetails }
	/** Unknown, expired, malformed, or not one this key can read. */
	| { status: 'not-found' }
	/** The key is missing, wrong, or lacks the scope. */
	| { status: 'unauthorized'; httpStatus: number }
	| { status: 'rate-limited'; retryAfter: number | null }
	| { status: 'error'; httpStatus: number };

/**
 * Reads a booking request on a server, with an API key, from the reference
 * a thank-you page was given: who asked, for when, and their answers.
 * A reference can be read for 10 minutes. Never throws.
 */
export async function readBookingReceipt(
	options: ReadBookingReceiptOptions
): Promise<BookingReceiptRead> {
	const origin = (options.api ?? 'https://api.show.fm').replace(/\/+$/, '');
	let response: Response;
	try {
		response = await (options.fetch ?? fetch)(
			`${origin}/v1/me/booking-receipts/${encodeURIComponent(options.ref)}`,
			{ headers: { Authorization: `Bearer ${options.apiKey}` } }
		);
	} catch {
		return { status: 'error', httpStatus: 0 };
	}
	if (response.status === 404) return { status: 'not-found' };
	if (response.status === 401 || response.status === 403) {
		return { status: 'unauthorized', httpStatus: response.status };
	}
	if (response.status === 429) {
		return { status: 'rate-limited', retryAfter: retryAfter(response.headers.get('Retry-After')) };
	}
	try {
		const body = (await response.json()) as { data?: BookingReceiptDetails };
		if (response.ok && body && typeof body === 'object' && body.data) {
			return { status: 'ok', data: body.data };
		}
	} catch {
		/* Not JSON: an error. */
	}
	return { status: 'error', httpStatus: response.status };
}
