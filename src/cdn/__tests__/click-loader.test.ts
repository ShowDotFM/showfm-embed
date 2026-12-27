/**
 * The inline load="click" loader (design page 6): nothing is requested
 * before a press, the first press adds v1.js once, and showfm.load()
 * upgrades every facade. The last block runs the self-hosting build's
 * branch (click-loader-local.js), which has no CDN default.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ShowfmWindow = Window & {
	showfm?: { load?: () => void };
	showfmStrings?: unknown;
	showfmEmbedSrc?: unknown;
};

const EPISODE = '11111111-2222-4333-8444-555555555555';

async function runLoader(currentScript: HTMLScriptElement | null = null) {
	Object.defineProperty(document, 'currentScript', {
		configurable: true,
		get: () => currentScript
	});
	vi.resetModules();
	await import('../click-loader');
	Object.defineProperty(document, 'currentScript', { configurable: true, get: () => null });
	if (currentScript) currentScript.nonce = 'changed-after-evaluation';
}

const scripts = () => [...document.head.querySelectorAll('script[src]')] as HTMLScriptElement[];
const facadeButton = (element: Element) =>
	element.querySelector('[data-showfm-facade-ui] button') as HTMLButtonElement;

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
	fetchSpy = vi.fn();
	vi.stubGlobal('fetch', fetchSpy);
	// The build sets this (vite.loader.config.ts): false for click-loader.js.
	vi.stubGlobal('__SHOWFM_LOCAL__', false);
	document.body.innerHTML = `
		<showfm-player id="one" episode="${EPISODE}" load="click" accent="#0ea5e9" style="display:block;min-height:291px">
			<a href="https://show.fm/x/e/one">Episode One</a><audio controls preload="none"></audio>
		</showfm-player>
		<showfm-player id="two" episode="${EPISODE}" load="click" size="compact" theme="dark"></showfm-player>
		<showfm-episodes id="list" podcast="x" load="click"></showfm-episodes>
		<p>Hear it: <showfm-play id="button" episode="${EPISODE}" load="click" accent="#0ea5e9">
			<a href="https://show.fm/x/e/one">Episode One</a><audio controls preload="none"></audio>
		</showfm-play></p>
		<showfm-transcript id="transcript" episode="${EPISODE}" load="click" style="--showfm-height:377px">
			<div><p><strong>Maya:</strong> So the bakery had been closed.</p></div>
		</showfm-transcript>
		<showfm-player id="eager" episode="${EPISODE}"></showfm-player>`;
});

afterEach(() => {
	vi.unstubAllGlobals();
	document.head.innerHTML = '';
	document.body.innerHTML = '';
	document.documentElement.removeAttribute('lang');
	delete (window as ShowfmWindow).showfm;
	delete (window as ShowfmWindow).showfmStrings;
	delete (window as ShowfmWindow).showfmEmbedSrc;
});

describe('the facade’s own styles', () => {
	const sheet = () => document.head.querySelector('style')!.textContent!;

	it('give its button a ring of its own for the keyboard, in the card’s text colour', async () => {
		await runLoader();
		expect(sheet()).toContain(
			'[data-showfm-facade-ui] button:focus-visible{outline:2px solid;outline-offset:2px}'
		);
		// No colour is named: the ring takes the button's, which is the card's
		// text colour, and the icon alone takes the colour that reads on the fill.
		expect(sheet()).toMatch(/\[data-showfm-facade-ui\] button\{[^}]*color:inherit[^}]*\}/);
		expect(sheet()).toContain('[data-showfm-facade-ui] svg{color:var(--f)}');
		expect(sheet()).not.toMatch(/button\{[^}]*color:var\(--f\)/);
	});

	it('give a play button’s facade, which has no card, the page’s text colour for its ring', async () => {
		await runLoader();
		expect(sheet()).toMatch(/\[data-showfm-facade-ui\]\[data-p\]\{[^}]*color:inherit[^}]*\}/);
	});

	it('cut none of its words: they wrap', async () => {
		await runLoader();
		expect(sheet()).not.toContain('ellipsis');
		expect(sheet()).not.toContain('nowrap');
		expect(sheet()).toContain('[data-showfm-facade-ui] :is(b,small){overflow-wrap:anywhere}');
	});
});

describe('before the press', () => {
	it('draws a facade in every load="click" element and requests nothing', async () => {
		await runLoader();
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(scripts()).toHaveLength(0);
		for (const id of ['one', 'two', 'list', 'button', 'transcript']) {
			expect(document.getElementById(id)!.querySelector('[data-showfm-facade-ui]')).not.toBeNull();
		}
		expect(document.getElementById('eager')!.children).toHaveLength(0);
		expect(document.querySelectorAll('img, iframe, link')).toHaveLength(0);
	});

	it('labels the facade generically and knows only accent, type and height', async () => {
		await runLoader();
		const one = document.getElementById('one')!;
		const button = facadeButton(one);
		expect(button.getAttribute('aria-label')).toBe('Play podcast episode');
		expect(one.querySelector('small')!.textContent).toBe('Loads from show.fm when you press play');
		const box = one.querySelector('[data-showfm-facade-ui]') as HTMLElement;
		expect(box.style.getPropertyValue('--a')).toBe('#0ea5e9');
		expect(box.style.getPropertyValue('--h')).toBe('252px');
		const two = document.getElementById('two')!.querySelector('[data-showfm-facade-ui]')!;
		expect(two.hasAttribute('data-c')).toBe(true);
		expect(two.hasAttribute('data-d')).toBe(true);
		const list = document.getElementById('list')!;
		expect(facadeButton(list).getAttribute('aria-label')).toBe('Load episodes');
		// The fallback children are hidden while the facade shows, and a
		// list's or play button's stay hidden after v1.js defines it (a stub),
		// until its chunk mounts.
		expect(document.head.querySelector('style')!.textContent).toContain(
			'[data-showfm-facade]:is(showfm-episodes,showfm-play,showfm-transcript,:not(:defined))>:not([data-showfm-facade-ui]){display:none}'
		);
	});

	it("draws a play button's facade as its button alone, in a 40px line (design page 6)", async () => {
		await runLoader();
		const element = document.getElementById('button')!;
		const box = element.querySelector('[data-showfm-facade-ui]') as HTMLElement;
		expect(box.hasAttribute('data-p')).toBe(true);
		// The compact facade's 34px button.
		expect(box.hasAttribute('data-c')).toBe(true);
		expect(box.style.getPropertyValue('--h')).toBe('40px');
		expect(box.style.getPropertyValue('--a')).toBe('#0ea5e9');
		expect(facadeButton(element).getAttribute('aria-label')).toBe('Play podcast episode');
		const css = document.head.querySelector('style')!.textContent!;
		expect(css).toContain('[data-showfm-facade-ui][data-p]{display:inline-flex;width:auto;');
		expect(css).toContain('[data-showfm-facade-ui][data-p] :is(span,i){display:none}');
		// Pressed, it loads and plays, as the player's does.
		facadeButton(element).click();
		expect(element.getAttribute('data-showfm-activated')).toBe('play');
		expect(scripts()).toHaveLength(1);
	});

	it('translates from lang and takes window.showfmStrings', async () => {
		document.documentElement.setAttribute('lang', 'fr-FR');
		document.getElementById('two')!.setAttribute('lang', 'de');
		(window as ShowfmWindow).showfmStrings = { facadeListTitle: 'Show me' };
		await runLoader();
		expect(facadeButton(document.getElementById('one')!).getAttribute('aria-label')).toBe(
			'Lire l’épisode du podcast'
		);
		expect(facadeButton(document.getElementById('two')!).getAttribute('aria-label')).toBe(
			'Podcastfolge abspielen'
		);
		expect(facadeButton(document.getElementById('list')!).getAttribute('aria-label')).toBe(
			'Show me'
		);
	});

	it.each([
		['#fff', '#000'],
		['#000', '#fff'],
		['#abc', '#000'],
		['#ABCDEF', '#000'],
		['#7E22CE', '#fff'],
		['#0ea5e9', '#000']
	])('picks the text colour on %s by contrast, shorthand included: %s', async (accent, text) => {
		document.getElementById('one')!.setAttribute('accent', accent);
		await runLoader();
		const box = document.querySelector('#one [data-showfm-facade-ui]') as HTMLElement;
		expect(box.style.getPropertyValue('--a')).toBe(accent);
		expect(box.style.getPropertyValue('--f')).toBe(text);
	});

	it('falls back to the default accent for a value that is not a hex colour', async () => {
		document.getElementById('one')!.setAttribute('accent', 'red;background:url(x)');
		await runLoader();
		const box = document.querySelector('#one [data-showfm-facade-ui]') as HTMLElement;
		expect(box.style.getPropertyValue('--a')).toBe('#7E22CE');
		expect(box.style.getPropertyValue('--f')).toBe('#fff');
	});
});

describe('a transcript facade', () => {
	it('is named for the transcript, keeps the reserved height and hides the text behind it', async () => {
		await runLoader();
		const transcript = document.getElementById('transcript')!;
		expect(facadeButton(transcript).getAttribute('aria-label')).toBe('Load transcript');
		expect(transcript.querySelector('b')!.textContent).toBe('Load transcript');
		expect(transcript.querySelector('small')!.textContent).toBe('');
		const box = transcript.querySelector('[data-showfm-facade-ui]') as HTMLElement;
		expect(box.style.getPropertyValue('--h')).toBe('var(--showfm-height,377px)');
		const css = document.head.querySelector('style')!.textContent!;
		expect(css).toContain(
			'showfm-transcript,:not(:defined))>:not([data-showfm-facade-ui]){display:none}'
		);
	});

	it('loads without playing when pressed, adding v1.js once', async () => {
		await runLoader();
		const transcript = document.getElementById('transcript')!;
		facadeButton(transcript).click();
		expect(transcript.getAttribute('data-showfm-activated')).toBe('load');
		expect(scripts()).toHaveLength(1);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('speaks German and French, and takes window.showfmStrings', async () => {
		document.getElementById('transcript')!.setAttribute('lang', 'de');
		await runLoader();
		expect(facadeButton(document.getElementById('transcript')!).getAttribute('aria-label')).toBe(
			'Transkript laden'
		);
		document.head.innerHTML = '';
		document.body.innerHTML =
			'<showfm-transcript id="t" lang="fr" load="click"></showfm-transcript><showfm-transcript id="u" load="click"></showfm-transcript>';
		(window as ShowfmWindow).showfmStrings = { facadeTranscriptTitle: 'Read along' };
		await runLoader();
		expect(facadeButton(document.getElementById('t')!).getAttribute('aria-label')).toBe(
			'Read along'
		);
		delete (window as ShowfmWindow).showfmStrings;
		document.head.innerHTML = '';
		document.body.innerHTML =
			'<showfm-transcript id="t" lang="fr" load="click"></showfm-transcript>';
		await runLoader();
		expect(facadeButton(document.getElementById('t')!).getAttribute('aria-label')).toBe(
			'Charger la transcription'
		);
	});

	it('adds v1.js when an older copy defined the player but not the transcript', async () => {
		document.body.innerHTML = `<showfm-transcript id="only" episode="${EPISODE}" load="click"></showfm-transcript>`;
		const real = customElements.get.bind(customElements);
		const get = vi
			.spyOn(customElements, 'get')
			.mockImplementation((name) =>
				name === 'showfm-player'
					? (class extends HTMLElement {} as CustomElementConstructor)
					: real(name)
			);
		try {
			await runLoader();
			facadeButton(document.getElementById('only')!).click();
			expect(scripts()).toHaveLength(1);
		} finally {
			get.mockRestore();
		}
	});

	it('on a page with only a transcript, showfm.load() adds v1.js and marks it', async () => {
		document.body.innerHTML = `<showfm-transcript id="only" episode="${EPISODE}" load="click"></showfm-transcript>`;
		await runLoader();
		(window as ShowfmWindow).showfm!.load!();
		expect(scripts()).toHaveLength(1);
		expect(document.getElementById('only')!.getAttribute('data-showfm-activated')).toBe('load');
	});
});

describe('the facades’ <style> element and a page’s policy', () => {
	const style = () => document.head.querySelector('style')!;
	/** A stand-in: what the loader uses of a constructed sheet, and no more. */
	class Sheet {
		css = '';
		replaceSync(css: string) {
			this.css = css;
		}
	}
	const adopted = () => (document as unknown as { adoptedStyleSheets: Sheet[] }).adoptedStyleSheets;
	const real = Object.getOwnPropertyDescriptor(HTMLStyleElement.prototype, 'sheet')!;
	/** The page is one whose browser has constructed sheets, with `already` adopted. */
	const withConstructedSheets = (already: Sheet[] = []) => {
		vi.stubGlobal('CSSStyleSheet', Sheet);
		Object.defineProperty(document, 'adoptedStyleSheets', {
			configurable: true,
			writable: true,
			value: already
		});
	};
	/** A <style> element the page's policy refuses has no sheet. */
	const refuse = () =>
		Object.defineProperty(HTMLStyleElement.prototype, 'sheet', {
			configurable: true,
			get: () => null
		});

	afterEach(() => {
		delete (document as unknown as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
		Object.defineProperty(HTMLStyleElement.prototype, 'sheet', real);
	});

	it.each([undefined, '', 'host-nonce'])(
		'gives the element only a non-empty nonce of its own script (%s)',
		async (nonce) => {
			const self = document.createElement('script');
			if (nonce !== undefined) self.nonce = nonce;
			await runLoader(self);
			expect(document.head.querySelectorAll('style')).toHaveLength(1);
			expect(style().nonce).toBe(nonce || '');
			expect(style().hasAttribute('nonce')).toBe(!!nonce);
		}
	);

	it('adopts nothing when the element has its sheet', async () => {
		withConstructedSheets();
		await runLoader();
		expect(style().sheet).not.toBeNull();
		expect(adopted()).toEqual([]);
	});

	it('has the document adopt the same rules when the element has no sheet, after what the page adopted', async () => {
		const pages = new Sheet();
		withConstructedSheets([pages]);
		refuse();
		await runLoader();
		expect(adopted()).toHaveLength(2);
		expect(adopted()[0]).toBe(pages);
		expect(adopted()[1].css).toBe(style().textContent);
		expect(adopted()[1].css).toContain('[data-showfm-facade-ui]');
	});

	it('leaves a refused element as it is in a browser without constructed sheets', async () => {
		refuse();
		await runLoader();
		expect(document.head.querySelectorAll('style')).toHaveLength(1);
		expect('adoptedStyleSheets' in document).toBe(false);
	});
});

describe('the press', () => {
	it.each([undefined, '', 'host-nonce'])(
		'propagates only a non-empty nonce (%s)',
		async (nonce) => {
			const self = document.createElement('script');
			if (nonce !== undefined) self.nonce = nonce;
			await runLoader(self);
			facadeButton(document.getElementById('one')!).click();
			expect(scripts()).toHaveLength(1);
			expect(scripts()[0].nonce).toBe(nonce || '');
			expect(scripts()[0].hasAttribute('nonce')).toBe(!!nonce);
			scripts()[0].dispatchEvent(new Event('error'));

			// Consent activation and retries use the same captured nonce.
			(window as ShowfmWindow).showfm!.load!();
			expect(scripts()).toHaveLength(1);
			expect(scripts()[0].nonce).toBe(nonce || '');
			expect(scripts()[0].hasAttribute('nonce')).toBe(!!nonce);
		}
	);

	it('adds v1.js once and marks the element to load and play', async () => {
		await runLoader();
		const one = document.getElementById('one')!;
		facadeButton(one).focus();
		facadeButton(one).click();
		expect(scripts().map((s) => s.src)).toEqual(['https://embed.cdn.media/player/v1.js']);
		expect(one.getAttribute('data-showfm-activated')).toBe('play');
		expect(one.hasAttribute('data-showfm-focus')).toBe(true);
		expect(facadeButton(one).getAttribute('aria-busy')).toBe('true');

		// A second facade adds no second script; the list loads without playing.
		const list = document.getElementById('list')!;
		facadeButton(list).click();
		expect(scripts()).toHaveLength(1);
		expect(list.getAttribute('data-showfm-activated')).toBe('load');
		expect(document.getElementById('two')!.hasAttribute('data-showfm-activated')).toBe(false);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('lets the next press try again when v1.js fails to load', async () => {
		await runLoader();
		const one = document.getElementById('one')!;
		const list = document.getElementById('list')!;
		facadeButton(one).focus();
		facadeButton(one).click();
		facadeButton(list).click();
		const [failed] = scripts();
		failed.dispatchEvent(new Event('error'));

		// Back to a pressable facade, focus still on the pressed button.
		expect(scripts()).toHaveLength(0);
		for (const element of [one, list]) {
			expect(element.hasAttribute('data-showfm-activated')).toBe(false);
			expect(facadeButton(element).hasAttribute('aria-busy')).toBe(false);
		}
		expect(one.hasAttribute('data-showfm-focus')).toBe(false);
		expect(document.activeElement).toBe(facadeButton(one));

		// The next press inserts the script again, and this time it loads.
		facadeButton(one).click();
		expect(scripts()).toHaveLength(1);
		expect(scripts()[0]).not.toBe(failed);
		expect(one.getAttribute('data-showfm-activated')).toBe('play');
		expect(one.hasAttribute('data-showfm-focus')).toBe(true);
		scripts()[0].dispatchEvent(new Event('load'));
		expect(one.getAttribute('data-showfm-activated')).toBe('play');
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('loads a self-hosted v1.js from data-src', async () => {
		const self = document.createElement('script');
		self.setAttribute('data-src', 'https://site.example/wp-content/plugins/showfm/v1.js');
		await runLoader(self);
		facadeButton(document.getElementById('one')!).click();
		expect(scripts().map((s) => s.src)).toEqual([
			'https://site.example/wp-content/plugins/showfm/v1.js'
		]);
	});
});

describe('showfm.load()', () => {
	it('upgrades every facade at once without playing', async () => {
		await runLoader();
		const heard = vi.fn();
		document.addEventListener('showfm:load', heard);
		(window as ShowfmWindow).showfm!.load!();
		expect(scripts()).toHaveLength(1);
		for (const id of ['one', 'two', 'list', 'button', 'transcript']) {
			expect(document.getElementById(id)!.getAttribute('data-showfm-activated')).toBe('load');
		}
		expect(heard).toHaveBeenCalledTimes(1);
		document.removeEventListener('showfm:load', heard);
	});

	it('marks elements added since the loader ran, for v1.js to find when it arrives', async () => {
		await runLoader();
		const late = document.createElement('showfm-transcript');
		late.setAttribute('load', 'click');
		document.body.append(late);
		(window as ShowfmWindow).showfm!.load!();
		expect(late.getAttribute('data-showfm-activated')).toBe('load');
		expect(late.querySelector('[data-showfm-facade-ui]')).not.toBeNull();
		// Again: the same marks, still one script.
		(window as ShowfmWindow).showfm!.load!();
		expect(late.getAttribute('data-showfm-activated')).toBe('load');
		expect(scripts()).toHaveLength(1);
	});
});

describe('the self-hosting build (click-loader-local.js)', () => {
	const SELF_HOSTED = 'https://site.example/wp-content/plugins/showfm/v1.js';
	const loaderScript = (dataSrc?: string) => {
		const script = document.createElement('script');
		if (dataSrc !== undefined) script.setAttribute('data-src', dataSrc);
		return script;
	};
	const pressedSources = () => {
		facadeButton(document.getElementById('one')!).click();
		return scripts().map((s) => s.src);
	};
	/** Nothing at all: no facade, no style, no showfm.load(), no request. */
	const expectNothing = () => {
		expect(document.querySelectorAll('[data-showfm-facade], [data-showfm-facade-ui]')).toHaveLength(
			0
		);
		expect(document.head.children).toHaveLength(0);
		expect((window as ShowfmWindow).showfm).toBeUndefined();
		expect(fetchSpy).not.toHaveBeenCalled();
		// The fallback stays as the page sent it.
		expect(document.querySelector('#one a')?.textContent).toBe('Episode One');
	};

	beforeEach(() => {
		vi.stubGlobal('__SHOWFM_LOCAL__', true);
	});

	it('loads v1.js from window.showfmEmbedSrc, ahead of data-src', async () => {
		(window as ShowfmWindow).showfmEmbedSrc = SELF_HOSTED;
		await runLoader(loaderScript('https://site.example/other/v1.js'));
		expect(scripts()).toHaveLength(0);
		expect(pressedSources()).toEqual([SELF_HOSTED]);
	});

	it('loads v1.js from data-src when the global is not set', async () => {
		await runLoader(loaderScript(SELF_HOSTED));
		expect(pressedSources()).toEqual([SELF_HOSTED]);
	});

	it('does nothing when neither is set', async () => {
		await runLoader(loaderScript());
		expectNothing();
	});

	it('loads from the global without a currentScript (a combined or delayed bundle)', async () => {
		(window as ShowfmWindow).showfmEmbedSrc = SELF_HOSTED;
		await runLoader(null);
		expect(pressedSources()).toEqual([SELF_HOSTED]);
		(window as ShowfmWindow).showfm!.load!();
		expect(scripts()).toHaveLength(1);
	});

	it('does nothing without a currentScript and with no global', async () => {
		await runLoader(null);
		expectNothing();
	});

	it('resolves a relative URL against the page', async () => {
		(window as ShowfmWindow).showfmEmbedSrc = '/wp-content/plugins/showfm/v1.js';
		await runLoader(null);
		expect(pressedSources()).toEqual([`${location.origin}/wp-content/plugins/showfm/v1.js`]);
	});

	it.each([
		['an empty string', ''],
		['a data: URL', 'data:text/javascript,alert(1)'],
		['a javascript: URL', 'javascript:alert(1)'],
		['a file: URL', 'file:///srv/www/v1.js'],
		['not a URL', 'https://'],
		['not a string', { toString: (): string => SELF_HOSTED }]
	])('skips a global that is %s, for data-src or nothing', async (_name, value) => {
		(window as ShowfmWindow).showfmEmbedSrc = value;
		await runLoader(loaderScript(SELF_HOSTED));
		expect(pressedSources()).toEqual([SELF_HOSTED]);
		document.head.innerHTML = '';
		document.querySelectorAll('[data-showfm-facade-ui]').forEach((ui) => ui.remove());
		document
			.querySelectorAll('[data-showfm-facade], [data-showfm-activated], [data-showfm-focus]')
			.forEach((el) => {
				el.removeAttribute('data-showfm-facade');
				el.removeAttribute('data-showfm-activated');
				el.removeAttribute('data-showfm-focus');
			});
		delete (window as ShowfmWindow).showfm;
		await runLoader(loaderScript('data:text/javascript,alert(1)'));
		expectNothing();
	});

	it('takes a URL on another host: only the page sets it', async () => {
		(window as ShowfmWindow).showfmEmbedSrc = 'https://cdn.site.example/showfm/v1.js';
		await runLoader(null);
		expect(pressedSources()).toEqual(['https://cdn.site.example/showfm/v1.js']);
	});

	it('keeps the CDN default out of the self-hosting branch', async () => {
		await runLoader(loaderScript(''));
		expectNothing();
	});
});

describe('the booking form and its thank-you message', () => {
	const LINK = 'https://book.show.fm/x/guest-interview';
	const FORM = `<showfm-booking id="form" link="${LINK}" load="click"><a href="${LINK}">Book a time</a></showfm-booking>`;
	const THANKS =
		'<showfm-booking-receipt id="thanks" load="click"><p>Thanks. Your request has been sent.</p></showfm-booking-receipt>';
	const PLAYER = `<showfm-player id="player" episode="${EPISODE}" load="click"></showfm-player>`;
	const SELF_HOSTED = 'https://site.example/wp-content/plugins/showfm/v1.js';
	const load = () => (window as ShowfmWindow).showfm!.load!();
	const mark = (id: string) => document.getElementById(id)!.getAttribute('data-showfm-activated');

	it('draws nothing in them and requests nothing', async () => {
		document.body.innerHTML = FORM + THANKS;
		await runLoader();
		expect(document.body.innerHTML).toBe(FORM + THANKS);
		expect(scripts()).toHaveLength(0);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it.each([
		['a form', FORM, ['form']],
		['a thank-you message', THANKS, ['thanks']],
		['both', FORM + THANKS, ['form', 'thanks']]
	])('on a page with only %s, showfm.load() adds v1.js once and marks it', async (_, body, ids) => {
		document.body.innerHTML = body;
		await runLoader();
		load();
		expect(scripts().map((s) => s.src)).toEqual(['https://embed.cdn.media/player/v1.js']);
		for (const id of ids) expect(mark(id)).toBe('load');
		// Still no facade, and the fallback is as the page sent it.
		expect(document.querySelectorAll('[data-showfm-facade], [data-showfm-facade-ui]')).toHaveLength(
			0
		);
		expect(document.getElementById(ids[0])!.children).toHaveLength(1);

		// Again, before v1.js has arrived: the same marks, still one script.
		load();
		expect(scripts()).toHaveLength(1);
		for (const id of ids) expect(mark(id)).toBe('load');
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('with a player on the page, one showfm.load() marks the player, the form and the message', async () => {
		document.body.innerHTML = PLAYER + FORM + THANKS;
		await runLoader();
		load();
		expect(scripts()).toHaveLength(1);
		for (const id of ['player', 'form', 'thanks']) expect(mark(id)).toBe('load');
	});

	it('a press on a facade marks neither: they wait for showfm.load()', async () => {
		document.body.innerHTML = PLAYER + FORM + THANKS;
		await runLoader();
		facadeButton(document.getElementById('player')!).click();
		expect(scripts()).toHaveLength(1);
		expect(mark('player')).toBe('play');
		expect(mark('form')).toBeNull();
		expect(mark('thanks')).toBeNull();
		// showfm.load() then marks them, and adds no second script.
		load();
		expect(scripts()).toHaveLength(1);
		expect(mark('form')).toBe('load');
		expect(mark('thanks')).toBe('load');
	});

	it('marks only the ones with load="click"', async () => {
		document.body.innerHTML =
			FORM +
			THANKS.replace(' load="click"', '') +
			'<other-element id="other" load="click"></other-element>';
		await runLoader();
		load();
		expect(mark('form')).toBe('load');
		expect(mark('thanks')).toBeNull();
		expect(mark('other')).toBeNull();
	});

	it.each([
		['without load="click"', false],
		['whose load="click" is taken away before showfm.load()', true]
	])(
		'one %s, alone on the page, is left as it is: showfm.load() adds no v1.js',
		async (_, takenAway) => {
			const bare = FORM.replace(' load="click"', '');
			document.body.innerHTML = takenAway ? FORM : bare;
			await runLoader();
			if (takenAway) document.getElementById('form')!.removeAttribute('load');
			load();
			load();
			expect(scripts()).toHaveLength(0);
			expect(mark('form')).toBeNull();
			expect(document.body.innerHTML).toBe(bare);
			expect(fetchSpy).not.toHaveBeenCalled();
		}
	);

	it('when the page becomes ready after the loader ran, they are not marked and no script is added', async () => {
		document.body.innerHTML = FORM + THANKS;
		await runLoader();
		// A player that arrived since gets its facade then; they get nothing.
		document.body.insertAdjacentHTML('beforeend', PLAYER);
		document.dispatchEvent(new Event('DOMContentLoaded'));
		expect(
			document.getElementById('player')!.querySelector('[data-showfm-facade-ui]')
		).not.toBeNull();
		expect(mark('form')).toBeNull();
		expect(mark('thanks')).toBeNull();
		expect(mark('player')).toBeNull();
		expect(document.getElementById('form')!.outerHTML).toBe(FORM);
		expect(document.getElementById('thanks')!.outerHTML).toBe(THANKS);
		expect(scripts()).toHaveLength(0);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('one added after showfm.load() ran waits for the next showfm.load(), as a player does', async () => {
		document.body.innerHTML = FORM;
		await runLoader();
		load();
		document.body.insertAdjacentHTML('beforeend', THANKS + PLAYER);
		expect(mark('thanks')).toBeNull();
		expect(mark('player')).toBeNull();
		load();
		expect(mark('thanks')).toBe('load');
		expect(mark('player')).toBe('load');
		expect(scripts()).toHaveLength(1);
	});

	it('when v1.js fails to load, the marks come off and the next showfm.load() adds it afresh', async () => {
		document.body.innerHTML = FORM + THANKS;
		await runLoader();
		load();
		const [failed] = scripts();
		failed.dispatchEvent(new Event('error'));
		expect(scripts()).toHaveLength(0);
		expect(mark('form')).toBeNull();
		expect(mark('thanks')).toBeNull();
		expect(document.body.innerHTML).toBe(FORM + THANKS);

		load();
		expect(scripts()).toHaveLength(1);
		expect(scripts()[0]).not.toBe(failed);
		expect(mark('form')).toBe('load');
		expect(mark('thanks')).toBe('load');
	});

	it('adds v1.js when an older copy defined the player but not the booking elements', async () => {
		document.body.innerHTML = FORM;
		const real = customElements.get.bind(customElements);
		const get = vi
			.spyOn(customElements, 'get')
			.mockImplementation((name) =>
				name === 'showfm-player'
					? (class extends HTMLElement {} as CustomElementConstructor)
					: real(name)
			);
		try {
			await runLoader();
			load();
			expect(scripts()).toHaveLength(1);
			expect(mark('form')).toBe('load');
		} finally {
			get.mockRestore();
		}
	});

	it('carries the nonce of the loader’s script', async () => {
		document.body.innerHTML = FORM;
		const self = document.createElement('script');
		self.nonce = 'host-nonce';
		await runLoader(self);
		load();
		expect(scripts()).toHaveLength(1);
		expect(scripts()[0].nonce).toBe('host-nonce');
	});

	describe('in the self-hosting build', () => {
		beforeEach(() => {
			vi.stubGlobal('__SHOWFM_LOCAL__', true);
		});

		it('showfm.load() adds the site’s own v1.js once and marks them', async () => {
			document.body.innerHTML = FORM + THANKS;
			(window as ShowfmWindow).showfmEmbedSrc = SELF_HOSTED;
			await runLoader(null);
			expect(document.body.innerHTML).toBe(FORM + THANKS);
			expect(scripts()).toHaveLength(0);
			load();
			load();
			expect(scripts().map((s) => s.src)).toEqual([SELF_HOSTED]);
			expect(mark('form')).toBe('load');
			expect(mark('thanks')).toBe('load');
			expect(fetchSpy).not.toHaveBeenCalled();
		});

		it('with no address for v1.js there is no showfm.load(), and they keep their fallback', async () => {
			document.body.innerHTML = FORM + THANKS;
			await runLoader(null);
			expect((window as ShowfmWindow).showfm).toBeUndefined();
			expect(document.body.innerHTML).toBe(FORM + THANKS);
			expect(document.head.children).toHaveLength(0);
		});
	});
});
