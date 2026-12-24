/**
 * The third-party notices: which packages have code in the files the build
 * writes, and the file that carries their licences and notices
 * (dist/cdn/THIRD-PARTY-NOTICES.txt).
 *
 * Nothing here is typed by hand. Each build records, from its own module
 * graph, the third-party modules with code in each file it writes
 * (`recordBundled`). scripts/build.mjs then writes the notices from the
 * installed packages: name, version, source address and licence files, read
 * from the directory the bundled modules came from.
 *
 * Two things the module graph cannot see are read from the installed
 * packages as well:
 *
 * - A package published as a ready-made bundle (PREBUILT) is one module to
 *   the graph, with other packages compiled into it. Those are found from
 *   its own source and source map, at the versions its manifest pins, and
 *   each gets an entry like any other. They are dev dependencies here, at
 *   those exact versions, so that their licence files are installed.
 * - Notices that stand as comments in the bundled code, which the minifier
 *   drops, are carried word for word, each with the comment lines directly
 *   before it that give an address. So are the comments in which that code
 *   says where part of it came from, in a last section.
 *
 * Code ships only after its licence has been read: the build fails on a
 * package that REVIEWED does not list, on a listed one whose licence has
 * changed or that is no longer bundled, on a notice in the bundled code that
 * NOTICES_READ does not list, and on a remark of origin there that
 * ORIGINS_READ does not list. Both lists hold each comment by its telling
 * lines and by the SHA-256 of its text.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The notices file, written next to v1.js. */
export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt';

/**
 * Every package with code in a shipped file, and the licence it was read
 * under. Read a new package's licence before adding it here.
 * @type {Record<string, string>}
 */
export const REVIEWED = {
	// Compiled into hls.js.
	'@svta/cml-cmcd': 'Apache-2.0',
	'@svta/cml-id3': 'Apache-2.0',
	'@svta/cml-structured-field-values': 'Apache-2.0',
	'@svta/cml-utils': 'Apache-2.0',
	// A constant Svelte's runtime imports.
	'esm-env': 'MIT',
	// Compiled into hls.js.
	eventemitter3: 'MIT',
	// Plays a video's HLS; a chunk of its own (CONTRIBUTING.md).
	'hls.js': 'Apache-2.0',
	// The runtime the elements run on.
	svelte: 'MIT',
	// Compiled into hls.js.
	'url-toolkit': 'Apache-2.0'
};

/**
 * Packages published as a ready-made bundle, and the directory of each
 * one's own source, whose imports say which packages are compiled in.
 * @type {Record<string, { source: string }>}
 */
const PREBUILT = { 'hls.js': { source: 'src' } };

/**
 * The notices that stand as comments in each package's bundled code, as
 * read, in the order they stand in. Each is held by its telling lines (its
 * copyright lines, after the addresses given in the comment lines directly
 * before it) and by the SHA-256 of its text as carried, so that a word
 * changed under an unchanged copyright line is seen as well.
 * @type {Record<string, { lines: string[], sha256: string }[]>}
 */
export const NOTICES_READ = {
	'hls.js': [
		{
			lines: [
				'http://stackoverflow.com/questions/8936984/uint8array-to-string-in-javascript/22373197',
				'http://www.onicos.com/staff/iz/amuse/javascript/expert/utf.txt',
				'Copyright (C) 1999 Masanao Izumo <iz@onicos.co.jp>'
			],
			sha256: '20318e840541018d1f1745eba82b3c1b806dc5be95c15adc24968b190eff94c9'
		},
		{
			lines: ['Copyright 2013 vtt.js Contributors'],
			sha256: '57764abcf6a36a9de0ed82d6a4b402e820109de5786e34e1b4de413b98953c76'
		},
		{
			lines: ['Copyright (c) 2015-2016, DASH Industry Forum.'],
			sha256: '44daeb740350b258da5c58e6b5bb0ba722a414a61a4f4d48f603aa529c569b17'
		}
	]
};

/**
 * The comments in which each package's bundled code says where part of it
 * came from, as read, in the order they stand in. Each is held by the lines
 * that say it and by the SHA-256 of its text as carried.
 * @type {Record<string, { lines: string[], sha256: string }[]>}
 */
export const ORIGINS_READ = {
	'hls.js': [
		{
			lines: ['heavily inspired from shaka-player'],
			sha256: '6abad00a6a48deacff18d39215abcb4b158afc31f26067544db29755d6a4ef56'
		},
		{
			lines: ['heavily inspired from shaka-player'],
			sha256: 'ca4c022f4be631155548975756af56933eee5286ac9ca269004a3f71ff6ac0be'
		},
		{
			lines: ['from http://mp4ra.org/codecs.html'],
			sha256: '345225fdc02c87a4a5cb8dd8226daae748def23a1beaae349481e464c0bc3234'
		},
		{
			lines: ['follow algorithm captured from stagefright :'],
			sha256: '741cb454446f585f0984473748f606a00a873e42a0ca564b8ce3061cf05511ed'
		},
		{
			lines: ['adapted from https://github.com/kanongil/node-m3u8parse/blob/master/attrlist.js'],
			sha256: 'acfc245fcddfcf8d10ec00c7884db891d76bc57a42fde0889e77b4343e34595e'
		},
		{
			lines: ['Source: https://github.com/mozilla/vtt.js/blob/master/dist/vtt.js'],
			sha256: '1cd301aed2a0a31c87d2b1ef0d5dcc6ca36a5d232dbf99efb22149f3617f9cd0'
		},
		{
			lines: ['From https://github.com/darkskyapp/string-hash'],
			sha256: 'ea6d62aac5eaf194373f99aa7e190c7c890a21fe9c380a503de023e98920d186'
		}
	],
	svelte: [
		{
			lines: ['Adapted from https://github.com/then/is-promise/blob/master/index.js'],
			sha256: '0ef4ee9de7c11be5a06be8cb0fd4e64bb9fa553982728aa5628b1b2fd3526188'
		}
	]
};

/**
 * Licences whose packages may ship a short notice in place of the licence
 * itself. The notices then carry the licence in full as well, from the copy
 * kept here: the file, its SHA-256, and words only the full text has.
 * @type {Record<string, { file: string, sha256: string, has: string }>}
 */
const FULL_TEXTS = {
	'Apache-2.0': {
		file: fileURLToPath(new URL('./licences/Apache-2.0.txt', import.meta.url)),
		sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
		has: 'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION'
	}
};

/** The environment variable that names the directory the builds record into. */
export const RECORD_ENV = 'SHOWFM_BUNDLED_RECORD';

const MARKER = '/node_modules/';
const posix = (/** @type {string} */ path) => path.replace(/\\/g, '/');

/**
 * The directory of the package a module belongs to, or null for the
 * package's own source. Throws for a module from anywhere else, so that
 * code of unknown origin cannot ship unnoticed.
 * @param {string} id @param {string} [root]
 */
export function packageDirectory(id, root = process.cwd()) {
	const path = posix(id.split('?')[0]);
	const at = path.lastIndexOf(MARKER);
	if (at === -1) {
		if (path.startsWith(`${posix(root)}/src/`)) return null;
		throw new Error(
			`third-party: ${JSON.stringify(id)} is neither this package's source nor in a package`
		);
	}
	const [scope, name] = path.slice(at + MARKER.length).split('/');
	return path.slice(0, at + MARKER.length) + (scope.startsWith('@') ? `${scope}/${name}` : scope);
}

/**
 * The files of the third-party modules among `ids`, sorted.
 * @param {string[]} ids @param {string} [root]
 */
export function thirdPartyModules(ids, root) {
	const files = new Set();
	for (const id of ids) if (packageDirectory(id, root)) files.add(posix(id.split('?')[0]));
	return [...files].sort();
}

/**
 * The third-party modules with code in one output file.
 * @param {{ modules: Record<string, { renderedLength: number }> }} chunk
 */
export const modulesIn = (chunk) =>
	thirdPartyModules(
		Object.entries(chunk.modules)
			.filter(([, module]) => module.renderedLength > 0)
			.map(([id]) => id)
	);

/**
 * A Rollup plugin that records the third-party modules with code in each
 * file a build writes, as `<name>.json` in the directory RECORD_ENV names.
 * `directory` is where the build writes, from the package's root. It
 * records nothing when the variable is not set (a build run by hand).
 * @param {string} name @param {string} directory
 * @returns {import('vite').Plugin}
 */
export function recordBundled(name, directory) {
	return {
		name: 'record-bundled',
		generateBundle(_options, bundle) {
			const into = process.env[RECORD_ENV];
			if (!into) return;
			/** @type {Record<string, string[]>} */
			const files = {};
			for (const file of Object.values(bundle)) {
				if (file.type === 'chunk') files[`${directory}/${file.fileName}`] = modulesIn(file);
			}
			writeFileSync(join(into, `${name}.json`), JSON.stringify(files));
		}
	};
}

/**
 * A package's name, version and licence, from its own manifest.
 * @param {string} directory
 */
function identify(directory) {
	const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf-8'));
	const { name, version, license } = manifest;
	if (typeof license !== 'string') throw new Error(`third-party: ${name} names no licence`);
	return { name, version, license, manifest };
}

/**
 * The https address of a package's source, from the forms a manifest may
 * give it in: a URL, `git+https://…`, `git://…`, `git@host:owner/name`, or
 * GitHub's short `owner/name` and `github:owner/name`.
 * @param {unknown} address
 */
function sourceAddress(address) {
	return String(address ?? '')
		.replace(/^git\+/, '')
		.replace(/\.git$/, '')
		.replace(/^(?:github:)?([\w.-]+\/[\w.-]+)$/, 'https://github.com/$1')
		.replace(/^(?:git|ssh):\/\/(?:git@)?/, 'https://')
		.replace(/^git@([\w.-]+):/, 'https://$1/');
}

/**
 * A file at the top of a package that holds a licence or a notice: any
 * name with one of these words in it (LICENSE, LICENSE-MIT.txt, NOTICE,
 * COPYING, ThirdPartyNotices.txt and so on), unless it is code.
 */
const LICENCE_FILE = /licen[cs]e|notice|copying|copyright|patents|authors/i;
const CODE_FILE = /\.(?:[cm]?[jt]sx?|json|map)$/i;

/**
 * What a package says of itself, and its licence and notice files as
 * published.
 * @param {string} directory
 */
export function describePackage(directory) {
	const { name, version, license, manifest } = identify(directory);
	const repository =
		typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url;
	const source = sourceAddress(repository ?? manifest.homepage);
	if (!source.startsWith('https://')) {
		throw new Error(`third-party: ${name} gives no https address for its source`);
	}
	const texts = readdirSync(directory)
		.filter((file) => LICENCE_FILE.test(file) && !CODE_FILE.test(file))
		.filter((file) => statSync(join(directory, file)).isFile())
		.sort()
		.map((file) => ({ file, text: readFileSync(join(directory, file), 'utf-8') }));
	if (!texts.some(({ file }) => /licen[cs]e|copying/i.test(file))) {
		throw new Error(`third-party: ${name} ships no licence file`);
	}
	return { name, version, license, source, texts };
}

/** The package a bare import names, or null for a path. */
const packageNamed = (/** @type {string} */ specifier) =>
	/^(?![./]|node:)((?:@[^/]+\/)?[^/]+)/.exec(specifier)?.[1] ?? null;

/**
 * The packages a source file imports by value: every import and re-export
 * that is not `import type` or `export type`, and `import()` and `require()`.
 * @param {string} code
 */
export function importedByValue(code) {
	const names = new Set();
	const patterns = [
		/(?:^|\n)[ \t]*(?:import|export)\s+(?!type\b)[^'";]*?\bfrom\s*['"]([^'"]+)['"]/g,
		/(?:^|\n)[ \t]*import\s*['"]([^'"]+)['"]/g,
		/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g
	];
	for (const pattern of patterns) {
		for (const [, specifier] of code.matchAll(pattern)) {
			const name = packageNamed(specifier);
			if (name) names.add(name);
		}
	}
	return [...names].sort();
}

/** @param {string} directory @returns {string[]} */
const filesUnder = (directory) =>
	readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? filesUnder(join(directory, entry.name)) : [join(directory, entry.name)]
	);

/**
 * The packages a bundled file's source map says were compiled into it, other
 * than `own`. None when the file has no map beside it.
 * @param {string} file @param {string} own
 */
function packagesInMap(file, own) {
	if (!existsSync(`${file}.map`)) return [];
	/** @type {{ sources?: string[] }} */
	const map = JSON.parse(readFileSync(`${file}.map`, 'utf-8'));
	const names = new Set();
	for (const source of map.sources ?? []) {
		// A map may write the path from `node_modules/` itself, with nothing before it.
		const parts = `/${posix(source)}`.split(MARKER);
		const name = parts.length > 1 ? packageNamed(parts[parts.length - 1]) : null;
		if (name && name !== own) names.add(name);
	}
	return [...names].sort();
}

/**
 * The packages compiled into a ready-made bundle, as directories installed
 * here. The set is what the bundle's own source imports by value and what
 * its source map names, with everything those packages depend on in turn.
 * Each must be pinned to one version in the bundle's manifest, and be
 * installed here at that version.
 * @param {string} directory The bundle's package.
 * @param {string[]} modules Its bundled files.
 * @param {string} [root] Where this package's own dependencies are installed.
 */
export function compiledInto(directory, modules, root = process.cwd()) {
	const { name: host, manifest } = identify(directory);
	const fromMaps = modules.flatMap((file) => packagesInMap(file, host));
	const prebuilt = PREBUILT[host];
	if (!prebuilt) {
		if (fromMaps.length) {
			throw new Error(
				`third-party: ${host} has ${fromMaps.join(', ')} compiled into it. List it in PREBUILT (scripts/third-party.mjs).`
			);
		}
		return [];
	}
	const queue = [
		...fromMaps,
		...filesUnder(join(directory, prebuilt.source))
			.filter((file) => /\.[cm]?[jt]sx?$/.test(file))
			.flatMap((file) => importedByValue(readFileSync(file, 'utf-8')))
	];
	/** @type {Map<string, string>} */
	const inside = new Map();
	for (let name = queue.shift(); name; name = queue.shift()) {
		if (inside.has(name)) continue;
		const pinned = manifest.devDependencies?.[name] ?? manifest.dependencies?.[name];
		if (!/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(String(pinned))) {
			throw new Error(
				`third-party: ${host} has ${name} compiled into it and pins no one version of it (${pinned})`
			);
		}
		const installed = join(root, 'node_modules', name);
		const found = existsSync(join(installed, 'package.json')) ? identify(installed) : null;
		if (!found || found.version !== pinned) {
			throw new Error(
				`third-party: ${host} has ${name} ${pinned} compiled into it, and ${found ? found.version : 'no copy'} is installed here. Run: pnpm add -D -E ${name}@${pinned}`
			);
		}
		inside.set(name, installed);
		const optional = found.manifest.peerDependenciesMeta ?? {};
		queue.push(
			...Object.keys(found.manifest.dependencies ?? {}),
			...Object.keys(found.manifest.peerDependencies ?? {}).filter(
				(peer) => !optional[peer]?.optional
			)
		);
	}
	return [...inside.values()];
}

/**
 * The comments in `code`, in order, with where each stands: each block, and
 * each run of whole-line `//` comments.
 * @param {string} code
 */
const placedComments = (code) =>
	[...code.matchAll(/\/\*[\s\S]*?\*\/|(?:^[ \t]*\/\/.*(?:\n|$))+/gm)].map((match) => {
		const text = match[0].trimEnd();
		return { text, start: match.index, end: match.index + text.length };
	});

/** The comments in `code`, in order. */
const commentsIn = (/** @type {string} */ code) => placedComments(code).map(({ text }) => text);

/** A line of a notice that names who holds the copyright, and when. */
const COPYRIGHT_LINE = /(?:copyright|\(c\)|©).*\b(?:19|20)\d\d\b/i;
/** A line that gives an address. */
const ADDRESS_LINE = /https?:\/\//;
/** What a comment line says, without its comment marks. */
const said = (/** @type {string} */ line) => line.replace(/^[\s/*]+|\s*\*\/\s*$/g, '').trim();

/**
 * The comment lines to carry with a notice because they stand directly
 * before it, with no line between, and give an address: they say where the
 * noticed code is from. Of a run of `//` lines, the last lines that each
 * give one; a block comment that gives one, whole. Gives where they begin
 * and what they say.
 * @param {string} code
 * @param {{ text: string, start: number, end: number } | undefined} before The comment before the notice.
 * @param {{ start: number }} notice
 */
function carriedBefore(code, before, notice) {
	const none = { start: notice.start, lines: /** @type {string[]} */ ([]) };
	if (!before || COPYRIGHT_LINE.test(before.text)) return none;
	if (!/^[ \t]*\r?\n[ \t]*$/.test(code.slice(before.end, notice.start))) return none;
	const lines = before.text.split('\n');
	if (before.text.trimStart().startsWith('/*')) {
		const addresses = lines.filter((line) => ADDRESS_LINE.test(line));
		return addresses.length ? { start: before.start, lines: addresses.map(said) } : none;
	}
	let first = lines.length;
	while (first > 0 && ADDRESS_LINE.test(lines[first - 1])) first -= 1;
	const carried = lines.slice(first);
	return carried.length
		? { start: before.end - carried.join('\n').length, lines: carried.map(said) }
		: none;
}

/**
 * Words by which a comment speaks of a licence, whether or not it names a
 * holder and a year.
 */
const LICENCE_WORDS =
	/@license\b|@preserve\b|SPDX-License-Identifier|licensed under|all rights reserved|permission is hereby granted|redistribution/i;

/**
 * The lines by which a comment is a notice, or none: its copyright lines;
 * failing those its lines with licence words; failing those, for a comment
 * that has such words across lines or opens with the mark that keeps it
 * through a minifier, its first line.
 * @param {string} comment
 */
function tellingLines(comment) {
	const lines = comment.split('\n');
	const copyright = lines.filter((line) => COPYRIGHT_LINE.test(line));
	if (copyright.length) return copyright.map(said);
	const words = lines.filter((line) => LICENCE_WORDS.test(line));
	if (words.length) return words.map(said);
	const kept = comment.trimStart().startsWith('/*!');
	const first = lines.map(said).find((line) => line);
	return kept || LICENCE_WORDS.test(lines.map(said).join(' ')) ? [first ?? ''] : [];
}

/**
 * The comments in `code` that are notices, in order: those with a copyright
 * line, with licence words, or kept through a minifier. Each is whole, with
 * the comment lines directly before it that give an address, and comes with
 * its lines that were read: those addresses and its telling lines.
 * @param {string} code
 */
export function noticesInCode(code) {
	const comments = placedComments(code);
	return comments.flatMap((comment, at) => {
		const own = tellingLines(comment.text);
		if (!own.length) return [];
		const carried = carriedBefore(code, comments[at - 1], comment);
		return [{ comment: code.slice(carried.start, comment.end), lines: [...carried.lines, ...own] }];
	});
}

/**
 * A comment line that says where code came from: "adapted from", "ported
 * from", "inspired by", "captured from" and the like, "port of", "based on"
 * with an address, or a line that opens "From" or "Source:" with an address.
 */
const ORIGIN_LINE =
	/\b(?:adapted|ported|inspired|derived|taken|borrowed|copied|forked|captured)\s+(?:from|by)\b|\bport\s+of\b|\bbased\s+on\b.*https?:\/\/|^(?:from|source:)\s+https?:\/\//i;

/**
 * The comments in `code` that say where code came from and are not notices
 * (those are carried as notices), whole and in order, each with the lines
 * that say it.
 * @param {string} code
 */
export function originsInCode(code) {
	return commentsIn(code)
		.filter((comment) => !tellingLines(comment).length)
		.map((comment) => ({
			comment,
			lines: comment
				.split('\n')
				.map((line) => line.replace(/^[\s/*-]+|\s*\*\/\s*$/g, '').trim())
				.filter((line) => ORIGIN_LINE.test(line))
		}))
		.filter(({ lines }) => lines.length);
}

/** The SHA-256 of a text, as the lists of what was read hold it. */
export const textHash = (/** @type {string} */ text) =>
	createHash('sha256').update(text).digest('hex');

/**
 * Throws unless the comments found in a package's code are the ones read:
 * the same telling lines in the same order, then the same text.
 * @param {string} name The package.
 * @param {{ comment: string, lines: string[] }[]} found
 * @param {{ lines: string[], sha256: string }[]} read
 * @param {string} carries What the code does with them, for the message.
 * @param {string} list The list that holds what was read.
 */
function heldToRead(name, found, read, carries, list) {
	const lines = JSON.stringify(found.map((one) => one.lines));
	const readLines = JSON.stringify(read.map((one) => one.lines));
	if (lines !== readLines) {
		throw new Error(
			`third-party: the code of ${name} ${carries}: ${lines}, and these were read: ${readLines}. Read them, then update ${list} (scripts/third-party.mjs).`
		);
	}
	found.forEach((one, at) => {
		const now = textHash(one.comment);
		if (now !== read[at].sha256) {
			throw new Error(
				`third-party: in the code of ${name}, the comment with ${JSON.stringify(one.lines)} no longer reads as it did: its SHA-256 is now ${now}, and was ${read[at].sha256}. Read it again, then update ${list} (scripts/third-party.mjs).`
			);
		}
	});
}

/** A comment without its indentation, to find it again in another file. */
const flat = (/** @type {string} */ comment) =>
	comment
		.split('\n')
		.map((line) => line.trim())
		.join('\n');

/**
 * The remarks of origin in a package's bundled modules, each with the files
 * it stands in, from the package's root. For a ready-made bundle those are
 * the files of its own source that hold the same comment, or failing that
 * the same lines; the bundled file itself when none does.
 * @param {string} directory The package.
 * @param {string[]} modules Its bundled files.
 */
export function originsOf(directory, modules) {
	const source = PREBUILT[identify(directory).name]?.source;
	const within = (/** @type {string} */ file) => posix(relative(directory, file));
	/** @type {{ file: string, comments: string[], lines: string[] }[] | undefined} */
	let sources;
	return [...modules].sort().flatMap((module) =>
		originsInCode(readFileSync(module, 'utf-8')).map((origin) => {
			if (!source) return { ...origin, files: [within(module)] };
			sources ??= filesUnder(join(directory, source))
				.filter((file) => /\.[cm]?[jt]sx?$/.test(file))
				.sort()
				.map((file) => {
					const code = readFileSync(file, 'utf-8');
					return {
						file: within(file),
						comments: commentsIn(code).map(flat),
						lines: originsInCode(code).flatMap(({ lines }) => lines)
					};
				});
			const whole = sources.filter(({ comments }) => comments.includes(flat(origin.comment)));
			const found = whole.length
				? whole
				: sources.filter(({ lines }) => origin.lines.every((line) => lines.includes(line)));
			return {
				...origin,
				files: found.length ? found.map(({ file }) => file) : [within(module)]
			};
		})
	);
}

/**
 * The licences to give in full after a package's own files: each one its
 * licence field names, alone or in an expression, that none of its files
 * holds.
 * @param {string} license @param {{ text: string }[]} texts
 */
export const licencesToAdd = (license, texts) =>
	Object.keys(FULL_TEXTS).filter(
		(licence) =>
			license.includes(licence) && !texts.some(({ text }) => text.includes(FULL_TEXTS[licence].has))
	);

/** A shipped file's name as it is from release to release: no content hash. */
const stable = (/** @type {string} */ file) =>
	file.replace(/(\/chunks\/[\w.]+)-[\w-]{8}\.js$/, '$1-*.js');

const RULE = '='.repeat(78);
const LINE = '-'.repeat(78);

/**
 * The text of the notices file. `record` maps each shipped file to the
 * files of the third-party modules with code in it. Throws unless the
 * packages found are exactly the ones REVIEWED lists, under the licences it
 * lists, and the notices in their code are the ones NOTICES_READ lists.
 * @param {Record<string, string[]>} record
 * @param {string} [root] Where this package's own dependencies are installed.
 */
export function notices(record, root = process.cwd()) {
	/** Each bundled package: the shipped files and the modules its code is in. */
	/** @type {Map<string, { files: Set<string>, modules: Set<string> }>} */
	const bundled = new Map();
	for (const [file, modules] of Object.entries(record)) {
		for (const module of modules) {
			const directory = /** @type {string} */ (packageDirectory(module, root));
			const entry = bundled.get(directory) ?? { files: new Set(), modules: new Set() };
			entry.files.add(stable(file));
			entry.modules.add(module);
			bundled.set(directory, entry);
		}
	}
	/** Every package to give notice of, with the bundle it is compiled into, if any. */
	/** @type {{ directory: string, files: string[], modules: string[], within: string | null }[]} */
	const found = [];
	for (const [directory, { files, modules }] of bundled) {
		found.push({ directory, files: [...files], modules: [...modules], within: null });
		const { name, version } = identify(directory);
		for (const inside of compiledInto(directory, [...modules], root)) {
			found.push({
				directory: inside,
				files: [...files],
				modules: [],
				within: `${name} ${version}`
			});
		}
	}

	// The reviewed list is asked first: a new package is named as that,
	// before anything else about it can stop the build.
	for (const { directory } of found) {
		const { name, license } = identify(directory);
		if (!(name in REVIEWED)) {
			throw new Error(
				`third-party: ${name} (${license}) is now bundled. Read its licence, then list it in REVIEWED (scripts/third-party.mjs).`
			);
		}
		if (REVIEWED[name] !== license) {
			throw new Error(
				`third-party: ${name} is now under ${license}, and was read under ${REVIEWED[name]}. Read it again, then update REVIEWED (scripts/third-party.mjs).`
			);
		}
	}
	const packages = found
		.map((entry) => ({
			...entry,
			...describePackage(entry.directory),
			inCode: entry.modules.sort().flatMap((file) => noticesInCode(readFileSync(file, 'utf-8'))),
			origins: originsOf(entry.directory, entry.modules)
		}))
		.sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`, 'en'));
	for (const name of Object.keys(REVIEWED)) {
		if (!packages.some((bundledPackage) => bundledPackage.name === name)) {
			throw new Error(
				`third-party: ${name} is no longer bundled. Take it out of REVIEWED (scripts/third-party.mjs).`
			);
		}
	}
	for (const { name, inCode, origins } of packages) {
		heldToRead(name, inCode, NOTICES_READ[name] ?? [], 'carries these notices', 'NOTICES_READ');
		heldToRead(
			name,
			origins,
			ORIGINS_READ[name] ?? [],
			'says where code came from in these lines',
			'ORIGINS_READ'
		);
	}

	const sections = packages.map(
		({ name, version, license, source, texts, files, within, inCode }) => {
			const parts = [
				RULE,
				`${name} ${version}`,
				`Source: ${source}`,
				`Licence: ${license}`,
				...(within ? [`Compiled into: ${within}`] : []),
				`In: ${[...new Set(files)].sort().join(', ')}`
			];
			for (const { file, text } of texts) {
				parts.push(LINE, `${file}, as ${name} ${version} publishes it:`, LINE, text);
			}
			for (const licence of licencesToAdd(license, texts)) {
				const full = FULL_TEXTS[licence];
				const text = readFileSync(full.file, 'utf-8');
				if (createHash('sha256').update(text).digest('hex') !== full.sha256) {
					throw new Error(`third-party: ${full.file} is not the ${licence} text that was read`);
				}
				parts.push(LINE, `The licence those files name (${licence}), in full:`, LINE, text);
			}
			if (inCode.length) {
				parts.push(
					LINE,
					`Notices that stand in the code of ${name} ${version}, word for word:`,
					LINE,
					inCode.map((notice) => notice.comment).join('\n\n'),
					''
				);
			}
			return parts.join('\n');
		}
	);

	const origins = packages.flatMap(({ name, version, origins: noted }) =>
		noted.map(({ comment, files }) => `${name} ${version}, ${files.join(', ')}:\n\n${comment}\n`)
	);
	const last = origins.length
		? [
				RULE,
				'Origins that the code itself notes',
				'',
				'In comments that carry no notice of their own, the code of some of the',
				'packages above says where part of it came from. Each such comment is given',
				'word for word, with the package and the file it stands in.',
				LINE,
				origins.join('\n')
			]
		: [];

	return [
		'Third-party notices for @showfm/embed',
		'',
		'@showfm/embed is released under the MIT licence (the LICENSE file of the',
		'package). The files it ships also hold code from the packages below, some of',
		'it compiled into another of them. Each is given with its version, the address',
		'of its source, the licence it names, the shipped files its code is in, its',
		'licence and notice files as that package publishes them, and the notices that',
		'stand in its code. After the last package come the comments in which that',
		'code says where part of it came from.',
		'',
		'This file is written by the build. The names, versions, licence files,',
		'notices and comments are read from the installed packages. Where a licence',
		'file names a licence without holding it, the licence follows in full, from',
		'the copy the build keeps. Keep this file with the files of dist/cdn/',
		'wherever they are hosted.',
		'',
		...sections,
		...last,
		RULE,
		''
	].join('\n');
}
