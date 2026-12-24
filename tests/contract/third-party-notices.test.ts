/**
 * The third-party notices in the built files.
 *
 * dist/cdn/THIRD-PARTY-NOTICES.txt travels with the files of dist/cdn/, in
 * the npm package and wherever a site hosts them. It carries the licence of
 * every package with code in a shipped file, as that package is installed
 * here, so a bump of one cannot leave it behind: this fails when the text
 * or a version differs.
 * @vitest-environment node
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REVIEWED } from '../../scripts/third-party.mjs';

const ROOT = resolve(__dirname, '../..');
const CDN = resolve(ROOT, 'dist/cdn');
const NOTICES = readFileSync(resolve(CDN, 'THIRD-PARTY-NOTICES.txt'), 'utf-8');
const CHUNKS = readdirSync(resolve(CDN, 'chunks')).filter((file) => file.endsWith('.js'));
const HLS_CHUNK = CHUNKS.find((file) => file.startsWith('hls-'))!;
const HLS_CODE = readFileSync(resolve(CDN, 'chunks', HLS_CHUNK), 'utf-8');

const HLS = resolve(ROOT, 'node_modules/hls.js');
const SVELTE = realpathSync(resolve(ROOT, 'node_modules/svelte'));
const ESM_ENV = resolve(SVELTE, '../esm-env');
const installed = (directory: string) =>
	JSON.parse(readFileSync(join(directory, 'package.json'), 'utf-8')) as { version: string };

/** Each package the notices name, as `name version`. */
const NAMED = [...NOTICES.matchAll(/^={78}\n(\S+) (\S+)\nSource: /gm)].map(([, name, version]) => ({
	name,
	version
}));

describe('the third-party notices', () => {
	it('carry hls.js’s licence file exactly as the installed package has it', () => {
		expect(NOTICES).toContain(readFileSync(join(HLS, 'LICENSE'), 'utf-8'));
	});

	it('name the version of hls.js that is installed, which is the one in the chunk', () => {
		const { version } = installed(HLS);
		expect(NAMED).toContainEqual({ name: 'hls.js', version });
		// hls.js carries its own version as a string.
		expect(HLS_CODE).toContain(`="${version}"`);
		expect(NOTICES).toContain('Source: https://github.com/video-dev/hls.js\nLicence: Apache-2.0\n');
	});

	it('carry the Apache licence in full', () => {
		expect(NOTICES).toContain(
			readFileSync(resolve(ROOT, 'scripts/licences/Apache-2.0.txt'), 'utf-8')
		);
	});

	it('carry the licence files of Svelte and of esm-env as installed, with their versions', () => {
		expect(NOTICES).toContain(readFileSync(join(SVELTE, 'LICENSE.md'), 'utf-8'));
		expect(NOTICES).toContain(readFileSync(join(ESM_ENV, 'LICENSE'), 'utf-8'));
		expect(NAMED).toContainEqual({ name: 'svelte', version: installed(SVELTE).version });
		expect(NAMED).toContainEqual({ name: 'esm-env', version: installed(ESM_ENV).version });
	});

	it('name exactly the packages that were read, each once', () => {
		expect(NAMED.map(({ name }) => name).sort()).toEqual(Object.keys(REVIEWED).sort());
	});

	it('say which shipped files each package’s code is in', () => {
		expect(NOTICES).toContain('Licence: Apache-2.0\nIn: dist/cdn/chunks/hls-*.js\n');
		const svelteIn = /^svelte .+\nSource: .+\nLicence: MIT\nIn: (.+)$/m
			.exec(NOTICES)![1]
			.split(', ');
		expect(svelteIn).toContain('dist/cdn/v1.js');
		expect(svelteIn).toContain('dist/index.js');
	});
});

describe('the comment at the top of the hls.js chunk', () => {
	it('names hls.js, its version, its licence and the notices file', () => {
		expect(HLS_CODE.split('\n')[0]).toBe(
			`/*! hls.js ${installed(HLS).version} | Apache-2.0 | https://github.com/video-dev/hls.js | Licence and notices: THIRD-PARTY-NOTICES.txt, next to v1.js */`
		);
	});

	it('is followed by the chunk as it registers itself', () => {
		expect(HLS_CODE.split('\n')[1]).toMatch(/^\(globalThis\[Symbol\.for\("showfm\.chunks\.v1"\)\]/);
	});

	it('is on no other script, whose budgets have no room for one', () => {
		const others = [
			'v1.js',
			'click-loader.js',
			'click-loader-local.js',
			...CHUNKS.filter((file) => file !== HLS_CHUNK).map((file) => `chunks/${file}`)
		];
		for (const file of others) {
			expect(readFileSync(resolve(CDN, file), 'utf-8'), file).not.toContain('/*!');
		}
	});
});

describe('the package npm would publish', () => {
	it('holds the notices next to v1.js, and LICENSE is the package’s own', () => {
		const packed = (
			JSON.parse(
				execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
					cwd: ROOT,
					encoding: 'utf-8'
				})
			) as { files: { path: string }[] }[]
		)[0].files.map((file) => file.path);
		expect(packed).toContain('dist/cdn/THIRD-PARTY-NOTICES.txt');
		expect(packed).toContain('dist/cdn/v1.js');
		expect(packed).toContain('LICENSE');
		expect(readFileSync(resolve(ROOT, 'LICENSE'), 'utf-8')).toMatch(/^MIT License\n/);
	});
});
