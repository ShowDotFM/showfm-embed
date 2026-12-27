/**
 * The README's "Content Security Policy" section, held to the built files.
 *
 * jsdom applies no policy and has no constructed style sheets, so this
 * does not show a browser refusing anything, and it runs the built files as
 * a browser without constructed sheets does (tests/browser/csp.spec.ts has
 * the real policies, in three engines). It holds the facts the section's
 * sentences rest on:
 *
 * - each built loader adds one <style> element to the page's head, with
 *   the nonce its own script has, and where that element has no sheet the
 *   document adopts its rules;
 * - without constructed sheets every element keeps its CSS in <style>
 *   elements inside its shadow root (no stylesheet file), and each carries
 *   the nonce v1.js ran with, as every script v1.js adds does, a chunk or
 *   a language;
 * - the built files' markup has no style attribute, and no built file sets
 *   one from script by name;
 * - the hosts, the quoted message and the fallbacks the section speaks of
 *   are the built files' own;
 * - the section names every element, and says of a nonce what is true.
 *   llms.txt says nothing else of one.
 *
 * A change that breaks one of these changes what a page's policy must
 * allow: change the README's section with it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { episodePayload } from '../fixtures/episode';
import { listPage, podcastPayload, sampleEpisodes } from '../fixtures/episodes';
import {
	TRANSCRIPT_EPISODE_ID,
	TRANSCRIPT_VTT,
	conversationVtt,
	transcriptEpisode
} from '../fixtures/transcript';
import { liveMock } from './booking-flow';

const ROOT = resolve(__dirname, '../..');
const CDN = resolve(ROOT, 'dist/cdn');
const read = (file: string) => readFileSync(resolve(CDN, file), 'utf-8');
const V1 = read('v1.js');
const CHUNKS = readdirSync(resolve(CDN, 'chunks')).filter((file) => file.endsWith('.js'));
const BUILT = ['v1.js', 'click-loader.js', 'click-loader-local.js'].concat(
	CHUNKS.map((chunk) => `chunks/${chunk}`)
);
const chunk = (name: string) => read(`chunks/${CHUNKS.find((file) => file.startsWith(name))!}`);
const README = readFileSync(resolve(ROOT, 'README.md'), 'utf-8');
const LLMS = readFileSync(resolve(ROOT, 'llms.txt'), 'utf-8');
const MANIFEST = JSON.parse(readFileSync(resolve(ROOT, 'custom-elements.json'), 'utf-8')) as {
	modules: { declarations: { tagName?: string }[] }[];
};

/** The section, from its heading to the next one of the same level. */
const SECTION = (() => {
	const start = README.indexOf('\n## Content Security Policy\n');
	return start < 0 ? '' : README.slice(start, README.indexOf('\n## ', start + 1));
})();

/** Each element, and what the section's first sentence on styles calls it. */
const ELEMENTS: Record<string, string> = {
	'showfm-player': 'the player',
	'podcasterplus-player': 'the player',
	'showfm-episodes': 'the list',
	'showfm-play': 'the play button',
	'showfm-mini-player': 'its mini-player',
	'showfm-transcript': 'the transcript',
	'showfm-booking': 'the booking form',
	'showfm-booking-receipt': 'the thank-you message'
};

const EPISODE_ID = '11111111-2222-4333-8444-555555555555';
const LINK = 'https://book.show.fm/test-signal/guest-interview';

const settle = async () => {
	for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

/** Runs a built file as a classic script whose currentScript is `script`. */
function run(source: string, script: HTMLScriptElement | null) {
	Object.defineProperty(document, 'currentScript', { configurable: true, get: () => script });
	(0, eval)(source);
	Object.defineProperty(document, 'currentScript', { configurable: true, get: () => null });
}

/** Every shadow root under `root`, the ones inside other shadow roots too. */
function shadowRoots(root: Document | ShadowRoot): ShadowRoot[] {
	return [...root.querySelectorAll('*')].flatMap((element) =>
		element.shadowRoot ? [element.shadowRoot, ...shadowRoots(element.shadowRoot)] : []
	);
}

/** The style attributes written into a built file's markup, in either kind of quote. */
const styleAttributes = (source: string) =>
	[...source.matchAll(/ style=\\?(["'])([^"'\\]*)\\?\1/g)].map((match) => match[2]).sort();

/** The section's bullet that starts with `title`, whole. */
const bullet = (title: string) =>
	SECTION.split('\n').find((line) => line.startsWith(`- **${title}`)) ?? '';

const booking = liveMock();
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

beforeAll(() => {
	vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(String(input));
		if (url.origin === 'https://book.show.fm') return booking.fetch(input, init);
		if (url.href === TRANSCRIPT_VTT) return new Response(conversationVtt().vtt, { status: 200 });
		if (url.pathname.endsWith('/episodes')) return json(listPage(sampleEpisodes()));
		if (url.pathname.includes('/podcasts/')) return json({ data: podcastPayload() });
		if (url.pathname.endsWith(TRANSCRIPT_EPISODE_ID)) return json({ data: transcriptEpisode() });
		return json({
			data: {
				...episodePayload(),
				audio: { ...episodePayload().audio, url: 'https://m.cdn.media/a.mp3' }
			}
		});
	});
	HTMLMediaElement.prototype.play = vi.fn(async function (this: HTMLMediaElement) {
		this.dispatchEvent(new Event('play'));
	});
	HTMLMediaElement.prototype.pause = vi.fn();
	Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null });
});

afterAll(async () => {
	document.body.innerHTML = '';
	await settle();
	vi.unstubAllGlobals();
});

// First, while no element is defined: the loaders run on a page as a consent tool leaves it.
describe.each(['click-loader.js', 'click-loader-local.js'])('%s', (file) => {
	/** Runs the loader on an empty page and returns the <style> elements it added. */
	const added = (nonce: string) => {
		(window as unknown as { showfmEmbedSrc?: string }).showfmEmbedSrc =
			'https://embed.cdn.media/player/v1.js';
		const before = new Set(document.head.querySelectorAll('style'));
		run(read(file), Object.assign(document.createElement('script'), { nonce }));
		delete (window as unknown as { showfmEmbedSrc?: string }).showfmEmbedSrc;
		return [...document.head.querySelectorAll('style')].filter((style) => !before.has(style));
	};

	it('adds one <style> element to the head, with the nonce its own script has', () => {
		const styles = added('n0nce');
		expect(styles).toHaveLength(1);
		expect(styles[0].textContent).toContain('[data-showfm-facade-ui]');
		expect(styles[0].nonce).toBe('n0nce');
	});

	it('adds it with no nonce when its own script has none', () => {
		const styles = added('');
		expect(styles).toHaveLength(1);
		expect(styles[0].nonce).toBe('');
		expect(styles[0].hasAttribute('nonce')).toBe(false);
	});

	describe('in a browser with constructed sheets', () => {
		/** A stand-in: what the loader uses of a constructed sheet, and no more. */
		class Sheet {
			css = '';
			replaceSync(css: string) {
				this.css = css;
			}
		}
		const page = globalThis as unknown as { CSSStyleSheet: unknown };
		const real = page.CSSStyleSheet;
		const sheet = Object.getOwnPropertyDescriptor(HTMLStyleElement.prototype, 'sheet')!;
		const adopted = () =>
			(document as unknown as { adoptedStyleSheets: Sheet[] }).adoptedStyleSheets;

		beforeEach(() => {
			page.CSSStyleSheet = Sheet;
			Object.defineProperty(document, 'adoptedStyleSheets', {
				configurable: true,
				writable: true,
				value: []
			});
		});
		afterEach(() => {
			page.CSSStyleSheet = real;
			delete (document as unknown as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
			Object.defineProperty(HTMLStyleElement.prototype, 'sheet', sheet);
		});

		it('the document adopts nothing when the <style> element has its sheet', () => {
			const [style] = added('');
			expect(style.sheet).not.toBeNull();
			expect(adopted()).toEqual([]);
		});

		it('the document adopts the same rules when the <style> element has none, as one a page refuses has none', () => {
			Object.defineProperty(HTMLStyleElement.prototype, 'sheet', {
				configurable: true,
				get: () => null
			});
			const [style] = added('');
			expect(adopted()).toHaveLength(1);
			expect(adopted()[0].css).toBe(style.textContent);
		});
	});

	it.each(['n0nce', ''])('gives its nonce (%j) to the v1.js it adds', (nonce) => {
		(window as unknown as { showfmEmbedSrc?: string }).showfmEmbedSrc =
			'https://embed.cdn.media/player/v1.js';
		document.body.innerHTML = `<showfm-player episode="${EPISODE_ID}" load="click"></showfm-player>`;
		run(read(file), Object.assign(document.createElement('script'), { nonce }));
		(window as unknown as { showfm: { load(): void } }).showfm.load();
		const added = [...document.querySelectorAll<HTMLScriptElement>('script[src]')];
		expect(added.map((script) => script.src)).toEqual(['https://embed.cdn.media/player/v1.js']);
		expect(added[0].nonce).toBe(nonce);
		// Leave the page without the element and the script.
		added[0].remove();
		document.body.innerHTML = '';
		delete (window as unknown as { showfmEmbedSrc?: string }).showfmEmbedSrc;
	});
});

describe('the elements', () => {
	beforeAll(async () => {
		// Run v1.js as the CDN serves it: the current script, with a nonce.
		run(
			V1,
			Object.assign(document.createElement('script'), {
				src: 'https://embed.cdn.media/player/v1.js',
				nonce: 'n0nce'
			})
		);
		document.body.innerHTML =
			`<showfm-player episode="${EPISODE_ID}"></showfm-player>` +
			`<podcasterplus-player episode="${EPISODE_ID}" size="compact"></podcasterplus-player>` +
			`<showfm-episodes podcast="the-long-table"></showfm-episodes>` +
			`<showfm-play episode="${EPISODE_ID}"></showfm-play>` +
			`<showfm-transcript episode="${TRANSCRIPT_EPISODE_ID}"></showfm-transcript>` +
			`<showfm-booking link="${LINK}"></showfm-booking>` +
			`<showfm-booking-receipt></showfm-booking-receipt>` +
			// In German, so that v1.js adds a language file too.
			`<showfm-player episode="${EPISODE_ID}" lang="de"></showfm-player>`;
		await settle();
		// Each file v1.js asked for arrives and runs, as its script would.
		for (const script of document.head.querySelectorAll<HTMLScriptElement>('script[src]')) {
			(0, eval)(read(script.src.split('/player/')[1]));
			script.dispatchEvent(new Event('load'));
			await settle();
		}
		// A press on the play button opens the page's mini-player.
		document
			.querySelector('showfm-play')!
			.shadowRoot!.querySelector<HTMLElement>('[data-play]')!
			.click();
		await settle();
	});

	it('are the ones the manifest lists, and the mini-player', () => {
		const listed = MANIFEST.modules.flatMap((module) =>
			module.declarations.flatMap((declaration) => declaration.tagName ?? [])
		);
		expect(Object.keys(ELEMENTS).sort()).toEqual([...listed, 'showfm-mini-player'].sort());
		for (const tag of Object.keys(ELEMENTS)) expect(customElements.get(tag)).toBeDefined();
	});

	it.each(Object.keys(ELEMENTS))(
		'%s keeps its CSS in <style> elements in its shadow root, each with the nonce v1.js ran with',
		(tag) => {
			const host = document.querySelector(tag)!;
			expect(host).not.toBeNull();
			const roots = [host.shadowRoot!, ...shadowRoots(host.shadowRoot!)];
			const styles = roots.flatMap((root) => [...root.querySelectorAll('style')]);
			expect(styles.length).toBeGreaterThan(0);
			for (const style of styles) {
				expect(style.textContent!.length).toBeGreaterThan(0);
				expect(style.nonce).toBe('n0nce');
			}
			for (const root of roots) expect(root.querySelector('link')).toBeNull();
		}
	);

	it('every script v1.js added carries the nonce', () => {
		const scripts = [...document.head.querySelectorAll<HTMLScriptElement>('script[src]')];
		expect(scripts.map((script) => script.src.replace(/-[\w-]+\.js$/, '')).sort()).toEqual(
			[
				'chunks/booking',
				'chunks/episodes',
				'chunks/play',
				'chunks/transcript',
				'locales/de.js'
			].map((name) => `https://embed.cdn.media/player/${name}`)
		);
		for (const script of scripts) expect(script.nonce).toBe('n0nce');
	});

	it('v1.js adds no <style> element to the page itself', () => {
		// The only ones in the page are the loaders', from the tests above.
		const own = [...document.querySelectorAll('style')].filter(
			(style) => !style.textContent!.includes('[data-showfm-facade-ui]')
		);
		expect(own).toEqual([]);
	});
});

describe('the style attributes in the built files', () => {
	it('are none', () => {
		for (const file of BUILT) expect([file, styleAttributes(read(file))]).toEqual([file, []]);
	});

	it("the stylesheets set what three of them set: the play icon's 2px and the skeleton's two widths", () => {
		expect(V1).toContain('.play-glyph{margin-left:2px}');
		expect(chunk('episodes-')).toContain('.sk-lines .sk:nth-child(1){width:30%}');
		expect(chunk('episodes-')).toContain('.sk-lines .sk:nth-child(3){width:85%}');
	});

	it('no built file sets a style attribute from script by name', () => {
		// A write through a name held in a variable cannot be seen here.
		for (const file of BUILT) {
			expect([file, /setAttribute\(\s*["'`]style["'`]/.test(read(file))]).toEqual([file, false]);
		}
	});
});

describe('the README', () => {
	it('has the section, under the heading other sections link to', () => {
		expect(SECTION).not.toBe('');
		expect(README.match(/^#+ Content Security Policy$/gm)).toEqual(['## Content Security Policy']);
	});

	it('names every element in its sentence on styles', () => {
		const styles = bullet('Styles.');
		for (const words of new Set(Object.values(ELEMENTS))) expect(styles).toContain(words);
		expect(styles).toContain('Each shadow root adopts its CSS as constructed style sheets');
	});

	it('says the styles need nothing of a policy, and what the built files rest that on', () => {
		expect(bullet('Styles.')).toContain(
			"the elements are drawn under `style-src 'self'` as they are with no policy, and `style-src` needs nothing for them."
		);
		expect(bullet('Styles.')).toContain(
			'The elements have no style attributes in their own markup'
		);
		expect(BUILT.flatMap((file) => styleAttributes(read(file)))).toEqual([]);
		// One place makes a sheet for the elements (by the window of the root's
		// own document), and one a <style> element.
		expect(V1.match(/new [\w$]+\.defaultView\.CSSStyleSheet\b/g)).toHaveLength(1);
		expect(V1).not.toMatch(/new CSSStyleSheet\b/);
		expect(V1.match(/createElement\(["'`]style["'`]\)/g)).toHaveLength(1);
		for (const file of CHUNKS) {
			expect([
				file,
				/createElement\(["'`]style["'`]\)|new [\w.]*CSSStyleSheet\b/.test(read(`chunks/${file}`))
			]).toEqual([file, false]);
		}
	});

	it('says of a nonce what is true, in these words', () => {
		expect(bullet('A browser without constructed style sheets')).toContain(
			'The `<style>` elements carry the page\'s nonce, so a nonce in `style-src` allows them: the nonce of the `v1.js` script tag, which the loader gives `v1.js` from its own, and without one the nonce of a `<meta property="csp-nonce" nonce="...">` in the page.'
		);
		expect(bullet('A browser without constructed style sheets')).toContain(
			'With no nonce, or under a policy that names none, such a browser refuses the `<style>` elements: the element still loads and works, but it has no styles.'
		);
		expect(V1).toContain('meta[property=csp-nonce]');
	});

	it('names the browsers its build targets that have no constructed sheets', () => {
		// Constructed sheets: Chrome 73, Edge 79, Firefox 101, Safari 16.4.
		const targets = /target: \[([^\]]+)\]/.exec(
			readFileSync(resolve(ROOT, 'vite.cdn.config.ts'), 'utf-8')
		)![1];
		expect(targets.replace(/['\s]/g, '')).toBe('chrome87,edge88,firefox78,safari14');
		expect(bullet('A browser without constructed style sheets')).toContain(
			'By compatibility data those are Firefox before 101 and Safari before 16.4 (Chrome has them from 73, Edge from 79); none of those versions was run for this.'
		);
	});

	it("says where the loader's rules go, and that only a refused <style> element moves them", () => {
		expect(bullet("The loader's facades.")).toBe(
			'- **The loader\'s facades.** The `load="click"` loader adds one `<style>` element to the page\'s `<head>` for its facades, with the nonce of its own tag. A loader allowed by its hash has no nonce to give it. Where the page refuses that element, the document adopts the same rules as a constructed style sheet instead, and the facades are drawn the same. Adopted rules come after every stylesheet of the page, wherever the loader stands in it. A page that does not refuse the `<style>` element adopts nothing. In a browser without constructed style sheets a refused `<style>` element leaves the facades without their styles.'
		);
		for (const file of ['click-loader.js', 'click-loader-local.js']) {
			expect(read(file).match(/new CSSStyleSheet\b/g)).toHaveLength(1);
			expect(read(file).match(/createElement\(["'`]style["'`]\)/g)).toHaveLength(1);
		}
	});

	it('says what the Svelte source does with a refused <style> element, and keeps that out of v1.js', () => {
		expect(bullet('In Svelte')).toContain(
			'Where your policy refuses that element, the document (or that shadow root) adopts the same rules as a constructed style sheet instead, after its own stylesheets, and gives them up when the last player that needs them has gone; the browser still reports the refused element.'
		);
		// The elements' build defines the name the helper asks for, so what an
		// app's build does with a refused element is not in v1.js at all (the
		// helper is there and in no chunk): nothing in v1.js asks whether a
		// <style> element has its sheet.
		const source = readFileSync(resolve(ROOT, 'dist/svelte/sheets.js'), 'utf-8');
		expect(source).toContain("typeof __SHOWFM_ELEMENTS__ !== 'undefined'");
		expect(source).toMatch(/style\.sheet\b/);
		for (const file of BUILT) expect(read(file), file).not.toContain('__SHOWFM_ELEMENTS__');
		expect(V1).not.toMatch(/\.sheet\b/);
	});

	it("quotes the player's own message, here and wherever else the README quotes it", () => {
		const quoted = [...SECTION.matchAll(/says "([^"]+)"/g)].map((match) => match[1]);
		expect(quoted).toHaveLength(1);
		expect(V1).toContain(quoted[0]);
		const everywhere = [...README.matchAll(/"(This episode can[^"]*)"/g)].map((match) => match[1]);
		expect(everywhere).toHaveLength(3);
		for (const words of everywhere) expect(V1).toContain(words);
	});

	it('says what allows the load="click" loader, after the script', () => {
		const bullets = SECTION.split('\n').filter((line) => line.startsWith('- '));
		expect(bullets[1]).toBe(
			'- **The `load="click"` loader** is an inline script, which a host in `script-src` does not allow. Give its tag a nonce, or put the hash of the copy you pasted in `script-src`. The loader gives its nonce to `v1.js`, which gives it to the script files it adds. With a hash there is no nonce to pass on, so `script-src` must also allow `v1.js` by its host.'
		);
	});

	it('names the hosts the built files name, and no other', () => {
		const hosts: Record<string, string> = {
			'api.show.fm': V1,
			'book.show.fm': chunk('booking-'),
			'm.cdn.media': V1,
			'media.podcasterplus.com': V1,
			'embed.cdn.media': read('click-loader.js')
		};
		const named = new Set(SECTION.match(/\b(?:[a-z0-9-]+\.)+(?:fm|media|com)\b/g));
		// The product's name, not a host to allow.
		named.delete('show.fm');
		expect([...named].sort()).toEqual(Object.keys(hosts).sort());
		for (const [host, built] of Object.entries(hosts)) expect(built).toContain(host);
		expect(SECTION).toContain('the show.fm API (`https://api.show.fm`)');
		expect(V1).toContain('https://api.show.fm');
		expect(SECTION).toContain('the booking host (`https://book.show.fm`)');
		expect(chunk('booking-')).toContain('https://book.show.fm');
		expect(SECTION).toContain('a show.fm media host (`m.cdn.media` or `media.podcasterplus.com`)');
	});

	it('says the elements load no fonts, and the built files have none', () => {
		expect(bullet('The player, the list')).toContain('The elements load no fonts.');
		for (const file of [...BUILT, 'v1-fallback.css']) {
			expect([file, /@font-face|\.woff/.test(read(file))]).toEqual([file, false]);
		}
	});

	it("says a refused speaker's photo leaves the initials", () => {
		// The reader swaps a photo that fails for the initials.
		expect(bullet('The player, the list')).toContain(
			"The reader's speaker photos load from the addresses in the episode's credits, which `img-src` must allow: without it the initials show."
		);
		expect(chunk('transcript-')).toMatch(/\.onerror=\(\)=>\w+\.replaceWith\(/);
	});

	it("says a refused cover leaves the show's initial, and the form draws it for an image that fails", async () => {
		expect(bullet('The booking form')).toContain(
			"without it the form shows the show's initial, as it does for a show with no cover."
		);
		const root = document.querySelector('showfm-booking')!.shadowRoot!;
		const cover = root.querySelector<HTMLImageElement>('img.bk-cover')!;
		expect(cover).not.toBeNull();
		expect(root.querySelector('.bk-initial')).toBeNull();
		// What a browser fires on an image a policy refuses.
		cover.dispatchEvent(new Event('error'));
		await settle();
		expect(root.querySelector('img.bk-cover')).toBeNull();
		expect(root.querySelector('.bk-initial')!.textContent!.trim()).toBe('T');
	});

	it('says first what allows the script', () => {
		expect(SECTION.split('\n').find((line) => line.startsWith('- '))).toBe(bullet('The script.'));
		expect(bullet('The script.')).toContain(
			'by its host, which also serves the `chunks/` and `locales/` files `v1.js` adds from beside itself, or by a nonce on its script tag, which `v1.js` gives to the script files it adds'
		);
		expect(bullet('The script.')).toContain(
			'The optional `v1-fallback.css` is a stylesheet file, so its host goes in `style-src`, or in `style-src-elem` where the policy has one.'
		);
		// From beside itself: the paths v1.js holds are relative.
		expect(V1).toMatch(/["'`]\.\/chunks\/[\w-]+\.js["'`]/);
		expect(V1).toContain('locales/');
	});

	it('offers a frame for the player and the list only', () => {
		const frames = SECTION.split('\n').filter((line) => /frame/i.test(line));
		// The booking form's own line is about its check page; the other is the way out for styles.
		expect(frames).toHaveLength(2);
		const [booking, instead] = frames;
		expect(booking).toMatch(/^- \*\*The booking form and its thank-you message\*\*/);
		expect(instead).toContain(
			'the iframe pages of the player and the list: the embed code builder in show.fm writes their code'
		);
		expect(instead).toContain('embed.cdn.media, in `frame-src`');
		expect(instead).not.toMatch(/book/i);
	});

	it('speaks of a nonce only for the scripts it adds, wherever else it speaks of one', () => {
		const outside = README.replace(SECTION, '')
			.split('\n')
			.filter((line) => /nonce/i.test(line));
		expect(outside).toHaveLength(2);
		for (const line of outside) {
			expect(line).toMatch(
				/with the page's CSP nonce\. What a page's policy must allow for the (list|button) is in \[Content Security Policy\]\(#content-security-policy\)\./
			);
		}
	});

	it('llms.txt says the same of a nonce, in its one line on a policy', () => {
		const lines = LLMS.split('\n').filter((line) => /nonce/i.test(line));
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatch(/^- Content Security Policy: /);
		expect(lines[0]).toContain(
			'is given `<style>` elements instead, with the page\'s nonce: the nonce of the `v1.js` script tag, else of a `<meta property="csp-nonce" nonce="...">` in the page (the way to give it from npm)'
		);
		expect(lines[0]).toContain('`style-src` needs nothing for the elements');
		expect(lines[0]).toContain("the player's and the list's iframes");
		expect(lines[0]).not.toMatch(/book[^.]*iframe|framed booking/i);
	});

	it('llms.txt says what the section says of the script, the hosts and the images', () => {
		const line = LLMS.split('\n').find((text) => text.startsWith('- Content Security Policy: '))!;
		expect(line).toContain(
			'`script-src` needs the host of `v1.js` (its `chunks/` and `locales/` files come from beside it) or a nonce on its script tag, which `v1.js` gives to the script files it adds.'
		);
		expect(line).toContain(
			'The `load="click"` loader is an inline script: it needs a nonce on its tag, which it gives to `v1.js`, or its hash in `script-src` beside the host of `v1.js`.'
		);
		expect(line).toContain(
			"`connect-src` needs `https://api.show.fm` and, for the transcript, show.fm's media host (`m.cdn.media` or `media.podcasterplus.com`); `media-src` needs the audio's host and `img-src` the artwork's and the speaker photos'; the booking form needs `https://book.show.fm` in `connect-src` and `frame-src`, and its cover's host in `img-src` (without it the form shows the show's initial)."
		);
		// It names no host the section does not.
		const hosts = (text: string) =>
			[...new Set(text.match(/\b(?:[a-z0-9-]+\.)+(?:fm|media|com)\b/g))].sort();
		expect(hosts(line)).toEqual(hosts(SECTION));
	});
});
