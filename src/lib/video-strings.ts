/**
 * The video mode's strings: the stage's own controls (captions, quality,
 * picture in picture, full screen) and the notice shown when the video
 * cannot play and the audio takes over. All three languages are here, in
 * the video's lazy chunk, so neither v1.js nor the locale chunks carry them:
 * an audio episode downloads none of it.
 *
 * The rules are the player's (strings.ts): `{name}` placeholders, and
 * `window.showfmStrings`, `element.strings` or PlayerCore's `strings` prop
 * override any key.
 *
 * Pure: no DOM work at import time.
 */
import { resolveStrings, type Language } from './strings.js';

export const VIDEO_EN = {
	/** The captions button's name; it is a toggle, so its state is aria-pressed. */
	captions: 'Captions',
	captionsOn: 'Captions on',
	captionsOff: 'Captions off',
	/** The quality button's name, with the choice: "Quality, currently Auto". */
	quality: 'Quality, currently {quality}',
	/** The automatic choice, which follows the connection. */
	qualityAuto: 'Auto',
	/** Spoken when the viewer picks one: "Quality 720p". */
	qualityChanged: 'Quality {quality}',
	fullScreen: 'Full screen',
	exitFullScreen: 'Exit full screen',
	pictureInPicture: 'Picture in picture',
	exitPictureInPicture: 'Exit picture in picture',
	/**
	 * The video could not play, so the audio plays instead. Shown in place of
	 * the show's name and date, on one line (60 max), and spoken.
	 */
	videoFallback: 'The video can’t play right now. Here’s the audio.'
};

export type VideoStrings = typeof VIDEO_EN;
export type VideoStringKey = keyof VideoStrings;

export const VIDEO_DE: VideoStrings = {
	captions: 'Untertitel',
	captionsOn: 'Untertitel an',
	captionsOff: 'Untertitel aus',
	quality: 'Qualität, aktuell {quality}',
	qualityAuto: 'Automatisch',
	qualityChanged: 'Qualität {quality}',
	fullScreen: 'Vollbild',
	exitFullScreen: 'Vollbild beenden',
	pictureInPicture: 'Bild-im-Bild',
	exitPictureInPicture: 'Bild-im-Bild beenden',
	videoFallback: 'Das Video ist gerade nicht abspielbar. Hier ist das Audio.'
};

export const VIDEO_FR: VideoStrings = {
	captions: 'Sous-titres',
	captionsOn: 'Sous-titres activés',
	captionsOff: 'Sous-titres désactivés',
	quality: 'Qualité, actuellement {quality}',
	qualityAuto: 'Auto',
	qualityChanged: 'Qualité {quality}',
	fullScreen: 'Plein écran',
	exitFullScreen: 'Quitter le plein écran',
	pictureInPicture: 'Image dans l’image',
	exitPictureInPicture: 'Quitter l’image dans l’image',
	videoFallback: 'La vidéo est indisponible. Voici l’audio.'
};

/** Every language's video strings, for the npm entries, tests and tools. */
export const VIDEO_STRING_TABLES: Readonly<Record<Language, VideoStrings>> = {
	en: VIDEO_EN,
	de: VIDEO_DE,
	fr: VIDEO_FR
};

/** The longest each string may be, in characters, with placeholders filled. */
export const VIDEO_STRING_MAX_LENGTHS: Readonly<Partial<Record<VideoStringKey, number>>> = {
	videoFallback: 60
};

/**
 * The video's strings: English, then the language's, then
 * `window.showfmStrings`, then the player's overrides.
 */
export function resolveVideoStrings(language: Language = 'en', overrides?: unknown): VideoStrings {
	return resolveStrings(language, overrides, { ...VIDEO_EN, ...VIDEO_STRING_TABLES[language] });
}
