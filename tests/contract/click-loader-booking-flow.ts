/**
 * A page in consent mode whose only show.fm elements are a load="click"
 * booking form and thank-you message, run through a built loader with the
 * built v1.js and booking chunk, in jsdom. Used on click-loader.js and on
 * click-loader-local.js, so both are held to the same behaviour:
 *
 * - the loader draws nothing in them and requests nothing;
 * - showfm.load() adds v1.js once and marks them, however often it runs;
 * - v1.js finds them marked when it arrives, and each loads once;
 * - showfm.load() after that changes nothing;
 * - one added afterwards waits for the next showfm.load().
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { liveMock } from './booking-flow';

const DIST = resolve(__dirname, '../../dist/cdn');
const V1 = readFileSync(resolve(DIST, 'v1.js'), 'utf-8');
const CHUNK = readdirSync(resolve(DIST, 'chunks')).find((file) => file.startsWith('booking-'))!;
const CHUNK_SOURCE = readFileSync(resolve(DIST, 'chunks', CHUNK), 'utf-8');

const LINK = 'https://book.show.fm/test-signal/guest-interview';
const FORM = `<showfm-booking id="form" link="${LINK}" load="click"><a href="${LINK}">Book a time</a></showfm-booking>`;
const THANKS =
	'<showfm-booking-receipt id="thanks" load="click"><p>Thanks. Your request has been sent.</p></showfm-booking-receipt>';

type ShowfmWindow = Window & { showfm?: { load?: () => void }; showfmEmbedSrc?: unknown };

const settle = async () => {
	for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

/** Runs a built file as a classic script whose currentScript is `script`. */
function run(source: string, script: HTMLScriptElement | null) {
	Object.defineProperty(document, 'currentScript', { configurable: true, get: () => script });
	(0, eval)(source);
	Object.defineProperty(document, 'currentScript', { configurable: true, get: () => null });
}

/**
 * The tests of one built loader. `src` is where it must take v1.js from;
 * `global` sets `window.showfmEmbedSrc` to it first (the self-hosting loader).
 */
export function bookingInConsentMode(file: string, src: string, global = false) {
	const LOADER = readFileSync(resolve(DIST, file), 'utf-8');
	const host = liveMock();
	const asked = host.asked;
	const load = () => (window as ShowfmWindow).showfm!.load!();
	const byId = (id: string) => document.getElementById(id)!;
	const sources = (selector = 'script[src]') =>
		[...document.querySelectorAll<HTMLScriptElement>(selector)].map((script) => script.src);

	beforeAll(() => vi.stubGlobal('fetch', host.fetch));
	afterAll(async () => {
		document.body.innerHTML = '';
		await settle();
		vi.unstubAllGlobals();
	});

	describe(`${file}: a page with only a booking form and a thank-you message`, () => {
		it('draws nothing in them and requests nothing', async () => {
			document.body.innerHTML = FORM + THANKS;
			if (global) (window as ShowfmWindow).showfmEmbedSrc = src;
			run(LOADER, document.createElement('script'));
			await settle();
			expect(document.body.innerHTML).toBe(FORM + THANKS);
			expect(sources()).toEqual([]);
			expect(asked).toEqual([]);
		});

		it('showfm.load() adds v1.js once and marks both, however often it runs', async () => {
			load();
			load();
			await settle();
			expect(sources()).toEqual([src]);
			expect(byId('form').getAttribute('data-showfm-activated')).toBe('load');
			expect(byId('thanks').getAttribute('data-showfm-activated')).toBe('load');
			// No facade: the fallback is still what shows.
			expect(document.querySelector('[data-showfm-facade], [data-showfm-facade-ui]')).toBeNull();
			expect(byId('form').shadowRoot).toBeNull();
			expect(asked).toEqual([]);
		});

		it('v1.js finds them marked when it arrives, and each loads once', async () => {
			run(V1, Object.assign(document.createElement('script'), { src }));
			await settle();
			const chunks = [
				...document.querySelectorAll<HTMLScriptElement>('script[src*="/chunks/booking-"]')
			];
			expect(chunks.map((script) => script.src)).toEqual([new URL(`chunks/${CHUNK}`, src).href]);
			expect(asked).toEqual([]);
			(0, eval)(CHUNK_SOURCE);
			chunks[0].dispatchEvent(new Event('load'));
			await vi.waitFor(() => expect(asked.length).toBeGreaterThanOrEqual(2));
			expect(asked[0]).toBe(
				'https://book.show.fm/api/embed/v1/links/test-signal/guest-interview?contract=1'
			);
			expect(byId('form').shadowRoot!.querySelector('h2')?.textContent?.trim()).toBe(
				'Guest interview'
			);
			await vi.waitFor(() =>
				expect(byId('thanks').shadowRoot?.textContent).toContain(
					'Thanks. Your request has been sent.'
				)
			);
		});

		it('showfm.load() after that changes nothing: one v1.js, one chunk, no new request', async () => {
			await settle();
			const before = [...asked];
			const drawn = byId('form').shadowRoot!.querySelector('.bk');
			load();
			load();
			await settle();
			expect(sources()).toEqual([src, new URL(`chunks/${CHUNK}`, src).href]);
			expect(asked).toEqual(before);
			expect(byId('form').shadowRoot!.querySelector('.bk')).toBe(drawn);
			expect(byId('form').shadowRoot!.querySelectorAll('.bk')).toHaveLength(1);
		});

		it('one added afterwards waits for the next showfm.load()', async () => {
			const before = asked.length;
			document.body.insertAdjacentHTML('beforeend', FORM.replace('id="form"', 'id="late"'));
			await settle();
			expect(byId('late').shadowRoot).toBeNull();
			expect(byId('late').hasAttribute('data-showfm-activated')).toBe(false);
			expect(asked).toHaveLength(before);
			load();
			await vi.waitFor(() =>
				expect(byId('late').shadowRoot?.querySelector('h2')?.textContent?.trim()).toBe(
					'Guest interview'
				)
			);
			expect(asked.length).toBeGreaterThan(before);
			expect(sources()).toHaveLength(2);
			for (const url of asked) expect(new URL(url).origin).toBe('https://book.show.fm');
		});
	});
}
