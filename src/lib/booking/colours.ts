/**
 * The colour of the booking form's filled controls (the chosen day, the
 * confirm and submit buttons) and of the text on them. The booking page
 * works its colour out this way, and the form matches it wherever it is.
 *
 * The show's colour keeps its hue: on a light form it is darkened until
 * white reads on it, on a dark one lightened until dark ink does.
 *
 * The edge of a field (a text input, a text area, a select) is all that
 * shows where the field is, so it stands 3 to 1 against the form's
 * surface (WCAG 1.4.11): the form's border colour, or the host's
 * `--showfm-border`, moved away from the surface until it does.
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

/**
 * `from`, moved towards white (`lighter`) or black a hundredth at a time
 * until it stands `least` to 1 against the luminance `against`.
 */
function moved(from: Rgb, lighter: boolean, against: number, least: number): string {
	const target = lighter ? 255 : 0;
	for (let step = 0; step <= 100; step += 1) {
		const mixed = from.map((channel) =>
			Math.round(channel + ((target - channel) * step) / 100)
		) as Rgb;
		if (ratio(luminance(mixed), against) >= least) {
			return '#' + mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('');
		}
	}
	return lighter ? WHITE : '#000000';
}

/** The fill for `brand`, the show's colour (show.fm's own without one). */
export function bookingAccent(brand: string | null | undefined, dark: boolean): string {
	return moved(rgb(brand) ?? rgb(DEFAULT)!, dark, luminance(rgb(bookingOnAccent(dark))!), 4.6);
}

/**
 * The edge of a field on `background`: `border` (the form's border colour;
 * one that is not a hex colour counts as the surface itself) at 3 to 1.
 */
export function bookingFieldBorder(border: string, background: string): string {
	const surface = rgb(background) ?? [255, 255, 255];
	const on = luminance(surface);
	return moved(rgb(border) ?? surface, ratio(on, 1) > ratio(on, 0), on, 3);
}

/**
 * The colours as style declarations, to follow the palette's own.
 * `background` is the form's surface: a dark one makes the form dark.
 * With `border`, the form's border colour, the edge of a field too.
 */
export function bookingAccentVars(
	brand: string | null | undefined,
	background: string,
	border?: string
): string {
	const surface = luminance(rgb(background) ?? [255, 255, 255]);
	const dark = ratio(surface, 1) > ratio(surface, 0);
	return (
		`--pp-accent:${bookingAccent(brand, dark)};--pp-accent-fg:${bookingOnAccent(dark)}` +
		(border === undefined ? '' : `;--pp-field:${bookingFieldBorder(border, background)}`)
	);
}
