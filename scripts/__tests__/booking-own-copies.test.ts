/**
 * The booking chunk holds its own copy of the pieces of Svelte's runtime
 * that v1.js does not (vite.cdn.config.ts, BOOKING_OWN_RUNTIME). A copy is
 * safe only while the module keeps no state the page needs one of, so this
 * holds each listed module to the module-level state that was read: an
 * upgrade of Svelte that adds some fails here, and is read again.
 * @vitest-environment node
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** What each copied module keeps at module level, as read. */
const REVIEWED: Record<string, string[]> = {
	// One detached text node, made on first use, that rows are parked on
	// while a list is reordered. A copy parks only its own rows on it.
	'svelte/src/internal/client/dom/blocks/each.js': ['offscreen_anchor'],
	'svelte/src/internal/client/dom/blocks/snippet.js': []
};

const config = readFileSync('vite.cdn.config.ts', 'utf-8');
const listed = [
	.../const BOOKING_OWN_RUNTIME = \[([\s\S]*?)\];/.exec(config)![1].matchAll(/'([^']+)'/g)
].map((match) => match[1]);

/** Module-level bindings that can change: `let` and `var`, exported or not. */
function moduleState(source: string): string[] {
	return [...source.matchAll(/^(?:export\s+)?(?:let|var)\s+([A-Za-z_$][\w$]*)/gm)].map(
		(match) => match[1]
	);
}

/** Module-level collections: a `const` that is a Map, a Set or a list to fill. */
function moduleCollections(source: string): string[] {
	return [
		...source.matchAll(
			/^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:new\s+(?:Weak)?(?:Map|Set)\b|\[\s*\]|\{\s*\})/gm
		)
	].map((match) => match[1]);
}

describe("the booking chunk's own copies of the runtime", () => {
	it('are the modules that were read', () => {
		expect([...listed].sort()).toEqual(Object.keys(REVIEWED).sort());
	});

	it.each(Object.entries(REVIEWED))('%s keeps only what was read', (path, state) => {
		const source = readFileSync(`node_modules/${path}`, 'utf-8');
		expect(moduleState(source)).toEqual(state);
		expect(moduleCollections(source)).toEqual([]);
	});

	it('would notice state: the scheduler and the signals keep some', () => {
		// The control: modules that must never be copied do keep state.
		for (const path of [
			'svelte/src/internal/client/reactivity/batch.js',
			'svelte/src/internal/client/runtime.js'
		]) {
			expect(moduleState(readFileSync(`node_modules/${path}`, 'utf-8')).length).toBeGreaterThan(0);
		}
	});

	it('the build refuses a copy of any other module', () => {
		expect(config).toMatch(/throw new Error\(\s*`booking-own-copies: /);
		expect(config).toMatch(
			/BOOKING_OWN_SOURCE\.test\(path\) \|\| BOOKING_OWN_RUNTIME\.some\(\(own\) => path\.endsWith\(own\)\)/
		);
	});
});
