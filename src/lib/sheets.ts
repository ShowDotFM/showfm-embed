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
 * own styles, so theirs are lower.) Sheets a page has its own way with on the
 * same root keep their places.
 *
 * A constructed sheet serves the document it was made in and no other, and
 * a shadow root that moves to another document loses the sheets it adopted.
 * So a sheet is made in the document of the root that asks, and an element
 * that has moved is given its CSS again there (`restyle`).
 *
 * In an app's own build of the Svelte source a component stands in the app's
 * tree: the page, or a shadow root the app made. CSS that goes in that tree
 * is a <style> element first, because adopted there it would come after
 * every stylesheet of the page or of that root. Only when the page's policy
 * refused the element does the root it is in adopt the CSS, until the last
 * component that needs it has gone. A tree that is built outside a document
 * is looked at once it is in one. A shadow root a component makes for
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
type Root = Document | ShadowRoot;
// The sheets of each document, by their CSS.
const sheets = new WeakMap<Document, Map<string, Ordered>>();
// The CSS each root of the package's own was given, with its order.
const given = new WeakMap<Node, Map<string, number>>();
// For each root that adopted CSS after a refusal: how many components need each piece.
const needed = new WeakMap<Node, Map<string, number>>();

/** The sheet for `css` in the document `root` is in, made on first use unless `only` one that is there is asked for. */
function sheetFor(root: Root, css: string, order: number, only?: boolean): Ordered | undefined {
	const owner = root.ownerDocument ?? (root as Document);
	let made = sheets.get(owner);
	if (!made) sheets.set(owner, (made = new Map()));
	let sheet = made.get(css);
	// A document with no window draws nothing.
	if (!sheet && !only && owner.defaultView) {
		made.set(css, (sheet = new owner.defaultView.CSSStyleSheet()));
		sheet.replaceSync(css);
		sheet.o = order;
	}
	return sheet;
}

/**
 * Has `root` adopt `css`: after the last of the package's sheets there that
 * is not of a higher order, else before the first of them, else last. A
 * sheet of the page's own keeps its place.
 */
function adopt(root: Root, css: string, order: number): void {
	const sheet = sheetFor(root, css, order);
	const adopted: Ordered[] = root.adoptedStyleSheets;
	if (!sheet || adopted.includes(sheet)) return;
	let at = adopted.length;
	for (let i = at; i--;) {
		const other = adopted[i].o;
		if (other! <= order) {
			at = i + 1;
			break;
		}
		if (other !== undefined) at = i;
	}
	root.adoptedStyleSheets = [...adopted.slice(0, at), sheet, ...adopted.slice(at)];
}

/** Takes `css` out of the sheets `root` adopts. */
function drop(root: Root, css: string): void {
	const sheet = sheetFor(root, css, 0, true);
	root.adoptedStyleSheets = root.adoptedStyleSheets.filter((other) => other !== sheet);
}

/** Gives `root` its CSS again, and each shadow root inside it its own: an element calls it when it has moved to another document. */
export function restyle(root: ShadowRoot | null): void {
	given.get(root!)?.forEach((order, css) => adopt(root!, css, order));
	root?.querySelectorAll('*').forEach((node) => restyle(node.shadowRoot));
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
		const own = given.get(root) ?? new Map<string, number>();
		given.set(root, own);
		own.set(css, order);
		adopt(root, css, order);
		return () => {
			own.delete(css);
			drop(root, css);
		};
	}
	const style = document.createElement('style');
	const nonce = styleNonce();
	if (nonce) style.nonce = nonce;
	if (id) style.id = id;
	style.textContent = css;
	if (first) parent.prepend(style);
	else parent.append(style);
	if (elements || !constructed) return () => style.remove();
	// A <style> element has its sheet as soon as it is in a document, unless
	// the page's policy refused it. One that is in none yet is looked at
	// again at each frame until it is, or has gone.
	let frame = 0;
	let undo: (() => void) | undefined;
	const look = () => {
		if (!style.isConnected) {
			frame = requestAnimationFrame(look);
			return;
		}
		if (style.sheet) return;
		const where = style.getRootNode() as Root;
		const users = needed.get(where) ?? new Map<string, number>();
		needed.set(where, users);
		users.set(css, (users.get(css) ?? 0) + 1);
		adopt(where, css, order);
		undo = () => {
			const left = users.get(css)! - 1;
			users.set(css, left);
			if (!left) drop(where, css);
		};
	};
	look();
	return () => {
		cancelAnimationFrame(frame);
		style.remove();
		undo?.();
		undo = undefined;
	};
}
