/**
 * `@showfm/embed/svelte`: the player, the booking form and the booking
 * thank-you message as Svelte 5 source, for Svelte apps that render them
 * directly instead of loading the custom elements. Nothing here registers an
 * element.
 */
export { default as PlayerCore } from './PlayerCore.svelte';
export { default as BookingForm } from './booking/BookingForm.svelte';
export { default as BookingReceipt } from './booking/Receipt.svelte';
export { BOOKING_STRING_TABLES } from './booking/strings.js';
export * from './modules.js';
