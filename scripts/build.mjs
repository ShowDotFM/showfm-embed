/**
 * Builds every package output into dist/:
 *
 *   dist/svelte/    Svelte 5 source and pure modules (svelte-package)
 *   dist/cdn/v1.js  classic script that registers the elements (vite.cdn.config.ts)
 *   dist/cdn/chunks/*.js  lazy chunks v1.js loads next to itself (the episode list, the play
 *                   button, the transcript, the video mode, hls.js and the booking form)
 *   dist/cdn/click-loader.js  the inline load="click" loader (vite.loader.config.ts)
 *   dist/cdn/click-loader-local.js  the same loader for self-hosters, with no CDN default
 *   dist/cdn/v1-fallback.css  optional styles for elements before they upgrade
 *   dist/cdn/locales/*.js  German and French strings, loaded by v1.js on demand
 *   dist/cdn/THIRD-PARTY-NOTICES.txt  the licences of the packages with code in these files
 *   dist/server.js  the pure modules, no side effects (vite.server.config.ts)
 *   dist/index.js   the package root: dist/server.js plus the registration
 *   dist/jsx/       React, Preact and Solid JSX typings
 *   dist/*.d.ts     types for the root and server entries, pointing into dist/svelte
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transformWithEsbuild } from 'vite';

import { NOTICES_FILE, RECORD_ENV, notices } from './third-party.mjs';

/** @param {string} command @param {string[]} args */
const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });

rmSync('dist', { recursive: true, force: true });

// Each Vite build below records the third-party modules with code in the
// files it writes; the notices are written from that at the end. The record
// goes when this script ends, however it ends.
const recorded = mkdtempSync(join(tmpdir(), 'showfm-bundled-'));
process.env[RECORD_ENV] = recorded;
process.on('exit', () => rmSync(recorded, { recursive: true, force: true }));

// Svelte source entry. svelte-package copies every file under src/lib, so the
// tests are removed from its output afterwards.
run('svelte-package', ['--input', 'src/lib', '--output', 'dist/svelte']);
rmSync('dist/svelte/__tests__', { recursive: true, force: true });

// The classic script (empties dist/cdn only) and the pure server entry.
run('vite', ['build', '--config', 'vite.cdn.config.ts']);
run('vite', ['build', '--config', 'vite.server.config.ts', '--logLevel', 'warn']);
run('vite', ['build', '--config', 'vite.loader.config.ts', '--logLevel', 'warn']);
run('vite', [
	'build',
	'--config',
	'vite.loader.config.ts',
	'--mode',
	'self-hosted',
	'--logLevel',
	'warn'
]);

// The fallback stylesheet, minified.
const fallbackCss = await transformWithEsbuild(
	readFileSync('src/cdn/v1-fallback.css', 'utf-8'),
	'v1-fallback.css',
	{ loader: 'css', minify: true, target: ['chrome87', 'edge88', 'firefox78', 'safari14'] }
);
writeFileSync('dist/cdn/v1-fallback.css', fallbackCss.code);

// Locale chunks for v1.js, which carries English only. Each is a classic
// script that registers its table where strings.ts looks (one registry per
// page, under a registered symbol). The tables come from the built server
// entry, so they are the ones the npm entries bundle.
const { STRING_TABLES } = await import(new URL('../dist/server.js', import.meta.url).href);
const LOCALE_KEY = "Symbol.for('showfm.locales.v1')";
mkdirSync('dist/cdn/locales', { recursive: true });
for (const [language, table] of Object.entries(STRING_TABLES)) {
	if (language === 'en') continue;
	writeFileSync(
		`dist/cdn/locales/${language}.js`,
		`(globalThis[${LOCALE_KEY}]||(globalThis[${LOCALE_KEY}]={})).${language}=${JSON.stringify(table)};\n`
	);
}

// The package root. Svelte's compiled element code calls
// customElements.define and extends HTMLElement as soon as it runs, so it
// cannot be imported unguarded in Node or SSR. The root therefore carries
// the classic script verbatim inside a function, and calls it synchronously
// only where custom elements exist. One build of the elements is used
// everywhere, and a browser import still registers before it returns.
const v1 = readFileSync('dist/cdn/v1.js', 'utf-8');
// The lazy chunks register factories that v1.js runs on demand. The root
// cannot fetch them next to itself, so it carries them, registered before
// the elements: a list then mounts without a request.
//
// Except hls.js, which only a video outside Safari needs and which is
// larger than everything else together. The root registers a stand-in for
// it whose `load()` imports the chunk file (a dynamic import a bundler
// splits off), runs the factory that file registers, and gives its exports.
// The video chunk (VideoControls.svelte) calls `load()` when it finds it.
const CHUNK_REGISTRY = "globalThis[Symbol.for('showfm.chunks.v1')]";
const chunkFiles = readdirSync('dist/cdn/chunks')
	.filter((file) => file.endsWith('.js'))
	.sort();
//
// The booking form is deferred too: a page with no booking element should
// not carry it. Its stand-in gives each mount function at once and imports
// the chunk file behind it, so the element's stub (lazy-element.ts) works
// as it does with any chunk.
/** @param {string} file */
const deferred = (file) => file.startsWith('hls-');
/** @param {string} file */
const deferredMounts = (file) => file.startsWith('booking-');
const BOOKING_MOUNTS = ['mountBooking', 'mountBookingReceipt'];
const chunks = chunkFiles.map((file) =>
	deferredMounts(file)
		? [
				`\t(${CHUNK_REGISTRY} ||= {})[${JSON.stringify(`chunks/${file}`)}] ||= function (require, exports) {`,
				'\t\tlet loading;',
				`\t\tconst load = () => (loading ||= import(${JSON.stringify(`./cdn/chunks/${file}`)}).then(() => {`,
				'\t\t\tconst loaded = {};',
				`\t\t\t${CHUNK_REGISTRY}[${JSON.stringify(`chunks/${file}`)}](require, loaded);`,
				'\t\t\treturn loaded;',
				'\t\t}));',
				`\t\tfor (const name of ${JSON.stringify(BOOKING_MOUNTS)}) {`,
				'\t\t\texports[name] = (host) => {',
				'\t\t\t\tlet connection;',
				'\t\t\t\tlet connected = true;',
				'\t\t\t\tload().then(',
				'\t\t\t\t\t(loaded) => {',
				'\t\t\t\t\t\tconnection = loaded[name](host);',
				'\t\t\t\t\t\tif (!connected) connection(false);',
				'\t\t\t\t\t},',
				'\t\t\t\t\t// The chunk did not load: the element keeps its fallback.',
				'\t\t\t\t\t() => {}',
				'\t\t\t\t);',
				'\t\t\t\treturn (state) => {',
				'\t\t\t\t\tconnected = state;',
				'\t\t\t\t\tconnection?.(state);',
				'\t\t\t\t};',
				'\t\t\t};',
				'\t\t}',
				'\t};'
			].join('\n')
		: deferred(file)
			? [
					`\t(${CHUNK_REGISTRY} ||= {})[${JSON.stringify(`chunks/${file}`)}] ||= function (require, exports) {`,
					'\t\tlet loading;',
					`\t\texports.load = () => (loading ||= import(${JSON.stringify(`./cdn/chunks/${file}`)}).then(() => {`,
					'\t\t\tconst loaded = {};',
					`\t\t\t${CHUNK_REGISTRY}[${JSON.stringify(`chunks/${file}`)}](require, loaded);`,
					'\t\t\treturn loaded;',
					'\t\t}));',
					'\t};'
				].join('\n')
			: readFileSync(`dist/cdn/chunks/${file}`, 'utf-8').trimEnd()
);
writeFileSync(
	'dist/index.js',
	[
		'// Generated by scripts/build.mjs. Registers the show.fm elements in browsers',
		'// (the body of registerShowfmElements is dist/cdn/v1.js) and re-exports the',
		'// pure modules from ./server.js. Importing it outside a browser is safe.',
		"export * from './server.js';",
		"import { STRING_TABLES as showfmStringTables } from './server.js';",
		'function registerShowfmElements() {',
		v1.trimEnd(),
		'}',
		'// Each element registers only if its name is free (src/lib/element.ts), so a page',
		'// that already has an older copy still gets the elements that copy lacks.',
		"if (typeof customElements !== 'undefined' && typeof HTMLElement !== 'undefined') {",
		'\t// The classic script loads German and French on demand; here they are bundled already.',
		`\tconst locales = (globalThis[${LOCALE_KEY}] ||= {});`,
		'\tfor (const [language, table] of Object.entries(showfmStringTables)) if (language !== "en") locales[language] ||= table;',
		'\t// The lazy chunks, registered for v1.js to run instead of fetching them.',
		...chunks,
		'\tregisterShowfmElements();',
		'}',
		''
	].join('\n')
);

// The third-party notices, next to v1.js: every package with code in a
// file written above, with its licence and notices (scripts/third-party.mjs). Every
// build must have recorded, so that none drops out unseen.
/** @type {Record<string, string[]>} */
const bundled = {};
for (const build of ['cdn', 'server', 'loader', 'loader-self-hosted']) {
	Object.assign(bundled, JSON.parse(readFileSync(join(recorded, `${build}.json`), 'utf-8')));
}
// The root carries v1.js and the chunks it does not defer.
bundled['dist/index.js'] = [
	'v1.js',
	...chunkFiles
		.filter((file) => !deferred(file) && !deferredMounts(file))
		.map((file) => `chunks/${file}`)
].flatMap((file) => bundled[`dist/cdn/${file}`]);
writeFileSync(`dist/cdn/${NOTICES_FILE}`, notices(bundled));

// Types for the root and server entries. svelte-package has already emitted
// declarations for src/lib.
writeFileSync(
	'dist/server.d.ts',
	"// Generated by scripts/build.mjs. Types for src/server.ts.\nexport * from './svelte/modules.js';\n"
);
writeFileSync(
	'dist/index.d.ts',
	[
		'// Generated by scripts/build.mjs. Types for the package root.',
		"export * from './server.js';",
		"export type {\n\tShowfmBookingAttributes,\n\tShowfmBookingElement,\n\tShowfmBookingReceiptAttributes,\n\tShowfmBookingReceiptElement,\n\tShowfmEpisodesAttributes,\n\tShowfmEpisodesElement,\n\tShowfmPlayAttributes,\n\tShowfmPlayElement,\n\tShowfmPlayerAttributes,\n\tShowfmPlayerElement,\n\tShowfmTranscriptAttributes,\n\tShowfmTranscriptElement\n} from './svelte/element-types.js';",
		''
	].join('\n')
);

// JSX typings: type-only entries, each with an empty module beside it so the
// export resolves for runtimes as well as for TypeScript.
mkdirSync('dist/jsx', { recursive: true });
for (const file of readdirSync('src/jsx')) {
	if (!file.endsWith('.d.ts')) continue;
	// src/lib is shipped as dist/svelte, so the one relative import moves with it.
	const source = readFileSync(`src/jsx/${file}`, 'utf-8');
	writeFileSync(`dist/jsx/${file}`, source.replaceAll("'../lib/", "'../svelte/"));
	writeFileSync(`dist/jsx/${file.replace(/\.d\.ts$/, '.js')}`, 'export {};\n');
}
