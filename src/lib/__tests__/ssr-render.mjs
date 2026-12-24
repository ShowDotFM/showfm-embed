/**
 * Renders a component to server HTML and prints `{ head, body }` as JSON.
 * Run as its own Node process by ssr-harness.ts:
 *
 *   node ssr-render.mjs <path from the repo root> <props as JSON>
 *
 * A Vite server in middleware mode compiles the source for the server and
 * renders it with `svelte/server`, as a Svelte app's own server build does.
 * It runs outside the test's jsdom, so the render sees no browser globals.
 */
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const [path, props] = process.argv.slice(2);
const server = await createServer({
	configFile: false,
	plugins: [svelte()],
	appType: 'custom',
	logLevel: 'error',
	server: { middlewareMode: true, hmr: false, ws: false, watch: null },
	optimizeDeps: { noDiscovery: true, include: [] }
});
try {
	const component = (await server.ssrLoadModule(path)).default;
	const { render } = await server.ssrLoadModule('svelte/server');
	const browserGlobals = typeof window !== 'undefined' || typeof document !== 'undefined';
	const { head, body } = render(component, { props: JSON.parse(props) });
	process.stdout.write(JSON.stringify({ head, body, browserGlobals }));
} finally {
	await server.close();
}
