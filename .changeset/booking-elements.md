---
'@showfm/embed': minor
---

Add the booking form. `<showfm-booking link="show/link">` puts a show's booking link on any page: a calendar, the times of a day in the visitor's time zone, a 12 or 24 hour switch, the link's questions, research questions, extra guests, and a request sent to the host. It is one form for every width, wide from 960px of its own width (`--showfm-booking-wide`), in English, German and French. After a request it shows a confirmation, or a notice with a link to the page a show sends its guests to, and fires `showfm:booking-requested` with `detail: { receipt, redirecting }`. Every state links to the booking page.

`<showfm-booking-receipt>` is the thank-you message for that page: it reads `showfm_receipt` from the address, takes it out, thanks the guest by first name, and fires `showfm:booking-receipt` with `detail: { state }`.

Both elements share one chunk next to `v1.js` (under 42 kB gzipped), loaded when one is on the page; the npm root imports it on first use. With `load="click"` either one loads no code and asks the booking host nothing, and shows its fallback, until `showfm.load()` runs; neither has a facade to press. When a link asks for a check before a request, the form loads the booking host's check page in a frame at the press of submit, out of sight unless it needs the visitor, and sends the request with its token; a page's Content Security Policy needs `https://book.show.fm` in `frame-src` for it. The form stores one thing, at the visitor's press: the 12 or 24 hour choice, in `localStorage` (`showfm:booking-time-format`). Both send no referrer: not with a request to the booking host, not for the cover, and not from a link.

`@showfm/embed/svelte` exports `BookingForm` and `BookingReceipt` as Svelte source that renders on the server. The root and `@showfm/embed/server` export `readBookingReceipt({ ref, apiKey })`, `BOOKING_DEFAULT_HOST`, `BOOKING_ERROR_CODES` and the booking types. The JSX typings and the element types cover both tags and both events.

The palette gains an error colour, held to 4.5:1 like other text, with the `--showfm-error` hook. `v1.js`'s size budget moves from 31.6 kB to 31.8 kB: the two elements' stubs, the error colour and four small pieces of Svelte's runtime that only the form uses (178 bytes over the old budget).
