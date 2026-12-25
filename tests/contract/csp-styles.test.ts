/**
 * The README's "Content Security Policy" section on styles, held to the
 * built files.
 *
 * jsdom applies no policy, so this does not show a browser refusing a
 * style. It holds the facts the section's sentences rest on:
 *
 * - each built loader adds one <style> element to the page's head, without
 *   the nonce its own script has;
 * - every element keeps its CSS in <style> elements inside its shadow root
 *   (no stylesheet file, no adopted sheet), and none of them carries the
 *   nonce v1.js ran with, although every script v1.js adds does;
 * - the elements' own style attributes are the two the section names;
 * - the section names every element, and says what to allow.
 *
 * A change that breaks one of these changes what a page's policy must
 * allow: change the README's section with it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
const README = readFileSync(resolve(ROOT, 'README.md'), 'utf-8');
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

/** The style attributes written into a built file's markup. */
const styleAttributes = (source: string) =>
	[...source.matchAll(/ style=\\?"([^"\\]*)\\?"/g)].map((match) => match[1]).sort();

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
	it('adds one <style> element to the head, without the nonce its own script has', () => {
		(window as unknown as { showfmEmbedSrc?: string }).showfmEmbedSrc =
			'https://embed.cdn.media/player/v1.js';
		const before = new Set(document.head.querySelectorAll('style'));
		const script = Object.assign(document.createElement('script'), { nonce: 'n0nce' });
		run(read(file), script);
		const added = [...document.head.querySelectorAll('style')].filter(
			(style) => !before.has(style)
		);
		expect(added).toHaveLength(1);
		expect(added[0].textContent).toContain('[data-showfm-facade-ui]');
		expect(added[0].nonce).toBe('');
		expect(added[0].hasAttribute('nonce')).toBe(false);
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
			`<showfm-booking-receipt></showfm-booking-receipt>`;
		await settle();
		// Each chunk v1.js asked for arrives and runs, as its script would.
		for (const script of document.head.querySelectorAll<HTMLScriptElement>(
			'script[src*="/chunks/"]'
		)) {
			(0, eval)(read(`chunks/${script.src.split('/chunks/')[1]}`));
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
		'%s keeps its CSS in <style> elements in its shadow root, none with a nonce',
		(tag) => {
			const host = document.querySelector(tag)!;
			expect(host).not.toBeNull();
			const roots = [host.shadowRoot!, ...shadowRoots(host.shadowRoot!)];
			const styles = roots.flatMap((root) => [...root.querySelectorAll('style')]);
			expect(styles.length).toBeGreaterThan(0);
			for (const style of styles) {
				expect(style.textContent!.length).toBeGreaterThan(0);
				expect(style.nonce).toBe('');
				expect(style.hasAttribute('nonce')).toBe(false);
			}
			for (const root of roots) {
				expect(root.querySelector('link')).toBeNull();
				expect(root.adoptedStyleSheets ?? []).toHaveLength(0);
			}
		}
	);

	it('every script v1.js added carries the nonce', () => {
		const scripts = [...document.head.querySelectorAll<HTMLScriptElement>('script[src]')];
		expect(scripts.map((script) => script.src.replace(/-[\w-]+\.js$/, '')).sort()).toEqual(
			['booking', 'episodes', 'play', 'transcript'].map(
				(name) => `https://embed.cdn.media/player/chunks/${name}`
			)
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

describe('the style attributes in the built markup', () => {
	it("are the play icon's 2px in v1.js and the skeleton's two widths in the list's chunk", () => {
		expect(styleAttributes(V1)).toEqual(['margin-left:2px']);
		for (const chunk of CHUNKS) {
			expect([chunk.replace(/-[\w-]+\.js$/, ''), styleAttributes(read(`chunks/${chunk}`))]).toEqual(
				[
					chunk.replace(/-[\w-]+\.js$/, ''),
					chunk.startsWith('episodes-') ? ['width:30%', 'width:85%'] : []
				]
			);
		}
		for (const file of ['click-loader.js', 'click-loader-local.js']) {
			expect(styleAttributes(read(file))).toEqual([]);
		}
	});
});

describe('the README', () => {
	it('has the section, under the heading other sections link to', () => {
		expect(SECTION).not.toBe('');
		expect(README.match(/^#+ Content Security Policy$/gm)).toEqual(['## Content Security Policy']);
	});

	it('names every element in its sentence on styles', () => {
		const styles = SECTION.split('\n').find((line) => line.startsWith('- **Styles.**'))!;
		for (const words of new Set(Object.values(ELEMENTS))) expect(styles).toContain(words);
		expect(styles).toContain('`<style>` elements inside its shadow root');
		expect(styles).toContain("one `<style>` element to the page's `<head>`");
	});

	it('says what to allow, and that a nonce is not it', () => {
		expect(SECTION).toContain("`'unsafe-inline'` in `style-src`, or in `style-src-elem` alone");
		expect(SECTION).toContain('**A nonce does not cover the styles.**');
		expect(SECTION).toContain("the 2px that centres the player's play icon");
		expect(SECTION).toContain(
			"the width of the last line of each row in the list's loading skeleton"
		);
	});

	it('offers a frame for the player and the list only', () => {
		const frames = SECTION.split('\n').filter((line) => /frame/i.test(line));
		// The booking form's own line is about its check page; the other is the way out for styles.
		expect(frames).toHaveLength(2);
		const [booking, instead] = frames;
		expect(booking).toMatch(/^- \*\*The booking form and its thank-you message\*\*/);
		expect(instead).toContain('the iframe pages of the player and the list');
		expect(instead).toContain('embed.cdn.media, in `frame-src`');
		expect(instead).not.toMatch(/book/i);
	});

	it('speaks of a nonce only for scripts, wherever else it speaks of one', () => {
		const outside = README.replace(SECTION, '')
			.split('\n')
			.filter((line) => /nonce/i.test(line));
		expect(outside).toHaveLength(2);
		for (const line of outside) {
			expect(line).toContain('The nonce is for that script: the ');
			expect(line).toContain(
				'styles need what [Content Security Policy](#content-security-policy) says'
			);
		}
	});
});
