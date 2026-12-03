/**
 * PlayerCore's video mode: an episode with a `video` block, in the standard
 * size. Covers:
 *
 * - audio exactly as before without the block, and in the compact size;
 * - the stage at the height contract, the fluid layout, the poster;
 * - the player's controls driving the <video>;
 * - native HLS (the source set at once) and hls.js (loaded on the first
 *   play, attached, then the playlist), with a fake hls.js;
 * - a play asked for before the video is here (a `load="click"` press, or
 *   Play while the video's chunk loads), which plays it once it is;
 * - another episode in the same player (the app's media tab): its video
 *   gets its own try, with no notice, no held play and no engine or quality
 *   choice carried over, while a new object for the same episode changes
 *   nothing;
 * - captions: offered only when the payload says so, off by default, on by
 *   the viewer's choice and remembered;
 * - the quality menu (Auto and each rendition, Escape, the choice spoken);
 * - full screen and picture in picture where the browser has them;
 * - the fall back to the MP3 (a playlist that fails, no MSE, the chunk's
 *   own failure modes), from the same point, with the notice shown and
 *   spoken, and the MP3 URL still tagged;
 * - Report in the More disclosure, for audio and video, in the standard and
 *   compact players, only with a safe URL;
 * - the transcript panel not offered with a video, the reader still, from a
 *   Transcript button in the video's controls;
 * - axe, and the strings in German and through overrides.
 *
 * jsdom plays nothing: play() and pause() are stubbed to fire their
 * events, as in PlayerCore.test.ts. Real playback of a real HLS package in
 * Chromium, WebKit and Firefox is tests/browser/video.spec.ts.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { axe } from 'jest-axe';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';
import PlayerCore from '../PlayerCore.svelte';
import type { PlayerEpisodeData } from '../types';

const AXE_MEDIA_OPTIONS = {
	rules: {
		'no-autoplay-audio': { enabled: false },
		'audio-caption': { enabled: false },
		'video-caption': { enabled: false }
	}
};
const HLS_URL = 'https://v.cdn.media/p/e/master.m3u8';
const POSTER = 'https://v.cdn.media/p/e/poster.jpg';
const ARTWORK = 'https://media.podcasterplus.com/art.jpg';
const REPORT = 'https://the-show.show.fm/content-reports/11111111-2222-4333-8444-555555555555';

/** The fake hls.js's instances and switches. */
const hlsState = vi.hoisted(() => ({
	instances: [] as Array<{
		config: Record<string, unknown>;
		media: HTMLMediaElement | null;
		url: string | null;
		currentLevel: number;
		subtitleTrack: number;
		subtitleDisplay: boolean;
		subtitleTracks: unknown[];
		destroyed: boolean;
		recovered: number;
		emit: (event: string, data: unknown) => void;
	}>,
	supported: true
}));

vi.mock('hls.js', () => {
	class FakeHls {
		static Events = {
			ERROR: 'hlsError',
			MANIFEST_PARSED: 'hlsManifestParsed',
			LEVEL_SWITCHED: 'hlsLevelSwitched',
			SUBTITLE_TRACKS_UPDATED: 'hlsSubtitleTracksUpdated',
			MEDIA_ATTACHED: 'hlsMediaAttached'
		};
		static ErrorTypes = { MEDIA_ERROR: 'mediaError', NETWORK_ERROR: 'networkError' };
		static isSupported = () => hlsState.supported;
		config: Record<string, unknown>;
		media: HTMLMediaElement | null = null;
		url: string | null = null;
		currentLevel = -1;
		subtitleTrack = -1;
		subtitleDisplay = false;
		subtitleTracks: unknown[] = [];
		destroyed = false;
		recovered = 0;
		private handlers: Record<string, Array<(event: string, data: unknown) => void>> = {};
		constructor(config: Record<string, unknown>) {
			this.config = config;
			hlsState.instances.push(this);
		}
		on(event: string, handler: (event: string, data: unknown) => void) {
			(this.handlers[event] ??= []).push(handler);
		}
		once(event: string, handler: (event: string, data: unknown) => void) {
			const wrapped = (name: string, data: unknown) => {
				this.handlers[event] = this.handlers[event].filter((other) => other !== wrapped);
				handler(name, data);
			};
			this.on(event, wrapped);
		}
		emit(event: string, data: unknown) {
			for (const handler of [...(this.handlers[event] ?? [])]) handler(event, data);
		}
		attachMedia(media: HTMLMediaElement) {
			this.media = media;
			queueMicrotask(() => this.emit('hlsMediaAttached', {}));
		}
		loadSource(url: string) {
			this.url = url;
		}
		recoverMediaError() {
			this.recovered += 1;
		}
		destroy() {
			this.destroyed = true;
		}
	}
	// `load` is the npm root's stand-in (scripts/build.mjs); a real module has none.
	return { default: FakeHls, load: undefined };
});

const playing = new WeakSet<HTMLMediaElement>();
const play = vi.fn(async function (this: HTMLMediaElement) {
	playing.add(this);
	this.dispatchEvent(new Event('play'));
});

beforeAll(() => {
	Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
		configurable: true,
		get(this: HTMLMediaElement) {
			return !playing.has(this);
		}
	});
	Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: play });
	Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
		configurable: true,
		value: vi.fn(function (this: HTMLMediaElement) {
			if (!playing.delete(this)) return;
			this.dispatchEvent(new Event('pause'));
		})
	});
});

beforeEach(() => {
	hlsState.instances.length = 0;
	hlsState.supported = true;
	localStorage.clear();
	play.mockClear();
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	for (const key of ['fullscreenEnabled', 'pictureInPictureEnabled', 'pictureInPictureElement']) {
		delete (document as unknown as Record<string, unknown>)[key];
	}
});

function makeEpisode(overrides: Partial<PlayerEpisodeData> = {}): PlayerEpisodeData {
	return {
		id: '11111111-2222-4333-8444-555555555555',
		title: 'Episode One',
		published_at: '2026-07-01T10:00:00.000Z',
		audio: {
			url: 'https://media.podcasterplus.com/audio.mp3',
			content_type: 'audio/mpeg',
			duration_seconds: 120
		},
		video: { url: HLS_URL, poster_url: POSTER, width: 1920, height: 1080, captions: true },
		artwork: { url: ARTWORK },
		links: { listen: 'https://the-show.show.fm/e/episode-one', report: REPORT },
		podcast: {
			title: 'The Show',
			brand_color: null,
			branding: { show_powered_by: true }
		},
		...overrides
	};
}

/** Native HLS, as Safari and iOS have it (with AirPlay). */
function nativeHls() {
	vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation((type) =>
		type === 'application/vnd.apple.mpegurl' ? 'maybe' : ''
	);
	vi.stubGlobal('WebKitPlaybackTargetAvailabilityEvent', class {});
}

async function renderVideo(props: Record<string, unknown> = {}) {
	const result = render(PlayerCore, { props: { episode: makeEpisode(), ...props } });
	const video = await waitFor(() => {
		const element = result.container.querySelector('video');
		if (!element) throw new Error('no video yet');
		return element;
	});
	return { ...result, video };
}

/** The controls' shadow root, where captions, quality and the rest live. */
function controls(container: HTMLElement): ShadowRoot {
	const host = [...container.querySelectorAll('.video-bar > div')].find((div) => div.shadowRoot);
	return host!.shadowRoot!;
}

function button(root: ParentNode, name: string | RegExp): HTMLButtonElement {
	const found = [...root.querySelectorAll('button')].find((candidate) => {
		const label = candidate.getAttribute('aria-label') ?? candidate.textContent ?? '';
		return typeof name === 'string' ? label === name : name.test(label);
	});
	if (!found) throw new Error(`no button ${name}`);
	return found;
}

describe('without a video', () => {
	it('renders the audio player exactly as before: no stage, one <audio>', () => {
		const { container } = render(PlayerCore, {
			props: { episode: makeEpisode({ video: undefined }) }
		});
		expect(container.querySelector('.video-stage')).toBeNull();
		expect(container.querySelector('video')).toBeNull();
		expect(container.querySelector('audio')?.getAttribute('src')).toBe(
			'https://media.podcasterplus.com/audio.mp3?src=embed'
		);
		expect(container.querySelector('.body-full')).not.toBeNull();
	});

	it('treats a null video block the same', () => {
		const { container } = render(PlayerCore, { props: { episode: makeEpisode({ video: null }) } });
		expect(container.querySelector('.video-stage')).toBeNull();
		expect(container.querySelector('audio')).not.toBeNull();
	});

	it('stays audio in the compact size', () => {
		const { container } = render(PlayerCore, {
			props: { episode: makeEpisode(), size: 'compact' }
		});
		expect(container.querySelector('.video-stage')).toBeNull();
		expect(container.querySelector('audio')).not.toBeNull();
	});

	it('ignores a video URL that fails the allow-list', () => {
		const { container } = render(PlayerCore, {
			props: {
				episode: makeEpisode({
					video: {
						url: 'javascript:alert(1)',
						poster_url: null,
						width: 1,
						height: 1,
						captions: false
					}
				})
			}
		});
		expect(container.querySelector('.video-stage')).toBeNull();
		expect(container.querySelector('audio')).not.toBeNull();
	});
});

describe('the stage', () => {
	it('reserves the contract height over the compact controls, with the poster', async () => {
		const { container, video } = await renderVideo();
		const stage = container.querySelector('.video-stage')!;
		expect(stage.classList.contains('stage-short')).toBe(false);
		expect(stage.classList.contains('stage-fluid')).toBe(false);
		expect(container.querySelector('.body-compact')).not.toBeNull();
		expect(container.querySelector('audio')).toBeNull();
		expect(video.getAttribute('poster')).toBe(POSTER);
		expect(video.preload).toBe('none');
		expect(video.playsInline).toBe(true);
		expect(video.autoplay).toBe(false);
	});

	it('uses the shorter stage without the credit, so the unbranded height holds too', async () => {
		const { container } = await renderVideo({ credit: false });
		expect(container.querySelector('.video-stage')!.classList.contains('stage-short')).toBe(true);
	});

	it('falls back to the artwork for the poster', async () => {
		const { video } = await renderVideo({
			episode: makeEpisode({
				video: { url: HLS_URL, poster_url: null, width: 1280, height: 720, captions: false }
			})
		});
		expect(video.getAttribute('poster')).toBe(ARTWORK);
	});

	it('takes the video aspect ratio in the fluid layout', async () => {
		const { container } = await renderVideo({
			videoLayout: 'fluid',
			episode: makeEpisode({
				video: { url: HLS_URL, poster_url: POSTER, width: 1080, height: 1920, captions: false }
			})
		});
		const stage = container.querySelector<HTMLElement>('.video-stage')!;
		expect(stage.classList.contains('stage-fluid')).toBe(true);
		expect(stage.getAttribute('style')).toMatch(/aspect-ratio:\s*1080\s*\/\s*1920/);
	});

	it('puts the player actions on the stage, after the video controls', async () => {
		const { container } = await renderVideo();
		const bar = container.querySelector('.video-bar')!;
		expect(bar.firstElementChild?.shadowRoot).toBeTruthy();
		expect(bar.querySelector('[part="download"]')).not.toBeNull();
		expect(bar.querySelector('[part="share"]')).not.toBeNull();
		expect(bar.querySelector('details.more')).not.toBeNull();
	});

	it('is axe-clean', async () => {
		const { container } = await renderVideo();
		// axe walks into the open shadow root of the video controls too.
		expect(await axe(container, AXE_MEDIA_OPTIONS)).toHaveNoViolations();
	});
});

describe('native HLS', () => {
	it('sets the playlist at once and plays it from the Play button', async () => {
		nativeHls();
		const { video } = await renderVideo();
		expect(video.getAttribute('src')).toBe(HLS_URL);
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
		expect(play.mock.contexts).toContain(video);
		expect(hlsState.instances).toHaveLength(0);
	});

	it('plays and pauses on a click on the picture', async () => {
		nativeHls();
		const { video } = await renderVideo();
		await fireEvent.click(video);
		expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
		await fireEvent.click(video);
		expect(await screen.findByRole('button', { name: 'Play' })).toBeInTheDocument();
	});

	it('shows and hides the text track with the captions button', async () => {
		nativeHls();
		const { container, video } = await renderVideo();
		const track = { kind: 'subtitles', mode: 'disabled' };
		Object.defineProperty(video, 'textTracks', {
			configurable: true,
			value: Object.assign([track], { addEventListener() {}, removeEventListener() {} })
		});
		const captions = button(controls(container), 'Captions');
		await fireEvent.click(captions);
		expect(track.mode).toBe('showing');
		await fireEvent.click(captions);
		expect(track.mode).toBe('disabled');
	});

	it('falls back to the MP3 when the playlist fails, from the same point, playing on', async () => {
		nativeHls();
		const { container, video } = await renderVideo();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		Object.defineProperty(video, 'currentTime', { configurable: true, value: 42 });
		video.dispatchEvent(new Event('error'));
		const audio = await waitFor(() => {
			const element = container.querySelector('audio');
			if (!element) throw new Error('no audio yet');
			return element;
		});
		expect(container.querySelector('.video-stage')).toBeNull();
		expect(audio.getAttribute('src')).toBe('https://media.podcasterplus.com/audio.mp3?src=embed');
		await waitFor(() => expect(play.mock.contexts).toContain(audio));
		expect(audio.currentTime).toBe(42);
		// The notice where the show's name and date were, and spoken.
		expect(container.querySelector('[part="subtitle"]')).toHaveTextContent(
			'The video can’t play right now. Here’s the audio.'
		);
		await waitFor(() =>
			expect(screen.getByRole('status')).toHaveTextContent(
				/^The video can’t play right now. Here’s the audio.$|^Playing$/
			)
		);
		// The standard audio body, not an error card.
		expect(container.querySelector('[part="error"]')).toBeNull();
		expect(container.querySelector('.body-full')).not.toBeNull();
	});

	it('does not start the audio when the video fails before any play', async () => {
		nativeHls();
		const { container, video } = await renderVideo();
		video.dispatchEvent(new Event('error'));
		const audio = await waitFor(() => {
			const element = container.querySelector('audio');
			if (!element) throw new Error('no audio yet');
			return element;
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(play.mock.contexts).not.toContain(audio);
		expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
	});

	it('shows the error card when there is no audio to fall back to', async () => {
		nativeHls();
		const { container, video } = await renderVideo({
			episode: makeEpisode({
				audio: { url: null, content_type: null, duration_seconds: null }
			})
		});
		// The video still plays without one.
		expect(container.querySelector('[part="error"]')).toBeNull();
		video.dispatchEvent(new Event('error'));
		await waitFor(() => expect(container.querySelector('[part="error"]')).not.toBeNull());
	});
});

describe('a play asked for before the video is here', () => {
	// The video's element comes with its chunk, a moment after the player.
	it('plays once it is (a load="click" press), with hls.js', async () => {
		const { container, component } = render(PlayerCore, { props: { episode: makeEpisode() } });
		expect(container.querySelector('video')).toBeNull();
		component.play();
		expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
		const video = container.querySelector('video')!;
		expect(hlsState.instances[0].media).toBe(video);
		expect(play.mock.contexts).toEqual([video]);
	});

	it('plays once it is, natively', async () => {
		nativeHls();
		const { container, component } = render(PlayerCore, { props: { episode: makeEpisode() } });
		component.play();
		expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
		expect(play.mock.contexts).toEqual([container.querySelector('video')]);
	});

	it('plays from a Play pressed while the chunk loads', async () => {
		const { container } = render(PlayerCore, { props: { episode: makeEpisode() } });
		expect(container.querySelector('video')).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
		expect(play).toHaveBeenCalledTimes(1);
	});

	it('plays the audio at once, as before, without a video', async () => {
		const { container, component } = render(PlayerCore, {
			props: { episode: makeEpisode({ video: undefined }) }
		});
		component.play();
		expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
		expect(play.mock.contexts).toEqual([container.querySelector('audio')]);
	});
});

describe('another episode in the same player', () => {
	const OTHER_ID = '66666666-7777-4888-8999-aaaaaaaaaaaa';
	const OTHER_HLS = 'https://v.cdn.media/p/other/master.m3u8';
	const other = (overrides: Partial<PlayerEpisodeData> = {}) =>
		makeEpisode({
			id: OTHER_ID,
			title: 'Episode Two',
			video: { url: OTHER_HLS, poster_url: null, width: 1280, height: 720, captions: false },
			...overrides
		});
	const subtitle = (container: HTMLElement) =>
		container.querySelector('[part="subtitle"]')?.textContent;
	const NOTICE = 'The video can’t play right now. Here’s the audio.';

	/** Renders a video episode and makes its video fail before any play. */
	async function failed() {
		nativeHls();
		const result = await renderVideo();
		result.video.dispatchEvent(new Event('error'));
		await waitFor(() => expect(result.container.querySelector('audio')).not.toBeNull());
		expect(subtitle(result.container)).toBe(NOTICE);
		return result;
	}

	it('gives the next episode’s video its own try, with no notice, after one failed', async () => {
		const { container, rerender } = await failed();
		await rerender({ episode: other() });
		const video = await waitFor(() => {
			const element = container.querySelector('.video-stage video');
			if (!element) throw new Error('no video yet');
			return element;
		});
		expect(video.getAttribute('src')).toBe(OTHER_HLS);
		expect(container.querySelector('audio')).toBeNull();
		expect(container.querySelector('.body')?.textContent).not.toContain(NOTICE);
		// Nothing of the last episode's play: Play, at the start.
		expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
		expect(container.querySelector('.time-inline')).toHaveTextContent('0:00 / 2:00');
	});

	it('shows an audio-only episode without the last one’s notice', async () => {
		const { container, rerender } = await failed();
		await rerender({ episode: other({ video: null }) });
		expect(container.querySelector('audio')).not.toBeNull();
		expect(subtitle(container)).toBe('The Show  ·  Jul 1, 2026');
	});

	it('keeps the fall back for a new object of the same episode', async () => {
		const { container, rerender } = await failed();
		await rerender({ episode: makeEpisode() });
		await tick();
		expect(container.querySelector('video')).toBeNull();
		expect(container.querySelector('audio')).not.toBeNull();
		expect(subtitle(container)).toBe(NOTICE);
	});

	it('switches an audio episode mid-play to the next one paused at the start', async () => {
		const { container, rerender } = render(PlayerCore, {
			props: { episode: makeEpisode({ video: undefined }) }
		});
		const audio = container.querySelector('audio')!;
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		Object.defineProperty(audio, 'currentTime', { configurable: true, value: 42 });
		audio.dispatchEvent(new Event('timeupdate'));
		await waitFor(() => expect(container.querySelector('.times')).toHaveTextContent('0:42'));
		const next = other({
			video: null,
			audio: {
				url: 'https://media.podcasterplus.com/two.mp3',
				content_type: 'audio/mpeg',
				duration_seconds: 90
			}
		});
		await rerender({ episode: next });
		// The same <audio>, with the next episode's source (the browser pauses it).
		expect(container.querySelector('audio')).toBe(audio);
		expect(audio.getAttribute('src')).toBe('https://media.podcasterplus.com/two.mp3?src=embed');
		expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
		expect(container.querySelector('.times')).toHaveTextContent('0:001:30');
		expect(container.querySelector('[part="error"]')).toBeNull();
		expect(container.querySelector('[part="subtitle"]')).toHaveTextContent('The Show');
		// It plays as before when asked.
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
		expect(play.mock.contexts).toEqual([audio, audio]);
	});

	it('drops the last episode’s error card and duration, for audio too', async () => {
		const { container, rerender } = render(PlayerCore, {
			props: { episode: makeEpisode({ video: undefined }) }
		});
		const audio = container.querySelector('audio')!;
		Object.defineProperty(audio, 'duration', { configurable: true, value: 300 });
		audio.dispatchEvent(new Event('loadedmetadata'));
		await waitFor(() => expect(container.querySelector('.times')).toHaveTextContent('5:00'));
		audio.dispatchEvent(new Event('error'));
		await waitFor(() => expect(container.querySelector('[part="error"]')).not.toBeNull());
		await rerender({ episode: other({ video: null }) });
		expect(container.querySelector('[part="error"]')).toBeNull();
		expect(container.querySelector('audio')).not.toBeNull();
		expect(container.querySelector('.times')).toHaveTextContent('0:002:00');
	});

	it('plays nothing on a play held for the last episode', async () => {
		const { container, component, rerender } = render(PlayerCore, {
			props: { episode: makeEpisode() }
		});
		// Asked for before the first episode's video is here, then another episode.
		component.play();
		await rerender({ episode: other({ video: null }) });
		const audio = container.querySelector('audio')!;
		expect(audio).not.toBeNull();
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(play).not.toHaveBeenCalled();
		expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
	});

	it('stops hls.js and forgets the quality choice, even at the same URL', async () => {
		const { container, rerender } = await renderVideo();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		const first = hlsState.instances[0];
		first.emit('hlsManifestParsed', {
			levels: [
				{ height: 360, bitrate: 800_000 },
				{ height: 720, bitrate: 2_400_000 }
			]
		});
		await fireEvent.click(await waitFor(() => button(controls(container), /^Quality/)));
		await fireEvent.click(button(controls(container), '720p'));
		expect(first.currentLevel).toBe(1);
		const before = first.media;
		await rerender({ episode: other({ video: { ...makeEpisode().video!, url: HLS_URL } }) });
		await waitFor(() => expect(first.destroyed).toBe(true));
		await waitFor(() => {
			const video = container.querySelector('video');
			if (!video || video === before) throw new Error('no new video yet');
		});
		// The new episode starts paused, with no quality menu until its playlist is in.
		expect(() => button(controls(container), /^Quality/)).toThrow();
		await fireEvent.click(await screen.findByRole('button', { name: 'Play' }));
		await waitFor(() => expect(hlsState.instances).toHaveLength(2));
		const second = hlsState.instances[1];
		expect(second.currentLevel).toBe(-1);
		expect(second.media).toBe(container.querySelector('video'));
		expect(second.media).not.toBe(first.media);
	});
});

describe('hls.js', () => {
	it('is what Chromium gets, though it plays HLS itself: it gives no captions or quality', async () => {
		vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation((type) =>
			type === 'application/vnd.apple.mpegurl' ? 'maybe' : ''
		);
		vi.stubGlobal('MediaSource', class {});
		const { video } = await renderVideo();
		expect(video.hasAttribute('src')).toBe(false);
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		expect(hlsState.instances[0].media).toBe(video);
	});

	it('is not used where there is no MediaSource (an older iPhone)', async () => {
		vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation((type) =>
			type === 'application/vnd.apple.mpegurl' ? 'maybe' : ''
		);
		const { video } = await renderVideo();
		expect('MediaSource' in window).toBe(false);
		expect(video.getAttribute('src')).toBe(HLS_URL);
	});

	it('loads nothing before the first play, then attaches and loads the playlist', async () => {
		const { video } = await renderVideo();
		expect(hlsState.instances).toHaveLength(0);
		expect(video.hasAttribute('src')).toBe(false);
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
		const hls = hlsState.instances[0];
		expect(hls.media).toBe(video);
		expect(hls.url).toBe(HLS_URL);
		expect(hls.config).toMatchObject({ enableWorker: false, capLevelToPlayerSize: true });
		expect(play.mock.contexts).toContain(video);
	});

	it('offers Auto and each rendition, highest first, and switches on a choice', async () => {
		const { container } = await renderVideo();
		const root = controls(container);
		expect(() => button(root, /^Quality/)).toThrow();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		const hls = hlsState.instances[0];
		hls.emit('hlsManifestParsed', {
			levels: [
				{ height: 360, bitrate: 600_000 },
				{ height: 1080, bitrate: 4_500_000 },
				{ height: 720, bitrate: 2_500_000 }
			]
		});
		hls.emit('hlsLevelSwitched', { level: 2 });
		const quality = await waitFor(() => button(root, 'Quality, currently Auto (720p)'));
		expect(quality.getAttribute('aria-expanded')).toBe('false');
		await fireEvent.click(quality);
		expect(quality.getAttribute('aria-expanded')).toBe('true');
		const options = [...root.querySelectorAll('.option')].map((option) => option.textContent);
		expect(options).toEqual(['Auto', '1080p', '720p', '360p']);
		expect(root.querySelector('.option[aria-pressed="true"]')?.textContent).toBe('Auto');
		await fireEvent.click(button(root, '1080p'));
		expect(hls.currentLevel).toBe(1);
		expect(root.querySelector('.menu')).toBeNull();
		expect(root.activeElement).toBe(quality);
		expect(root.querySelector('[role="status"]')).toHaveTextContent('Quality 1080p');
		expect(quality.getAttribute('aria-label')).toBe('Quality, currently 1080p');
		await fireEvent.click(quality);
		await fireEvent.click(button(root, 'Auto'));
		expect(hls.currentLevel).toBe(-1);
	});

	it('closes the quality menu on Escape, focus back on its button', async () => {
		const { container } = await renderVideo();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		hlsState.instances[0].emit('hlsManifestParsed', {
			levels: [
				{ height: 720, bitrate: 2_500_000 },
				{ height: 720, bitrate: 1_200_000 }
			]
		});
		const root = controls(container);
		const quality = await waitFor(() => button(root, /^Quality/));
		await fireEvent.click(quality);
		// Two renditions of one height are told apart by their bitrate.
		expect([...root.querySelectorAll('.option')].map((option) => option.textContent)).toEqual([
			'Auto',
			'720p 2500 kbps',
			'720p 1200 kbps'
		]);
		await fireEvent.keyDown(root.querySelector('.option')!, { key: 'Escape' });
		expect(root.querySelector('.menu')).toBeNull();
		expect(root.activeElement).toBe(quality);
	});

	it('keeps captions off by default and loads no subtitles until asked', async () => {
		const { container } = await renderVideo();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		const hls = hlsState.instances[0];
		hls.subtitleTracks = [{ name: 'English' }];
		hls.emit('hlsSubtitleTracksUpdated', {});
		expect(hls.subtitleTrack).toBe(-1);
		expect(hls.subtitleDisplay).toBe(false);
		const captions = button(controls(container), 'Captions');
		expect(captions.getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(captions);
		expect(captions.getAttribute('aria-pressed')).toBe('true');
		expect(hls.subtitleTrack).toBe(0);
		expect(hls.subtitleDisplay).toBe(true);
		expect(controls(container).querySelector('[role="status"]')).toHaveTextContent('Captions on');
		expect(localStorage.getItem('showfm.captions')).toBe('on');
	});

	it('remembers captions on for the next video', async () => {
		localStorage.setItem('showfm.captions', 'on');
		const { container } = await renderVideo();
		expect(button(controls(container), 'Captions').getAttribute('aria-pressed')).toBe('true');
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		const hls = hlsState.instances[0];
		hls.subtitleTracks = [{ name: 'English' }];
		hls.emit('hlsSubtitleTracksUpdated', {});
		expect(hls.subtitleTrack).toBe(0);
	});

	it('works when storage is refused, for the page', async () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('denied');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('denied');
		});
		const { container } = await renderVideo();
		const captions = button(controls(container), 'Captions');
		expect(captions.getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(captions);
		expect(captions.getAttribute('aria-pressed')).toBe('true');
	});

	it('offers no captions button when the package has none', async () => {
		const { container } = await renderVideo({
			episode: makeEpisode({
				video: { url: HLS_URL, poster_url: POSTER, width: 1920, height: 1080, captions: false }
			})
		});
		expect(() => button(controls(container), 'Captions')).toThrow();
	});

	it('recovers once from a decoding error, then falls back to the MP3', async () => {
		const { container } = await renderVideo();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		const hls = hlsState.instances[0];
		hls.emit('hlsError', { fatal: false, type: 'networkError' });
		hls.emit('hlsError', { fatal: true, type: 'mediaError' });
		expect(hls.recovered).toBe(1);
		expect(container.querySelector('video')).not.toBeNull();
		hls.emit('hlsError', { fatal: true, type: 'mediaError' });
		const audio = await waitFor(() => {
			const element = container.querySelector('audio');
			if (!element) throw new Error('no audio yet');
			return element;
		});
		await waitFor(() => expect(play.mock.contexts).toContain(audio));
		expect(hls.destroyed).toBe(true);
	});

	it('falls back to the MP3 when the playlist will not load (a 404)', async () => {
		const { container } = await renderVideo();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		hlsState.instances[0].emit('hlsError', {
			fatal: true,
			type: 'networkError',
			details: 'manifestLoadError'
		});
		await waitFor(() => expect(container.querySelector('audio')).not.toBeNull());
		expect(container.querySelector('[part="subtitle"]')).toHaveTextContent(
			'The video can’t play right now. Here’s the audio.'
		);
	});

	it('plays the MP3 instead where the browser has neither native HLS nor MSE', async () => {
		hlsState.supported = false;
		const { container } = await renderVideo();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		const audio = await waitFor(() => {
			const element = container.querySelector('audio');
			if (!element) throw new Error('no audio yet');
			return element;
		});
		// The press asked for playback: the audio takes it.
		await waitFor(() => expect(play.mock.contexts).toContain(audio));
		expect(container.querySelector('[part="error"]')).toBeNull();
	});

	it('stops hls.js when the player goes', async () => {
		const { unmount } = await renderVideo();
		await fireEvent.click(screen.getByRole('button', { name: 'Play' }));
		await screen.findByRole('button', { name: 'Pause' });
		unmount();
		await waitFor(() => expect(hlsState.instances[0].destroyed).toBe(true));
	});
});

describe('full screen and picture in picture', () => {
	it('offers neither where the browser has neither', async () => {
		const { container } = await renderVideo();
		const root = controls(container);
		expect(() => button(root, 'Full screen')).toThrow();
		expect(() => button(root, 'Picture in picture')).toThrow();
	});

	it('takes the whole player full screen, and says how to leave', async () => {
		Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
		const { container } = await renderVideo();
		const player = container.querySelector<HTMLElement>('.player')!;
		const request = vi.fn(async function (this: HTMLElement) {
			Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: this });
			document.dispatchEvent(new Event('fullscreenchange'));
		});
		player.requestFullscreen = request;
		const root = controls(container);
		await fireEvent.click(button(root, 'Full screen'));
		expect(request).toHaveBeenCalled();
		await waitFor(() => expect(button(root, 'Exit full screen')).toBeTruthy());
		expect(player.hasAttribute('data-showfm-fullscreen')).toBe(true);
		document.exitFullscreen = vi.fn(async () => {
			Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
			document.dispatchEvent(new Event('fullscreenchange'));
		});
		await fireEvent.click(button(root, 'Exit full screen'));
		await waitFor(() => expect(button(root, 'Full screen')).toBeTruthy());
		expect(player.hasAttribute('data-showfm-fullscreen')).toBe(false);
		delete (document as unknown as Record<string, unknown>).fullscreenElement;
	});

	it('uses the system player where only the video can go full screen (iPhone)', async () => {
		const enter = vi.fn();
		Object.defineProperty(HTMLMediaElement.prototype, 'webkitEnterFullscreen', {
			configurable: true,
			value: enter
		});
		try {
			const { container } = await renderVideo();
			await fireEvent.click(button(controls(container), 'Full screen'));
			expect(enter).toHaveBeenCalled();
		} finally {
			delete (HTMLMediaElement.prototype as unknown as Record<string, unknown>)
				.webkitEnterFullscreen;
		}
	});

	it('enters and leaves picture in picture', async () => {
		Object.defineProperty(document, 'pictureInPictureEnabled', {
			configurable: true,
			value: true
		});
		const { container, video } = await renderVideo();
		video.requestPictureInPicture = vi.fn(async () => {
			Object.defineProperty(document, 'pictureInPictureElement', {
				configurable: true,
				value: video
			});
			video.dispatchEvent(new Event('enterpictureinpicture'));
			return {} as PictureInPictureWindow;
		});
		const root = controls(container);
		const pip = button(root, 'Picture in picture');
		expect(pip.getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(pip);
		await waitFor(() => expect(button(root, 'Exit picture in picture')).toBeTruthy());
		expect(pip.getAttribute('aria-pressed')).toBe('true');
	});
});

describe('Report', () => {
	it('is in the More disclosure for an audio episode, opening the report page', async () => {
		const { container } = render(PlayerCore, {
			props: { episode: makeEpisode({ video: undefined }) }
		});
		const more = container.querySelector('.identity details.more')!;
		const summary = more.querySelector('summary')!;
		expect(summary.getAttribute('aria-label')).toBe('More options');
		const link = more.querySelector('a')!;
		expect(link.textContent).toBe('Report this episode');
		expect(link.getAttribute('href')).toBe(REPORT);
		expect(link.getAttribute('target')).toBe('_blank');
		expect(link.getAttribute('rel')).toBe('noopener noreferrer');
		(more as HTMLDetailsElement).open = true;
		expect(await axe(container, AXE_MEDIA_OPTIONS)).toHaveNoViolations();
	});

	it('is offered on a video episode too, on the stage only', async () => {
		const { container } = await renderVideo();
		expect(container.querySelector('.video-bar details.more a')?.getAttribute('href')).toBe(REPORT);
		expect(container.querySelectorAll('details.more')).toHaveLength(1);
	});

	it('is in the compact player’s head, for an audio episode and a video one', async () => {
		for (const episode of [makeEpisode({ video: undefined }), makeEpisode()]) {
			const { container, unmount } = render(PlayerCore, { props: { episode, size: 'compact' } });
			expect(container.querySelector('video')).toBeNull();
			const more = container.querySelector('.compact-head details.more') as HTMLDetailsElement;
			expect(container.querySelectorAll('details.more')).toHaveLength(1);
			expect(more.querySelector('summary')?.getAttribute('aria-label')).toBe('More options');
			const link = more.querySelector('a')!;
			expect(link.textContent).toBe('Report this episode');
			expect(link.getAttribute('href')).toBe(REPORT);
			expect(link.getAttribute('target')).toBe('_blank');
			more.open = true;
			expect(await axe(container, AXE_MEDIA_OPTIONS)).toHaveNoViolations();
			unmount();
		}
	});

	it('is not in the compact player without a report URL', () => {
		const { container } = render(PlayerCore, {
			props: {
				episode: makeEpisode({ video: undefined, links: { listen: 'https://x.show.fm/e/1' } }),
				size: 'compact'
			}
		});
		expect(container.querySelector('.compact-head')).not.toBeNull();
		expect(container.querySelector('details.more')).toBeNull();
	});

	it('is not offered without a report URL, or with an unsafe one', () => {
		const { container, unmount } = render(PlayerCore, {
			props: {
				episode: makeEpisode({ video: undefined, links: { listen: 'https://x.show.fm/e/1' } })
			}
		});
		expect(container.querySelector('details.more')).toBeNull();
		unmount();
		const unsafe = render(PlayerCore, {
			props: {
				episode: makeEpisode({
					video: undefined,
					links: { listen: 'https://x.show.fm/e/1', report: 'javascript:alert(1)' }
				})
			}
		});
		expect(unsafe.container.querySelector('details.more')).toBeNull();
	});

	it('speaks German', () => {
		const { container } = render(PlayerCore, {
			props: { episode: makeEpisode({ video: undefined }), lang: 'de' }
		});
		expect(container.querySelector('summary')?.getAttribute('aria-label')).toBe('Weitere Optionen');
		expect(container.querySelector('details.more a')?.textContent).toBe('Diese Folge melden');
	});
});

describe('the transcript with a video', () => {
	const transcript = { url: 'https://m.cdn.media/one.vtt' };

	// jsdom has no showModal(); the player offers the reader only with one.
	const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
	const original = { showModal: proto.showModal, close: proto.close };
	beforeEach(() => {
		vi.stubGlobal('fetch', async () => new Response('WEBVTT\n\n00:00.000 --> 00:05.000\nHello.\n'));
		proto.showModal = function (this: HTMLDialogElement) {
			this.setAttribute('open', '');
		};
		proto.close = function (this: HTMLDialogElement) {
			if (!this.hasAttribute('open')) return;
			this.removeAttribute('open');
			this.dispatchEvent(new Event('close'));
		};
	});
	afterEach(() => Object.assign(proto, original));

	it('offers no panel under the player (captions take its place)', async () => {
		const { component, container } = await renderVideo({
			transcript: 'on',
			episode: makeEpisode({ transcript })
		});
		expect(screen.queryByRole('button', { name: 'Transcript' })).toBeNull();
		expect(() => button(controls(container), 'Transcript')).toThrow();
		expect(component.openTranscript()).toBe(false);
	});

	it('still opens the reader', async () => {
		const { component } = await renderVideo({
			transcript: 'reader',
			episode: makeEpisode({ transcript })
		});
		expect(component.openTranscript()).toBe(true);
	});

	it('opens the reader from a Transcript button in the video controls, focus back on close', async () => {
		const { container } = await renderVideo({
			transcript: 'reader',
			episode: makeEpisode({ transcript })
		});
		const root = controls(container);
		const open = button(root, 'Transcript');
		expect(open).toHaveAttribute('aria-haspopup', 'dialog');
		// After full screen: the controls come first, then the player's actions.
		expect([...root.querySelectorAll('button')].at(-1)).toBe(open);
		open.focus();
		await fireEvent.click(open);
		const dialog = await waitFor(() => {
			const found = container.querySelector('dialog');
			if (!found?.hasAttribute('open')) throw new Error('no reader yet');
			return found;
		});
		// The video stays where it was, outside the reader.
		expect(dialog.querySelector('video')).toBeNull();
		expect(container.querySelector('.video-stage video')).not.toBeNull();
		dialog.close();
		await waitFor(() => expect(container.querySelector('dialog')).toBeNull());
		await waitFor(() => expect(root.activeElement).toBe(open));
		expect(await axe(container, AXE_MEDIA_OPTIONS)).toHaveNoViolations();
	});

	it('speaks the Transcript button’s name in German', async () => {
		const { container } = await renderVideo({
			transcript: 'reader',
			lang: 'de',
			episode: makeEpisode({ transcript })
		});
		expect(button(controls(container), /^Transkript$/)).toBeTruthy();
	});

	it('offers no Transcript button for a transcript off show.fm’s hosts', async () => {
		const { container } = await renderVideo({
			transcript: 'reader',
			episode: makeEpisode({ transcript: { url: 'https://elsewhere.example/one.vtt' } })
		});
		expect(() => button(controls(container), 'Transcript')).toThrow();
	});
});

describe('strings', () => {
	it('speaks German in the video controls and the notice', async () => {
		nativeHls();
		const { container, video } = await renderVideo({ lang: 'de-DE' });
		expect(button(controls(container), 'Untertitel')).toBeTruthy();
		video.dispatchEvent(new Event('error'));
		await waitFor(() =>
			expect(container.querySelector('[part="subtitle"]')).toHaveTextContent(
				'Das Video ist gerade nicht abspielbar. Hier ist das Audio.'
			)
		);
	});

	it('takes overrides for the video strings through the strings prop', async () => {
		const { container } = await renderVideo({ strings: { captions: 'Subtitles' } });
		expect(button(controls(container), 'Subtitles')).toBeTruthy();
	});
});
