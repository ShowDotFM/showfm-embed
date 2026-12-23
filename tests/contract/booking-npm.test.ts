/**
 * The booking elements from the npm root (`@showfm/embed`, dist/index.js).
 * The root does not carry the booking chunk: its stand-in imports the chunk
 * file when the first booking element connects, and both elements mount
 * from it. Nothing is added to the page as a script.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { bookingLinkData } from '../fixtures/booking';

// The specifier is a variable so type-checking does not need dist/ to exist.
const BUILT_ENTRY = '../../dist/index.js';
const requests: string[] = [];

beforeAll(async () => {
	vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
		requests.push(String(input));
		return new Response(JSON.stringify({ data: bookingLinkData() }), { status: 200 });
	});
	await import(/* @vite-ignore */ BUILT_ENTRY);
});

afterAll(() => {
	document.body.innerHTML = '';
	vi.unstubAllGlobals();
});

describe('@showfm/embed ESM entry, booking', () => {
	it('registers both elements on import and has not loaded the form yet', () => {
		expect(customElements.get('showfm-booking')).toBeDefined();
		expect(customElements.get('showfm-booking-receipt')).toBeDefined();
		expect(requests).toEqual([]);
	});

	it('mounts both elements through the stand-in, with no script added', async () => {
		const form = document.createElement('showfm-booking');
		form.setAttribute('link', 'test-signal/guest-interview');
		const receipt = document.createElement('showfm-booking-receipt');
		document.body.append(form, receipt);
		await vi.waitFor(
			() => expect(form.shadowRoot?.querySelector('h2')?.textContent).toBe('Guest interview'),
			{ timeout: 10_000 }
		);
		expect(form.shadowRoot?.querySelectorAll('li')).toHaveLength(2);
		expect(receipt.shadowRoot?.textContent).toContain('Thanks');
		expect(requests).toEqual([
			'https://book.show.fm/api/embed/v1/links/test-signal/guest-interview?contract=1'
		]);
		expect(document.querySelector('script[src]')).toBeNull();
	});

	it('an element removed before the form arrived mounts nothing, and mounts when put back', async () => {
		const form = document.createElement('showfm-booking');
		form.setAttribute('link', 'test-signal/guest-interview');
		document.body.append(form);
		form.remove();
		for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
		expect(form.shadowRoot?.querySelector('h2') ?? null).toBeNull();
		document.body.append(form);
		await vi.waitFor(
			() => expect(form.shadowRoot?.querySelector('h2')?.textContent).toBe('Guest interview'),
			{ timeout: 10_000 }
		);
	});
});
