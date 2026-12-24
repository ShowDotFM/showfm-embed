/**
 * The check a booking request passes before it is sent.
 *
 * The check is a small page of the booking host's. The form puts it in a
 * frame when the visitor presses submit, and the page answers with messages:
 *
 *   { source: "showfm-check", contract: 1, type, token? }
 *
 *   type "ready"        the check has started
 *        "interactive"  the visitor has to do something: the frame is shown
 *        "token"        the check passed; `token` goes with the request
 *        "error"        the check could not run or did not pass
 *        "expired"      a token ran out; the page asks for another
 *
 * A message counts only when it comes from the booking host's origin, from
 * the window of the frame the form made, with that source and contract.
 * Anything else on the page is somebody else's and is left alone.
 */
import { BOOKING_CONTRACT } from './types.js';

/** How long the check page has to say it has started, in ms. */
export const CHECK_READY_MS = 10_000;

/**
 * The address of the check page for one link, or null when `url` is not a
 * page of the booking host's.
 *
 * @param url    the check page, as the booking host gave it
 * @param host   the booking host's origin
 * @param link   `show/link`
 * @param page   the origin of the page the form is on
 */
export function checkAddress(url: string, host: string, link: string, page: string): string | null {
	try {
		const address = new URL(url);
		if (address.origin !== new URL(host).origin) return null;
		address.search = '';
		address.hash = '';
		address.searchParams.set('link', link);
		address.searchParams.set('origin', page);
		address.searchParams.set('contract', String(BOOKING_CONTRACT));
		return address.href;
	} catch {
		return null;
	}
}

export interface CheckWatchOptions {
	/** The booking host's origin. */
	origin: string;
	/** The window of the frame the form made, once it is in the page. */
	frame: () => unknown;
	/** The check needs the visitor. */
	onInteractive: () => void;
	/** How long to wait for `ready`, in ms. */
	wait?: number;
	/** Where messages arrive. The page's window unless a test gives another. */
	target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

export interface CheckWatch {
	/** The token, or null when the check did not start in time or failed. */
	token: Promise<string | null>;
	/** Gives up: `token` resolves with null. */
	stop: () => void;
}

/** Listens for the check page's messages until it gives a token or fails. */
export function watchCheck(options: CheckWatchOptions): CheckWatch {
	const target = options.target ?? window;
	let settle: (token: string | null) => void = () => {};
	const token = new Promise<string | null>((resolve) => {
		const finish = (value: string | null) => {
			clearTimeout(timer);
			target.removeEventListener('message', hear);
			resolve(value);
		};
		const hear = (event: MessageEvent) => {
			const frame = options.frame();
			const data = event.data as { source?: unknown; contract?: unknown; type?: unknown } | null;
			if (
				event.origin !== options.origin ||
				!frame ||
				event.source !== frame ||
				!data ||
				data.source !== 'showfm-check' ||
				data.contract !== BOOKING_CONTRACT
			) {
				return;
			}
			if (data.type === 'ready') clearTimeout(timer);
			else if (data.type === 'interactive') options.onInteractive();
			else if (data.type === 'error') finish(null);
			else if (data.type === 'token') {
				const value = (data as { token?: unknown }).token;
				finish(typeof value === 'string' && value ? value : null);
			}
		};
		const timer = setTimeout(() => finish(null), options.wait ?? CHECK_READY_MS);
		target.addEventListener('message', hear as EventListener);
		settle = finish;
	});
	return { token, stop: () => settle(null) };
}
