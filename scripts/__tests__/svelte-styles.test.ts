/**
 * The classic script's build sends each component's CSS where all of an
 * element's CSS goes, by rewriting one statement of Svelte's runtime
 * (vite.cdn.config.ts, adoptedStyles). It is written for one exact file:
 * this holds the installed Svelte to it, so an upgrade that changes the file
 * fails here, and append_styles is read again before the pin is moved.
 * @vitest-environment node
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const config = readFileSync('vite.cdn.config.ts', 'utf-8');
const path = /const SVELTE_CSS = '([^']+)';/.exec(config)![1];
const pinned = /const SVELTE_CSS_SHA256 = '([0-9a-f]{64})';/.exec(config)![1];
const source = readFileSync(`node_modules/${path}`, 'utf-8');

describe('Svelte’s append_styles, as the build rewrites it', () => {
	it('is the file the rewrite was written for', () => {
		expect(createHash('sha256').update(source).digest('hex')).toBe(pinned);
	});

	it('makes its <style> element in one place, which the rewrite replaces', () => {
		expect(source.match(/create_element\('style'\)/g)).toHaveLength(1);
		expect(source).toContain(
			[
				"\t\t\tconst style = create_element('style');",
				'\t\t\tstyle.id = css.hash;',
				'\t\t\tstyle.textContent = css.code;',
				'',
				'\t\t\ttarget.appendChild(style);'
			].join('\n')
		);
		// The one check before it: a root holds a component's CSS once.
		expect(source).toContain("if (!target.querySelector('#' + css.hash)) {");
	});

	it('is the only place in the client runtime that makes a <style> element', () => {
		const client = 'node_modules/svelte/src/internal/client';
		const makers = (readdirSync(client, { recursive: true }) as string[])
			.filter((file) => file.endsWith('.js'))
			.filter((file) =>
				/create_element\(\s*['"]style['"]\s*\)|createElement\(\s*['"]style['"]\s*\)/.test(
					readFileSync(`${client}/${file}`, 'utf-8')
				)
			);
		expect(makers).toEqual(['dom/css.js']);
	});
});
