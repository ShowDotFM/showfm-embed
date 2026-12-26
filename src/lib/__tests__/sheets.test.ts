/**
 * Where an element's CSS goes (sheets.ts): a constructed sheet in a browser
 * that has them, else a <style> element with the page's nonce.
 *
 * jsdom has no constructed sheets, so the first half runs as an older
 * browser does. The second half gives jsdom a small stand-in for them, to
 * hold the order of the adopted sheets and that one sheet serves every root.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

type Sheets = typeof import('../sheets');

const root = () => {
	const host = document.createElement('div');
	document.body.append(host);
	return host.attachShadow({ mode: 'open' });
};

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
	document.head.innerHTML = '';
	document.body.innerHTML = '';
	delete (Document.prototype as unknown as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
});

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

describe('in a browser with constructed sheets', () => {
	/** A stand-in: what sheets.ts uses of a constructed sheet, and no more. */
	class FakeSheet {
		css = '';
		replaceSync(css: string) {
			this.css = css;
		}
	}
	const made: FakeSheet[] = [];
	const load = async (): Promise<Sheets> => {
		made.length = 0;
		vi.stubGlobal(
			'CSSStyleSheet',
			class extends FakeSheet {
				constructor() {
					super();
					made.push(this);
				}
			}
		);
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

	it('keeps a <style> element for CSS that is not in a shadow root', async () => {
		const { addStyles } = await load();
		addStyles(document.head, 'p{color:red}', 0, false, 'svelte-abc');
		expect(document.head.querySelector('style#svelte-abc')?.textContent).toBe('p{color:red}');
		expect(document.adoptedStyleSheets).toEqual([]);
		expect(made).toHaveLength(0);
	});
});
