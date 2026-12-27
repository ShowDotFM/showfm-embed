/**
 * Classic-script build of the player: `dist/cdn/v1.js`.
 *
 * This is the file served as /player/v1.js. It started as the build the
 * show.fm app used before the player moved here, option for option. Since
 * 1.1 it minifies the component CSS and uses terser, to stay inside the
 * 31.8 kB budget (30 kB until 1.7 added the transcript reader, 31 kB until
 * 1.8 added video mode's stage, the More menu and a fresh start for each
 * episode a player is handed, 31.6 kB until the booking form's stubs, its
 * error colour and the four pieces of the runtime only it uses).
 * configFile: false keeps it independent of svelte.config.js: only this
 * build (and the ESM build) compiles with customElement: true.
 * Versioning: compatible changes update v1.js in place; breaking player
 * changes ship as a new v2 entry.
 */
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { minify } from 'terser';
import {
	build,
	defineConfig,
	transformWithEsbuild,
	type Plugin,
	type Rollup,
	type UserConfig
} from 'vite';

import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';

import { recordBundled } from './scripts/third-party.mjs';

/**
 * Minifies each component's CSS before Svelte scopes it. Custom elements
 * carry their CSS as a string inside the script, which the JS minifier
 * leaves as written, so without this every comment and indent ships.
 */
const minifyStyles = {
	name: 'minify-styles',
	style: async ({ content, filename }: { content: string; filename?: string }) => {
		const result = await transformWithEsbuild(content, `${filename ?? 'component'}.css`, {
			loader: 'css',
			minify: true,
			// Keep the output to syntax every browser the player supports reads.
			target: ['chrome87', 'edge88', 'firefox78', 'safari14']
		});
		return { code: result.code };
	}
};

/**
 * The CDN script carries English only: strings.ts's bundled locales
 * (locales/index.ts) become locales/lazy.ts, which loads German and French
 * from dist/cdn/locales/ when an element needs them.
 */
const lazyLocales = {
	name: 'lazy-locales',
	enforce: 'pre' as const,
	resolveId(source: string, importer?: string) {
		if (/^\.\/locales\/index(\.js)?$/.test(source) && importer) {
			return fileURLToPath(new URL('./src/lib/locales/lazy.ts', import.meta.url));
		}
		return null;
	}
};

/**
 * The elements mount their components fresh and never hydrate server HTML,
 * so Svelte's hydration flag is pinned to false. Rollup then drops every
 * hydration branch in the runtime, in v1.js and in the chunks alike.
 * The build fails if Svelte changes the lines this relies on.
 */
const noHydration: Plugin = {
	name: 'no-hydration',
	transform(code, id) {
		if (
			!id.split('?')[0].replace(/\\/g, '/').endsWith('/svelte/src/internal/client/dom/hydration.js')
		)
			return null;
		const pinned = code
			.replace('export let hydrating = false;', 'export const hydrating = false;')
			.replace(/(export function set_hydrating\(value\) \{)\s*hydrating = value;/, '$1');
		if (!pinned.includes('export const hydrating = false;') || /\bhydrating = value/.test(pinned)) {
			throw new Error('no-hydration: svelte/src/internal/client/dom/hydration.js has changed');
		}
		return { code: pinned, map: null };
	}
};

/**
 * Where Svelte puts a component's CSS. Its runtime appends a <style>
 * element to the component's root (append_styles). Here the CSS goes where
 * all of an element's CSS goes (src/lib/sheets.ts): a constructed sheet the
 * shadow root adopts, which a page's Content Security Policy does not
 * refuse, or in a browser without those the same <style> element with the
 * page's nonce. A root's CSS must all go one way, because adopted sheets
 * come after <style> elements in the cascade.
 *
 * The build fails unless Svelte's file is, byte for byte, the one this was
 * written for (SVELTE_CSS_SHA256). After an upgrade of Svelte that changes
 * it: read the new append_styles, keep this in step, then pin the new hash
 * (scripts/__tests__/svelte-styles.test.ts says the same before a build does).
 *
 * A file that has moved is not found here, so nothing is rewritten and this
 * says nothing: the build then fails at booking-own-copies, which finds a
 * copy of sheets.ts in a chunk. Look here first when it does.
 */
const SVELTE_CSS = 'svelte/src/internal/client/dom/css.js';
const SVELTE_CSS_SHA256 = 'eebebf9df494e15bc00acc60a3eba1fac003a2a7047e3cd769862de2eb1fcb36';
const SVELTE_STYLE_ELEMENT = [
	"\t\t\tconst style = create_element('style');",
	'\t\t\tstyle.id = css.hash;',
	'\t\t\tstyle.textContent = css.code;',
	'',
	'\t\t\ttarget.appendChild(style);',
	'',
	'\t\t\tif (DEV) {',
	'\t\t\t\tregister_style(css.hash, style);',
	'\t\t\t}',
	''
].join('\n');
const SHEETS = fileURLToPath(new URL('./src/lib/sheets.ts', import.meta.url));

const adoptedStyles: Plugin = {
	name: 'adopted-styles',
	transform(code, id) {
		if (!id.split('?')[0].replace(/\\/g, '/').endsWith(`/${SVELTE_CSS}`)) return null;
		if (
			createHash('sha256').update(code).digest('hex') !== SVELTE_CSS_SHA256 ||
			code.split(SVELTE_STYLE_ELEMENT).length !== 2
		) {
			throw new Error(`adopted-styles: ${SVELTE_CSS} has changed. Read its append_styles first.`);
		}
		return {
			code:
				`import { addStyles } from ${JSON.stringify(SHEETS)};\n` +
				code.replace(
					SVELTE_STYLE_ELEMENT,
					'\t\t\taddStyles(target, css.code, 0, false, css.hash);\n'
				),
			map: null
		};
	}
};

/**
 * Svelte scopes each component's CSS with a class on every element and
 * selector. Here that does nothing: the components draw inside their
 * element's shadow root, which already keeps their CSS in and the page's
 * out (PlayerCore and ShowfmPlayer share one root and no class names, and
 * PlayerCore's type selectors sit under `:where(.player)`). So this build
 * drops the class, which keeps v1.js within its budget. The hash stays as
 * the <style> element's id and in keyframe names. Svelte apps
 * (@showfm/embed/svelte) compile the source themselves, scoped as usual.
 * The build fails if a use of the hash is left that this does not know.
 */
const unscopedStyles: Plugin = {
	name: 'unscoped-styles',
	enforce: 'post',
	transform(code, id) {
		if (!id.split('?')[0].endsWith('.svelte')) return null;
		const hash = /hash: (['"])(svelte-[a-z0-9]+)\1/.exec(code)?.[2];
		if (!hash) return null;
		// A compound that is only the class (Svelte writes `*` as `:where(.h)`)
		// becomes `*`; elsewhere `.a.h` and `.a:where(.h)` lose it.
		const alone = (selector: string) => new RegExp(`(^|[\\s>+~,{}'"\`])${selector}(?![\\w-])`, 'g');
		const unscoped = code
			.replace(alone(`:where\\(\\.${hash}\\)`), '$1*')
			.replaceAll(`:where(.${hash})`, '')
			.replace(alone(`\\.${hash}`), '$1*')
			.replace(new RegExp(`\\.${hash}(?![\\w-])`, 'g'), '')
			// In templates: `class="h"` and `class="a h"`.
			.replace(new RegExp(` class=(\\\\?["'])${hash}\\1`, 'g'), '')
			.replace(new RegExp(` ${hash}(?=\\\\?["'])`, 'g'), '')
			// The hash argument of set_class().
			.replace(new RegExp(`(?<!hash: )(['"])${hash}\\1(?=\\s*[,)])`, 'g'), 'null');
		const left = unscoped.replace(/hash: (['"])svelte-[a-z0-9]+\1/, '').replaceAll(`${hash}-`, '');
		if (left.includes(hash)) throw new Error(`unscoped-styles: ${id} still uses ${hash}`);
		return { code: unscoped, map: null };
	}
};

/**
 * The booking chunk's own copies. A chunk may share code with v1.js only
 * (classicChunks below fails the build otherwise), and Rollup moves a module
 * that two chunks import into a third file. The booking form is written as
 * ordinary Svelte, for apps that render it on the server, so it uses
 * `{#each}` and other pieces of the runtime that v1.js does not hold and
 * another chunk may.
 *
 * So every module the booking chunk reaches that v1.js does not hold is
 * given an id of its own (a query on its path), which makes it the booking
 * chunk's alone: Rollup then has nothing to share. What v1.js holds (the
 * runtime's core, its signals, the shared modules) is still imported from
 * v1.js, one copy for the page.
 *
 * A copy must hold no state that the page needs one of. The runtime's
 * scheduler, its effects and its signals are all in v1.js. The form's own
 * modules (src/lib/booking/) belong to this chunk alone. The pieces of
 * Svelte that are copied are listed in BOOKING_OWN_RUNTIME, each read for
 * what it keeps at module level; the build fails on any other, so a new one
 * is read before it ships (scripts/__tests__/booking-own-copies.test.ts
 * holds the list to what was read).
 *
 * Which modules v1.js holds is only known once Rollup has shaken the tree,
 * so the build runs twice: a first pass that writes nothing and lists them
 * (`modulesInV1` below), then the real one.
 *
 * A module v1.js holds stays there whole, so a function in it that only the
 * booking chunk calls is added to v1.js. That is why the form sets `value`
 * and listens for `input` itself: `bind:value` would add its wiring to
 * v1.js. Check `pnpm size` for v1.js after any change to the form.
 */
/**
 * The pieces of Svelte's runtime the booking chunk holds a copy of:
 * - each.js draws `{#each}`. It keeps one detached text node, made on first
 *   use, to park rows on while it reorders them. Each copy parks its own
 *   rows on its own node.
 * - snippet.js draws `{@render}`. It keeps nothing.
 */
const BOOKING_OWN_RUNTIME = [
	'svelte/src/internal/client/dom/blocks/each.js',
	'svelte/src/internal/client/dom/blocks/snippet.js'
];
/** The form's own modules, and its mount module. */
const BOOKING_OWN_SOURCE = /\/src\/lib\/booking(\/[\w.-]+|\.svelte\.ts)$/;

const OWN_COPY = 'showfm-booking';
const ownCopy = (id: string) => `${id}${id.includes('?') ? '&' : '?'}${OWN_COPY}`;
const withoutOwnCopy = (id: string) => id.replace(new RegExp(`[?&]${OWN_COPY}$`), '');
const BOOKING_ENTRY = /\/src\/lib\/booking\.svelte\.ts$/;

const bookingOwnCopies = (inV1: Set<string>): Plugin => ({
	name: 'booking-own-copies',
	enforce: 'pre',
	async resolveId(source, importer, options) {
		if (!importer) return null;
		const from = withoutOwnCopy(importer);
		if (from === importer && !BOOKING_ENTRY.test(importer.replace(/\\/g, '/'))) return null;
		const resolved = await this.resolve(source, from, { ...options, skipSelf: true });
		if (!resolved || resolved.external || resolved.id.startsWith('\0')) return resolved;
		return inV1.has(resolved.id) ? resolved : { ...resolved, id: ownCopy(resolved.id) };
	},
	// Only a copy with code of its own counts: a module that only re-exports
	// others gets an id of its own too, and leaves nothing in the chunk.
	generateBundle(_options, bundle) {
		for (const file of Object.values(bundle)) {
			if (file.type !== 'chunk') continue;
			for (const [id, module] of Object.entries(file.modules)) {
				if (id === withoutOwnCopy(id) || !module.renderedLength) continue;
				const path = id.split('?')[0].replace(/\\/g, '/');
				if (BOOKING_OWN_SOURCE.test(path) || BOOKING_OWN_RUNTIME.some((own) => path.endsWith(own)))
					continue;
				throw new Error(
					`booking-own-copies: ${file.fileName} holds its own copy of ${path}. Read it for state the page needs one of, then list it in BOOKING_OWN_RUNTIME.`
				);
			}
		}
	}
});

/** Where every lazy chunk registers itself, shared by every copy on the page. */
const CHUNK_REGISTRY = "Symbol.for('showfm.chunks.v1')";

/**
 * v1.js is a classic script, and classic scripts cannot share code with a
 * second file the way modules can. So the bundle is built as CommonJS, which
 * Rollup can split, and each file is then wrapped to run without a module
 * system:
 *
 * - v1.js runs at once inside a function. Its `exports` object holds the
 *   bindings the lazy chunks import from it (the Svelte runtime and the
 *   shared modules), so a chunk carries only its own code. Rollup keeps
 *   those exports live: it re-assigns `exports.x` whenever `x` changes.
 * - A dynamic `import()` is rendered as the chunk's path, which the
 *   element's loader (lazy-element.ts) adds as a script next to v1.js.
 * - A lazy chunk registers a factory under CHUNK_REGISTRY, keyed by its
 *   hashed file name. The loader runs it with v1.js's exports. The npm root
 *   (scripts/build.mjs) carries the chunks inline, so their factories are
 *   registered before anything asks and nothing is fetched.
 *
 * The hash in the file name keeps a cached v1.js from running a newer
 * chunk: the chunk it asks for is the one it was built with.
 *
 * Each wrapped file is mangled once more, so `exports` and `require` become
 * local short names: the files read as plain scripts (to publint as well)
 * and come out a little smaller.
 */
const classicChunks: Plugin = {
	name: 'classic-chunks',
	renderDynamicImport() {
		return { left: '(', right: ')' };
	},
	async generateBundle(_options, bundle) {
		for (const file of Object.values(bundle)) {
			if (file.type !== 'chunk') continue;
			let code: string;
			if (file.isEntry) {
				code = `!function(){"use strict";var exports={};\n${file.code}\n}();\n`;
			} else {
				const shared = file.imports.filter((name) => name !== 'v1.js');
				if (shared.length) {
					throw new Error(`${file.fileName} imports ${shared.join(', ')}; only v1.js is shared`);
				}
				// A chunk that loads another (the video chunk loads hls.js) names it
				// relative to itself, but loadChunk resolves every path against
				// v1.js and registers it by that path: rewrite it so.
				let own = file.code;
				for (const name of file.dynamicImports) {
					const relative = JSON.stringify(`./${name.split('/').pop()}`);
					if (!own.includes(relative)) {
						throw new Error(`classic-chunks: ${file.fileName} does not name ${name}`);
					}
					own = own.replaceAll(relative, JSON.stringify(`./${name}`));
				}
				code =
					`(globalThis[${CHUNK_REGISTRY}]||(globalThis[${CHUNK_REGISTRY}]={}))[${JSON.stringify(file.fileName)}]=function(require,exports){\n` +
					own +
					'\n};\n';
			}
			const mangled = await minify(code, { ecma: 2020, compress: { passes: 2 }, mangle: true });
			file.code = mangled.code! + '\n';
		}
	}
};

/**
 * The build's options. `inV1` is null for the first pass, which only lists
 * what v1.js holds: it writes nothing, so it skips the wrapping and the
 * minifying, and Rollup may share modules between chunks there.
 */
const cdnBuild = (inV1: Set<string> | null): UserConfig => ({
	// Tells sheets.ts that this is the elements' build: every component is in
	// an element's own shadow root, whose CSS is all adopted.
	define: { __SHOWFM_ELEMENTS__: 'true' },
	plugins: [
		lazyLocales,
		...(inV1 ? [bookingOwnCopies(inV1), classicChunks, recordBundled('cdn', 'dist/cdn')] : []),
		noHydration,
		adoptedStyles,
		unscopedStyles,
		svelte({
			configFile: false,
			preprocess: [vitePreprocess(), minifyStyles],
			// No version stamp on window: v1.js has no bytes to spare for it.
			compilerOptions: { customElement: true, discloseVersion: false },
			// The episode list, the play button, the mini-player and the
			// transcript are mounted into their elements by hand
			// (episodes.svelte.ts, play.svelte.ts, transcript.svelte.ts), so they
			// need no custom-element wrapper; their CSS still goes into the
			// shadow root they are mounted in.
			dynamicCompileOptions: ({ filename }) =>
				/\/(EpisodeList|PlayButton|MiniPlayer|Transcript|VideoControls)\.svelte$/.test(filename) ||
				/\/booking\/[A-Za-z]+\.svelte$/.test(filename)
					? { customElement: false, css: 'injected' }
					: undefined
		})
	],
	build: {
		lib: {
			entry: 'src/lib/element.ts',
			formats: ['cjs'],
			fileName: () => 'v1.js'
		},
		rollupOptions: {
			// Lets v1.js export what the chunks share, instead of Rollup moving
			// the shared code into a third file.
			preserveEntrySignatures: 'allow-extension',
			output: {
				// episodes.svelte.ts → chunks/episodes-[hash].js, play.svelte.ts →
				// chunks/play-[hash].js, transcript.svelte.ts → chunks/transcript-[hash].js
				chunkFileNames: (chunk) => `chunks/${chunk.name.replace(/\.svelte$/, '')}-[hash].js`,
				exports: 'named',
				// Short names for the bindings v1.js shares with the chunks.
				minifyInternalExports: true
			}
		},
		outDir: 'dist/cdn',
		sourcemap: !!process.env.SOURCEMAP,
		emptyOutDir: true,
		target: 'es2020',
		// terser packs this bundle about 2 kB (gzipped) smaller than esbuild,
		// which keeps the classic script inside its size budget.
		minify: 'terser',
		terserOptions: { ecma: 2020, compress: { passes: 2 } }
	}
});

/** Every module with code in v1.js, from a pass that writes nothing. */
async function modulesInV1(): Promise<Set<string>> {
	const options = cdnBuild(null);
	const result = await build({
		...options,
		configFile: false,
		logLevel: 'warn',
		build: { ...options.build, write: false, minify: false }
	});
	const outputs = (Array.isArray(result) ? result : [result]) as { output: Rollup.OutputChunk[] }[];
	const entry = outputs
		.flatMap(({ output }) => output)
		.find((file) => file.type === 'chunk' && file.isEntry);
	if (!entry) throw new Error('modulesInV1: the first pass has no entry chunk');
	return new Set(
		Object.entries(entry.modules)
			.filter(([, module]) => module.renderedLength > 0)
			.map(([id]) => id)
	);
}

export default defineConfig(async () => cdnBuild(await modulesInV1()));
