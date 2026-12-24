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
