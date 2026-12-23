/**
 * The booking chunk: mounts BookingForm.svelte into a `<showfm-booking>`
 * element and Receipt.svelte into a `<showfm-booking-receipt>`
 * (booking-element.ts registers both in v1.js and loads this on first
 * connect). Each draws alone in its element's shadow root, so its styles
 * never touch the page.
 */
import { mount, unmount } from 'svelte';
import BookingForm from './booking/BookingForm.svelte';
import Receipt from './booking/Receipt.svelte';
import { BOOKING_CONTRACT, type BookingLinkData } from './booking/types';

/** Every attribute the booking form reads. The manifest is made from this list (scripts/cem.mjs). */
const BOOKING_ATTRIBUTES = ['link', 'lang', 'accent', 'theme', 'host'] as const;

/** Every attribute the thank-you message reads. */
const BOOKING_RECEIPT_ATTRIBUTES = ['lang', 'accent', 'theme', 'host'] as const;

/** The booking host, unless the element's `host` attribute names another. */
const BOOKING_DEFAULT_HOST = 'https://book.show.fm';

const HOST_CSS = ':host{display:block}';

function readAttributes(
	host: HTMLElement,
	names: readonly string[]
): Record<string, string | null> {
	const attrs: Record<string, string | null> = {};
	for (const name of names) attrs[name] = host.getAttribute(name);
	return attrs;
}

/** The element's shadow root, with the host's own styles in it. */
function shadow(host: HTMLElement): ShadowRoot {
	const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = HOST_CSS;
	root.append(style);
	return root;
}

/** `show/link` from the `link` attribute: the booking page's address, or the two slugs. */
function linkPath(link: string | null): string | null {
	const path = (link ?? '').replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
	const [show, name, ...rest] = path.split('/').filter(Boolean);
	return show && name && !rest.length ? `${show}/${name}` : null;
}

/**
 * Mounts the booking form into `host` once the link's data is here. Returns
 * the function the element calls on disconnect (false) and reconnect (true).
 */
export function mountBooking(host: HTMLElement): (connected: boolean) => void {
	const root = shadow(host);
	const attrs = readAttributes(host, BOOKING_ATTRIBUTES);
	let initial: BookingLinkData | null = null;
	let form: Record<string, unknown> | null = null;
	let connected = true;
	const draw = () => {
		if (connected && initial && !form)
			form = mount(BookingForm, { target: root, props: { initial } });
	};
	const path = linkPath(attrs.link);
	if (path) {
		const origin = (attrs.host || BOOKING_DEFAULT_HOST).replace(/\/+$/, '');
		fetch(`${origin}/api/embed/v1/links/${path}?contract=${BOOKING_CONTRACT}`)
			.then((response) => (response.ok ? response.json() : null))
			.then((body: { data?: BookingLinkData } | null) => {
				initial = body?.data ?? null;
				draw();
			})
			.catch(() => {});
	}
	return (state) => {
		connected = state;
		if (state) draw();
		else if (form) {
			void unmount(form);
			form = null;
		}
	};
}

/** Mounts the thank-you message into `host`. */
export function mountBookingReceipt(host: HTMLElement): (connected: boolean) => void {
	const root = shadow(host);
	readAttributes(host, BOOKING_RECEIPT_ATTRIBUTES);
	let receipt: Record<string, unknown> | null = mount(Receipt, { target: root, props: {} });
	return (connected) => {
		if (connected && !receipt) receipt = mount(Receipt, { target: root, props: {} });
		else if (!connected && receipt) {
			void unmount(receipt);
			receipt = null;
		}
	};
}
