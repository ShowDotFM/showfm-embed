/**
 * The video mode's lazy chunk. PlayerCore loads it only for an episode with
 * a video, in the standard size, and mounts it on its stage
 * (chunks/video-[hash].js in v1.js, a dynamic import elsewhere). It:
 *
 * - adds the `<video>` to the stage, with the poster, and hands it to the
 *   player, whose controls (play, seek, skip, speed, mute) then drive it as
 *   they drive the `<audio>`;
 * - plays the HLS: natively in Safari and on iOS, else with hls.js (which
 *   Chromium needs for captions and quality, though it plays HLS itself), a
 *   lazy chunk of its own (chunks/hls-[hash].js) loaded on the first play,
 *   not before;
 * - draws the video's own controls beside the player's actions: captions,
 *   quality, picture in picture and full screen (VideoControls.svelte);
 * - owns the video's life: it wraps the video's play() so the first play
 *   waits for hls.js (the player's Play needs no hook), and if the video
 *   cannot play it turns the player back into the audio player (`fallback`)
 *   and plays the audio from the same point.
 *
 * The controls are alone in a shadow root with video.css. The stage's own
 * rules (video-stage.css: the video's box, the action chips, full screen)
 * must be in the player's tree, so they go in a <style> on the stage. All
 * of it is here so v1.js carries only the stage's reserved height.
 */
import { mount, unmount } from 'svelte';
import type { PlayerEpisodeData } from './types';
import { safeUrl } from './fallback';
import VideoControls from './VideoControls.svelte';
import styles from './video.css?inline';
import stageStyles from './video-stage.css?inline';
import { addStyles } from './sheets';

/** What the player tells the chunk. */
export interface VideoOptions {
	/** The master playlist, already through the URL allow-list. */
	url: string;
	/** The episode: its video's poster and captions, and its artwork. */
	episode: PlayerEpisodeData;
	/** Hands the player the `<video>`, its media element from now on. */
	media: (video: HTMLVideoElement) => void;
	/** Play or pause, as the player's Play button does (a click on the video). */
	toggle: () => unknown;
	/** The player's language tag and string overrides (a getter: both are live). */
	locale: () => [lang: string | null, strings: unknown];
	/**
	 * While the player offers the reader (`transcript="reader"`), what opens
	 * it, as the player's Transcript button does; else false. A video has no
	 * panel, so the controls' Transcript button is the reader's way in.
	 */
	reader: () => false | (() => unknown);
	/**
	 * The video cannot play: the player becomes the audio player and shows
	 * `notice` (and says it). The chunk then plays the audio itself.
	 */
	fallback: (notice: string) => void;
}

/**
 * Mounts the video on PlayerCore's stage. Returns the function that takes
 * the video and its controls away and stops hls.js.
 */
export function mountVideo(stage: HTMLElement, options: VideoOptions): () => void {
	const video = document.createElement('video');
	video.preload = 'none';
	video.playsInline = true;
	// The video's poster, else the artwork, through the URL allow-list.
	const { video: block, artwork } = options.episode;
	const poster = safeUrl(block?.poster_url) ?? safeUrl(artwork.url);
	if (poster) video.poster = poster;
	video.addEventListener('click', () => void options.toggle());
	// The controls come first in the bar, then the player's actions.
	const host = document.createElement('div');
	const root = host.attachShadow({ mode: 'open' });
	addStyles(root, styles);
	stage.prepend(video);
	// The stage's own layout, in the player's tree: before the video, and
	// before the player's own styles.
	const unframe = addStyles(stage, stageStyles, -2, true);
	(stage.querySelector('.video-bar') ?? stage).prepend(host);
	// The controls listen first (they stop a video's errors before the
	// player hears them), then the player takes the video.
	// The stage is a child of the player's root, which full screen shows.
	const app = mount(VideoControls, {
		target: root,
		props: { options, video, player: stage.parentElement! }
	}) as {
		destroy(): void;
	};
	options.media(video);
	return () => {
		app.destroy();
		void unmount(app);
		unframe();
		for (const node of [video, host]) node.remove();
	};
}
