/**
 * The Svelte entry's PlayerCore on a test page (tests/browser/video.spec.ts),
 * bundled by the video fixture's global setup. It mounts the player with
 * the props the page puts on `window.showfmHarness`, as a Svelte app such as
 * the show.fm show page does with `@showfm/embed/svelte`. The props are
 * live: `window.showfmHarnessSet({ episode })` hands the same player another
 * episode, as the app's media tab does.
 */
import { mount, type ComponentProps } from 'svelte';
import { PlayerCore } from '../../src/lib/index';

type Props = ComponentProps<typeof PlayerCore>;
const page = window as unknown as {
	showfmHarness: Props;
	showfmHarnessSet: (next: Partial<Props>) => void;
};
const props = $state(page.showfmHarness);
page.showfmHarnessSet = (next) => Object.assign(props, next);
mount(PlayerCore, { target: document.getElementById('app')!, props });
