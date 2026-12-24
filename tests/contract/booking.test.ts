/**
 * <showfm-booking> and <showfm-booking-receipt> in the built files.
 *
 * - v1.js registers both, but the form and the thank-you message are one
 *   lazy chunk in dist/cdn/chunks/: v1.js carries none of their code, so a
 *   page with neither element loads none of it.
 * - The chunk shares code with v1.js only: what v1.js does not hold (the
 *   runtime's `{#each}`, for one) it carries itself. The runtime's core is
 *   in v1.js alone, one copy for the page.
 * - The first booking element on a page adds the chunk as a script next to
 *   v1.js, once, with the page's nonce, and both elements mount from it.
 * - The npm root does not carry the chunk. It registers a stand-in that
 *   imports the chunk file when a booking element first connects.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { book, liveMock } from './booking-flow';

const DIST = resolve(__dirname, '../../dist');
const V1 = readFileSync(resolve(DIST, 'cdn/v1.js'), 'utf-8');
const ROOT = readFileSync(resolve(DIST, 'index.js'), 'utf-8');
const CHUNKS = readdirSync(resolve(DIST, 'cdn/chunks')).filter((file) => file.endsWith('.js'));
const CHUNK = CHUNKS.find((file) => file.startsWith('booking-'))!;
const CHUNK_SOURCE = readFileSync(resolve(DIST, 'cdn/chunks', CHUNK), 'utf-8');
const REGISTRY = Symbol.for('showfm.chunks.v1');

type Factory = (require: (name: string) => unknown, exports: Record<string, unknown>) => void;

const settle = async () => {
	for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};
const host = liveMock();
const requests = host.asked;

beforeAll(() => {
	vi.stubGlobal('fetch', host.fetch);
	// Run v1.js as the CDN serves it: the current script, with a nonce.
	const self = Object.assign(document.createElement('script'), {
		src: 'https://embed.cdn.media/player/v1.js',
		nonce: 'n0nce'
	});
	Object.defineProperty(document, 'currentScript', { configurable: true, get: () => self });
	(0, eval)(V1);
	Object.defineProperty(document, 'currentScript', { configurable: true, get: () => null });
});

afterAll(async () => {
	document.body.innerHTML = '';
	await settle();
	vi.unstubAllGlobals();
});

describe('the build', () => {
	it('has one booking chunk', () => {
		expect(CHUNKS.filter((file) => file.startsWith('booking-'))).toHaveLength(1);
		expect(CHUNK).toMatch(/^booking-[\w-]+\.js$/);
	});

	it('keeps the form out of v1.js', () => {
		expect(V1).toContain(`./chunks/${CHUNK}`);
		for (const text of [
			'mountBookingReceipt=',
			'/api/embed/v1',
			'showfm:booking-time-format',
			'showfm:booking-requested',
			'showfm_receipt',
			// The form's strings, in three languages, are its own.
			'Booking Request Sent!',
			'Ihre Anfrage wurde gesendet',
			'Votre demande a été envoyée'
		]) {
			expect(V1, text).not.toContain(text);
			expect(CHUNK_SOURCE, text).toContain(text);
		}
		for (const locale of ['de.js', 'fr.js']) {
			const source = readFileSync(resolve(DIST, 'cdn/locales', locale), 'utf-8');
			expect(source).not.toMatch(/Ihre Anfrage wurde gesendet|Votre demande a été envoyée/);
		}
	});

	it('keeps the runtime in v1.js: no chunk has a second copy of its core', () => {
		// Each of the runtime's own messages names its page on svelte.dev. They
		// sit in the core (the scheduler, the effects, the signals), so one in
		// a chunk would mean the chunk carries core of its own.
		const messages = (source: string) => source.match(/svelte\.dev\/e\/[a-z_]+/g) ?? [];
		expect(messages(V1)).toEqual(
			expect.arrayContaining([
				'svelte.dev/e/effect_update_depth_exceeded',
				'svelte.dev/e/state_unsafe_mutation',
				'svelte.dev/e/effect_orphan'
			])
		);
		for (const chunk of CHUNKS.filter((file) => !file.startsWith('hls-'))) {
			const source = readFileSync(resolve(DIST, 'cdn/chunks', chunk), 'utf-8');
			expect(messages(source), chunk).toEqual([]);
		}
	});

	it('the chunk registers its factory under the shared registry, by its path', () => {
		const registry: Record<string, unknown> = {};
		const scope = { [REGISTRY]: registry } as Record<symbol, unknown>;
		new Function('globalThis', CHUNK_SOURCE)(scope);
		expect(Object.keys(registry)).toEqual([`chunks/${CHUNK}`]);
	});

	it('the chunk asks for v1.js and nothing else', () => {
		const registry: Record<string, Factory> = {};
		new Function('globalThis', CHUNK_SOURCE)({ [REGISTRY]: registry });
		const asked: string[] = [];
		const exported: Record<string, unknown> = {};
		// Every binding the chunk reads comes from this one object.
		const shared = new Proxy({}, { get: () => () => {} });
		registry[`chunks/${CHUNK}`]((name) => {
			asked.push(name);
			return shared;
		}, exported);
		expect([...new Set(asked)]).toEqual(['../v1.js']);
		expect(Object.keys(exported).sort()).toEqual(['mountBooking', 'mountBookingReceipt']);
	});
});

describe('v1.js', () => {
	it('registers both elements', () => {
		expect(customElements.get('showfm-booking')).toBeDefined();
		expect(customElements.get('showfm-booking-receipt')).toBeDefined();
	});

	it('adds the chunk next to itself once, with the nonce, then mounts both elements', async () => {
		const form = document.createElement('showfm-booking');
		form.setAttribute('link', 'https://book.show.fm/test-signal/guest-interview');
		const receipt = document.createElement('showfm-booking-receipt');
		document.body.append(form, receipt);
		await settle();
		const scripts = [
			...document.head.querySelectorAll<HTMLScriptElement>('script[src*="/chunks/booking-"]')
		];
		expect(scripts.map((script) => script.src)).toEqual([
			`https://embed.cdn.media/player/chunks/${CHUNK}`
		]);
		expect(scripts[0].nonce).toBe('n0nce');
		// Until it has run, the elements have no shadow root.
		expect(form.shadowRoot).toBeNull();
		expect(requests).toEqual([]);
		(0, eval)(CHUNK_SOURCE);
		scripts[0].dispatchEvent(new Event('load'));
		await settle();
		// The form reads its link from book.show.fm, then the month on show.
		await vi.waitFor(() => expect(requests.length).toBeGreaterThanOrEqual(2));
		expect(requests[0]).toBe(
			'https://book.show.fm/api/embed/v1/links/test-signal/guest-interview?contract=1'
		);
		expect(requests[1]).toMatch(
			/^https:\/\/book\.show\.fm\/api\/embed\/v1\/links\/test-signal\/guest-interview\/availability\/month\?year=\d+&month=\d+&timezone=[^&]+&contract=1$/
		);
		const root = form.shadowRoot!;
		// Inside a page its first heading is a second-level one.
		expect(root.querySelector('h2')?.textContent?.trim()).toBe('Guest interview');
		expect(root.querySelector('h1')).toBeNull();
		// The thank-you message: no reference in the address, so the general one.
		await vi.waitFor(() =>
			expect(receipt.shadowRoot?.textContent).toContain('Thanks. Your request has been sent.')
		);
		// The styles are in each shadow root, not in the page, with no scoping class left.
		const styles = [...root.querySelectorAll('style')].map((style) => style.textContent).join('');
		expect(styles).toContain(':host{display:block}');
		expect(styles).toContain('.bk-card');
		expect(styles).not.toMatch(/\.svelte-[a-z0-9]{5,}/);
		expect(root.querySelector('.bk')?.className).toBe('bk');
		expect(document.head.querySelector('style')).toBeNull();

		// The whole form works from the chunk's own copies of what v1.js lacks:
		// a day, a time, the details and the request.
		const heard: unknown[] = [];
		document.addEventListener('showfm:booking-requested', (event) =>
			heard.push((event as CustomEvent).detail)
		);
		const sent = await book(root, host.mock);
		expect(sent).toMatchObject({
			contract: 1,
			link: { podcast_slug: 'test-signal', booking_slug: 'guest-interview' },
			guest: { name: 'Ada Lovelace', email: 'ada@example.test' },
			embed_origin: location.origin
		});
		expect(sent.idempotency_key).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(heard).toEqual([{ receipt: 'rcpt_test_reference', redirecting: false }]);
		expect(root.textContent).toContain('Booking Request Sent!');
		// Every request went to the booking host.
		for (const url of requests) expect(new URL(url).origin).toBe('https://book.show.fm');
	});
});

describe('the npm root', () => {
	it('does not carry the chunk', () => {
		expect(ROOT).not.toContain(CHUNK_SOURCE.trimEnd());
		for (const text of ['/api/embed/v1', 'showfm:booking-time-format', 'Booking Request Sent!']) {
			expect(ROOT, text).not.toContain(text);
		}
	});

	it('registers a stand-in that imports the chunk file when an element connects', () => {
		expect(ROOT).toContain(`import("./cdn/chunks/${CHUNK}")`);
		expect(ROOT.indexOf(`import("./cdn/chunks/${CHUNK}")`)).toBeLessThan(
			ROOT.indexOf('registerShowfmElements();')
		);
		for (const mount of ['mountBooking', 'mountBookingReceipt']) expect(ROOT).toContain(mount);
	});
});
