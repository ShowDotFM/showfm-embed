/**
 * The Svelte entry's PlayerCore on a test page with a policy on styles
 * (tests/browser/video.spec.ts), bundled by the video fixture's global
 * setup. The components' own CSS is in a file beside it (harness.css), as
 * in an app whose pages allow no inline styles.
 *
 * The page puts a list of props on `window.showfmHarness`: one player for
 * each, in `#app-0`, `#app-1` and so on. With `window.showfmHarnessShadow`
 * each player stands in a shadow root that this "app" makes, with the CSS
 * file linked inside it. `window.showfmHarnessRemove(1)` takes the second
 * player away, as an app does when it leaves a page.
 */
import { mount, unmount, type ComponentProps } from 'svelte';
import { PlayerCore } from '../../src/lib/index';

type Props = ComponentProps<typeof PlayerCore>;
const page = window as unknown as {
	showfmHarness: Props[];
	showfmHarnessShadow?: boolean;
	showfmHarnessRemove: (index: number) => Promise<void>;
};
const players = page.showfmHarness.map((props, index) => {
	const place = document.getElementById(`app-${index}`)!;
	if (!page.showfmHarnessShadow) return mount(PlayerCore, { target: place, props });
	const root = place.attachShadow({ mode: 'open' });
	const link = document.createElement('link');
	link.rel = 'stylesheet';
	link.href = new URL('harness.css', import.meta.url).href;
	root.append(link);
	return mount(PlayerCore, { target: root, props });
});
page.showfmHarnessRemove = (index) => unmount(players[index]);
