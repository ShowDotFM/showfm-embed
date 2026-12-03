<!--
	VideoControls — the video's own controls on PlayerCore's stage, and the
	HLS playback behind them (video.svelte.ts mounts it into a shadow root).
	Play, seek, skip, speed and mute stay the player's, on the <video> as on
	the <audio>; this adds what only a video has:

	- Captions: the package's WebVTT subtitles, off until the viewer turns
	  them on, and remembered on this browser. Offered only when the payload
	  says the package has them.
	- Quality: Auto (hls.js follows the connection) or one rendition. Native
	  HLS (Safari, iOS) gives a page no say in it, so the menu shows only
	  with hls.js, once the playlist has named its renditions.
	- Picture in picture, where the browser offers it.
	- Full screen: the whole player, controls and all, or the browser's own
	  video full screen where only that exists (iPhone).
	- Transcript, when the player offers the reader: it opens the reader,
	  as the audio player's Transcript button does.

	Every control is a button with a name; the two menus open as
	disclosures, close on Escape (focus back on their button) and when focus
	leaves them. Changes are spoken in this root's own polite live region.
	Nothing animates.

	Only `./` modules, Svelte and, by dynamic import, hls.js. No {#each}: its
	runtime is the episode list chunk's, and chunks share only v1.js (the
	renditions are drawn by a recursive snippet instead).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import type Hls from 'hls.js';
	import type { Level } from 'hls.js';
	import { loadChunk } from './lazy-element';
	import { formatString, languageFromTag, resolveStrings } from './strings';
	import { resolveVideoStrings } from './video-strings';
	import type { VideoOptions } from './video.svelte';

	let {
		options,
		video,
		player
	}: {
		options: VideoOptions;
		video: HTMLVideoElement;
		/** The player's root: what full screen shows. */
		player: HTMLElement;
	} = $props();

	type HlsModule = typeof import('hls.js') & {
		/** The npm root's stand-in (scripts/build.mjs): imports the chunk on demand. */
		load?: () => Promise<typeof import('hls.js')>;
	};

	/** Where the viewer's captions choice is kept. */
	const CAPTIONS_KEY = 'showfm.captions';

	// The props are fixed for this mount: the player mounts again for a new
	// episode.
	// svelte-ignore state_referenced_locally
	const { url } = options;
	// svelte-ignore state_referenced_locally
	const media = video as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
	const s = $derived.by(() => {
		const [lang, strings] = options.locale();
		const language = languageFromTag(lang);
		// The Transcript button's name is the player's own string.
		return {
			...resolveVideoStrings(language, strings),
			transcript: resolveStrings(language, strings).transcript
		};
	});

	// Native HLS in Apple's player (Safari, iOS), which lists the subtitles as
	// text tracks and picks the rendition itself, and wherever there is no
	// MediaSource for hls.js. Chromium's own HLS plays the picture but gives
	// neither the subtitles nor the renditions, so it gets hls.js too.
	const native =
		media.canPlayType('application/vnd.apple.mpegurl') !== '' &&
		('WebKitPlaybackTargetAvailabilityEvent' in window || !('MediaSource' in window));
	let hls: Hls | null = null;
	let preparing: Promise<void> | null = null;
	let failed = false;
	let destroyed = false;
	/** The viewer asked for playback and has not paused since. */
	let wanted = false;

	let captionsOn = $state(remembered());
	let renditions = $state<{ index: number; label: string }[]>([]);
	/** The rendition chosen: -1 is Auto. */
	let chosen = $state(-1);
	/** The rendition playing, for Auto's label. */
	let playing = $state(-1);
	let qualityOpen = $state(false);
	let qualityButton = $state<HTMLButtonElement | null>(null);
	let fullscreen = $state(false);
	let pictureInPicture = $state(false);
	let announcement = $state('');

	const offerPip =
		typeof document !== 'undefined' &&
		document.pictureInPictureEnabled === true &&
		!media.disablePictureInPicture;
	const offerFullscreen =
		(typeof document !== 'undefined' && document.fullscreenEnabled === true) ||
		typeof media.webkitEnterFullscreen === 'function';

	function remembered(): boolean {
		try {
			return localStorage.getItem(CAPTIONS_KEY) === 'on';
		} catch {
			// Storage can be refused (a sandboxed frame, strict privacy settings).
			return false;
		}
	}

	function remember(on: boolean) {
		try {
			localStorage.setItem(CAPTIONS_KEY, on ? 'on' : 'off');
		} catch {
			// As above: the choice then lasts as long as the page.
		}
	}

	/**
	 * The video cannot play. The player becomes the audio player, with the
	 * notice; once it has drawn its <audio>, that plays from the same point
	 * if the video was playing (or about to). The MP3 is the episode's usual
	 * one, so plays count as they always have.
	 */
	function giveUp() {
		if (failed || destroyed) return;
		failed = true;
		const at = media.currentTime;
		const resume = wanted;
		options.fallback(s.videoFallback);
		void tick().then(() => {
			const audio = player.querySelector('audio');
			if (!audio) return;
			if (at) audio.currentTime = at;
			if (resume) void options.toggle();
		});
	}

	// This runs as the controls mount, before the player takes the video
	// (video.svelte.ts), so these listeners come first.
	//
	// play() is wrapped: the first one waits for hls.js, and once the video
	// has failed a pending or later play rejects as aborted (which the player
	// ignores), as the audio has taken over. Native HLS plays at once, so
	// the press still counts as one.
	const play = HTMLMediaElement.prototype.play;
	const aborted = () => new DOMException('The audio plays instead.', 'AbortError');
	media.play = () => {
		wanted = true;
		const start = () =>
			failed
				? Promise.reject(aborted())
				: play.call(media).catch((error: unknown) => {
						throw failed ? aborted() : error;
					});
		if (native || failed) return start();
		return (preparing ??= attachHls()).then(start);
	};
	media.addEventListener('pause', () => (wanted = false));
	// The player never hears a video's errors: a native one means the video
	// cannot play; with hls.js, its own errors decide (one of the element's
	// can come from a recovery).
	media.addEventListener('error', (event) => {
		event.stopImmediatePropagation();
		if (native) giveUp();
	});
	// Native: the source now. With preload="none" nothing loads before play.
	if (native) media.src = url;

	// Captions: hls.js loads the subtitle playlist only while a track is
	// chosen; natively the browser lists the group as text tracks.
	function applyCaptions() {
		if (hls) {
			hls.subtitleDisplay = captionsOn;
			hls.subtitleTrack = captionsOn && hls.subtitleTracks.length ? 0 : -1;
			return;
		}
		let shown = false;
		for (const track of Array.from(media.textTracks ?? [])) {
			if (track.kind !== 'subtitles' && track.kind !== 'captions') continue;
			track.mode = captionsOn && !shown ? 'showing' : 'disabled';
			shown ||= captionsOn;
		}
	}

	function toggleCaptions() {
		captionsOn = !captionsOn;
		remember(captionsOn);
		applyCaptions();
		announcement = captionsOn ? s.captionsOn : s.captionsOff;
	}

	function label(level: Level, all: Level[]): string {
		const height = level.height || 0;
		const twin = all.some((other) => other !== level && other.height === height);
		// Two renditions of one height are told apart by their bitrate.
		return twin ? `${height}p ${Math.round(level.bitrate / 1000)} kbps` : `${height}p`;
	}

	function choose(index: number) {
		chosen = index;
		// currentLevel switches now; -1 hands the choice back to hls.js.
		if (hls) hls.currentLevel = index;
		qualityOpen = false;
		qualityButton?.focus();
		announcement = formatString(s.qualityChanged, { quality: qualityName(index) });
	}

	function qualityName(index: number): string {
		return renditions.find((rendition) => rendition.index === index)?.label ?? s.qualityAuto;
	}

	const qualityLabel = $derived(
		chosen === -1 && playing !== -1
			? `${s.qualityAuto} (${qualityName(playing)})`
			: qualityName(chosen)
	);

	async function attachHls(): Promise<void> {
		let module: HlsModule;
		try {
			module = await loadChunk<HlsModule>(import('hls.js'));
			if (module.load) module = await module.load();
		} catch {
			return giveUp();
		}
		const Hls = module.default;
		if (destroyed) return;
		if (!Hls.isSupported()) return giveUp();
		const player = new Hls({
			// No worker: a blob: worker needs a CSP the host page may not give.
			enableWorker: false,
			// No rendition larger than the stage; full screen lifts the cap.
			capLevelToPlayerSize: true,
			renderTextTracksNatively: true
		});
		hls = player;
		let recovered = false;
		player.on(Hls.Events.ERROR, (_event, data) => {
			if (!data.fatal) return;
			// A decoding error is worth one recovery; anything else falls back.
			if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
				recovered = true;
				player.recoverMediaError();
				return;
			}
			giveUp();
		});
		player.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
			const levels = data.levels;
			renditions = levels
				.map((level, index) => ({ index, label: label(level, levels), height: level.height }))
				.sort((a, b) => b.height - a.height)
				.map(({ index, label }) => ({ index, label }));
		});
		player.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => (playing = data.level));
		player.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, applyCaptions);
		await new Promise<void>((resolve) => {
			player.once(Hls.Events.MEDIA_ATTACHED, () => resolve());
			player.attachMedia(media);
		});
		if (destroyed) return;
		player.loadSource(url);
	}

	async function toggleFullscreen() {
		if (fullscreen) {
			await document.exitFullscreen?.().catch(() => {});
			return;
		}
		if (document.fullscreenEnabled) {
			await player.requestFullscreen().catch(() => {});
		} else {
			// iPhone: only the video itself goes full screen, in the system player.
			media.webkitEnterFullscreen?.();
		}
	}

	async function togglePictureInPicture() {
		try {
			if (document.pictureInPictureElement === media) await document.exitPictureInPicture();
			else await media.requestPictureInPicture();
		} catch {
			// Refused (no media loaded yet, a policy): the button stays as it was.
		}
	}

	function closeOnFocusOut(event: FocusEvent) {
		const menu = event.currentTarget as HTMLElement;
		if (!menu.contains(event.relatedTarget as Node | null)) qualityOpen = false;
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !qualityOpen) return;
		event.stopPropagation();
		qualityOpen = false;
		qualityButton?.focus();
	}

	// The text tracks as the browser adds them, full screen and picture in
	// picture as they come and go.
	$effect(() => {
		const tracks = media.textTracks;
		// The player's layout for full screen (video-stage.css) keys on this.
		const onFullscreen = () => {
			fullscreen = (player.getRootNode() as Document | ShadowRoot).fullscreenElement === player;
			player.toggleAttribute('data-showfm-fullscreen', fullscreen);
		};
		const onPip = () => (pictureInPicture = document.pictureInPictureElement === media);
		tracks?.addEventListener?.('addtrack', applyCaptions);
		document.addEventListener('fullscreenchange', onFullscreen);
		media.addEventListener('enterpictureinpicture', onPip);
		media.addEventListener('leavepictureinpicture', onPip);
		applyCaptions();
		return () => {
			tracks?.removeEventListener?.('addtrack', applyCaptions);
			document.removeEventListener('fullscreenchange', onFullscreen);
			media.removeEventListener('enterpictureinpicture', onPip);
			media.removeEventListener('leavepictureinpicture', onPip);
		};
	});

	/** Stops hls.js; the player is removing the stage or the video. */
	export function destroy() {
		destroyed = true;
		hls?.destroy();
		hls = null;
	}
</script>

{#snippet rendition(position: number)}
	{#if position < renditions.length}
		{@const option = renditions[position]}
		<button
			type="button"
			class="option"
			aria-pressed={chosen === option.index}
			onclick={() => choose(option.index)}>{option.label}</button
		>
		{@render rendition(position + 1)}
	{/if}
{/snippet}

<div class="bar">
	{#if options.episode.video?.captions}
		<button
			type="button"
			class="btn"
			aria-pressed={captionsOn}
			aria-label={s.captions}
			onclick={toggleCaptions}
		>
			<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
				<rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" stroke-width="1.8"
				></rect>
				<path
					d="M10.5 10.2a2.2 2.2 0 1 0 0 3.6M16.5 10.2a2.2 2.2 0 1 0 0 3.6"
					stroke="currentColor"
					stroke-width="1.7"
					stroke-linecap="round"
				></path>
			</svg>
		</button>
	{/if}
	{#if renditions.length > 1}
		<div class="menu-wrap" onfocusout={closeOnFocusOut} onkeydown={closeOnEscape} role="none">
			<button
				bind:this={qualityButton}
				type="button"
				class="btn"
				aria-expanded={qualityOpen}
				aria-label={formatString(s.quality, { quality: qualityLabel })}
				onclick={() => (qualityOpen = !qualityOpen)}
			>
				<svg
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					aria-hidden="true"
				>
					<path d="M4 7h10M18 7h2M4 17h4M12 17h8"></path>
					<circle cx="16" cy="7" r="2"></circle>
					<circle cx="10" cy="17" r="2"></circle>
				</svg>
			</button>
			{#if qualityOpen}
				<div class="menu">
					<button
						type="button"
						class="option"
						aria-pressed={chosen === -1}
						onclick={() => choose(-1)}>{s.qualityAuto}</button
					>
					{@render rendition(0)}
				</div>
			{/if}
		</div>
	{/if}
	{#if offerPip}
		<button
			type="button"
			class="btn"
			aria-pressed={pictureInPicture}
			aria-label={pictureInPicture ? s.exitPictureInPicture : s.pictureInPicture}
			onclick={togglePictureInPicture}
		>
			<svg
				width="20"
				height="20"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<rect x="3" y="5" width="18" height="14" rx="2"></rect>
				<rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor"></rect>
			</svg>
		</button>
	{/if}
	{#if offerFullscreen}
		<button
			type="button"
			class="btn"
			aria-label={fullscreen ? s.exitFullScreen : s.fullScreen}
			onclick={toggleFullscreen}
		>
			<svg
				width="20"
				height="20"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.9"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				{#if fullscreen}
					<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"></path>
				{:else}
					<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path>
				{/if}
			</svg>
		</button>
	{/if}
	{#if options.reader()}
		<!-- The reader is the player's: this opens it, and focus comes back here. -->
		<button
			type="button"
			class="btn"
			aria-haspopup="dialog"
			aria-label={s.transcript}
			onclick={() => {
				const open = options.reader();
				if (open) open();
			}}
		>
			<svg
				width="20"
				height="20"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.9"
				stroke-linecap="round"
				aria-hidden="true"
			>
				<path d="M17 6.1H3M21 12.1H3M15.1 18H3"></path>
			</svg>
		</button>
	{/if}
	<span class="visually-hidden" role="status" aria-live="polite">{announcement}</span>
</div>
