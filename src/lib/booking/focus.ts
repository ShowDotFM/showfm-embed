/**
 * Whether the form may take the keyboard focus now.
 *
 * A move that follows an answer comes some time after the visitor's press.
 * It is made only when the focus is on nothing or, unless `inside` is false,
 * somewhere in the form: a visitor who has gone on to something else on the
 * page is left there.
 */
export function mayTakeFocus(from: Element, inside = true): boolean {
	const held = document.activeElement;
	if (!held || held === document.body || held === document.documentElement) return true;
	const form = from.closest('.bk') ?? from;
	return inside && form.contains((from.getRootNode() as Document | ShadowRoot).activeElement);
}
