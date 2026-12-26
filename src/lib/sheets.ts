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
 * In an app's own build of the Svelte source a component stands in the app's
 * tree: the page, or a shadow root the app made. CSS that goes in that tree
 * is a <style> element first, because adopted there it would come after
 * every stylesheet of the page or of that root. Only when the page's policy
 * refused the element does the root it is in adopt the CSS, until the last
 * component that needs it has gone. A shadow root a component makes for
 * itself adopts its CSS at once, as an element's does.
 */

declare const __SHOWFM_ELEMENTS__: boolean | undefined;

type Ordered = CSSStyleSheet & { o?: number };

// The build of the elements defines the name (vite.cdn.config.ts): there a
// component is always in an element's own shadow root. An app's build of
// the Svelte source does not.
const elements = typeof __SHOWFM_ELEMENTS__ !== 'undefined';

const page = typeof document === 'undefined' ? null : document;
// Read while the classic script is current: later there is none.
const script = page?.currentScript as HTMLScriptElement | null | undefined;
const constructed = !!page && 'adoptedStyleSheets' in page;
const sheets = new Map<string, Ordered>();
// For each root that adopted CSS after a refusal: how many components need each sheet.
const needed = new WeakMap<Node, Map<Ordered, number>>();

/** The one sheet for `css`, made on first use. */
function sheetFor(css: string, order: number): Ordered {
	let sheet = sheets.get(css);
	if (!sheet) {
		sheets.set(css, (sheet = new CSSStyleSheet()));
		sheet.replaceSync(css);
		sheet.o = order;
	}
	return sheet;
}

/** Has `root` adopt `sheet`, after every sheet that is not of a higher order (the list is kept in order). */
function adopt(root: ShadowRoot, sheet: Ordered, order: number): void {
	const adopted: Ordered[] = root.adoptedStyleSheets;
	if (adopted.includes(sheet)) return;
	const at = adopted.filter((other) => !(other.o! > order)).length;
	root.adoptedStyleSheets = [...adopted.slice(0, at), sheet, ...adopted.slice(at)];
}

/** Takes `sheet` out of the sheets `root` adopts. */
function drop(root: ShadowRoot, sheet: Ordered): void {
	root.adoptedStyleSheets = root.adoptedStyleSheets.filter((other) => other !== sheet);
}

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
	// A root of the package's own: an element's, or one a component made.
	if (constructed && root.host && (elements || parent === root)) {
		const sheet = sheetFor(css, order);
		adopt(root, sheet, order);
		return () => drop(root, sheet);
	}
	const style = document.createElement('style');
	const nonce = styleNonce();
	if (nonce) style.nonce = nonce;
	if (id) style.id = id;
	style.textContent = css;
	if (first) parent.prepend(style);
	else parent.append(style);
	// A <style> element has its sheet as soon as it is in a document, unless
	// the page's policy refused it.
	if (elements || !constructed || style.sheet || !style.isConnected) return () => style.remove();
	const sheet = sheetFor(css, order);
	const users = needed.get(root) ?? new Map<Ordered, number>();
	needed.set(root, users);
	users.set(sheet, (users.get(sheet) ?? 0) + 1);
	adopt(root, sheet, order);
	let there = true;
	return () => {
		style.remove();
		if (!there) return;
		there = false;
		const left = users.get(sheet)! - 1;
		users.set(sheet, left);
		if (!left) drop(root, sheet);
	};
}
