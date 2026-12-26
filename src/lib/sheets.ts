/**
 * Where an element's CSS goes.
 *
 * In a browser with constructed style sheets, one sheet is made for each
 * piece of CSS and every shadow root that needs it adopts it. A page's
 * Content Security Policy does not refuse those, so the elements are styled
 * under a policy that allows no inline styles. In a browser without them the
 * CSS is a <style> element, as it always was, with the page's nonce when
 * there is one: the nonce of v1.js's own script tag, else the one on
 * `<meta property="csp-nonce" nonce="...">`.
 *
 * Adopted sheets come after a root's <style> elements in the cascade. So all
 * of a root's CSS goes the same way, and the sheets keep the order the
 * <style> elements have in the tree: a sheet stands before every sheet of a
 * higher `order`, and after those of its own that came first. (The video's
 * stage and the reader's frame are in the player's tree before the player's
 * own styles, so theirs are lower.)
 *
 * CSS that is not in a shadow root (a component an app mounts in its page)
 * stays a <style> element: adopted by the document, it would come after
 * every stylesheet of the page.
 */

type Ordered = CSSStyleSheet & { o?: number };

const page = typeof document === 'undefined' ? null : document;
// Read while the classic script is current: later there is none.
const script = page?.currentScript as HTMLScriptElement | null | undefined;
const constructed = !!page && 'adoptedStyleSheets' in page;
const sheets = new Map<string, Ordered>();

/** The nonce a <style> element is given, or ''. */
export const styleNonce = (): string =>
	script?.nonce || document.querySelector<HTMLElement>('meta[property=csp-nonce]')?.nonce || '';

/**
 * Adds `css` to the tree `parent` is in and returns what takes it away
 * again. As a <style> element it is `parent`'s last child, or its first with
 * `first`, and has `id` when one is given.
 */
export function addStyles(
	parent: Element | ShadowRoot | DocumentFragment,
	css: string,
	order = 0,
	first = false,
	id?: string
): () => void {
	const root = parent.getRootNode() as ShadowRoot;
	if (constructed && root.host) {
		let sheet = sheets.get(css);
		if (!sheet) {
			sheets.set(css, (sheet = new CSSStyleSheet()));
			sheet.replaceSync(css);
			sheet.o = order;
		}
		const adopted: Ordered[] = root.adoptedStyleSheets;
		if (!adopted.includes(sheet)) {
			// After every sheet that is not of a higher order (the list is kept in order).
			const at = adopted.filter((other) => !(other.o! > order)).length;
			root.adoptedStyleSheets = [...adopted.slice(0, at), sheet, ...adopted.slice(at)];
		}
		return () => {
			root.adoptedStyleSheets = root.adoptedStyleSheets.filter((other) => other !== sheet);
		};
	}
	const style = document.createElement('style');
	const nonce = styleNonce();
	if (nonce) style.nonce = nonce;
	if (id) style.id = id;
	style.textContent = css;
	if (first) parent.prepend(style);
	else parent.append(style);
	return () => style.remove();
}
