/**
 * The third-party notices (scripts/third-party.mjs): which package a module
 * belongs to, which packages are compiled into a ready-made bundle, what the
 * notices carry (licences, notices and remarks of origin in the code), and
 * that code ships only once it is in the reviewed lists.
 * @vitest-environment node
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
	NOTICES_READ,
	ORIGINS_READ,
	REVIEWED,
	compiledInto,
	describePackage,
	importedByValue,
	licencesToAdd,
	modulesIn,
	notices,
	noticesInCode,
	originsInCode,
	originsOf,
	packageDirectory,
	textHash,
	thirdPartyModules
} from '../third-party.mjs';

const ROOT = process.cwd();
const installed = (name: string) => resolve(ROOT, 'node_modules', name);
const HLS = installed('hls.js');
const HLS_MODULE = join(HLS, 'dist/hls.mjs');
const SVELTE = realpathSync(installed('svelte'));
// Svelte's own dependency: installed beside it, not at the top.
const ESM_ENV = resolve(SVELTE, '../esm-env');
const SVELTE_MODULE = join(SVELTE, 'src/internal/client/runtime.js');
// The module of Svelte's in which a comment says where a function came from.
const SVELTE_UTILS = join(SVELTE, 'src/internal/shared/utils.js');
const ESM_ENV_MODULE = join(ESM_ENV, 'false.js');
/** The files of hls.js's source in which a comment says where code came from, in the bundle's order. */
const HLS_ORIGINS = [
	'src/utils/ewma.ts',
	'src/utils/ewma-bandwidth-estimator.ts',
	'src/utils/codecs.ts',
	'src/controller/abr-controller.ts',
	'src/utils/attr-list.ts',
	'src/utils/vttparser.ts',
	'src/utils/hash.ts'
];
/** The telling lines of what a list holds as read. */
const linesOf = (read: { lines: string[] }[]) => read.map(({ lines }) => lines);
/** A stand-in for hls.js with the six compiled in, whose bundled file is `code`. */
const hlsWith = (code: string) =>
	fakePackage(
		{
			name: 'hls.js',
			version: '9.9.9',
			license: 'Apache-2.0',
			homepage: 'https://e.test/h',
			devDependencies: Object.fromEntries(INSIDE.map((name) => [name, version(installed(name))]))
		},
		{
			LICENSE: 'x',
			'dist/hls.mjs': code,
			'src/hls.ts': INSIDE.map((name) => `import x from '${name}';`).join('\n')
		}
	);
/** The packages compiled into hls.js. */
const INSIDE = [
	'@svta/cml-cmcd',
	'@svta/cml-id3',
	'@svta/cml-structured-field-values',
	'@svta/cml-utils',
	'eventemitter3',
	'url-toolkit'
];
const manifestOf = (directory: string) =>
	JSON.parse(readFileSync(join(directory, 'package.json'), 'utf-8'));
const version = (directory: string) => manifestOf(directory).version as string;
const APACHE = readFileSync(resolve(ROOT, 'scripts/licences/Apache-2.0.txt'), 'utf-8');

/** What the build records today, in short. */
const RECORD = {
	'dist/cdn/v1.js': [ESM_ENV_MODULE, SVELTE_MODULE, SVELTE_UTILS],
	'dist/cdn/chunks/hls-AbCd1234.js': [HLS_MODULE],
	'dist/cdn/chunks/play-AbCd1234.js': []
};

const made: string[] = [];
/**
 * A package on disk that says of itself what `manifest` says, under a
 * `node_modules` of its own. Gives its directory.
 */
function fakePackage(manifest: Record<string, unknown>, files: Record<string, string> = {}) {
	const parent = mkdtempSync(join(tmpdir(), 'showfm-third-party-'));
	made.push(parent);
	const directory = join(parent, 'node_modules', String(manifest.name));
	mkdirSync(directory, { recursive: true });
	writeFileSync(join(directory, 'package.json'), JSON.stringify(manifest));
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(dirname(join(directory, file)), { recursive: true });
		writeFileSync(join(directory, file), text);
	}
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

	it('counts only the third-party modules with code in the file, each once, without its query', () => {
		expect(
			modulesIn({
				modules: {
					[HLS_MODULE]: { renderedLength: 10 },
					[`${SVELTE_MODULE}?showfm-booking`]: { renderedLength: 3 },
					[`${SVELTE}/src/index-client.js`]: { renderedLength: 0 },
					[`${ROOT}/src/lib/element.ts`]: { renderedLength: 5 }
				}
			})
		).toEqual([HLS_MODULE, SVELTE_MODULE].sort());
		expect(thirdPartyModules([`${HLS}/a.js`, `${HLS}/a.js?x`, `${ROOT}/src/x.ts`])).toEqual([
			`${HLS}/a.js`
		]);
	});
});

describe('what a package says of itself', () => {
	it('reads the name, the version, the licence and the source from the installed package', () => {
		const described = describePackage(HLS);
		expect(described).toMatchObject({
			name: 'hls.js',
			version: version(HLS),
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

	it('carries every file at the top of a package that holds a licence or a notice, and no code', () => {
		const carried = [
			'AUTHORS',
			'COPYING',
			'COPYRIGHT',
			'LICENCE.md',
			'LICENSE',
			'LICENSE-APACHE',
			'LICENSE-MIT.txt',
			'NOTICE',
			'NOTICES.md',
			'PATENTS',
			'THIRD-PARTY-NOTICES.txt',
			'ThirdPartyNotices.txt'
		];
		const left = ['README.md', 'CHANGELOG.md', 'license.js', 'licenses.json', 'notice.d.ts'];
		const directory = fakePackage(
			{ name: 'many', version: '1.0.0', license: 'MIT', homepage: 'https://example.test/m' },
			{
				...Object.fromEntries([...carried, ...left].map((file) => [file, `the text of ${file}`])),
				// A directory with such a name is not a file to carry.
				'licenses/inner.txt': 'x'
			}
		);
		expect(describePackage(directory).texts).toEqual(
			[...carried].sort().map((file) => ({ file, text: `the text of ${file}` }))
		);
	});

	it.each([
		[
			'no licence file',
			{ name: 'bare', version: '1.0.0', license: 'MIT', homepage: 'https://e.test' },
			{ NOTICE: 'a notice alone is not a licence' }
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

describe('the packages a source file imports by value', () => {
	it('are those of every import, re-export, import() and require() that is not of types alone', () => {
		expect(
			importedByValue(
				[
					"import EventEmitter from 'eventemitter3';",
					"import { buildAbsoluteURL } from 'url-toolkit';",
					"import * as cmcd from '@svta/cml-cmcd';",
					"import {\n\ttoArrayBuffer,\n\ttype Id3Frame\n} from '@svta/cml-id3/sub/path';",
					"export { uuid } from '@svta/cml-utils';",
					"import 'side-effect';",
					"const lazy = import('lazy-one');",
					"const old = require('old-one');",
					"import type { Cmcd } from 'types-only';",
					"export type { Thing } from 'types-only-too';",
					"import { local } from './local';",
					"import path from 'node:path';",
					"import up from '../up';"
				].join('\n')
			)
		).toEqual([
			'@svta/cml-cmcd',
			'@svta/cml-id3',
			'@svta/cml-utils',
			'eventemitter3',
			'lazy-one',
			'old-one',
			'side-effect',
			'url-toolkit'
		]);
	});
});

describe('the packages compiled into a ready-made bundle', () => {
	it('are, for the installed hls.js, the six it pins, each installed here at that version', () => {
		const inside = compiledInto(HLS, [HLS_MODULE]);
		expect(inside.map((directory) => manifestOf(directory).name).sort()).toEqual(INSIDE);
		const pins = manifestOf(HLS).devDependencies;
		for (const directory of inside) {
			const { name, version: found } = manifestOf(directory);
			expect(found, name).toBe(pins[name]);
		}
	});

	/** A stand-in for hls.js whose source imports `imports`, pinning `pins`. */
	const bundle = (imports: string[], pins: Record<string, string>, extra = {}) =>
		fakePackage(
			{ name: 'hls.js', version: '9.9.9', license: 'Apache-2.0', devDependencies: pins },
			{
				'src/hls.ts': imports.map((name) => `import x from '${name}';`).join('\n'),
				'src/README.md': "import x from 'not-code';",
				...extra
			}
		);
	const pinned = (name: string) => version(installed(name));

	it('are found from what its source imports by value, with what those depend on in turn', () => {
		// cml-cmcd alone is imported; its peers come with it.
		const names = ['@svta/cml-cmcd', '@svta/cml-structured-field-values', '@svta/cml-utils'];
		const directory = bundle(
			['@svta/cml-cmcd'],
			Object.fromEntries(names.map((name) => [name, pinned(name)]))
		);
		expect(
			compiledInto(directory, [])
				.map((inside) => manifestOf(inside).name)
				.sort()
		).toEqual(names);
	});

	it.each([
		['../node_modules/eventemitter3/index.js'],
		// As hls.js's own map writes them.
		['node_modules/eventemitter3/index.js'],
		['../node_modules/.pnpm/eventemitter3@5.0.4/node_modules/eventemitter3/index.js'],
		['..\\node_modules\\eventemitter3\\index.js']
	])('are found from the bundle’s source map as well: %s', (source) => {
		const directory = bundle(
			[],
			{ eventemitter3: pinned('eventemitter3') },
			{
				'dist/hls.mjs': '',
				'dist/hls.mjs.map': JSON.stringify({ sources: ['../src/hls.ts', source] })
			}
		);
		expect(compiledInto(directory, [join(directory, 'dist/hls.mjs')])).toEqual([
			installed('eventemitter3')
		]);
	});

	it('are the same six for the installed hls.js from its source alone, and from its source map alone', () => {
		// Its source alone: no bundled file is given, so no map is read.
		expect(
			compiledInto(HLS, [])
				.map((inside) => manifestOf(inside).name)
				.sort()
		).toEqual(INSIDE);
		// Its map alone: a stand-in with hls.js's pins and map, and a source that imports nothing.
		const directory = bundle(
			[],
			Object.fromEntries(INSIDE.map((name) => [name, manifestOf(HLS).devDependencies[name]])),
			{ 'dist/hls.mjs': '', 'dist/hls.mjs.map': readFileSync(`${HLS_MODULE}.map`, 'utf-8') }
		);
		expect(
			compiledInto(directory, [join(directory, 'dist/hls.mjs')])
				.map((inside) => manifestOf(inside).name)
				.sort()
		).toEqual(INSIDE);
	});

	it('leave out a peer that is optional', () => {
		const root = dirname(dirname(fakePackage({ name: 'root-of-fakes', version: '1.0.0' })));
		const place = (manifest: Record<string, unknown>) => {
			const directory = join(root, 'node_modules', String(manifest.name));
			mkdirSync(directory, { recursive: true });
			writeFileSync(join(directory, 'package.json'), JSON.stringify(manifest));
		};
		place({
			name: 'outer',
			version: '1.0.0',
			license: 'MIT',
			dependencies: { needed: '1.0.0' },
			peerDependencies: { wanted: '1.0.0', maybe: '1.0.0' },
			peerDependenciesMeta: { maybe: { optional: true } }
		});
		place({ name: 'needed', version: '1.0.0', license: 'MIT' });
		place({ name: 'wanted', version: '1.0.0', license: 'MIT' });
		const directory = bundle(['outer'], { outer: '1.0.0', needed: '1.0.0', wanted: '1.0.0' });
		expect(compiledInto(directory, [], root).map((inside) => manifestOf(inside).name)).toEqual([
			'outer',
			'needed',
			'wanted'
		]);
	});

	it('refuse one that the bundle pins to no one version', () => {
		expect(() => compiledInto(bundle(['eventemitter3'], { eventemitter3: '^5.0.4' }), [])).toThrow(
			'third-party: hls.js has eventemitter3 compiled into it and pins no one version of it (^5.0.4)'
		);
		expect(() => compiledInto(bundle(['eventemitter3'], {}), [])).toThrow('pins no one version');
	});

	it('refuse one that is installed here at another version, and say how to put that right', () => {
		expect(() => compiledInto(bundle(['eventemitter3'], { eventemitter3: '9.9.9' }), [])).toThrow(
			`third-party: hls.js has eventemitter3 9.9.9 compiled into it, and ${pinned('eventemitter3')} is installed here. Run: pnpm add -D -E eventemitter3@9.9.9`
		);
	});

	it('refuse one that is not installed here', () => {
		expect(() => compiledInto(bundle(['not-here'], { 'not-here': '1.0.0' }), [])).toThrow(
			'third-party: hls.js has not-here 1.0.0 compiled into it, and no copy is installed here. Run: pnpm add -D -E not-here@1.0.0'
		);
	});

	it('are none for a package that is not such a bundle, whatever its source imports', () => {
		expect(compiledInto(SVELTE, [SVELTE_MODULE])).toEqual([]);
	});

	it('refuse a package whose bundled file’s source map names another, until it is listed as a bundle', () => {
		const directory = fakePackage(
			{ name: 'quiet-bundle', version: '1.0.0', license: 'MIT' },
			{
				'dist/index.js': '',
				'dist/index.js.map': JSON.stringify({
					sources: ['../src/index.ts', '../node_modules/@scope/inner/index.js']
				})
			}
		);
		expect(() => compiledInto(directory, [join(directory, 'dist/index.js')])).toThrow(
			'third-party: quiet-bundle has @scope/inner compiled into it. List it in PREBUILT'
		);
	});
});

describe('the notices that stand in code', () => {
	it('are the comments with a line that names a holder and a year, whole and in order', () => {
		const found = noticesInCode(
			[
				'/* util.js',
				' *',
				' * Copyright (C) 1999 Someone <someone@example.test>',
				' * This library is free.',
				' */',
				'function a() {}',
				'// before the license request is generated',
				'function b() {}',
				'  // copyright sign',
				'/**',
				' * (c) 2015-2016, Some Forum. All rights reserved.',
				' */',
				'/* Copyright 2001 One Line */',
				'  // Copyright 2013 Line Comment Contributors',
				'  // Licensed under the Apache License',
				'const year = "Copyright 2020 in a string";'
			].join('\n')
		);
		expect(found.map(({ lines }) => lines)).toEqual([
			['Copyright (C) 1999 Someone <someone@example.test>'],
			['(c) 2015-2016, Some Forum. All rights reserved.'],
			['Copyright 2001 One Line'],
			['Copyright 2013 Line Comment Contributors']
		]);
		expect(found[0].comment).toBe(
			'/* util.js\n *\n * Copyright (C) 1999 Someone <someone@example.test>\n * This library is free.\n */'
		);
		expect(found[3].comment).toBe(
			'  // Copyright 2013 Line Comment Contributors\n  // Licensed under the Apache License'
		);
	});

	it('carry the comment lines directly before them that give an address, and no others', () => {
		const notice = '/* util.js\n * Copyright (C) 1999 Someone\n */';
		const carried = (before: string) => noticesInCode(`a();\n${before}${notice}\nb();\n`)[0];
		// The last lines of a run that each give an address, as they stand.
		expect(
			carried('// a remark above\n// http://example.test/q/1\n  // https://example.test/util.txt\n')
		).toEqual({
			comment: `// http://example.test/q/1\n  // https://example.test/util.txt\n${notice}`,
			lines: [
				'http://example.test/q/1',
				'https://example.test/util.txt',
				'Copyright (C) 1999 Someone'
			]
		});
		// Indentation between the two is part of what is carried.
		expect(carried('\t// see https://example.test/a\n\t').comment).toBe(
			`\t// see https://example.test/a\n\t${notice}`
		);
		// A block comment that gives an address, whole, with its addresses as the lines read.
		expect(carried('/*\n * From the page at\n * https://example.test/b\n */\n')).toEqual({
			comment: `/*\n * From the page at\n * https://example.test/b\n */\n${notice}`,
			lines: ['https://example.test/b', 'Copyright (C) 1999 Someone']
		});
		// Not carried: no address in the last line, a line between, code between, another notice.
		const alone = { comment: notice, lines: ['Copyright (C) 1999 Someone'] };
		expect(carried('// https://example.test/a\n// what follows is a helper\n')).toEqual(alone);
		expect(carried('// https://example.test/a\n\n')).toEqual(alone);
		expect(carried('// https://example.test/a\nc();\n')).toEqual(alone);
		expect(carried('/* no address here */\n')).toEqual(alone);
		expect(carried('')).toEqual(alone);
		expect(
			noticesInCode(`/* Copyright 2001 First, https://example.test/first */\n${notice}\n`)
		).toEqual([
			{
				comment: '/* Copyright 2001 First, https://example.test/first */',
				lines: ['Copyright 2001 First, https://example.test/first']
			},
			alone
		]);
	});

	it.each([
		['/** @license Some Library v1 */', ['@license Some Library v1']],
		['/* @preserve this */', ['@preserve this']],
		['// SPDX-License-Identifier: MIT', ['SPDX-License-Identifier: MIT']],
		[
			'/*\n * A thing.\n * Licensed under the BSD 3-Clause licence by Example Holder\n */',
			['Licensed under the BSD 3-Clause licence by Example Holder']
		],
		['// Example Holder. All rights reserved.', ['Example Holder. All rights reserved.']],
		[
			'/*\n * Permission is hereby granted, free of charge, to any person\n */',
			['Permission is hereby granted, free of charge, to any person']
		],
		[
			'// Redistribution and use in source and binary forms',
			['Redistribution and use in source and binary forms']
		],
		// Words that run over a line end: held by the comment's first line.
		['/*\n * A library.\n * Permission is hereby\n * granted to anyone.\n */', ['A library.']],
		// Kept through a minifier by its opening mark, whatever it says.
		[
			'/*! example-lib | (c) Example Holder | MIT licence */',
			['! example-lib | (c) Example Holder | MIT licence']
		]
	])(
		'are also the comments that speak of a licence without a holder and a year: %j',
		(comment, lines) => {
			expect(noticesInCode(`a();\n${comment}\nb();\n`)).toEqual([{ comment, lines }]);
			// And such a comment is not a remark of origin as well, even with a line that says an origin.
			const withOrigin = comment.startsWith('//')
				? `${comment}\n// adapted from https://e.test/x`
				: comment.replace(/\s*\*\/$/, '\n * adapted from https://e.test/x\n */');
			expect(noticesInCode(`${withOrigin}\n`)).toHaveLength(1);
			expect(originsInCode(`${withOrigin}\n`)).toEqual([]);
		}
	);

	it('are three in the installed hls.js, the ones that were read, the first with the two addresses before it', () => {
		const found = noticesInCode(readFileSync(HLS_MODULE, 'utf-8'));
		expect(found).toHaveLength(3);
		expect(found.map(({ lines }) => lines)).toEqual(linesOf(NOTICES_READ['hls.js']));
		expect(found.map(({ comment }) => textHash(comment))).toEqual(
			NOTICES_READ['hls.js'].map(({ sha256 }) => sha256)
		);
		expect(found[0].comment.split('\n').slice(0, 3)).toEqual([
			'// http://stackoverflow.com/questions/8936984/uint8array-to-string-in-javascript/22373197',
			'// http://www.onicos.com/staff/iz/amuse/javascript/expert/utf.txt',
			'/* utf.js - UTF-8 <=> UTF-16 convertion'
		]);
		expect(found[1].comment.startsWith('/**\n * Copyright 2013 vtt.js Contributors\n')).toBe(true);
		expect(found[2].comment.startsWith('/**\n *\n')).toBe(true);
		expect(found[2].comment).toContain('Redistributions in binary form must reproduce');
	});

	it('are none in the modules of Svelte and esm-env', () => {
		expect(noticesInCode(readFileSync(SVELTE_MODULE, 'utf-8'))).toEqual([]);
		expect(noticesInCode(readFileSync(ESM_ENV_MODULE, 'utf-8'))).toEqual([]);
	});
});

describe('the remarks of origin that stand in code', () => {
	it('are the comments that say where code came from, whole and in order, and not the notices', () => {
		const found = originsInCode(
			[
				'// adapted from https://example.test/a.js',
				'class A {}',
				'/*',
				' * A thing',
				' *  - heavily inspired from another-player',
				' */',
				'  // From https://example.test/hash',
				'  // and a second line of the same comment',
				'function hash() {}',
				'/*',
				' * Source: https://example.test/dist/v.js',
				' */',
				'/**',
				' * Copyright (c) 2015 Some Forum',
				' * This code was ported from the other project',
				' */',
				'// fired when data have been extracted from fragment',
				'// updated based on previous details',
				'// https://example.test/a/bare/address',
				'// see https://example.test/issues/1',
				'// the value is derived here',
				'const text = "taken from a string";'
			].join('\n')
		);
		expect(found.map(({ lines }) => lines)).toEqual([
			['adapted from https://example.test/a.js'],
			['heavily inspired from another-player'],
			['From https://example.test/hash'],
			['Source: https://example.test/dist/v.js']
		]);
		expect(found[1].comment).toBe(
			'/*\n * A thing\n *  - heavily inspired from another-player\n */'
		);
		expect(found[2].comment).toBe(
			'  // From https://example.test/hash\n  // and a second line of the same comment'
		);
	});

	it.each([
		['ported from the other project'],
		['inspired by another player'],
		['derived from a library'],
		['taken from somewhere'],
		['borrowed from a friend'],
		['copied from a gist'],
		['forked from upstream'],
		['follow algorithm captured from another-player :'],
		['captured by a tool of theirs'],
		['this is a port of some-project, https://example.test/p'],
		['based on https://example.test/x (MIT)'],
		['source: http://example.test/x']
	])('are told by the words: %s', (words) => {
		expect(originsInCode(`// ${words}\n`).flatMap(({ lines }) => lines)).toEqual([words]);
	});

	it.each([
		['updated based on previous details'],
		['based on the level, see the notes'],
		['the viewport of the player'],
		['with the support of the browser'],
		['captured frames are dropped']
	])('are not told by the words: %s', (words) => {
		expect(originsInCode(`// ${words}\n`)).toEqual([]);
	});

	it('are seven in the installed hls.js, the ones that were read, each found again in its source', () => {
		const found = originsOf(HLS, [HLS_MODULE]);
		expect(found.map(({ lines }) => lines)).toEqual(linesOf(ORIGINS_READ['hls.js']));
		expect(found.map(({ comment }) => textHash(comment))).toEqual(
			ORIGINS_READ['hls.js'].map(({ sha256 }) => sha256)
		);
		// The one that stands inside a function is carried with its indentation, all six lines.
		expect(found[3].comment.split('\n')).toHaveLength(6);
		expect(found[3].comment).toMatch(
			/^ +\/\/ follow algorithm captured from stagefright :\n +\/\/ https:\/\/android\.googlesource\.com\//
		);
		expect(found.map(({ files }) => files)).toEqual(HLS_ORIGINS.map((file) => [file]));
		found.forEach(({ lines }, at) => {
			expect(readFileSync(join(HLS, HLS_ORIGINS[at]), 'utf-8')).toContain(lines[0]);
		});
	});

	it('are one in the modules of Svelte and none in esm-env, named by the module itself', () => {
		expect(originsOf(SVELTE, [SVELTE_UTILS, SVELTE_MODULE])).toEqual([
			{
				comment:
					'// Adapted from https://github.com/then/is-promise/blob/master/index.js\n// Distributed under MIT License https://github.com/then/is-promise/blob/master/LICENSE',
				lines: ORIGINS_READ.svelte[0].lines,
				files: ['src/internal/shared/utils.js']
			}
		]);
		expect(originsOf(ESM_ENV, [ESM_ENV_MODULE])).toEqual([]);
	});

	it('name, for a ready-made bundle, the source file with the same comment, or the same line, or the bundle', () => {
		const directory = fakePackage(
			{ name: 'hls.js', version: '9.9.9', license: 'Apache-2.0' },
			{
				'dist/hls.mjs': [
					'\t// adapted from https://example.test/a',
					'a();',
					'// taken from https://example.test/b',
					'// and reworked',
					'b();',
					'/* copied from a place the source does not name */',
					'/*',
					' * - inspired by the same thing',
					' */'
				].join('\n'),
				'src/a.ts': '// adapted from https://example.test/a\n',
				'src/deep/b.ts': '// a line before it\n// taken from https://example.test/b\n',
				'src/c.ts': '/*\n * - inspired by the same thing\n */\n',
				'src/d.ts': '\t\t/*\n\t\t * - inspired by the same thing\n\t\t */\n',
				'src/notes.md': '// copied from a place the source does not name\n'
			}
		);
		expect(
			originsOf(directory, [join(directory, 'dist/hls.mjs')]).map(({ files }) => files)
		).toEqual([['src/a.ts'], ['src/deep/b.ts'], ['dist/hls.mjs'], ['src/c.ts', 'src/d.ts']]);
	});
});

describe('a licence given in full', () => {
	const short = [{ text: readFileSync(join(HLS, 'LICENSE'), 'utf-8') }];
	it('follows a licence file that names it without holding it', () => {
		expect(licencesToAdd('Apache-2.0', short)).toEqual(['Apache-2.0']);
		expect(licencesToAdd('(MIT OR Apache-2.0)', short)).toEqual(['Apache-2.0']);
	});

	it('does not follow a file that holds it, nor a licence that is its own text', () => {
		expect(licencesToAdd('Apache-2.0', [...short, { text: APACHE }])).toEqual([]);
		expect(
			licencesToAdd('Apache-2.0', [
				{ text: readFileSync(join(installed('url-toolkit'), 'LICENSE'), 'utf-8') }
			])
		).toEqual([]);
		expect(licencesToAdd('MIT', [{ text: 'Permission is hereby granted' }])).toEqual([]);
	});

	it('is the text as apache.org publishes it', () => {
		expect(createHash('sha256').update(APACHE).digest('hex')).toBe(
			'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'
		);
	});
});

describe('the notices file', () => {
	let text = '';
	let heads: string[][] = [];
	// Written here, not while the tests are gathered: a fault in it then fails
	// the tests it touches by name and leaves the others to run.
	beforeAll(() => {
		text = notices(RECORD);
		heads = [
			...text.matchAll(
				/^={78}\n(.+)\nSource: (.+)\nLicence: (.+)\n(?:Compiled into: (.+)\n)?In: (.+)$/gm
			)
		].map((match) => match.slice(1));
	});

	it('names nine packages in order, each with its installed version, source and licence', () => {
		const within = `hls.js ${version(HLS)}`;
		const hlsFile = 'dist/cdn/chunks/hls-*.js';
		const cml = 'https://github.com/streaming-video-technology-alliance/common-media-library';
		const named = (name: string) => `${name} ${version(installed(name))}`;
		expect(heads).toEqual([
			[named('@svta/cml-cmcd'), cml, 'Apache-2.0', within, hlsFile],
			[named('@svta/cml-id3'), cml, 'Apache-2.0', within, hlsFile],
			[named('@svta/cml-structured-field-values'), cml, 'Apache-2.0', within, hlsFile],
			[named('@svta/cml-utils'), cml, 'Apache-2.0', within, hlsFile],
			[
				`esm-env ${version(ESM_ENV)}`,
				'https://github.com/benmccann/esm-env',
				'MIT',
				undefined,
				'dist/cdn/v1.js'
			],
			[named('eventemitter3'), 'https://github.com/primus/eventemitter3', 'MIT', within, hlsFile],
			// The file's hash is left out: it changes with every release.
			[named('hls.js'), 'https://github.com/video-dev/hls.js', 'Apache-2.0', undefined, hlsFile],
			[
				`svelte ${version(SVELTE)}`,
				'https://github.com/sveltejs/svelte',
				'MIT',
				undefined,
				'dist/cdn/v1.js'
			],
			[
				named('url-toolkit'),
				'https://github.com/tjenkinson/url-toolkit',
				'Apache-2.0',
				within,
				hlsFile
			]
		]);
		expect(heads.map(([name]) => name.split(' ')[0]).sort()).toEqual(Object.keys(REVIEWED).sort());
	});

	it('carries each package’s licence file exactly as installed', () => {
		expect(text).toContain(readFileSync(join(HLS, 'LICENSE'), 'utf-8'));
		expect(text).toContain(readFileSync(join(SVELTE, 'LICENSE.md'), 'utf-8'));
		expect(text).toContain(readFileSync(join(ESM_ENV, 'LICENSE'), 'utf-8'));
		for (const name of INSIDE) {
			const licence = readFileSync(join(installed(name), 'LICENSE'), 'utf-8');
			expect(text, name).toContain(
				`LICENSE, as ${name} ${version(installed(name))} publishes it:\n${'-'.repeat(78)}\n${licence}`
			);
		}
	});

	it('carries the Apache licence in full once, after the one licence file that only names it', () => {
		expect(readFileSync(join(HLS, 'LICENSE'), 'utf-8')).not.toContain('TERMS AND CONDITIONS');
		expect(text).toContain(
			`The licence those files name (Apache-2.0), in full:\n${'-'.repeat(78)}\n${APACHE}`
		);
		expect(text.split('in full:')).toHaveLength(2);
	});

	it('carries the notices that stand in hls.js’s code, word for word, under hls.js', () => {
		const found = noticesInCode(readFileSync(HLS_MODULE, 'utf-8'));
		expect(found).toHaveLength(3);
		const section = text.slice(
			text.indexOf(`\nhls.js ${version(HLS)}\n`),
			text.indexOf('\nsvelte ')
		);
		expect(section).toContain(
			`Notices that stand in the code of hls.js ${version(HLS)}, word for word:\n${'-'.repeat(78)}\n${found.map(({ comment }) => comment).join('\n\n')}\n`
		);
		expect(text.split('word for word:')).toHaveLength(2);
	});

	it('carries, in a last section, the comments that say where code came from, with package and file', () => {
		const from = text.indexOf(`${'='.repeat(78)}\nOrigins that the code itself notes\n`);
		expect(from).toBeGreaterThan(text.lastIndexOf('\nSource: '));
		const last = text.slice(from);
		const hls = `hls.js ${version(HLS)}`;
		const entries = originsOf(HLS, [HLS_MODULE]).map(
			({ comment }, at) => `${hls}, ${HLS_ORIGINS[at]}:\n\n${comment}\n`
		);
		expect(entries).toHaveLength(7);
		expect(last).toContain(
			[
				...entries,
				`svelte ${version(SVELTE)}, src/internal/shared/utils.js:\n\n// Adapted from https://github.com/then/is-promise/blob/master/index.js\n// Distributed under MIT License https://github.com/then/is-promise/blob/master/LICENSE\n`
			].join('\n')
		);
		expect(last.endsWith(`LICENSE\n\n${'='.repeat(78)}\n`)).toBe(true);
		expect(text.split('Origins that the code itself notes')).toHaveLength(2);
	});

	it('is the same text every time, with no date of its own in it', () => {
		expect(notices(RECORD)).toBe(text);
		expect(notices(Object.fromEntries(Object.entries(RECORD).reverse()))).toBe(text);
		expect(text).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
	});

	it('refuses a package that is bundled and not in the reviewed list', () => {
		// Named as a new package first, whatever else it lacks.
		const added = fakePackage(
			{ name: 'left-out', version: '1.0.0', license: 'MIT' },
			{ 'i.js': '' }
		);
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/chunks/play-AbCd1234.js': [join(added, 'i.js')] })
		).toThrow(
			'third-party: left-out (MIT) is now bundled. Read its licence, then list it in REVIEWED'
		);
	});

	it('refuses a package newly compiled into hls.js that is not in the reviewed list', () => {
		const pins = Object.fromEntries(
			[...INSIDE, 'preact'].map((name) => [name, version(installed(name))])
		);
		const grown = fakePackage(
			{ name: 'hls.js', version: '9.9.9', license: 'Apache-2.0', devDependencies: pins },
			{
				LICENSE: 'x',
				'dist/hls.mjs': '',
				'src/hls.ts': [...INSIDE, 'preact'].map((name) => `import x from '${name}';`).join('\n')
			}
		);
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/chunks/hls-AbCd1234.js': [join(grown, 'dist/hls.mjs')] })
		).toThrow(
			'third-party: preact (MIT) is now bundled. Read its licence, then list it in REVIEWED'
		);
	});

	it('refuses a reviewed package whose licence has changed', () => {
		const changed = fakePackage(
			{ name: 'svelte', version: '9.0.0', license: 'GPL-3.0-only', homepage: 'https://e.test/s' },
			{ LICENSE: 'x', 'index.js': '' }
		);
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/v1.js': [ESM_ENV_MODULE, join(changed, 'index.js')] })
		).toThrow('third-party: svelte is now under GPL-3.0-only, and was read under MIT');
	});

	it('refuses a reviewed package that is no longer bundled', () => {
		expect(() => notices({ 'dist/cdn/v1.js': [ESM_ENV_MODULE, SVELTE_MODULE] })).toThrow(
			/third-party: (\S+) is no longer bundled\. Take it out of REVIEWED/
		);
		expect(() =>
			notices({
				'dist/cdn/v1.js': [SVELTE_MODULE],
				'dist/cdn/chunks/hls-AbCd1234.js': [HLS_MODULE]
			})
		).toThrow('third-party: esm-env is no longer bundled. Take it out of REVIEWED');
	});

	it('refuses a notice in a package’s code that was not read', () => {
		const noticed = fakePackage(
			{ name: 'svelte', version: '9.0.0', license: 'MIT', homepage: 'https://e.test/s' },
			{ LICENSE: 'x', 'index.js': '/**\n * Copyright (c) 2024 Someone Else\n */\nexport {};\n' }
		);
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/v1.js': [ESM_ENV_MODULE, join(noticed, 'index.js')] })
		).toThrow(
			'third-party: the code of svelte carries these notices: [["Copyright (c) 2024 Someone Else"]], and these were read: []. Read them, then update NOTICES_READ'
		);
	});

	it('refuses when a notice that was read is gone from a package’s code', () => {
		const quiet = fakePackage(
			{
				name: 'hls.js',
				version: '9.9.9',
				license: 'Apache-2.0',
				homepage: 'https://e.test/h',
				devDependencies: Object.fromEntries(INSIDE.map((name) => [name, version(installed(name))]))
			},
			{
				LICENSE: 'x',
				'dist/hls.mjs': '// nothing here\n',
				'src/hls.ts': INSIDE.map((name) => `import x from '${name}';`).join('\n')
			}
		);
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/chunks/hls-AbCd1234.js': [join(quiet, 'dist/hls.mjs')] })
		).toThrow('third-party: the code of hls.js carries these notices: [], and these were read: [');
	});

	it('refuses a notice whose words have changed under the same copyright line', () => {
		const code = readFileSync(HLS_MODULE, 'utf-8');
		const condition = 'Neither the name of Dash Industry Forum nor the names of its';
		expect(code.split(condition)).toHaveLength(2);
		const changed = hlsWith(
			code.replace(condition, 'Neither the name of the Forum nor the names of its')
		);
		const [, , read] = NOTICES_READ['hls.js'];
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/chunks/hls-AbCd1234.js': [join(changed, 'dist/hls.mjs')] })
		).toThrow(
			new RegExp(
				`^third-party: in the code of hls\\.js, the comment with \\["Copyright \\(c\\) 2015-2016, DASH Industry Forum\\."\\] no longer reads as it did: its SHA-256 is now [0-9a-f]{64}, and was ${read.sha256}\\. Read it again, then update NOTICES_READ`
			)
		);
		// The same file unchanged passes, so it is the one word that stops it.
		expect(
			notices({
				...RECORD,
				'dist/cdn/chunks/hls-AbCd1234.js': [join(hlsWith(code), 'dist/hls.mjs')]
			})
		).toContain(condition);
	});

	it('refuses a remark of origin whose other words have changed under the same line', () => {
		const [read] = ORIGINS_READ.svelte;
		const changed = fakePackage(
			{ name: 'svelte', version: '9.0.0', license: 'MIT', homepage: 'https://e.test/s' },
			{
				LICENSE: 'x',
				'index.js': `// ${read.lines[0]}\n// Distributed under another licence\nexport {};\n`
			}
		);
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/v1.js': [ESM_ENV_MODULE, join(changed, 'index.js')] })
		).toThrow(
			new RegExp(
				`no longer reads as it did: its SHA-256 is now [0-9a-f]{64}, and was ${read.sha256}\\. Read it again, then update ORIGINS_READ`
			)
		);
	});

	it('refuses a comment that speaks of a licence and was not read', () => {
		const worded = fakePackage(
			{ name: 'svelte', version: '9.0.0', license: 'MIT', homepage: 'https://e.test/s' },
			{
				LICENSE: 'x',
				'index.js': `// ${ORIGINS_READ.svelte[0].lines[0]}\n// Distributed under MIT License https://github.com/then/is-promise/blob/master/LICENSE\n\n/** @license Example v1, licensed under the BSD 3-Clause licence */\nexport {};\n`
			}
		);
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/v1.js': [ESM_ENV_MODULE, join(worded, 'index.js')] })
		).toThrow(
			'third-party: the code of svelte carries these notices: [["@license Example v1, licensed under the BSD 3-Clause licence"]], and these were read: []. Read them, then update NOTICES_READ'
		);
	});

	it('refuses a remark of origin in a package’s code that was not read', () => {
		const remarked = fakePackage(
			{ name: 'svelte', version: '9.0.0', license: 'MIT', homepage: 'https://e.test/s' },
			{
				LICENSE: 'x',
				'index.js': `// ${ORIGINS_READ.svelte[0].lines[0]}\n\n/* ported from https://example.test/new */\nexport {};\n`
			}
		);
		expect(() =>
			notices({ ...RECORD, 'dist/cdn/v1.js': [ESM_ENV_MODULE, join(remarked, 'index.js')] })
		).toThrow(
			`third-party: the code of svelte says where code came from in these lines: [["${ORIGINS_READ.svelte[0].lines[0]}"],["ported from https://example.test/new"]], and these were read: [["${ORIGINS_READ.svelte[0].lines[0]}"]]. Read them, then update ORIGINS_READ`
		);
	});

	it('refuses when a remark of origin that was read is gone from a package’s code', () => {
		expect(() => notices({ ...RECORD, 'dist/cdn/v1.js': [ESM_ENV_MODULE, SVELTE_MODULE] })).toThrow(
			'third-party: the code of svelte says where code came from in these lines: [], and these were read: ['
		);
	});

	it('holds the reviewed lists to what was read', () => {
		expect(REVIEWED).toEqual({
			'@svta/cml-cmcd': 'Apache-2.0',
			'@svta/cml-id3': 'Apache-2.0',
			'@svta/cml-structured-field-values': 'Apache-2.0',
			'@svta/cml-utils': 'Apache-2.0',
			'esm-env': 'MIT',
			eventemitter3: 'MIT',
			'hls.js': 'Apache-2.0',
			svelte: 'MIT',
			'url-toolkit': 'Apache-2.0'
		});
		expect({
			'hls.js': linesOf(ORIGINS_READ['hls.js']),
			svelte: linesOf(ORIGINS_READ.svelte)
		}).toEqual({
			'hls.js': [
				['heavily inspired from shaka-player'],
				['heavily inspired from shaka-player'],
				['from http://mp4ra.org/codecs.html'],
				['follow algorithm captured from stagefright :'],
				['adapted from https://github.com/kanongil/node-m3u8parse/blob/master/attrlist.js'],
				['Source: https://github.com/mozilla/vtt.js/blob/master/dist/vtt.js'],
				['From https://github.com/darkskyapp/string-hash']
			],
			svelte: [['Adapted from https://github.com/then/is-promise/blob/master/index.js']]
		});
		expect(Object.keys(ORIGINS_READ)).toEqual(['hls.js', 'svelte']);
		expect(Object.keys(NOTICES_READ)).toEqual(['hls.js']);
		expect(linesOf(NOTICES_READ['hls.js'])).toEqual([
			[
				'http://stackoverflow.com/questions/8936984/uint8array-to-string-in-javascript/22373197',
				'http://www.onicos.com/staff/iz/amuse/javascript/expert/utf.txt',
				'Copyright (C) 1999 Masanao Izumo <iz@onicos.co.jp>'
			],
			['Copyright 2013 vtt.js Contributors'],
			['Copyright (c) 2015-2016, DASH Industry Forum.']
		]);
		for (const { sha256 } of [
			...Object.values(NOTICES_READ),
			...Object.values(ORIGINS_READ)
		].flat()) {
			expect(sha256).toMatch(/^[0-9a-f]{64}$/);
		}
	});
});
