/**
 * Where an element's CSS goes (sheets.ts): a constructed sheet in a browser
 * that has them, else a <style> element with the page's nonce.
 *
 * jsdom has no constructed sheets, so the first part runs as an older
 * browser does. The second gives jsdom a small stand-in for them, to hold
 * the order of the adopted sheets and that one sheet serves every root, as
 * the elements' build does it (the name that build defines is set here).
 * The third is an app's own build of the Svelte source, where the name is
 * not defined: CSS in the app's tree is a <style> element, and the root
 * adopts it only when the page's policy refused the element.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

type Sheets = typeof import('../sheets');

const root = () => {
	const host = document.createElement('div');
	document.body.append(host);
	return host.attachShadow({ mode: 'open' });
};

/** The window's own CSSStyleSheet, put back after each test. */
const real = (document.defaultView as unknown as { CSSStyleSheet: unknown }).CSSStyleSheet;

afterEach(() => {
	vi.unstubAllGlobals();
	(document.defaultView as unknown as { CSSStyleSheet: unknown }).CSSStyleSheet = real;
	vi.resetModules();
	document.head.innerHTML = '';
	document.body.innerHTML = '';
	delete (Document.prototype as unknown as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
	delete (document as unknown as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
});

/** A stand-in: what sheets.ts uses of a constructed sheet, and no more. */
class FakeSheet {
	css = '';
	replaceSync(css: string) {
		this.css = css;
	}
}
const made: FakeSheet[] = [];
/** Gives jsdom constructed sheets, then loads the module: as the elements' build, or as an app's. */
const withSheets = async (elements: boolean): Promise<Sheets> => {
	made.length = 0;
	const Sheet = class extends FakeSheet {
		constructor() {
			super();
			made.push(this);
		}
	};
	vi.stubGlobal('CSSStyleSheet', Sheet);
	// A sheet is made by the window of the root's own document.
	(document.defaultView as unknown as { CSSStyleSheet: unknown }).CSSStyleSheet = Sheet;
	if (elements) vi.stubGlobal('__SHOWFM_ELEMENTS__', true);
	Object.defineProperty(Document.prototype, 'adoptedStyleSheets', {
		configurable: true,
		writable: true,
		value: []
	});
	vi.resetModules();
	return import('../sheets');
};
const adopting = () => {
	const shadow = root() as ShadowRoot & { adoptedStyleSheets: FakeSheet[] };
	shadow.adoptedStyleSheets = [];
	return shadow;
};
const css = (shadow: { adoptedStyleSheets: unknown[] }) =>
	(shadow.adoptedStyleSheets as FakeSheet[]).map((sheet) => sheet.css);

describe('in a browser without constructed sheets', () => {
	const load = async (): Promise<Sheets> => {
		vi.resetModules();
		return import('../sheets');
	};

	it('adds a <style> element as the last child, and takes it away again', async () => {
		const { addStyles } = await load();
		const shadow = root();
		shadow.append(document.createElement('p'));
		const remove = addStyles(shadow, 'p{color:red}');
		const style = shadow.lastElementChild as HTMLStyleElement;
		expect(style.localName).toBe('style');
		expect(style.textContent).toBe('p{color:red}');
		expect(style.hasAttribute('nonce')).toBe(false);
		expect(style.hasAttribute('id')).toBe(false);
		remove();
		expect(shadow.querySelector('style')).toBeNull();
	});

	it('adds it as the first child when asked, with the id it is given', async () => {
		const { addStyles } = await load();
		const shadow = root();
		const stage = document.createElement('div');
		stage.append(document.createElement('video'));
		shadow.append(stage);
		addStyles(stage, 'video{width:100%}', -2, true, 'svelte-abc');
		expect(stage.firstElementChild?.localName).toBe('style');
		expect(stage.firstElementChild?.id).toBe('svelte-abc');
		expect(stage.children).toHaveLength(2);
	});

	it('gives the element the nonce of <meta property="csp-nonce">', async () => {
		const { addStyles, styleNonce } = await load();
		expect(styleNonce()).toBe('');
		const meta = document.createElement('meta');
		meta.setAttribute('property', 'csp-nonce');
		meta.nonce = 'fromMeta';
		document.head.append(meta);
		expect(styleNonce()).toBe('fromMeta');
		const shadow = root();
		addStyles(shadow, 'p{color:red}');
		expect(shadow.querySelector('style')!.nonce).toBe('fromMeta');
	});

	it('prefers the nonce of the script that was running when the module loaded', async () => {
		const script = document.createElement('script');
		script.nonce = 'fromScript';
		const current = vi.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
		const { addStyles, styleNonce } = await load();
		current.mockRestore();
		const meta = document.createElement('meta');
		meta.setAttribute('property', 'csp-nonce');
		meta.nonce = 'fromMeta';
		document.head.append(meta);
		expect(styleNonce()).toBe('fromScript');
		const shadow = root();
		addStyles(shadow, 'p{color:red}');
		expect(shadow.querySelector('style')!.nonce).toBe('fromScript');
	});
});

describe('in the elements’ build, in a browser with constructed sheets', () => {
	const load = () => withSheets(true);

	it('adopts a sheet and adds no <style> element', async () => {
		const { addStyles } = await load();
		const shadow = adopting();
		const remove = addStyles(shadow, 'p{color:red}');
		expect(css(shadow)).toEqual(['p{color:red}']);
		expect(shadow.querySelector('style')).toBeNull();
		remove();
		expect(css(shadow)).toEqual([]);
	});

	it('makes one sheet for the same CSS, whichever root asks, and adopts it once in each', async () => {
		const { addStyles } = await load();
		const one = adopting();
		const other = adopting();
		addStyles(one, 'p{color:red}');
		addStyles(one, 'p{color:red}');
		addStyles(other, 'p{color:red}');
		expect(made).toHaveLength(1);
		expect(one.adoptedStyleSheets).toHaveLength(1);
		expect(other.adoptedStyleSheets[0]).toBe(one.adoptedStyleSheets[0]);
	});

	it('keeps the sheets in the order their <style> elements have in the tree', async () => {
		const { addStyles } = await load();
		const shadow = adopting();
		const stage = document.createElement('div');
		shadow.append(stage);
		addStyles(shadow, 'host');
		addStyles(shadow, 'component');
		// The reader's frame, then the video's stage: both stand before the
		// root's own styles, the stage first, whichever comes first.
		addStyles(stage, 'reader', -1);
		addStyles(stage, 'stage', -2, true);
		addStyles(shadow, 'later');
		expect(css(shadow)).toEqual(['stage', 'reader', 'host', 'component', 'later']);
	});

	it('takes away its own sheet only', async () => {
		const { addStyles } = await load();
		const shadow = adopting();
		addStyles(shadow, 'a');
		const remove = addStyles(shadow, 'b');
		addStyles(shadow, 'c');
		remove();
		expect(css(shadow)).toEqual(['a', 'c']);
	});

	it('keeps its sheets in their order among sheets of the page’s own on the same root, which keep their places', async () => {
		const { addStyles } = await load();
		const page = (name: string) =>
			Object.assign(new FakeSheet(), { css: name }) as CSSStyleSheet & FakeSheet;
		// The page's sheet came first.
		const before = adopting();
		before.adoptedStyleSheets = [page('PAGE')];
		addStyles(before, 'host');
		addStyles(before, 'reader', -1);
		addStyles(before, 'component');
		expect(css(before)).toEqual(['PAGE', 'reader', 'host', 'component']);
		// The page put its own in after the first and after the second: the
		// package's stay together, in their order, and the page's keep theirs.
		const between = adopting();
		addStyles(between, 'host');
		between.adoptedStyleSheets = [...between.adoptedStyleSheets, page('PAGE 1')];
		addStyles(between, 'component');
		between.adoptedStyleSheets = [...between.adoptedStyleSheets, page('PAGE 2')];
		addStyles(between, 'stage', -2, true);
		addStyles(between, 'reader', -1);
		addStyles(between, 'later');
		expect(css(between)).toEqual([
			'stage',
			'reader',
			'host',
			'component',
			'later',
			'PAGE 1',
			'PAGE 2'
		]);
		// The page's sheet is the only one there: the package's goes last.
		const only = adopting();
		only.adoptedStyleSheets = [page('PAGE')];
		addStyles(only, 'stage', -2, true);
		expect(css(only)).toEqual(['PAGE', 'stage']);
	});

	/** A frame's document, whose window makes its own sheets (kept in `theirs`). */
	const otherDocument = () => {
		const frame = document.createElement('iframe');
		document.body.append(frame);
		const theirs: FakeSheet[] = [];
		(frame.contentWindow as unknown as { CSSStyleSheet: unknown }).CSSStyleSheet = class extends (
			FakeSheet
		) {
			constructor() {
				super();
				theirs.push(this);
			}
		};
		return { other: frame.contentDocument!, theirs };
	};
	/** Moves `shadow`'s host into `to`, where a browser empties the sheets the root adopted. */
	const move = (shadow: ShadowRoot & { adoptedStyleSheets: FakeSheet[] }, to: Document) => {
		to.body.append(shadow.host);
		shadow.adoptedStyleSheets = [];
	};

	it('gives an element that moved to another document its CSS again, in sheets of that document and in the same order', async () => {
		const { addStyles, restyle } = await load();
		const { other, theirs } = otherDocument();
		const shadow = adopting();
		const stays = adopting();
		addStyles(shadow, 'host');
		addStyles(shadow, 'component');
		addStyles(shadow, 'stage', -2, true);
		const unframe = addStyles(shadow, 'reader', -1);
		addStyles(stays, 'host');
		expect(made).toHaveLength(4);
		move(shadow, other);
		expect(shadow.ownerDocument).toBe(other);
		restyle(shadow);
		expect(css(shadow)).toEqual(['stage', 'reader', 'host', 'component']);
		// Each is a sheet the other document's window made, not one of the first's.
		expect(theirs).toHaveLength(4);
		expect(
			(shadow.adoptedStyleSheets as FakeSheet[]).every((sheet) => theirs.includes(sheet))
		).toBe(true);
		expect(made).toHaveLength(4);
		// The one that stayed keeps its own.
		expect(css(stays)).toEqual(['host']);
		expect(made).toContain(stays.adoptedStyleSheets[0]);
		// CSS that is added there after the move, and taken away, is that document's too.
		addStyles(shadow, 'later');
		expect(css(shadow)).toEqual(['stage', 'reader', 'host', 'component', 'later']);
		expect(theirs).toHaveLength(5);
		unframe();
		expect(css(shadow)).toEqual(['stage', 'host', 'component', 'later']);
		// Moved back, it has the first document's sheets again, and no new one is made.
		move(shadow, document);
		restyle(shadow);
		expect(css(shadow)).toEqual(['stage', 'host', 'component', 'later']);
		expect(shadow.adoptedStyleSheets[1]).toBe(stays.adoptedStyleSheets[0]);
		expect(made).toHaveLength(5);
	});

	it('gives nothing again to a root it never styled', async () => {
		const { restyle } = await load();
		const shadow = adopting();
		expect(() => restyle(shadow)).not.toThrow();
		expect(() => restyle(null)).not.toThrow();
		expect(css(shadow)).toEqual([]);
	});

	it('keeps a <style> element for CSS that is not in a shadow root', async () => {
		const { addStyles } = await load();
		addStyles(document.head, 'p{color:red}', 0, false, 'svelte-abc');
		expect(document.head.querySelector('style#svelte-abc')?.textContent).toBe('p{color:red}');
		expect(document.adoptedStyleSheets).toEqual([]);
		expect(made).toHaveLength(0);
	});
});

describe('in an app’s build of the Svelte source, in a browser with constructed sheets', () => {
	const load = () => withSheets(false);
	/** What a browser answers for a <style> element the page's policy refused: it has no sheet. */
	const refusing = () => vi.spyOn(HTMLStyleElement.prototype, 'sheet', 'get').mockReturnValue(null);
	/** An element of the app's tree, in the page or in `parent`. */
	const inTree = (parent: ParentNode = document.body) => {
		const element = document.createElement('div');
		parent.append(element);
		return element;
	};

	afterEach(() => vi.restoreAllMocks());

	it('adopts at once the CSS of a shadow root a component made for itself', async () => {
		const { addStyles } = await load();
		const shadow = adopting();
		const remove = addStyles(shadow, 'p{color:red}');
		expect(css(shadow)).toEqual(['p{color:red}']);
		expect(shadow.querySelector('style')).toBeNull();
		remove();
		expect(css(shadow)).toEqual([]);
	});

	it('puts CSS for the app’s tree in a <style> element, with the nonce, and adopts nothing when the element has its sheet', async () => {
		const { addStyles } = await load();
		const meta = document.createElement('meta');
		meta.setAttribute('property', 'csp-nonce');
		meta.nonce = 'fromMeta';
		document.head.append(meta);
		const stage = inTree();
		stage.append(document.createElement('video'));
		const remove = addStyles(stage, 'video{width:100%}', -2, true);
		const style = stage.firstElementChild as HTMLStyleElement;
		expect(style.localName).toBe('style');
		expect(style.nonce).toBe('fromMeta');
		expect(style.sheet).not.toBeNull();
		expect(css(document)).toEqual([]);
		expect(made).toHaveLength(0);
		remove();
		expect(stage.querySelector('style')).toBeNull();
		// In a shadow root the app made: the same, and that root adopts nothing.
		// (jsdom gives a <style> element in a shadow root no sheet; a browser does.)
		vi.spyOn(HTMLStyleElement.prototype, 'sheet', 'get').mockReturnValue({} as CSSStyleSheet);
		const shadow = adopting();
		addStyles(inTree(shadow), 'video{width:100%}', -2, true);
		expect(shadow.querySelectorAll('style')).toHaveLength(1);
		expect(css(shadow)).toEqual([]);
		expect(made).toHaveLength(0);
	});

	it('has the document adopt the CSS of a <style> element the page’s policy refused, after the page’s own sheets', async () => {
		const { addStyles } = await load();
		const own = new FakeSheet();
		own.css = 'the page’s own';
		(document as unknown as { adoptedStyleSheets: FakeSheet[] }).adoptedStyleSheets = [own];
		refusing();
		const stage = inTree();
		const remove = addStyles(stage, 'stage', -2, true);
		// The element stays where it was put: refused, it does nothing.
		expect(stage.querySelectorAll('style')).toHaveLength(1);
		expect(css(document)).toEqual(['the page’s own', 'stage']);
		remove();
		expect(stage.querySelector('style')).toBeNull();
		expect(css(document)).toEqual(['the page’s own']);
	});

	it('keeps the adopted CSS until the last component that needs it has gone', async () => {
		const { addStyles } = await load();
		refusing();
		const first = addStyles(inTree(), 'stage', -2, true);
		const second = addStyles(inTree(), 'stage', -2, true);
		expect(made).toHaveLength(1);
		expect(css(document)).toEqual(['stage']);
		first();
		expect(css(document)).toEqual(['stage']);
		// Taking the same one away twice takes nothing from the other.
		first();
		expect(css(document)).toEqual(['stage']);
		second();
		expect(css(document)).toEqual([]);
		// And it comes back for the next component.
		const third = addStyles(inTree(), 'stage', -2, true);
		expect(css(document)).toEqual(['stage']);
		third();
		expect(css(document)).toEqual([]);
	});

	it('keeps the stage’s CSS before the reader frame’s, whichever was refused first', async () => {
		const { addStyles } = await load();
		refusing();
		addStyles(inTree(), 'reader', -1);
		addStyles(inTree(), 'stage', -2, true);
		expect(css(document)).toEqual(['stage', 'reader']);
	});

	it('has a shadow root the app made adopt it, not the document', async () => {
		const { addStyles } = await load();
		refusing();
		const shadow = adopting();
		const remove = addStyles(inTree(shadow), 'stage', -2, true);
		expect(css(shadow)).toEqual(['stage']);
		expect(css(document)).toEqual([]);
		remove();
		expect(css(shadow)).toEqual([]);
	});

	/** Frames that run when the test says so. */
	const frames = () => {
		let waiting: (() => void)[] = [];
		vi.stubGlobal('requestAnimationFrame', (run: () => void) => waiting.push(run));
		vi.stubGlobal('cancelAnimationFrame', (id: number) => delete waiting[id - 1]);
		return Object.assign(
			() => {
				const now = waiting;
				waiting = [];
				now.forEach((run) => run());
			},
			{ waiting: () => waiting.filter(Boolean).length }
		);
	};

	it('adopts nothing for an element that is not in a document yet, and looks again when it is in one', async () => {
		const { addStyles } = await load();
		const frame = frames();
		refusing();
		const loose = document.createElement('div');
		const remove = addStyles(loose, 'stage', -2, true);
		expect(loose.querySelectorAll('style')).toHaveLength(1);
		expect(css(document)).toEqual([]);
		expect(made).toHaveLength(0);
		// Still outside: nothing yet.
		frame();
		expect(css(document)).toEqual([]);
		// Put into a page that refuses the element: the document adopts its CSS.
		document.body.append(loose);
		frame();
		expect(css(document)).toEqual(['stage']);
		remove();
		expect(css(document)).toEqual([]);
	});

	it('adopts nothing for a tree that comes into a page that accepts its <style> element, or that has gone before it came', async () => {
		const { addStyles } = await load();
		const frame = frames();
		const accepted = document.createElement('div');
		addStyles(accepted, 'stage', -2, true);
		document.body.append(accepted);
		frame();
		expect(css(document)).toEqual([]);
		refusing();
		const gone = document.createElement('div');
		const remove = addStyles(gone, 'reader', -1);
		expect(frame.waiting()).toBe(1);
		remove();
		// Nothing is left to look at it again.
		expect(frame.waiting()).toBe(0);
		document.body.append(gone);
		frame();
		expect(css(document)).toEqual([]);
		expect(made).toHaveLength(0);
	});

	it('has another document adopt a sheet of its own when a component is drawn there and refused', async () => {
		const { addStyles } = await load();
		refusing();
		const frame = document.createElement('iframe');
		document.body.append(frame);
		const other = frame.contentDocument as Document & { adoptedStyleSheets: FakeSheet[] };
		const theirs: FakeSheet[] = [];
		(frame.contentWindow as unknown as { CSSStyleSheet: unknown }).CSSStyleSheet = class extends (
			FakeSheet
		) {
			constructor() {
				super();
				theirs.push(this);
			}
		};
		other.adoptedStyleSheets = [];
		const stage = other.createElement('div');
		other.body.append(stage);
		const remove = addStyles(stage, 'stage', -2, true);
		expect(css(other)).toEqual(['stage']);
		expect(theirs).toHaveLength(1);
		expect(made).toHaveLength(0);
		expect(css(document)).toEqual([]);
		remove();
		expect(css(other)).toEqual([]);
	});
});

describe('in an app’s build of the Svelte source, in a browser without constructed sheets', () => {
	it('leaves a refused <style> element as it is: there is nothing to adopt', async () => {
		vi.resetModules();
		const { addStyles } = await import('../sheets');
		const refused = vi.spyOn(HTMLStyleElement.prototype, 'sheet', 'get').mockReturnValue(null);
		const stage = document.createElement('div');
		document.body.append(stage);
		const remove = addStyles(stage, 'stage', -2, true);
		expect(stage.querySelectorAll('style')).toHaveLength(1);
		expect('adoptedStyleSheets' in document).toBe(false);
		remove();
		expect(stage.querySelector('style')).toBeNull();
		refused.mockRestore();
	});
});
