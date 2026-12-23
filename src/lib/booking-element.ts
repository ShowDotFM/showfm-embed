/**
 * `<showfm-booking>` and `<showfm-booking-receipt>` as v1.js registers them:
 * stubs (lazy-element.ts) for one lazy chunk, booking.svelte.ts, which holds
 * the booking form and the thank-you message. A page with neither element
 * loads none of it.
 */
import { defineLazy, lazyElement } from './lazy-element';

const chunk = () => import('./booking.svelte.js');

/** Registers both elements. Called by element.ts (the source is marked side-effect free). */
export function defineShowfmBooking() {
	defineLazy('showfm-booking', lazyElement(chunk, 'mountBooking'));
	defineLazy('showfm-booking-receipt', lazyElement(chunk, 'mountBookingReceipt'));
}
