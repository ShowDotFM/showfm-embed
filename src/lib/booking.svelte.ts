/**
 * The booking chunk: mounts BookingForm.svelte into a `<showfm-booking>`
 * element and Receipt.svelte into a `<showfm-booking-receipt>`
 * (booking-element.ts registers both in v1.js and loads this on first
 * connect). Each draws alone in its element's shadow root, so its styles
 * never touch the page and the page's never touch it.
 *
 * The element's attributes are read live into reactive props, and the
 * `strings` property works as it does on the player, including a value set
 * before the chunk arrived.
 */
import { mount, unmount, type Component } from 'svelte';
import BookingForm from './booking/BookingForm.svelte';
import Receipt from './booking/Receipt.svelte';
import { languageTagFor } from './strings';

/** Every attribute the booking form reads. The manifest is made from this list (scripts/cem.mjs). */
const BOOKING_ATTRIBUTES = ['link', 'lang', 'accent', 'theme', 'host'] as const;

/** Every attribute the thank-you message reads. */
const BOOKING_RECEIPT_ATTRIBUTES = ['lang', 'accent', 'theme', 'host'] as const;

const HOST_CSS = ':host{display:block}';

type Props = Record<string, unknown>;

/**
 * Mounts `component` into `host`'s shadow root with the named attributes as
 * props. Returns the function the element calls on disconnect (false) and
 * reconnect (true). A move within the page is both at once and changes
 * nothing.
 */
function mountInto(
	host: HTMLElement,
	component: Component<Props>,
	names: readonly string[],
	fixed: Props
): (connected: boolean) => void {
	const element = host as HTMLElement & { strings?: unknown };
	// A value set before the chunk arrived is an own property: take it over.
	const early = Object.prototype.hasOwnProperty.call(element, 'strings')
		? element.strings
		: undefined;
	delete element.strings;
	const read = (): Props => {
		const attrs: Props = {};
		for (const name of names) attrs[name] = host.getAttribute(name);
		// The element's own lang, else the page's.
		attrs.lang = languageTagFor(host);
		return attrs;
	};
	const props = $state<Props>({ ...fixed, ...read(), strings: early });
	Object.defineProperty(element, 'strings', {
		configurable: true,
		get: () => props.strings,
		set: (value: unknown) => (props.strings = value)
	});

	const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = HOST_CSS;
	root.append(style);

	const observer = new MutationObserver(() => Object.assign(props, read()));
	let app: Record<string, unknown> | null = null;
	const connect = () => {
		Object.assign(props, read());
		observer.observe(host, { attributes: true, attributeFilter: [...names] });
		// The page's language can change too.
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
		app = mount(component, { target: root, props });
	};
	connect();

	return (connected) => {
		if (connected) {
			// Back in a page, perhaps under another language.
			if (app) Object.assign(props, read());
			else connect();
			return;
		}
		// An element that is moved leaves the page and joins it again at
		// once: it keeps what it shows. Only one that stays out is cleared.
		queueMicrotask(() => {
			if (host.isConnected || !app) return;
			observer.disconnect();
			void unmount(app);
			app = null;
		});
	};
}

/** Mounts the booking form into `host`. Inside a page, its first heading is a second-level one. */
export function mountBooking(host: HTMLElement): (connected: boolean) => void {
	return mountInto(host, BookingForm as Component<Props>, BOOKING_ATTRIBUTES, { headingLevel: 2 });
}

/** Mounts the thank-you message into `host`. */
export function mountBookingReceipt(host: HTMLElement): (connected: boolean) => void {
	return mountInto(host, Receipt as Component<Props>, BOOKING_RECEIPT_ATTRIBUTES, {});
}
