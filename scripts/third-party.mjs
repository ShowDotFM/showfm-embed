/**
 * The third-party notices: which packages have code in the files the build
 * writes, and the file that carries their licences
 * (dist/cdn/THIRD-PARTY-NOTICES.txt).
 *
 * Nothing here is typed by hand. Each build records, from its own module
 * graph, the packages with code in each file it writes (`recordBundled`).
 * scripts/build.mjs then writes the notices from the installed packages:
 * name, version, source address and licence file, read from the directory
 * the bundled modules came from.
 *
 * A package is bundled only after its licence has been read: the build
 * fails on one that REVIEWED does not list, and on a listed one whose
 * licence has changed or that is no longer bundled.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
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
	// A constant Svelte's runtime imports.
	'esm-env': 'MIT',
	// Plays a video's HLS; a chunk of its own (CONTRIBUTING.md).
	'hls.js': 'Apache-2.0',
	// The runtime the elements run on.
	svelte: 'MIT'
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

/**
 * The directory of the package a module belongs to, or null for the
 * package's own source. Throws for a module from anywhere else, so that
 * code of unknown origin cannot ship unnoticed.
 * @param {string} id @param {string} [root]
 */
export function packageDirectory(id, root = process.cwd()) {
	const path = id.split('?')[0].replace(/\\/g, '/');
	const marker = '/node_modules/';
	const at = path.lastIndexOf(marker);
	if (at === -1) {
		if (path.startsWith(`${root.replace(/\\/g, '/')}/src/`)) return null;
		throw new Error(
			`third-party: ${JSON.stringify(id)} is neither this package's source nor in a package`
		);
	}
	const [scope, name] = path.slice(at + marker.length).split('/');
	return path.slice(0, at + marker.length) + (scope.startsWith('@') ? `${scope}/${name}` : scope);
}

/**
 * The directories of the third-party packages among `ids`, sorted.
 * @param {string[]} ids @param {string} [root]
 */
export function bundledPackages(ids, root) {
	const directories = new Set();
	for (const id of ids) {
		const directory = packageDirectory(id, root);
		if (directory) directories.add(directory);
	}
	return [...directories].sort();
}

/**
 * The third-party packages with code in one output file.
 * @param {{ modules: Record<string, { renderedLength: number }> }} chunk
 */
export const packagesIn = (chunk) =>
	bundledPackages(
		Object.entries(chunk.modules)
			.filter(([, module]) => module.renderedLength > 0)
			.map(([id]) => id)
	);

/**
 * A Rollup plugin that records the third-party packages with code in each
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
				if (file.type === 'chunk') files[`${directory}/${file.fileName}`] = packagesIn(file);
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
 * What a package says of itself, and its licence files as published.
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
	// The licence, and a NOTICE file where a package has one.
	const texts = readdirSync(directory)
		.filter((file) => /^(licen[cs]e|notice)(\.|$)/i.test(file))
		.sort()
		.map((file) => ({ file, text: readFileSync(join(directory, file), 'utf-8') }));
	if (!texts.some(({ file }) => /^licen[cs]e/i.test(file))) {
		throw new Error(`third-party: ${name} ships no licence file`);
	}
	return { name, version, license, source, texts };
}

/**
 * The comment that opens a file made of third-party code alone.
 * @param {string[]} directories
 */
export function banner(directories) {
	return directories
		.map(describePackage)
		.map(
			({ name, version, license, source }) =>
				`/*! ${name} ${version} | ${license} | ${source} | Licence and notices: ${NOTICES_FILE}, next to v1.js */\n`
		)
		.join('');
}

/** A shipped file's name as it is from release to release: no content hash. */
const stable = (/** @type {string} */ file) =>
	file.replace(/(\/chunks\/[\w.]+)-[\w-]{8}\.js$/, '$1-*.js');

const RULE = '='.repeat(78);
const LINE = '-'.repeat(78);

/**
 * The text of the notices file. `record` maps each shipped file to the
 * directories of the packages with code in it. Throws unless those packages
 * are exactly the ones REVIEWED lists, under the licences it lists.
 * @param {Record<string, string[]>} record
 */
export function notices(record) {
	/** @type {Map<string, string[]>} */
	const files = new Map();
	for (const [file, directories] of Object.entries(record)) {
		for (const directory of directories) {
			files.set(directory, [...(files.get(directory) ?? []), stable(file)]);
		}
	}
	// The reviewed list is asked first: a new package is named as that,
	// before anything else about it can stop the build.
	for (const directory of files.keys()) {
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
	const packages = [...files.keys()]
		.map((directory) => ({ ...describePackage(directory), files: files.get(directory) ?? [] }))
		.sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`, 'en'));
	for (const name of Object.keys(REVIEWED)) {
		if (!packages.some((bundled) => bundled.name === name)) {
			throw new Error(
				`third-party: ${name} is no longer bundled. Take it out of REVIEWED (scripts/third-party.mjs).`
			);
		}
	}

	const sections = packages.map(({ name, version, license, source, texts, files: inFiles }) => {
		const parts = [
			RULE,
			`${name} ${version}`,
			`Source: ${source}`,
			`Licence: ${license}`,
			`In: ${[...new Set(inFiles)].sort().join(', ')}`
		];
		for (const { file, text } of texts)
			parts.push(LINE, `${file}, as ${name} ${version} publishes it:`, LINE, text);
		const full = FULL_TEXTS[license];
		if (full && !texts.some(({ text }) => text.includes(full.has))) {
			const text = readFileSync(full.file, 'utf-8');
			if (createHash('sha256').update(text).digest('hex') !== full.sha256) {
				throw new Error(`third-party: ${full.file} is not the ${license} text that was read`);
			}
			parts.push(LINE, `The licence that file names (${license}), in full:`, LINE, text);
		}
		return parts.join('\n');
	});

	return [
		'Third-party notices for @showfm/embed',
		'',
		'@showfm/embed is released under the MIT licence (the LICENSE file of the',
		'package). The files it ships also hold code from the packages below. Each is',
		'given with its version, the address of its source, the licence it names, the',
		'shipped files its code is in, and its licence file as that package publishes',
		'it.',
		'',
		'This file is written by the build from the installed packages. Keep it with',
		'the files of dist/cdn/ wherever they are hosted.',
		'',
		...sections,
		RULE,
		''
	].join('\n');
}
