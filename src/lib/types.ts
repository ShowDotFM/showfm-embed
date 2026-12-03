/**
 * The slice of the public API's episode payload the player consumes
 * (GET /v1/episodes/{id} → data). Kept structural so the player works with
 * both API responses and app-side data mapped into the same shape.
 */
export interface PlayerEpisodeData {
	id: string;
	title: string;
	published_at: string;
	/** Plain-text description. Optional: the player does not show it. */
	description?: string | null;
	season_number?: number | null;
	episode_number?: number | null;
	audio: {
		url: string | null;
		content_type: string | null;
		duration_seconds: number | null;
	};
	artwork: { url: string | null };
	/**
	 * The episode's video, when it has one: an adaptive HLS package. Absent
	 * or null, the episode is audio only and the player is exactly the audio
	 * player. With it, the standard size shows the video (the compact size
	 * stays audio), and the episode's audio is the fallback if the video
	 * cannot play.
	 */
	video?: PlayerVideo | null;
	links: {
		listen: string;
		/**
		 * Where a visitor reports the episode. When present the player offers
		 * "Report this episode" in its More menu; absent, it offers nothing.
		 */
		report?: string | null;
	};
	/**
	 * The credited people, in the show's order. The transcript reader puts
	 * each one's photo beside their lines. Optional, as is `photo_url`:
	 * payloads cached before 1.7 carry neither.
	 */
	people?: { name: string; role?: string | null; photo_url?: string | null }[] | null;
	/** The published WebVTT transcript, when the episode has one. */
	transcript?: { url: string; type?: string } | null;
	podcast: {
		title: string;
		links?: { listen?: string };
		brand_color: string | null;
		/**
		 * The show's player-color setting (Distribution settings). Optional:
		 * payloads cached before the field shipped won't carry it.
		 */
		player_color?: string | null;
		/**
		 * The show's player-theme default (Distribution settings) — what an
		 * embed without a pinned theme attribute follows. Optional: payloads
		 * cached before the field shipped won't carry it (treated as 'auto').
		 */
		player_theme?: string | null;
		/**
		 * The show's waveform default (Distribution settings) — what an embed
		 * without a pinned wave attribute follows. Optional: payloads cached
		 * before the field shipped won't carry it (treated as true).
		 */
		player_waveform?: boolean | null;
		branding: { show_powered_by: boolean };
	};
}

/** The payload's `video` block. */
export interface PlayerVideo {
	/** The HLS master playlist (`master.m3u8`). */
	url: string;
	/** The frame shown before playback. Null: the episode's artwork. */
	poster_url: string | null;
	/** The delivered display size of the top rendition, in px. */
	width: number;
	height: number;
	/** Whether the package carries WebVTT subtitles (a `SUBTITLES` group). */
	captions: boolean;
}

/**
 * How a video takes its room. `fixed` (the default, and always so for the
 * elements) keeps the player at the height contract: a letterboxed stage over
 * the compact controls. `fluid` is for pages that place the player
 * themselves (`@showfm/embed/svelte`): the stage spans the full width at the
 * video's own aspect ratio, with the controls below.
 */
export type PlayerVideoLayout = 'fixed' | 'fluid';

export type PlayerTheme = 'auto' | 'light' | 'dark';
export type PlayerSize = 'standard' | 'compact';
