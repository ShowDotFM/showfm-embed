/**
 * `@showfm/embed/svelte`: the player and the booking form as Svelte 5 source,
 * for Svelte apps that render them directly instead of loading the custom
 * elements. Nothing here registers an element.
 */
export { default as PlayerCore } from './PlayerCore.svelte';
export { default as BookingForm } from './booking/BookingForm.svelte';
export * from './modules.js';
