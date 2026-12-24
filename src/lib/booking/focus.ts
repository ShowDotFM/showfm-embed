const onNothing = () => {
	const held = document.activeElement;
	return !held || held === document.body || held === document.documentElement;
};

/** A move of the keyboard focus. A move that waited is asked not to scroll the page. */
export type Move = (options?: FocusOptions) => void;

/**
 * Makes a move of the keyboard focus that follows an answer, if the form may.
 *
 * An answer comes some time after the visitor's press. The move is made only
 * when the focus is on nothing or, unless `inside` is false, somewhere in the
 * form: a visitor who has gone on to something else on the page is left there.
 *
 * When the form's document does not have the focus at all (the visitor is in
 * another tab, or in the page above the frame the form is in), nothing moves
 * then. The move waits for the window to have the focus again. That comes
 * with the visitor's own press or key, and can come before what they pressed
 * has the focus, so the form looks one turn of the event loop later: the move
 * is made only if the focus is then on nothing, and without scrolling the
 * page, which may be between a press and its release.
 *
 * Returns what gives up a move that is still waiting.
 */
export function moveLate(from: Element, move: Move, inside = true): (() => void) | void {
	if (!document.hasFocus()) {
		let waiting = true;
		const back = () => {
			const { port1, port2 } = new MessageChannel();
			port1.onmessage = () => {
				port1.close();
				if (!waiting) return;
				// Gone again within the turn: the next return is the one.
				if (!document.hasFocus()) return addEventListener('focus', back, { once: true });
				if (onNothing()) move({ preventScroll: true });
			};
			port2.postMessage(0);
		};
		addEventListener('focus', back, { once: true });
		return () => {
			waiting = false;
			removeEventListener('focus', back);
		};
	}
	const form = from.closest('.bk') ?? from;
	if (
		onNothing() ||
		(inside && form.contains((from.getRootNode() as Document | ShadowRoot).activeElement))
	)
		move();
}
