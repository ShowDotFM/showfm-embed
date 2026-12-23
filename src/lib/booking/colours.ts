/**
 * The colour of the booking form's filled controls (the chosen day, the
 * confirm and submit buttons) and of the text on them. The booking page
 * works its colour out this way, and the form matches it wherever it is.
 *
 * The show's colour keeps its hue: on a light form it is darkened until
 * white reads on it, on a dark one lightened until dark ink does.
 */
const DEFAULT = '#7e22ce';
const INK = '#111827';
const WHITE = '#ffffff';

type Rgb = [number, number, number];

function rgb(hex: string | null | undefined): Rgb | null {
	const found = /^#?([a-f\d]{6}|[a-f\d]{3})$/i.exec((hex ?? '').trim());
	if (!found) return null;
	const value = found[1].length === 3 ? found[1].replace(/./g, '$&$&') : found[1];
	return [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16)) as Rgb;
}

function luminance(colour: Rgb): number {
	const [r, g, b] = colour.map((value) => {
		const channel = value / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The contrast between two hex colours, from 1 to 21. A colour that cannot be read counts as the default. */
export function bookingContrast(first: string, second: string): number {
	return ratio(luminance(rgb(first) ?? rgb(DEFAULT)!), luminance(rgb(second) ?? rgb(DEFAULT)!));
}

/** The text on the fill. */
export const bookingOnAccent = (dark: boolean) => (dark ? INK : WHITE);

/** The fill for `brand`, the show's colour (show.fm's own without one). */
export function bookingAccent(brand: string | null | undefined, dark: boolean): string {
	const from = rgb(brand) ?? rgb(DEFAULT)!;
	const on = luminance(rgb(bookingOnAccent(dark))!);
	const target = dark ? 255 : 0;
	for (let step = 0; step <= 100; step += 1) {
		const mixed = from.map((channel) =>
			Math.round(channel + ((target - channel) * step) / 100)
		) as Rgb;
		if (ratio(luminance(mixed), on) >= 4.6) {
			return '#' + mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('');
		}
	}
	return dark ? WHITE : '#000000';
}

/**
 * The two colours as style declarations, to follow the palette's own.
 * `background` is the form's surface: a dark one makes the form dark.
 */
export function bookingAccentVars(brand: string | null | undefined, background: string): string {
	const surface = luminance(rgb(background) ?? [255, 255, 255]);
	const dark = ratio(surface, 1) > ratio(surface, 0);
	return `--pp-accent:${bookingAccent(brand, dark)};--pp-accent-fg:${bookingOnAccent(dark)}`;
}
