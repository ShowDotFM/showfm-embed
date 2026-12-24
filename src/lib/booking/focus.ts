const onNothing = () => {
	const held = document.activeElement;
	return !held || held === document.body || held === document.documentElement;
};

/**
 * Makes a move of the keyboard focus that follows an answer, if the form may.
 *
 * An answer comes some time after the visitor's press. The move is made only
 * when the focus is on nothing or, unless `inside` is false, somewhere in the
 * form: a visitor who has gone on to something else on the page is left there.
 *
 * When the form's document does not have the focus at all (the visitor is in
 * another tab, or in the page above the frame the form is in), nothing moves
 * then. The move is made once, when the window next has the focus, and only
 * if the focus is then on nothing.
 *
 * Returns what gives up a move that is still waiting.
 */
export function moveLate(from: Element, move: () => void, inside = true): (() => void) | void {
	if (!document.hasFocus()) {
		const back = () => {
			if (onNothing()) move();
		};
		addEventListener('focus', back, { once: true });
		return () => removeEventListener('focus', back);
	}
	const form = from.closest('.bk') ?? from;
	if (
		onNothing() ||
		(inside && form.contains((from.getRootNode() as Document | ShadowRoot).activeElement))
	)
		move();
}
