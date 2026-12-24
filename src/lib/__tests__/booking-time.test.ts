/**
 * The booking form's dates, clocks and time zones: every text is put
 * together through `Intl` and reads as the booking page writes it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	TIME_FORMAT_KEY,
	ZONE_GROUPS,
	addDays,
	addMonths,
	compareMonths,
	currentTime,
	dayName,
	defaultTimeFormat,
	detectZone,
	formatClock,
	formatDay,
	formatTime,
	isValidZone,
	monthGrid,
	monthOf,
	monthTitle,
	readTimeFormat,
	todayIn,
	weekdays,
	writeTimeFormat,
	zoneLabel,
	zoneListLabel,
	zoneName
} from '../booking/time';

afterEach(() => {
	localStorage.clear();
	vi.restoreAllMocks();
});

describe('clock times', () => {
	const morning = '2026-12-26T09:00:00.000Z';
	const evening = '2026-12-26T17:05:00.000Z';

	it('writes a time in the 12 and the 24 hour clock', () => {
		expect(formatClock(morning, 'Europe/London', '12h')).toBe('9:00 AM');
		expect(formatClock(morning, 'Europe/London', '24h')).toBe('9:00');
		expect(formatClock(evening, 'Europe/London', '12h')).toBe('5:05 PM');
		expect(formatClock(evening, 'Europe/London', '24h')).toBe('17:05');
	});

	it('writes noon and midnight as 12', () => {
		expect(formatClock('2026-12-26T12:00:00Z', 'UTC', '12h')).toBe('12:00 PM');
		expect(formatClock('2026-12-26T00:00:00Z', 'UTC', '12h')).toBe('12:00 AM');
		expect(formatClock('2026-12-26T00:00:00Z', 'UTC', '24h')).toBe('0:00');
	});

	it('moves a time into the zone asked for', () => {
		expect(formatClock(morning, 'America/New_York', '12h')).toBe('4:00 AM');
		expect(formatClock(morning, 'Asia/Kolkata', '24h')).toBe('14:30');
	});

	it('names the zone where nothing beside the time does', () => {
		expect(formatTime(morning, 'Europe/London', '12h')).toBe('9:00 AM GMT');
		expect(formatTime('2026-06-26T09:00:00Z', 'Europe/London', '24h')).toBe('10:00 BST');
		expect(zoneName(morning, 'America/New_York')).toBe('EST');
	});

	it('gives nothing for a time it cannot read, and a dash for a zone it does not know', () => {
		expect(formatClock('not a time', 'UTC', '12h')).toBe('');
		expect(formatTime('', 'UTC', '12h')).toBe('');
		expect(currentTime('Mars/Olympus', '12h')).toBe('--:--');
		expect(currentTime('Europe/London', '24h', Date.parse(morning))).toBe('9:00 GMT');
	});
});

describe('calendar days', () => {
	it('writes an English day as the booking page does', () => {
		expect(formatDay('2026-12-26', 'weekday')).toBe('Saturday 26 December 2026');
		expect(formatDay('2026-12-26', 'weekday-short')).toBe('Sat 26 Dec');
		expect(formatDay('2026-12-26', 'long')).toBe('26 December 2026');
		expect(formatDay('2026-09-05', 'weekday-short')).toBe('Sat 5 Sep');
	});

	it('writes German and French days in their own order', () => {
		expect(formatDay('2026-12-26', 'weekday', 'de')).toBe('Samstag, 26. Dezember 2026');
		expect(formatDay('2026-12-26', 'weekday', 'fr')).toBe('samedi 26 décembre 2026');
	});

	it('names a day for a screen reader', () => {
		expect(dayName('2026-12-26')).toBe('Saturday, December 26, 2026');
		expect(dayName('2026-12-26', 'de')).toBe('Samstag, 26. Dezember 2026');
	});

	it('never shifts a day by the zone the test runs in', () => {
		// A calendar day is not a moment: the first and last of a month stay put.
		expect(formatDay('2026-01-01', 'long')).toBe('1 January 2026');
		expect(formatDay('2026-12-31', 'long')).toBe('31 December 2026');
	});

	it('gives nothing for text that is not a day', () => {
		expect(formatDay('26/12/2026')).toBe('');
		expect(formatDay(null)).toBe('');
		expect(dayName('tomorrow')).toBe('');
	});

	it('knows today in a zone', () => {
		const late = Date.parse('2026-12-26T23:30:00Z');
		expect(todayIn('Europe/London', late)).toBe('2026-12-26');
		expect(todayIn('Asia/Tokyo', late)).toBe('2026-12-27');
		expect(todayIn('America/Los_Angeles', late)).toBe('2026-12-26');
	});

	it('adds days across months and years', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
		expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
	});
});

describe('months', () => {
	it('titles a month in each language', () => {
		expect(monthTitle({ year: 2026, month: 12 })).toBe('December 2026');
		expect(monthTitle({ year: 2026, month: 12 }, 'de')).toBe('Dezember 2026');
		expect(monthTitle({ year: 2026, month: 12 }, 'fr')).toBe('décembre 2026');
	});

	it('moves between months and compares them', () => {
		expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
		expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
		expect(compareMonths({ year: 2026, month: 12 }, { year: 2027, month: 1 })).toBeLessThan(0);
		expect(compareMonths({ year: 2026, month: 12 }, { year: 2026, month: 12 })).toBe(0);
		expect(monthOf('2026-12-26')).toEqual({ year: 2026, month: 12 });
	});

	it('lays a month out as six weeks from a Monday', () => {
		const grid = monthGrid({ year: 2026, month: 12 });
		expect(grid).toHaveLength(42);
		// 1 December 2026 is a Tuesday, so the grid opens on Monday 30 November.
		expect(grid[0]).toBe('2026-11-30');
		expect(grid[1]).toBe('2026-12-01');
		expect(grid[41]).toBe('2027-01-10');
		expect(new Set(grid).size).toBe(42);
	});

	it('heads the columns Monday first', () => {
		expect(weekdays().map((day) => day.short)).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
		expect(weekdays()[0].long).toBe('Monday');
		expect(weekdays('de')[0]).toEqual({ short: 'Mo', long: 'Montag' });
		expect(weekdays('fr')[6].long).toBe('dimanche');
	});
});

describe('the 12 or 24 hour choice', () => {
	it('opens on 12 hours in English and 24 in German and French', () => {
		expect(defaultTimeFormat('en')).toBe('12h');
		expect(defaultTimeFormat('de')).toBe('24h');
		expect(defaultTimeFormat('fr')).toBe('24h');
	});

	it('is kept under the key the booking page uses', () => {
		expect(TIME_FORMAT_KEY).toBe('showfm:booking-time-format');
		expect(readTimeFormat()).toBeNull();
		writeTimeFormat('24h');
		expect(localStorage.getItem('showfm:booking-time-format')).toBe('24h');
		expect(readTimeFormat()).toBe('24h');
	});

	it('ignores a stored value that is neither', () => {
		localStorage.setItem(TIME_FORMAT_KEY, 'metric');
		expect(readTimeFormat()).toBeNull();
	});

	it('carries on when storage refuses', () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('refused');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('refused');
		});
		expect(readTimeFormat()).toBeNull();
		expect(() => writeTimeFormat('12h')).not.toThrow();
	});
});

describe('time zones', () => {
	it('lists only zones the runtime knows, each once', () => {
		const zones = ZONE_GROUPS.flatMap((group) => group.zones);
		expect(zones.length).toBeGreaterThan(60);
		expect(new Set(zones).size).toBe(zones.length);
		for (const zone of zones) expect(isValidZone(zone), zone).toBe(true);
	});

	it('names a zone as the booking page does, on the button and in the list', () => {
		expect(zoneLabel('Europe/London')).toBe('UK, Ireland Time');
		expect(zoneListLabel('Europe/London')).toBe('UK, Ireland, Lisbon Time');
		expect(zoneLabel('America/New_York')).toBe('Eastern Time');
		expect(zoneListLabel('America/New_York')).toBe('Eastern Time - US & Canada');
	});

	it('names a zone that is not in the list by its city', () => {
		expect(zoneLabel('America/Argentina/Ushuaia')).toBe('Ushuaia');
		expect(zoneListLabel('Indian/Mauritius')).toBe('Mauritius');
	});

	it('names zones in German and French through Intl', () => {
		expect(zoneLabel('Europe/Berlin', 'de')).toMatch(/Mitteleuropäische|Deutschland/);
		expect(zoneLabel('Europe/Paris', 'fr')).toMatch(/Europe centrale|France/i);
	});

	it('tells a zone name from anything else', () => {
		expect(isValidZone('Europe/London')).toBe(true);
		expect(isValidZone('Europe/Atlantis')).toBe(false);
		expect(isValidZone('')).toBe(false);
		expect(isValidZone(null)).toBe(false);
	});

	it("reads the visitor's zone, and falls back when the browser gives none", () => {
		expect(isValidZone(detectZone())).toBe(true);
		vi.spyOn(Intl, 'DateTimeFormat').mockImplementation((() => {
			throw new Error('no Intl');
		}) as never);
		expect(detectZone()).toBe('Europe/London');
	});
});
