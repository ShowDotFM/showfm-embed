/**
 * The Svelte entry's PlayerCore on a test page (tests/browser/video.spec.ts),
 * bundled by the video fixture's global setup. It mounts the player with
 * the props the page puts on `window.showfmHarness`, as a Svelte app such as
 * the show.fm show page does with `@showfm/embed/svelte`.
 */
import { mount, type ComponentProps } from 'svelte';
import { PlayerCore } from '../../src/lib/index';

const props = (window as unknown as { showfmHarness: ComponentProps<typeof PlayerCore> })
	.showfmHarness;
mount(PlayerCore, { target: document.getElementById('app')!, props });
