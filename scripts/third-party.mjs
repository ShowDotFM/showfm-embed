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
 *   drops, are carried word for word.
 *
 * Code ships only after its licence has been read: the build fails on a
 * package that REVIEWED does not list, on a listed one whose licence has
 * changed or that is no longer bundled, and on a notice in the bundled code
 * that NOTICES_READ does not list.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
 * The copyright lines of the notices that stand as comments in each
 * package's bundled code, as read. The comments are carried whole.
 * @type {Record<string, string[]>}
 */
export const NOTICES_READ = {
	'hls.js': [
		'Copyright (C) 1999 Masanao Izumo <iz@onicos.co.jp>',
		'Copyright 2013 vtt.js Contributors',
		'Copyright (c) 2015-2016, DASH Industry Forum.'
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

/** A line of a notice that names who holds the copyright, and when. */
const COPYRIGHT_LINE = /(?:copyright|\(c\)|©).*\b(?:19|20)\d\d\b/i;

/**
 * The comments in `code` that hold a copyright line, whole and in order,
 * each with its copyright lines as written.
 * @param {string} code
 */
export function noticesInCode(code) {
	return [...code.matchAll(/\/\*[\s\S]*?\*\/|(?:^[ \t]*\/\/.*(?:\n|$))+/gm)]
		.map(([comment]) => ({
			comment: comment.trimEnd(),
			lines: comment
				.split('\n')
				.filter((line) => COPYRIGHT_LINE.test(line))
				.map((line) => line.replace(/^[\s/*]+/, '').trim())
		}))
		.filter(({ lines }) => lines.length);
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
			inCode: entry.modules.sort().flatMap((file) => noticesInCode(readFileSync(file, 'utf-8')))
		}))
		.sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`, 'en'));
	for (const name of Object.keys(REVIEWED)) {
		if (!packages.some((bundledPackage) => bundledPackage.name === name)) {
			throw new Error(
				`third-party: ${name} is no longer bundled. Take it out of REVIEWED (scripts/third-party.mjs).`
			);
		}
	}
	for (const { name, inCode } of packages) {
		const lines = inCode.flatMap((notice) => notice.lines);
		const read = NOTICES_READ[name] ?? [];
		if (JSON.stringify(lines) !== JSON.stringify(read)) {
			throw new Error(
				`third-party: the code of ${name} carries these notices: ${JSON.stringify(lines)}, and these were read: ${JSON.stringify(read)}. Read them, then update NOTICES_READ (scripts/third-party.mjs).`
			);
		}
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

	return [
		'Third-party notices for @showfm/embed',
		'',
		'@showfm/embed is released under the MIT licence (the LICENSE file of the',
		'package). The files it ships also hold code from the packages below, some of',
		'it compiled into another of them. Each is given with its version, the address',
		'of its source, the licence it names, the shipped files its code is in, its',
		'licence and notice files as that package publishes them, and the notices that',
		'stand in its code.',
		'',
		'This file is written by the build. The names, versions, licence files and',
		'notices are read from the installed packages. Where a licence file names a',
		'licence without holding it, the licence follows in full, from the copy the',
		'build keeps. Keep this file with the files of dist/cdn/ wherever they are',
		'hosted.',
		'',
		...sections,
		RULE,
		''
	].join('\n');
}
