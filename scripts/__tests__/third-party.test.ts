/**
 * The third-party notices (scripts/third-party.mjs): which package a module
 * belongs to, what the notices carry, and that a package ships only once it
 * is in the reviewed list.
 * @vitest-environment node
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import {
	NOTICES_FILE,
	REVIEWED,
	banner,
	bundledPackages,
	describePackage,
	notices,
	packageDirectory,
	packagesIn
} from '../third-party.mjs';

const ROOT = process.cwd();
const HLS = resolve(ROOT, 'node_modules/hls.js');
const SVELTE = realpathSync(resolve(ROOT, 'node_modules/svelte'));
// Svelte's own dependency: installed beside it, not at the top.
const ESM_ENV = resolve(SVELTE, '../esm-env');
/** What the build records today, in short. */
const RECORD = {
	'dist/cdn/v1.js': [ESM_ENV, SVELTE],
	'dist/cdn/chunks/hls-AbCd1234.js': [HLS],
	'dist/cdn/chunks/play-AbCd1234.js': []
};

const made: string[] = [];
/** A package on disk that says of itself what `manifest` says. */
function fakePackage(manifest: Record<string, unknown>, files: Record<string, string> = {}) {
	const parent = mkdtempSync(join(tmpdir(), 'showfm-third-party-'));
	made.push(parent);
	const directory = join(parent, 'node_modules', String(manifest.name));
	mkdirSync(directory, { recursive: true });
	writeFileSync(join(directory, 'package.json'), JSON.stringify(manifest));
	for (const [file, text] of Object.entries(files)) writeFileSync(join(directory, file), text);
	return directory;
}
afterAll(() => {
	for (const directory of made) rmSync(directory, { recursive: true, force: true });
});

describe('the package a module belongs to', () => {
	it('is none for the package’s own source', () => {
		expect(packageDirectory(`${ROOT}/src/lib/element.ts`)).toBeNull();
		expect(packageDirectory(`${ROOT}/src/lib/booking/Fields.svelte?showfm-booking`)).toBeNull();
	});

	it('is the directory under the last node_modules, with or without a scope', () => {
		expect(
			packageDirectory(
				'/repo/node_modules/.pnpm/svelte@5.0.0/node_modules/svelte/src/internal/client/runtime.js'
			)
		).toBe('/repo/node_modules/.pnpm/svelte@5.0.0/node_modules/svelte');
		expect(packageDirectory('/repo/node_modules/@scope/name/dist/index.js?showfm-booking')).toBe(
			'/repo/node_modules/@scope/name'
		);
		expect(packageDirectory('C:\\repo\\node_modules\\hls.js\\dist\\hls.mjs')).toBe(
			'C:/repo/node_modules/hls.js'
		);
	});

	it.each([['\0commonjsHelpers.js'], ['/somewhere/else/file.js'], [`${ROOT}/vendor/copied.js`]])(
		'is refused for code from anywhere else: %j',
		(id) => {
			expect(() => packageDirectory(id)).toThrow('is neither this package');
		}
	);

	it('counts only the modules with code in the file', () => {
		expect(
			packagesIn({
				modules: {
					[`${HLS}/dist/hls.mjs`]: { renderedLength: 10 },
					[`${SVELTE}/src/index-client.js`]: { renderedLength: 0 },
					[`${ROOT}/src/lib/element.ts`]: { renderedLength: 5 }
				}
			})
		).toEqual([HLS]);
		expect(bundledPackages([`${HLS}/a.js`, `${HLS}/b.js`, `${ROOT}/src/x.ts`])).toEqual([HLS]);
	});
});

describe('what a package says of itself', () => {
	it('reads the name, the version, the licence and the source from the installed package', () => {
		const manifest = JSON.parse(readFileSync(join(HLS, 'package.json'), 'utf-8'));
		const described = describePackage(HLS);
		expect(described).toMatchObject({
			name: 'hls.js',
			version: manifest.version,
			license: 'Apache-2.0',
			source: 'https://github.com/video-dev/hls.js'
		});
		expect(described.texts).toEqual([
			{ file: 'LICENSE', text: readFileSync(join(HLS, 'LICENSE'), 'utf-8') }
		]);
	});

	it('gives a git address as an https one', () => {
		expect(describePackage(SVELTE).source).toBe('https://github.com/sveltejs/svelte');
	});

	it.each([
		['owner/name', 'https://github.com/owner/name'],
		['github:owner/name', 'https://github.com/owner/name'],
		['git://github.com/owner/name.git', 'https://github.com/owner/name'],
		['git@github.com:owner/name.git', 'https://github.com/owner/name'],
		['ssh://git@github.com/owner/name.git', 'https://github.com/owner/name'],
		['https://example.test/source', 'https://example.test/source']
	])('reads the source address %s', (repository, source) => {
		const directory = fakePackage(
			{ name: 'addressed', version: '1.0.0', license: 'MIT', repository },
			{ LICENSE: 'x' }
		);
		expect(describePackage(directory).source).toBe(source);
		const nested = fakePackage(
			{ name: 'addressed', version: '1.0.0', license: 'MIT', repository: { url: repository } },
			{ LICENSE: 'x' }
		);
		expect(describePackage(nested).source).toBe(source);
	});

	it('carries a NOTICE file where a package has one', () => {
		const directory = fakePackage(
			{ name: 'noticed', version: '1.0.0', license: 'MIT', homepage: 'https://example.test/n' },
			{ LICENSE: 'the licence', NOTICE: 'the notice', 'README.md': 'not this' }
		);
		expect(describePackage(directory).texts.map(({ file }) => file)).toEqual(['LICENSE', 'NOTICE']);
	});

	it.each([
		[
			'no licence file',
			{ name: 'bare', version: '1.0.0', license: 'MIT', homepage: 'https://e.test' },
			{}
		],
		[
			'no licence named',
			{ name: 'unnamed', version: '1.0.0', homepage: 'https://e.test' },
			{ LICENSE: 'x' }
		],
		[
			'no https address for its source',
			{ name: 'nowhere', version: '1.0.0', license: 'MIT' },
			{ LICENSE: 'x' }
		]
	])('refuses a package with %s', (_what, manifest, files) => {
		expect(() => describePackage(fakePackage(manifest, files))).toThrow(/third-party: /);
	});
});

describe('the notices', () => {
	const text = notices(RECORD);

	it('carry each package’s licence file exactly as installed', () => {
		expect(text).toContain(readFileSync(join(HLS, 'LICENSE'), 'utf-8'));
		expect(text).toContain(readFileSync(join(SVELTE, 'LICENSE.md'), 'utf-8'));
		expect(text).toContain(readFileSync(join(ESM_ENV, 'LICENSE'), 'utf-8'));
	});

	it('name each package with its installed version, source and licence, in order', () => {
		const version = (directory: string) =>
			JSON.parse(readFileSync(join(directory, 'package.json'), 'utf-8')).version;
		const heads = [...text.matchAll(/^={78}\n(.+)\nSource: (.+)\nLicence: (.+)\nIn: (.+)$/gm)].map(
			(match) => match.slice(1)
		);
		expect(heads).toEqual([
			[
				'esm-env ' + version(ESM_ENV),
				'https://github.com/benmccann/esm-env',
				'MIT',
				'dist/cdn/v1.js'
			],
			[
				'hls.js ' + version(HLS),
				'https://github.com/video-dev/hls.js',
				'Apache-2.0',
				// The file's hash is left out: it changes with every release.
				'dist/cdn/chunks/hls-*.js'
			],
			['svelte ' + version(SVELTE), 'https://github.com/sveltejs/svelte', 'MIT', 'dist/cdn/v1.js']
		]);
	});

	it('carry the Apache licence in full after a licence file that only names it', () => {
		const full = readFileSync(resolve(ROOT, 'scripts/licences/Apache-2.0.txt'), 'utf-8');
		expect(readFileSync(join(HLS, 'LICENSE'), 'utf-8')).not.toContain('TERMS AND CONDITIONS');
		expect(text).toContain(
			`The licence that file names (Apache-2.0), in full:\n${'-'.repeat(78)}\n${full}`
		);
		expect(text.split(full)).toHaveLength(2);
		// The copy kept in this repo is the text as apache.org publishes it.
		expect(createHash('sha256').update(full).digest('hex')).toBe(
			'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'
		);
	});

	it('do not repeat the licence in full after a licence file that holds it', () => {
		const full = readFileSync(resolve(ROOT, 'scripts/licences/Apache-2.0.txt'), 'utf-8');
		const whole = fakePackage(
			{ name: 'hls.js', version: '9.9.9', license: 'Apache-2.0', homepage: 'https://e.test/hls' },
			{ LICENSE: full }
		);
		const made = notices({
			'dist/cdn/v1.js': [ESM_ENV, SVELTE],
			'dist/cdn/chunks/hls-AbCd1234.js': [whole]
		});
		expect(made).toContain('hls.js 9.9.9');
		expect(made.split(full)).toHaveLength(2);
		expect(made).not.toContain('in full:');
	});

	it('are the same text every time, with no date in them', () => {
		expect(notices(RECORD)).toBe(text);
		expect(notices(Object.fromEntries(Object.entries(RECORD).reverse()))).toBe(text);
		expect(text).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
	});

	it('refuse a package that is bundled and not in the reviewed list', () => {
		// Named as a new package first, whatever else it lacks.
		const added = fakePackage({ name: 'left-out', version: '1.0.0', license: 'MIT' });
		expect(() => notices({ ...RECORD, 'dist/cdn/chunks/play-AbCd1234.js': [added] })).toThrow(
			'third-party: left-out (MIT) is now bundled. Read its licence, then list it in REVIEWED'
		);
	});

	it('refuse a reviewed package whose licence has changed', () => {
		const changed = fakePackage(
			{ name: 'svelte', version: '9.0.0', license: 'GPL-3.0-only', homepage: 'https://e.test/s' },
			{ LICENSE: 'x' }
		);
		expect(() => notices({ ...RECORD, 'dist/cdn/v1.js': [ESM_ENV, changed] })).toThrow(
			'third-party: svelte is now under GPL-3.0-only, and was read under MIT'
		);
	});

	it('refuse a reviewed package that is no longer bundled', () => {
		expect(() => notices({ 'dist/cdn/v1.js': [ESM_ENV, SVELTE] })).toThrow(
			'third-party: hls.js is no longer bundled. Take it out of REVIEWED'
		);
	});

	it('hold the reviewed list to the three packages that were read', () => {
		expect(REVIEWED).toEqual({ 'esm-env': 'MIT', 'hls.js': 'Apache-2.0', svelte: 'MIT' });
	});
});

describe('the comment that opens a file of third-party code', () => {
	it('names the package, its installed version, its licence, its source and the notices file', () => {
		const { version } = JSON.parse(readFileSync(join(HLS, 'package.json'), 'utf-8'));
		expect(banner([HLS])).toBe(
			`/*! hls.js ${version} | Apache-2.0 | https://github.com/video-dev/hls.js | Licence and notices: ${NOTICES_FILE}, next to v1.js */\n`
		);
		expect(NOTICES_FILE).toBe('THIRD-PARTY-NOTICES.txt');
	});
});
