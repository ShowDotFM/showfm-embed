/**
 * <showfm-booking> and <showfm-booking-receipt> in the built files.
 *
 * - v1.js registers both, but the form and the thank-you message are one
 *   lazy chunk in dist/cdn/chunks/: v1.js carries none of their code, so a
 *   page with neither element loads none of it.
 * - The chunk shares code with v1.js only: what v1.js does not hold (the
 *   runtime's `{#each}`, for one) it carries itself.
 * - The first booking element on a page adds the chunk as a script next to
 *   v1.js, once, with the page's nonce, and both elements mount from it.
 * - The npm root does not carry the chunk. It registers a stand-in that
 *   imports the chunk file when a booking element first connects.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { bookingLinkData } from '../fixtures/booking';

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
const requests: string[] = [];

beforeAll(() => {
	vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
		requests.push(String(input));
		return new Response(JSON.stringify({ data: bookingLinkData() }), { status: 200 });
	});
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
		for (const text of ['mountBookingReceipt=', 'api/embed/v1/links', 'showfm-booking-title']) {
			expect(V1).not.toContain(text);
			expect(CHUNK_SOURCE).toContain(text);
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
		expect(requests).toEqual([
			'https://book.show.fm/api/embed/v1/links/test-signal/guest-interview?contract=1'
		]);
		expect(form.shadowRoot?.querySelector('h2')?.textContent).toBe('Guest interview');
		// The form's own each block and input, drawn by the chunk's copy of the runtime.
		expect(form.shadowRoot?.querySelectorAll('li')).toHaveLength(2);
		const input = form.shadowRoot!.querySelector('input')!;
		input.value = 'Ada';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await settle();
		expect(form.shadowRoot?.querySelector('.greeting')?.textContent).toBe('Booking for Ada');
		expect(receipt.shadowRoot?.textContent).toContain('Thanks');
		// The form's styles are in its shadow root, not in the page.
		expect(form.shadowRoot?.querySelector('style')).not.toBeNull();
		expect(document.head.querySelector('style')).toBeNull();
	});
});

describe('the npm root', () => {
	it('does not carry the chunk', () => {
		expect(ROOT).not.toContain(CHUNK_SOURCE.trimEnd());
		expect(ROOT).not.toContain('api/embed/v1/links');
	});

	it('registers a stand-in that imports the chunk file when an element connects', () => {
		expect(ROOT).toContain(`import("./cdn/chunks/${CHUNK}")`);
		expect(ROOT.indexOf(`import("./cdn/chunks/${CHUNK}")`)).toBeLessThan(
			ROOT.indexOf('registerShowfmElements();')
		);
		for (const mount of ['mountBooking', 'mountBookingReceipt']) expect(ROOT).toContain(mount);
	});
});
