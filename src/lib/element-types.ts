/**
 * Types for the custom elements as a host page sees them: the attributes an
 * author can write and the element instance (`document.querySelector`).
 * The JSX typings in src/jsx/ build on these.
 */

import type { BookingStringKey } from './booking/strings.js';
import type { BookingReceiptDetail, BookingRequestedDetail } from './booking/types.js';
import type { ListStringKey } from './list-strings.js';
import type { PlayStringKey } from './play-strings.js';
import type { StringKey } from './strings.js';
import type { TranscriptStringKey } from './transcript-strings.js';
import type { VideoStringKey } from './video-strings.js';

/** Attributes of <showfm-player> (and its alias <podcasterplus-player>). */
export interface ShowfmPlayerAttributes {
	/** Episode UUID. Plays that one episode and wins over `podcast`. */
	episode?: string;
	/** Podcast slug or UUID. Plays the latest released episode. */
	podcast?: string;
	/** Pins the theme. Absent follows the show's player theme setting. */
	theme?: 'auto' | 'light' | 'dark';
	/** Player size. Absent is `standard`. */
	size?: 'standard' | 'compact';
	/** Accent colour as a hex value. Absent follows the show's player colour. */
	accent?: string;
	/** Pins the waveform on or off. Absent follows the show's setting. */
	wave?: 'true' | 'false' | boolean;
	/** API origin override, for development and testing only. */
	api?: string;
	/** Wraps the title in a heading of this level. Absent emits no heading. */
	'heading-level'?: '2' | '3' | '4' | '5' | '6' | 2 | 3 | 4 | 5 | 6;
	/**
	 * "Powered by show.fm". `auto` (the default) and `off` hide it only when the
	 * show's plan includes branding removal and the show has turned it off;
	 * `on` always shows it. Once per page.
	 */
	credit?: 'auto' | 'on' | 'off';
	/** For the show.fm WordPress plugin only: there `credit="off"` hides the credit for any show. */
	platform?: 'wordpress';
	/** `click`: draw a facade and request nothing until it is pressed. */
	load?: 'click';
	/**
	 * `on`: a Transcript button that opens the follow-along transcript under
	 * the player. `open`: open at once. `reader`: the button opens a
	 * full-screen reader with the player pinned on top. Standard size and
	 * show.fm media only.
	 */
	transcript?: 'on' | 'open' | 'reader';
	/** `off`: the reader shows speakers' initials instead of their photos. */
	'speaker-photos'?: 'on' | 'off';
	/**
	 * `on`: when the player scrolls out of view while it plays, the page's
	 * mini-player takes over its audio. Absent is `off`.
	 */
	'mini-player'?: 'on' | 'off';
	/** The corner the collapsed mini-player sits in. Absent is `right`. */
	'mini-player-position'?: 'left' | 'right';
	/** The element's language for its strings. Absent follows `<html lang>`. */
	lang?: string;
}

/**
 * A <showfm-player> element. Each attribute is also a property, except
 * `mini-player`, `mini-player-position` and `platform`, which are read from
 * the element.
 */
export interface ShowfmPlayerElement extends HTMLElement {
	episode: string;
	podcast: string;
	theme: string;
	size: 'standard' | 'compact';
	accent: string;
	wave: string | boolean;
	api: string;
	headingLevel: string | number;
	credit: 'auto' | 'on' | 'off' | string;
	load: string;
	transcript: string;
	speakerPhotos: string;
	/** Overrides for visible strings, by key, the video mode's too (see the README). */
	strings: Partial<Record<StringKey | VideoStringKey, string>> | undefined;
	/**
	 * Opens the transcript: the reader with `transcript="reader"`, the panel
	 * with `on` or `open`. False when the player is not ready or offers no
	 * transcript. The reader fires `showfm:transcript-close` when it closes.
	 * There once the element has connected, a moment after it is added.
	 */
	openTranscript(): boolean;
}

/** Attributes of <showfm-episodes>. */
export interface ShowfmEpisodesAttributes {
	/** Podcast UUID (preferred, it survives a slug change) or slug. */
	podcast?: string;
	/** `card` (the default) or `minimal`. */
	variant?: 'card' | 'minimal';
	/**
	 * `auto` (the default) is a grid from 900px wide (for Card, when at least
	 * half the episodes have their own artwork), else a list. A grid under
	 * 480px wide shows as a list.
	 */
	layout?: 'auto' | 'list' | 'grid' | 'compact';
	/** Episodes per page, 1 to 50. Absent is 10. "Load more" fetches the next page. */
	count?: string | number;
	/** Only this season. */
	season?: string | number;
	/** Episode types to leave out: `trailer`, `bonus` or both, comma separated. */
	hide?: string;
	/** Episode descriptions. Absent is `on`. */
	descriptions?: 'on' | 'off';
	/** `on`: playing a row opens the page's mini-player. Absent is `off`. */
	'mini-player'?: 'on' | 'off';
	/** The corner the collapsed mini-player sits in. Absent is `right`. */
	'mini-player-position'?: 'left' | 'right';
	/** Wraps each episode title in a heading of this level. Absent emits no headings. */
	'heading-level'?: '2' | '3' | '4' | '5' | '6' | 2 | 3 | 4 | 5 | 6;
	/**
	 * "Powered by show.fm". `auto` (the default) and `off` hide it only when the
	 * show's plan includes branding removal and the show has turned it off;
	 * `on` always shows it. Once per page.
	 */
	credit?: 'auto' | 'on' | 'off';
	/** For the show.fm WordPress plugin only: there `credit="off"` hides the credit for any show. */
	platform?: 'wordpress';
	/** `click`: request nothing, not even the list's code, until the facade is pressed. */
	load?: 'click';
	/** Pins the theme. Absent follows the show's player theme setting. */
	theme?: 'auto' | 'light' | 'dark';
	/** Accent colour as a hex value. Absent follows the show's player colour. */
	accent?: string;
	/** API origin override, for development and testing only. */
	api?: string;
	/** The element's language for its strings. Absent follows `<html lang>`. */
	lang?: string;
}

/** A <showfm-episodes> element. Its attributes are read live. */
export interface ShowfmEpisodesElement extends HTMLElement {
	/** Overrides for visible strings, by key (see the README). */
	strings: Partial<Record<StringKey | ListStringKey, string>> | undefined;
}

/** Attributes of <showfm-play>. */
export interface ShowfmPlayAttributes {
	/** Episode UUID. Plays that one episode and wins over `podcast`. */
	episode?: string;
	/** Podcast slug or UUID. Plays the latest released episode. */
	podcast?: string;
	/** `icon` (a round button), `label` (the default, icon and text) or `link` (text in a sentence). */
	variant?: 'icon' | 'label' | 'link';
	/** `sm` (the default, a 40px line) or `lg`. The link ignores it. */
	size?: 'sm' | 'lg';
	/**
	 * `on` (the default): the first play opens the page's mini-player, with
	 * seek, skip, speed and the time left. `off`: visitors can only play and
	 * pause, and the button shows the credit itself.
	 */
	'mini-player'?: 'on' | 'off';
	/** The corner the collapsed mini-player sits in. Absent is `right`. */
	'mini-player-position'?: 'left' | 'right';
	/**
	 * "Powered by show.fm" in the mini-player. `auto` (the default) and `off`
	 * hide it only when the show's plan includes branding removal and the show
	 * has turned it off; `on` always shows it. Once per page.
	 */
	credit?: 'auto' | 'on' | 'off';
	/** For the show.fm WordPress plugin only: there `credit="off"` hides the credit for any show. */
	platform?: 'wordpress';
	/** `click`: request nothing, not even the button's code, until the facade is pressed. */
	load?: 'click';
	/** Pins the theme. Absent follows the show's player theme setting. */
	theme?: 'auto' | 'light' | 'dark';
	/** Accent colour as a hex value. Absent follows the show's player colour. */
	accent?: string;
	/** API origin override, for development and testing only. */
	api?: string;
	/** The element's language for its strings. Absent follows `<html lang>`. */
	lang?: string;
}

/** A <showfm-play> element. Its attributes are read live. */
export interface ShowfmPlayElement extends HTMLElement {
	/** Overrides for visible strings, by key (see the README). */
	strings: Partial<Record<StringKey | PlayStringKey, string>> | undefined;
}

/** Attributes of <showfm-transcript>. */
export interface ShowfmTranscriptAttributes {
	/**
	 * Episode UUID: that episode's transcript, following along whenever it
	 * plays on the page. Absent, the transcript follows what plays.
	 */
	episode?: string;
	/** The id of a <showfm-player> or <showfm-episodes>: follow what it plays. */
	for?: string;
	/** Height of the text area in pixels, 120 to 2000. Absent is 320. */
	height?: string | number;
	/** Makes the name "Transcript" a heading of this level. Absent emits no heading. */
	'heading-level'?: '2' | '3' | '4' | '5' | '6' | 2 | 3 | 4 | 5 | 6;
	/** `click`: request nothing, not even the transcript's code, until `showfm.load()` runs. */
	load?: 'click';
	/** Pins the theme. Absent follows the show's player theme setting. */
	theme?: 'auto' | 'light' | 'dark';
	/** Accent colour as a hex value. Absent follows the show's player colour. */
	accent?: string;
	/** API origin override, for development and testing only. */
	api?: string;
	/** The element's language for its strings. Absent follows `<html lang>`. */
	lang?: string;
}

/** A <showfm-transcript> element. Its attributes are read live. */
export interface ShowfmTranscriptElement extends HTMLElement {
	/** Overrides for visible strings, by key (see the README). */
	strings: Partial<Record<StringKey | TranscriptStringKey, string>> | undefined;
}

/** Attributes of <showfm-booking>. */
export interface ShowfmBookingAttributes {
	/** The booking link: the booking page's address, or `{show}/{link}`. */
	link?: string;
	/** Accent colour as a hex value. Absent follows the show's colour. */
	accent?: string;
	/** Pins the theme. Absent follows the visitor's colour scheme. */
	theme?: 'light' | 'dark';
	/** Booking host override, for development and testing only. */
	host?: string;
	/** The element's language for its strings. Absent follows `<html lang>`. */
	lang?: string;
}

/**
 * A <showfm-booking> element. Its attributes are read live. It fires
 * `showfm:booking-requested` when the host has accepted a request.
 */
export interface ShowfmBookingElement extends HTMLElement {
	/** Overrides for visible strings, by key (see the README). */
	strings: Partial<Record<BookingStringKey, string>> | undefined;
}

/** Attributes of <showfm-booking-receipt>. */
export interface ShowfmBookingReceiptAttributes {
	/** Colour of the tick as a hex value. */
	accent?: string;
	/** Pins the theme. Absent follows the visitor's colour scheme. */
	theme?: 'light' | 'dark';
	/** Booking host override, for development and testing only. */
	host?: string;
	/** The element's language for its strings. Absent follows `<html lang>`. */
	lang?: string;
}

/**
 * A <showfm-booking-receipt> element. Its attributes are read live. It fires
 * `showfm:booking-receipt` when its message shows.
 */
export interface ShowfmBookingReceiptElement extends HTMLElement {
	/** Overrides for visible strings, by key (see the README). */
	strings: Partial<Record<BookingStringKey, string>> | undefined;
}

declare global {
	interface HTMLElementTagNameMap {
		'showfm-player': ShowfmPlayerElement;
		'podcasterplus-player': ShowfmPlayerElement;
		'showfm-episodes': ShowfmEpisodesElement;
		'showfm-play': ShowfmPlayElement;
		'showfm-transcript': ShowfmTranscriptElement;
		'showfm-booking': ShowfmBookingElement;
		'showfm-booking-receipt': ShowfmBookingReceiptElement;
	}
	/** The booking events bubble, so a listener on the element, the document or the window hears them. */
	interface GlobalEventHandlersEventMap {
		'showfm:booking-requested': CustomEvent<BookingRequestedDetail>;
		'showfm:booking-receipt': CustomEvent<BookingReceiptDetail>;
	}
}
