// @vitest-environment node
/**
 * Both entries import in plain Node, where there is no DOM: no
 * customElements, no HTMLElement, no window. SSR frameworks and workers
 * import the package root for its constants, so it must not throw there.
 *
 * Each import runs in a fresh `node` process that resolves the package by
 * name through its own exports map, as a consumer's Node would.
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');

function importInNode(specifier: string) {
	const script = `
		const entry = await import(${JSON.stringify(specifier)});
		console.log(JSON.stringify({
			dom: typeof customElements !== 'undefined' || typeof HTMLElement !== 'undefined' || typeof window !== 'undefined',
			exports: Object.keys(entry).sort(),
			heights: entry.PLAYER_MIN_HEIGHTS,
			iframe: entry.IFRAME_HEIGHTS,
			api: entry.PLAYER_DEFAULT_API_URL,
			darkBg: entry.resolvePalette('#7E22CE', 'dark').bg,
			ratio: entry.contrastRatio('#000000', '#ffffff')
		}));
	`;
	const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
		cwd: ROOT,
		encoding: 'utf-8'
	});
	return JSON.parse(output);
}

describe.each(['@showfm/embed', '@showfm/embed/server'])('%s in plain Node', (specifier) => {
	it('imports without DOM globals and exposes the pure modules', () => {
		const result = importInNode(specifier);
		expect(result.dom).toBe(false);
		expect(result.heights).toEqual({
			standard: { branded: 291, unbranded: 252 },
			compact: { branded: 101, unbranded: 83 }
		});
		expect(result.iframe).toEqual({ standard: 300, compact: 110 });
		expect(result.api).toBe('https://api.show.fm');
		expect(result.darkBg).toBe('#17151f');
		expect(result.ratio).toBeCloseTo(21, 0);
	});
});

it('the root and server entries export the same names', () => {
	expect(importInNode('@showfm/embed').exports).toEqual(
		importInNode('@showfm/embed/server').exports
	);
});

describe.each(['@showfm/embed', '@showfm/embed/server'])('%s, booking, in plain Node', (entry) => {
	it('exports the booking constants and the keyed read, which works with a given fetch', () => {
		const script = `
			const entry = await import(${JSON.stringify(entry)});
			const asked = [];
			const read = (status, body) => entry.readBookingReceipt({
				ref: 'rcpt_abc',
				apiKey: 'key_test',
				fetch: async (url, init) => {
					asked.push([String(url), init.headers.Authorization]);
					return new Response(JSON.stringify(body), { status });
				}
			});
			console.log(JSON.stringify({
				host: entry.BOOKING_DEFAULT_HOST,
				contract: entry.BOOKING_CONTRACT,
				codes: entry.BOOKING_ERROR_CODES,
				found: await read(200, { data: { status: 'requested' } }),
				missing: await read(404, {}),
				asked,
				form: Object.keys(entry).filter((name) => /^Booking(Form|Receipt)$|^BOOKING_STRING/.test(name))
			}));
		`;
		const result = JSON.parse(
			execFileSync(process.execPath, ['--input-type=module', '-e', script], {
				cwd: ROOT,
				encoding: 'utf-8'
			})
		);
		expect(result.host).toBe('https://book.show.fm');
		expect(result.contract).toBe(1);
		expect(result.codes).toHaveLength(37);
		expect(new Set(result.codes).size).toBe(37);
		expect(result.codes).toEqual(
			expect.arrayContaining(['validation_failed', 'upgrade_required', 'internal_error'])
		);
		expect(result.found).toEqual({ status: 'ok', data: { status: 'requested' } });
		expect(result.missing).toEqual({ status: 'not-found' });
		expect(result.asked[0]).toEqual([
			'https://api.show.fm/v1/me/booking-receipts/rcpt_abc',
			'Bearer key_test'
		]);
		// The form itself is Svelte source (@showfm/embed/svelte), and its
		// strings stay in its own chunk: neither is exported here.
		expect(result.form).toEqual([]);
	});
});
