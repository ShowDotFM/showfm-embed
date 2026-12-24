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
 *
 * The check fails when the page has not said `ready` in 10 seconds, when 20
 * seconds pass after `ready` with no token, no failure and no need for the
 * visitor, and, for a link that only asks for the check, when the visitor
 * has had the frame for 30 seconds.
 */
import { BOOKING_CONTRACT } from './types.js';

/** How long the check page has to say it has started, in ms. */
export const CHECK_READY_MS = 10_000;
/** How long a check that has started has to answer or to ask for the visitor, in ms. */
export const CHECK_ANSWER_MS = 20_000;
/** How long a check that is only asked for waits for the visitor once it is shown, in ms. */
export const CHECK_SHOWN_MS = 30_000;

/**
 * The address of the check page for one link, or null when `url` is not a
 * web page of the booking host's. Nothing of `url` but its path is kept.
 *
 * @param url    the check page, as the booking host gave it
 * @param host   the booking host's origin
 * @param link   `show/link`
 * @param page   the origin of the page the form is on
 */
export function checkAddress(url: string, host: string, link: string, page: string): string | null {
	try {
		const address = new URL(url);
		if (!/^https?:$/.test(address.protocol) || address.origin !== new URL(host).origin) return null;
		address.username = address.password = '';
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
	/** How long to wait for the visitor once the frame is shown, in ms. Without it, as long as it takes. */
	shown?: number;
	/** Where messages arrive. The page's window unless a test gives another. */
	target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

export interface CheckWatch {
	/** The token, or null when the check ran out of time or failed. */
	token: Promise<string | null>;
	/** Gives up: `token` resolves with null. */
	stop: () => void;
}

/** Listens for the check page's messages until it gives a token or fails. */
export function watchCheck(options: CheckWatchOptions): CheckWatch {
	const target = options.target ?? window;
	let settle: (token: string | null) => void = () => {};
	// How far the check has come: 0 asked, 1 started, 2 shown to the visitor.
	let stage = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const token = new Promise<string | null>((resolve) => {
		/** Starts the time the next step has: none without `ms`. */
		const allow = (ms?: number) => {
			clearTimeout(timer);
			timer = ms === undefined ? ms : setTimeout(() => finish(null), ms);
		};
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
			if (data.type === 'ready') {
				if (!stage) allow(CHECK_ANSWER_MS);
				stage ||= 1;
			} else if (data.type === 'interactive') {
				if (stage < 2) allow(options.shown);
				stage = 2;
				options.onInteractive();
			} else if (data.type === 'error') finish(null);
			else if (data.type === 'token') {
				const value = (data as { token?: unknown }).token;
				finish(typeof value === 'string' && value ? value : null);
			}
		};
		allow(options.wait ?? CHECK_READY_MS);
		target.addEventListener('message', hear as EventListener);
		settle = finish;
	});
	return { token, stop: () => settle(null) };
}
