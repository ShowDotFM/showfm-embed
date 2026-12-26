/**
 * The colour of the form's filled controls and of the text on them. The
 * cases are the booking page's own, so the two stay the same colour for the
 * same show.
 */
import { describe, expect, it } from 'vitest';
import {
	bookingAccent,
	bookingAccentVars,
	bookingContrast,
	bookingFieldBorder,
	bookingOnAccent
} from '../booking/colours';

describe('the contrast between two colours', () => {
	it('is 21 between black and white, and 1 between a colour and itself', () => {
		expect(bookingContrast('#000000', '#ffffff')).toBe(21);
		expect(bookingContrast('#ffffff', '#ffffff')).toBe(1);
	});
});

describe('the fill', () => {
	it.each(['#ffffff', '#000000', '#7e22ce', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#888888'])(
		'keeps the chosen day and the submit button readable for the colour %s in both themes',
		(brand) => {
			for (const dark of [false, true]) {
				expect(
					bookingContrast(bookingAccent(brand, dark), dark ? '#111827' : '#ffffff')
				).toBeGreaterThanOrEqual(4.5);
			}
		}
	);

	it.each([
		['#7E22CE', false, '#7e22ce'],
		['#7E22CE', true, '#a564dd'],
		['#f59e0b', false, '#a26807'],
		['#f59e0b', true, '#f59e0b']
	] as const)('is the booking page’s own for %s (dark: %s)', (brand, dark, fill) => {
		expect(bookingAccent(brand, dark)).toBe(fill);
		expect(bookingContrast(fill, bookingOnAccent(dark))).toBeGreaterThanOrEqual(4.6);
	});

	it('has white text on it in light and dark ink in dark', () => {
		expect(bookingOnAccent(false)).toBe('#ffffff');
		expect(bookingOnAccent(true)).toBe('#111827');
	});

	it('is show.fm’s purple without a colour, or with one that cannot be read', () => {
		for (const brand of [null, undefined, '', 'purple', '#12', 'rgb(1,2,3)']) {
			expect(bookingAccent(brand, false)).toBe('#7e22ce');
			expect(bookingAccent(brand, true)).toBe('#a564dd');
		}
	});

	it('reads a colour with or without its hash, and in three digits', () => {
		expect(bookingAccent('f59e0b', false)).toBe('#a26807');
		expect(bookingAccent(' #F59E0B ', true)).toBe('#f59e0b');
		expect(bookingAccent('#fff', false)).toBe(bookingAccent('#ffffff', false));
	});

	it('does not move a colour that already reads, so its own result comes back unchanged', () => {
		for (const brand of ['#7e22ce', '#f59e0b', '#00ff00', '#888888']) {
			for (const dark of [false, true]) {
				const once = bookingAccent(brand, dark);
				expect(bookingAccent(once, dark)).toBe(once);
			}
		}
	});

	it('reaches black or white for a colour that starts at the far end', () => {
		expect(bookingContrast(bookingAccent('#ffffff', false), '#ffffff')).toBeGreaterThanOrEqual(4.6);
		expect(bookingContrast(bookingAccent('#000000', true), '#111827')).toBeGreaterThanOrEqual(4.6);
	});
});

describe('the two colours for a form', () => {
	it('are the light pair on a light surface and the dark pair on a dark one', () => {
		expect(bookingAccentVars('#f59e0b', '#FFFFFF')).toBe(
			'--pp-accent:#a26807;--pp-accent-fg:#ffffff'
		);
		expect(bookingAccentVars('#f59e0b', '#17151f')).toBe(
			'--pp-accent:#f59e0b;--pp-accent-fg:#111827'
		);
		expect(bookingAccentVars(null, '#17151f')).toBe('--pp-accent:#a564dd;--pp-accent-fg:#111827');
	});
});

describe('the edge of a field', () => {
	// What the palette gives the form: its own border on a light card, a veil
	// on a dark one, or the host's `--showfm-border`.
	const CASES: [string, string, string][] = [
		['the form’s own, light', '#e7e5ec', '#ffffff'],
		['the form’s own, dark (a veil)', 'rgba(255,255,255,0.1)', '#17151f'],
		['a pale hook on a light surface', '#f3f3f3', '#fbf7ef'],
		['a dark hook on a dark surface', '#1c1c1f', '#111113'],
		['a hook the colour of the surface', '#ffffff', '#ffffff']
	];
	for (const [name, border, background] of CASES) {
		it(`stands 3 to 1 against the form, and no more than it must: ${name}`, () => {
			const edge = bookingFieldBorder(border, background);
			expect(edge).toMatch(/^#[0-9a-f]{6}$/);
			expect(bookingContrast(edge, background)).toBeGreaterThanOrEqual(3);
			expect(bookingContrast(edge, background)).toBeLessThan(3.2);
		});
	}

	it('keeps the hue of the border it starts from', () => {
		// The form's border is a grey with a little violet: so is its edge.
		const [r, g, b] = [1, 3, 5].map((at) =>
			parseInt(bookingFieldBorder('#e7e5ec', '#ffffff').slice(at, at + 2), 16)
		);
		expect(b).toBeGreaterThan(r);
		expect(r).toBeGreaterThan(g);
	});

	it('leaves a border that already stands 3 to 1 as it is', () => {
		expect(bookingFieldBorder('#767676', '#ffffff')).toBe('#767676');
		expect(bookingFieldBorder('#8a8a8a', '#111113')).toBe('#8a8a8a');
	});

	it('is one of the form’s declarations when the form gives its border, and not without', () => {
		expect(bookingAccentVars('#7e22ce', '#ffffff', '#e7e5ec')).toBe(
			`--pp-accent:#7e22ce;--pp-accent-fg:#ffffff;--pp-field:${bookingFieldBorder('#e7e5ec', '#ffffff')}`
		);
		expect(bookingAccentVars('#7e22ce', '#ffffff')).toBe(
			'--pp-accent:#7e22ce;--pp-accent-fg:#ffffff'
		);
	});
});
