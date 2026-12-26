/**
 * The third-party notices in the built files.
 *
 * dist/cdn/THIRD-PARTY-NOTICES.txt travels with the files of dist/cdn/, in
 * the npm package and wherever a site hosts them. It carries the licence of
 * every package with code in a shipped file, as that package is installed
 * here, so a bump of one cannot leave it behind: this fails when a text or a
 * version differs. hls.js is published as one ready-made file with other
 * packages compiled into it and notices standing in its code; those are held
 * to the installed hls.js as well, and so are the comments in which the
 * bundled code says where part of it came from.
 * @vitest-environment node
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
	NOTICES_READ,
	ORIGINS_READ,
	REVIEWED,
	noticesInCode,
	originsInCode,
	textHash
} from '../../scripts/third-party.mjs';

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
	JSON.parse(readFileSync(join(directory, 'package.json'), 'utf-8')) as {
		version: string;
		devDependencies: Record<string, string>;
	};
/** The packages compiled into hls.js, with words of each one's code that the chunk holds. */
const INSIDE = {
	'@svta/cml-cmcd': 'CMCD-Request',
	'@svta/cml-id3': 'com.apple.streaming.transportStreamTimestamp',
	'@svta/cml-structured-field-values': 'Bare Item',
	'@svta/cml-utils': 'randomUUID',
	eventemitter3: 'The listener must be a function',
	'url-toolkit': 'buildAbsoluteURL'
};

/** Each package the notices name, with its version and the bundle it is compiled into. */
const NAMED = [
	...NOTICES.matchAll(
		/^={78}\n(\S+) (\S+)\nSource: .+\nLicence: .+\n(?:Compiled into: (.+)\n)?In: (.+)$/gm
	)
].map(([, name, version, within, files]) => ({ name, version, within, files }));
const named = (name: string) => NAMED.find((entry) => entry.name === name)!;
const RULE = '-'.repeat(78);

describe('the third-party notices', () => {
	it('carry hls.js’s licence file exactly as the installed package has it', () => {
		expect(NOTICES).toContain(readFileSync(join(HLS, 'LICENSE'), 'utf-8'));
	});

	it('name the version of hls.js that is installed, which is the one in the chunk', () => {
		const { version } = installed(HLS);
		expect(named('hls.js')).toEqual({
			name: 'hls.js',
			version,
			within: undefined,
			files: 'dist/cdn/chunks/hls-*.js'
		});
		// hls.js carries its own version as a string.
		expect(HLS_CODE).toContain(`="${version}"`);
		expect(NOTICES).toContain('Source: https://github.com/video-dev/hls.js\nLicence: Apache-2.0\n');
	});

	it('carry the Apache licence in full', () => {
		expect(NOTICES).toContain(
			readFileSync(resolve(ROOT, 'scripts/licences/Apache-2.0.txt'), 'utf-8')
		);
	});

	it.each(Object.entries(INSIDE))(
		'carry %s, compiled into hls.js, at the version hls.js pins and with its licence file as installed',
		(name, words) => {
			const hls = installed(HLS);
			const directory = resolve(ROOT, 'node_modules', name);
			const { version } = installed(directory);
			expect(version).toBe(hls.devDependencies[name]);
			expect(named(name)).toEqual({
				name,
				version,
				within: `hls.js ${hls.version}`,
				files: 'dist/cdn/chunks/hls-*.js'
			});
			expect(NOTICES).toContain(
				`LICENSE, as ${name} ${version} publishes it:\n${RULE}\n${readFileSync(join(directory, 'LICENSE'), 'utf-8')}`
			);
			// Its code is in the chunk.
			expect(HLS_CODE).toContain(words);
		}
	);

	it('carry the notices that stand in the installed hls.js’s code, word for word', () => {
		const found = noticesInCode(readFileSync(join(HLS, 'dist/hls.mjs'), 'utf-8'));
		expect(found.map(({ lines }) => lines)).toEqual(
			NOTICES_READ['hls.js'].map(({ lines }) => lines)
		);
		// Each is the text that was read, to the byte.
		expect(found.map(({ comment }) => textHash(comment))).toEqual(
			NOTICES_READ['hls.js'].map(({ sha256 }) => sha256)
		);
		for (const { comment } of found) expect(NOTICES).toContain(comment);
		expect(NOTICES).toContain('Copyright (c) 2015-2016, DASH Industry Forum.');
		expect(NOTICES).toContain(
			'Redistributions in binary form must reproduce the above copyright notice'
		);
		expect(NOTICES).toContain('Copyright 2013 vtt.js Contributors');
		expect(NOTICES).toContain('Copyright (C) 1999 Masanao Izumo');
		// With the first, the two comment lines directly before it, which give addresses for that code.
		expect(NOTICES).toContain(
			[
				'// http://stackoverflow.com/questions/8936984/uint8array-to-string-in-javascript/22373197',
				'// http://www.onicos.com/staff/iz/amuse/javascript/expert/utf.txt',
				'/* utf.js - UTF-8 <=> UTF-16 convertion'
			].join('\n')
		);
		expect(found[0].comment.startsWith('// http://stackoverflow.com/')).toBe(true);
	});

	it('carry, in a last section, the comments in which the bundled code says where part of it came from', () => {
		const from = NOTICES.indexOf(`${'='.repeat(78)}\nOrigins that the code itself notes\n`);
		// After the last package, and nothing after it but the closing rule.
		expect(from).toBeGreaterThan(NOTICES.lastIndexOf('\nSource: '));
		const last = NOTICES.slice(from);
		expect(last.endsWith(`\n\n${'='.repeat(78)}\n`)).toBe(true);

		// hls.js: each comment as its bundled file has it, under the file of its source that holds it.
		const hls = `hls.js ${installed(HLS).version}`;
		const found = originsInCode(readFileSync(join(HLS, 'dist/hls.mjs'), 'utf-8'));
		expect(found.map(({ lines }) => lines)).toEqual(
			ORIGINS_READ['hls.js'].map(({ lines }) => lines)
		);
		expect(found.map(({ comment }) => textHash(comment))).toEqual(
			ORIGINS_READ['hls.js'].map(({ sha256 }) => sha256)
		);
		const files = [
			'src/utils/ewma.ts',
			'src/utils/ewma-bandwidth-estimator.ts',
			'src/utils/codecs.ts',
			'src/controller/abr-controller.ts',
			'src/utils/attr-list.ts',
			'src/utils/vttparser.ts',
			'src/utils/hash.ts'
		];
		found.forEach(({ comment, lines }, at) => {
			expect(last).toContain(`${hls}, ${files[at]}:\n\n${comment}\n`);
			expect(readFileSync(join(HLS, files[at]), 'utf-8')).toContain(lines[0]);
		});

		// Svelte: the one comment of the module it is in.
		const utils = 'src/internal/shared/utils.js';
		const [remark, ...others] = originsInCode(readFileSync(join(SVELTE, utils), 'utf-8'));
		expect(others).toEqual([]);
		expect(remark.lines).toEqual(ORIGINS_READ.svelte[0].lines);
		expect(textHash(remark.comment)).toBe(ORIGINS_READ.svelte[0].sha256);
		expect(last).toContain(`svelte ${installed(SVELTE).version}, ${utils}:\n\n${remark.comment}\n`);

		// As many as were read, and no more.
		expect(last.match(/^\S+ \S+, \S+:$/gm)).toHaveLength(Object.values(ORIGINS_READ).flat().length);
	});

	it('carry the licence files of Svelte and of esm-env as installed, with their versions', () => {
		expect(NOTICES).toContain(readFileSync(join(SVELTE, 'LICENSE.md'), 'utf-8'));
		expect(NOTICES).toContain(readFileSync(join(ESM_ENV, 'LICENSE'), 'utf-8'));
		expect(named('svelte').version).toBe(installed(SVELTE).version);
		expect(named('esm-env').version).toBe(installed(ESM_ENV).version);
	});

	it('name exactly the packages that were read, each once', () => {
		expect(NAMED.map(({ name }) => name).sort()).toEqual(Object.keys(REVIEWED).sort());
		expect(
			NAMED.filter(({ within }) => within)
				.map(({ name }) => name)
				.sort()
		).toEqual(Object.keys(INSIDE).sort());
	});

	it('say which shipped files each package’s code is in', () => {
		const svelteIn = named('svelte').files.split(', ');
		expect(svelteIn).toContain('dist/cdn/v1.js');
		expect(svelteIn).toContain('dist/index.js');
		expect(named('esm-env').files.split(', ')).toContain('dist/cdn/v1.js');
	});
});

describe('the built scripts', () => {
	it('open with no comment: a file keeps its bytes for its name, and the notices are beside it', () => {
		const scripts = [
			'v1.js',
			'click-loader.js',
			'click-loader-local.js',
			...CHUNKS.map((file) => `chunks/${file}`)
		];
		expect(scripts).toContain(`chunks/${HLS_CHUNK}`);
		for (const file of scripts) {
			const code = readFileSync(resolve(CDN, file), 'utf-8');
			expect(code.startsWith('/*'), file).toBe(false);
			expect(code, file).not.toContain('THIRD-PARTY-NOTICES');
		}
		expect(HLS_CODE).toMatch(/^\(globalThis\[Symbol\.for\("showfm\.chunks\.v1"\)\]/);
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
