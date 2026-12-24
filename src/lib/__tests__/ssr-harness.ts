/**
 * Server HTML for the hydration tests. A jsdom test compiles components for
 * the browser, so the server's HTML comes from a Node process of its own
 * (ssr-render.mjs), where there is no DOM.
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');

/** Renders the component at `path` (from the repo root, with a leading slash) with `props`. */
export function renderOnServer(
	path: string,
	props: Record<string, unknown>
): { head: string; body: string; browserGlobals: boolean } {
	const output = execFileSync(
		process.execPath,
		[resolve(__dirname, 'ssr-render.mjs'), path, JSON.stringify(props)],
		{ cwd: ROOT, encoding: 'utf-8' }
	);
	return JSON.parse(output);
}
