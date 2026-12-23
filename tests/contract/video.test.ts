/**
 * The video mode in the built files.
 *
 * - v1.js carries none of it beyond the stage: the video's controls, its
 *   strings (in every language) and the fall back to the audio are the video
 *   chunk's, and hls.js is a chunk of its own that only the video chunk asks
 *   for. v1.js does carry the More menu's Report, which audio has too.
 * - hls.js shares nothing with v1.js, so it can load on its own.
 * - The npm root inlines every chunk but hls.js and the booking form: it registers a stand-in
 *   whose `load()` imports the chunk file, so an audio-only bundle never
 *   carries hls.js. The stand-in gives the real module.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIST = resolve(__dirname, '../../dist');
const V1 = readFileSync(resolve(DIST, 'cdn/v1.js'), 'utf-8');
const ROOT = readFileSync(resolve(DIST, 'index.js'), 'utf-8');
const CHUNKS = readdirSync(resolve(DIST, 'cdn/chunks')).filter((file) => file.endsWith('.js'));
const VIDEO = CHUNKS.find((file) => file.startsWith('video-'))!;
const HLS = CHUNKS.find((file) => file.startsWith('hls-'))!;
const read = (file: string) => readFileSync(resolve(DIST, 'cdn/chunks', file), 'utf-8');
const REGISTRY = Symbol.for('showfm.chunks.v1');
// The specifier is a variable so type-checking does not need dist/ to exist:
// CI runs svelte-check before the build.
const BUILT_ENTRY = '../../dist/index.js';

type Factory = (require: (name: string) => unknown, exports: Record<string, unknown>) => void;

describe('the video chunk', () => {
	it('is what v1.js loads, and it loads hls.js', () => {
		expect(V1).toContain(`./chunks/${VIDEO}`);
		expect(V1).not.toContain(`chunks/${HLS}`);
		expect(read(VIDEO)).toContain(`./chunks/${HLS}`);
	});

	it('carries the video strings in every language; v1.js carries none', () => {
		const source = read(VIDEO);
		for (const text of [
			'Picture in picture',
			'Exit full screen',
			'Captions on',
			'The video can’t play right now. Here’s the audio.',
			'Bild-im-Bild',
			'Sous-titres activés'
		]) {
			expect(source).toContain(text);
			expect(V1).not.toContain(text);
		}
	});

	it('leaves the Report item, which audio has too, in v1.js', () => {
		expect(V1).toContain('Report this episode');
		expect(V1).toContain('More options');
	});

	it('registers its factory under the shared registry', () => {
		const registry: Record<string, unknown> = {};
		new Function('globalThis', read(VIDEO))({ [REGISTRY]: registry });
		expect(Object.keys(registry)).toEqual([`chunks/${VIDEO}`]);
	});
});

describe('the hls.js chunk', () => {
	it('stands alone: it takes nothing from v1.js', () => {
		const registry: Record<string, Factory> = {};
		new Function('globalThis', read(HLS))({ [REGISTRY]: registry });
		const exported: Record<string, unknown> = {};
		registry[`chunks/${HLS}`](() => {
			throw new Error('hls.js asked v1.js for something');
		}, exported);
		const Hls = exported.default as { isSupported: () => boolean; version: string };
		expect(typeof Hls).toBe('function');
		expect(typeof Hls.isSupported).toBe('function');
		expect(Hls.version).toMatch(/^1\.\d+\.\d+$/);
	});
});

describe('the npm root', () => {
	it('inlines every chunk but hls.js and the booking form', () => {
		for (const file of CHUNKS) {
			// The booking form is deferred as well (booking.test.ts).
			if (file === HLS || file.startsWith('booking-')) continue;
			expect(ROOT, file).toContain(read(file).trimEnd());
		}
		expect(ROOT).not.toContain(read(HLS).trimEnd().slice(0, 4000));
		expect(ROOT.length).toBeLessThan(read(HLS).length);
	});

	it('registers a stand-in for hls.js that imports the chunk file on demand', async () => {
		expect(ROOT).toContain(`import("./cdn/chunks/${HLS}")`);
		const registry = ((globalThis as unknown as Record<symbol, Record<string, Factory>>)[
			REGISTRY
		] ??= {});
		await import(/* @vite-ignore */ BUILT_ENTRY);
		const standIn: Record<string, unknown> = {};
		registry[`chunks/${HLS}`](() => ({}), standIn);
		expect(standIn.default).toBeUndefined();
		const load = standIn.load as () => Promise<Record<string, unknown>>;
		const loaded = await load();
		expect(typeof loaded.default).toBe('function');
		// Loaded once: a second call gives the same module.
		expect(await load()).toBe(loaded);
	});
});
