/**
 * The booking form's dates, times and time zones, through `Intl` alone: no
 * date library and no zone database of its own.
 *
 * A time is assembled from numeric parts, so it reads the same in every
 * browser, in Node and on the booking page: "9:00 AM" or "9:00", and
 * "9:00 AM GMT" where the zone is not named beside it. A calendar day
 * ("2026-12-26") is not a moment, so it has no zone and never shifts.
 * English days read as the booking page writes them ("Saturday 26 December
 * 2026"); German and French days are the locale's own.
 *
 * Pure: nothing here touches the DOM at import time.
 */
import type { Language } from '../strings.js';
import type { BookingTimeFormat } from './types.js';

/** Where the 12 or 24 hour choice is kept, once the visitor makes one. */
export const TIME_FORMAT_KEY = 'showfm:booking-time-format';

export const TIME_FORMATS: readonly BookingTimeFormat[] = ['12h', '24h'];

/** The clock a form opens on: 12 hour in English, 24 hour in German and French. */
export function defaultTimeFormat(language: Language): BookingTimeFormat {
	return language === 'en' ? '12h' : '24h';
}

/** The visitor's stored choice, or null when there is none or storage refuses. */
export function readTimeFormat(): BookingTimeFormat | null {
	try {
		const stored = localStorage.getItem(TIME_FORMAT_KEY);
		return stored === '12h' || stored === '24h' ? stored : null;
	} catch {
		return null;
	}
}

/** Keeps the visitor's choice on this device. Called only when they press the toggle. */
export function writeTimeFormat(format: BookingTimeFormat): void {
	try {
		localStorage.setItem(TIME_FORMAT_KEY, format);
	} catch {
		/* Refused storage: the choice lasts for this page only. */
	}
}

/** Whether the runtime knows a time zone by that name. */
export function isValidZone(zone: unknown): zone is string {
	if (typeof zone !== 'string' || !zone) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

/** The visitor's own time zone. */
export function detectZone(): string {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London';
	} catch {
		return 'Europe/London';
	}
}

interface WallClock {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
}

// Building an Intl formatter is the slow part, so each is kept.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const key = locale + JSON.stringify(options);
	let found = formatters.get(key);
	if (!found) {
		found = new Intl.DateTimeFormat(locale, options);
		formatters.set(key, found);
	}
	return found;
}

function toDate(input: Date | string | number): Date | null {
	const date = input instanceof Date ? input : new Date(input);
	return Number.isNaN(date.getTime()) ? null : date;
}

function wallClock(date: Date, zone: string): WallClock {
	const parts = formatter('en-US', {
		timeZone: isValidZone(zone) ? zone : 'UTC',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		hourCycle: 'h23'
	}).formatToParts(date);
	const read = (type: Intl.DateTimeFormatPartTypes) =>
		Number(parts.find((part) => part.type === type)?.value ?? 0);
	return {
		year: read('year'),
		month: read('month'),
		day: read('day'),
		hour: read('hour') % 24,
		minute: read('minute')
	};
}

function clockText(clock: WallClock, format: BookingTimeFormat): string {
	const minutes = String(clock.minute).padStart(2, '0');
	return format === '12h'
		? `${clock.hour % 12 || 12}:${minutes} ${clock.hour < 12 ? 'AM' : 'PM'}`
		: `${clock.hour}:${minutes}`;
}

// The first of these locales to give a zone a lettered abbreviation names
// it: en-GB has GMT, BST, CET and CEST, en-US the North American zones. A
// zone with none keeps its offset ("GMT+9"), which still names it.
const ZONE_NAME_LOCALES = ['en-GB', 'en-US', 'en-AU', 'en-NZ', 'en-IN', 'en-ZA', 'en-SG'];
const OFFSET_NAME = /^(GMT|UTC)[+\-−]/;

/** The zone's short name at that moment: "GMT" in winter and "BST" in summer for London. */
export function zoneName(input: Date | string | number, zone: string): string {
	const date = toDate(input) ?? new Date();
	const timeZone = isValidZone(zone) ? zone : 'UTC';
	let offsetName = '';
	for (const locale of ZONE_NAME_LOCALES) {
		const name =
			formatter(locale, { timeZone, timeZoneName: 'short' })
				.formatToParts(date)
				.find((part) => part.type === 'timeZoneName')?.value ?? '';
		if (!name) continue;
		if (!OFFSET_NAME.test(name)) return name;
		offsetName ||= name;
	}
	return (offsetName || timeZone).replace('−', '-');
}

/** "5:00 PM" or "17:00", where the zone is already named beside it. */
export function formatClock(
	input: Date | string | number,
	zone: string,
	format: BookingTimeFormat
): string {
	const date = toDate(input);
	return date ? clockText(wallClock(date, zone), format) : '';
}

/** "5:00 PM GMT" or "17:00 GMT": a time that names its zone. */
export function formatTime(
	input: Date | string | number,
	zone: string,
	format: BookingTimeFormat
): string {
	const date = toDate(input);
	return date ? `${clockText(wallClock(date, zone), format)} ${zoneName(date, zone)}` : '';
}

/** Today's calendar day in a zone, as "YYYY-MM-DD". */
export function todayIn(zone: string, now: number = Date.now()): string {
	const clock = wallClock(new Date(now), zone);
	return dayKey(clock.year, clock.month, clock.day);
}

export function dayKey(year: number, month: number, day: number): string {
	return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** A calendar month: `month` is 1 to 12. */
export interface CalendarMonth {
	year: number;
	month: number;
}

export function monthOf(day: string): CalendarMonth {
	const [year, month] = day.split('-').map(Number);
	return { year, month };
}

export function addMonths({ year, month }: CalendarMonth, count: number): CalendarMonth {
	const index = year * 12 + (month - 1) + count;
	return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Negative when `a` is the earlier month, zero when they are the same. */
export function compareMonths(a: CalendarMonth, b: CalendarMonth): number {
	return a.year * 12 + a.month - (b.year * 12 + b.month);
}

/** A day `count` days after `day` (before, when negative). */
export function addDays(day: string, count: number): string {
	const [year, month, date] = day.split('-').map(Number);
	const moved = new Date(Date.UTC(year, month - 1, date + count));
	return dayKey(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
}

/**
 * The six weeks a month's calendar shows, Monday first: 42 days, with the
 * end of the month before and the start of the month after.
 */
export function monthGrid({ year, month }: CalendarMonth): string[] {
	const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
	return Array.from({ length: 42 }, (_, index) => addDays(dayKey(year, month, 1), index - lead));
}

const LOCALES: Record<Language, string> = { en: 'en-US', de: 'de-DE', fr: 'fr-FR' };

function dayDate(day: string | null | undefined): Date | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
	if (!match) return null;
	return toDate(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
}

const DAY_STYLES = {
	/** "26 December 2026" */
	long: { day: 'numeric', month: 'long', year: 'numeric' },
	/** "Saturday 26 December 2026" */
	weekday: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
	/** "Sat 26 Dec" */
	'weekday-short': { weekday: 'short', day: 'numeric', month: 'short' }
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

export type DayStyle = keyof typeof DAY_STYLES;

/** A "YYYY-MM-DD" day in words. Empty for anything that is not a day. */
export function formatDay(
	day: string | null | undefined,
	style: DayStyle = 'long',
	language: Language = 'en'
): string {
	const date = dayDate(day);
	if (!date) return '';
	const options = { ...DAY_STYLES[style], timeZone: 'UTC' };
	if (language !== 'en') return formatter(LOCALES[language], options).format(date);
	// English is put together from the parts, day before month, so it reads
	// the same whatever a build of Intl would write between them.
	const parts = formatter('en-US', options).formatToParts(date);
	return (['weekday', 'day', 'month', 'year'] as const)
		.map((type) => parts.find((part) => part.type === type)?.value)
		.filter(Boolean)
		.join(' ');
}

/** How a calendar day is named to a screen reader: "Saturday, December 26, 2026". */
export function dayName(day: string, language: Language = 'en'): string {
	const date = dayDate(day);
	if (!date) return '';
	return formatter(LOCALES[language], {
		dateStyle: 'full',
		timeZone: 'UTC'
	}).format(date);
}

/** "December 2026" */
export function monthTitle({ year, month }: CalendarMonth, language: Language = 'en'): string {
	return formatter(LOCALES[language], {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(Date.UTC(year, month - 1, 1, 12)));
}

/** The seven weekdays, Monday first: the two letters over a column and the full name. */
export function weekdays(language: Language = 'en'): { short: string; long: string }[] {
	const format = formatter(LOCALES[language], {
		weekday: 'long',
		timeZone: 'UTC'
	});
	// 1 January 2024 was a Monday.
	return Array.from({ length: 7 }, (_, index) => {
		const long = format.format(new Date(Date.UTC(2024, 0, 1 + index, 12)));
		return { short: long.slice(0, 2), long };
	});
}

// ── Time zones ──────────────────────────────────────────────────────────────

/** A group of the time zone chooser: its string key and its zones. */
export interface ZoneGroup {
	/** The group's name is the string `zones{Key}` (strings.ts). */
	key: string;
	zones: string[];
}

// One line per group: `Key:zone|name in the list|name on the button`. The
// button's name is the list's when it is left out, and the zone's city when
// it is `-`. These are the booking page's own names.
const ZONE_LINES = [
	'UsCanada:America/Los_Angeles|Pacific Time - US & Canada|Pacific Time;America/Denver|Mountain Time - US & Canada|Mountain Time;America/Chicago|Central Time - US & Canada|Central Time;America/New_York|Eastern Time - US & Canada|Eastern Time;America/Anchorage|Alaska Time;America/Phoenix|Arizona Time;America/St_Johns|Newfoundland Time;Pacific/Honolulu|Hawaii Time',
	'America:America/Buenos_Aires|Buenos Aires Time;America/Sao_Paulo|Brasilia Time;America/Santiago|Santiago Time|-;America/Bogota|Bogota, Lima Time|-;America/Caracas|Caracas Time|-;America/Mexico_City|Mexico City Time;America/Halifax|Atlantic Time;America/Montevideo|Montevideo Time|-',
	'Europe:Europe/London|UK, Ireland, Lisbon Time|UK, Ireland Time;Europe/Paris|Central European Time;Europe/Helsinki|Eastern European Time;Europe/Moscow|Moscow Time;Europe/Istanbul|Turkey Time;Europe/Minsk|Minsk Time|-;Europe/Amsterdam|Amsterdam Time;Europe/Berlin|Berlin Time;Europe/Rome|Rome Time|-;Europe/Madrid|Madrid Time|-;Europe/Stockholm|Stockholm Time|-;Europe/Warsaw|Warsaw Time|-;Europe/Athens|Athens Time|-;Europe/Zurich|Zurich Time|-',
	'Asia:Asia/Dubai|Dubai Time;Asia/Kolkata|India, Sri Lanka Time|India Time;Asia/Bangkok|Indochina Time;Asia/Singapore|Singapore, Perth Time|Singapore Time;Asia/Shanghai|China Time;Asia/Hong_Kong|Hong Kong Time;Asia/Tokyo|Japan, Korea Time|Japan Time;Asia/Seoul|Seoul Time;Asia/Jakarta|Jakarta Time|-;Asia/Manila|Manila Time|-;Asia/Karachi|Pakistan Time|-;Asia/Tehran|Tehran Time|-;Asia/Jerusalem|Israel Time|-;Asia/Beirut|Lebanon Time|-;Asia/Baghdad|Baghdad Time|-;Asia/Kabul|Kabul Time|-;Asia/Kathmandu|Kathmandu Time|-;Asia/Vladivostok|Vladivostok Time|-;Asia/Yekaterinburg|Yekaterinburg Time|-',
	'Africa:Africa/Cairo|Cairo Time|-;Africa/Lagos|West Africa Time|-;Africa/Johannesburg|South Africa Time|-;Africa/Nairobi|East Africa Time|-;Africa/Casablanca|Casablanca Time|-',
	'Australia:Australia/Sydney|Sydney, Melbourne Time|Sydney Time;Australia/Brisbane|Brisbane Time;Australia/Adelaide|Adelaide Time|-;Australia/Perth|Perth Time;Australia/Darwin|Darwin Time|-',
	'Pacific:Pacific/Auckland|Auckland Time;Pacific/Fiji|Fiji Time|-;Pacific/Guam|Guam Time|-;Pacific/Tahiti|Tahiti Time|-',
	'Atlantic:Atlantic/Azores|Azores Time|-;Atlantic/Cape_Verde|Cape Verde Time|-;Atlantic/Reykjavik|Iceland Time|-',
	'Utc:UTC|UTC Time'
];

const LIST_NAMES: Record<string, string> = {};
const BUTTON_NAMES: Record<string, string> = {};

/** The zones the chooser offers, in its groups. */
export const ZONE_GROUPS: readonly ZoneGroup[] = ZONE_LINES.map((line) => {
	const colon = line.indexOf(':');
	const zones = line
		.slice(colon + 1)
		.split(';')
		.map((entry) => {
			const [zone, name, short] = entry.split('|');
			LIST_NAMES[zone] = name;
			if (short !== '-') BUTTON_NAMES[zone] = short ?? name;
			return zone;
		});
	return { key: line.slice(0, colon), zones };
});

/** "Los Angeles" from "America/Los_Angeles". */
function zoneCity(zone: string): string {
	return zone.replace(/_/g, ' ').split('/').pop() || zone;
}

/** The zone as its own language names it ("Mitteleuropäische Zeit"), or its city. */
function localName(zone: string, language: Language): string {
	try {
		const name = formatter(LOCALES[language], { timeZone: zone, timeZoneName: 'longGeneric' })
			.formatToParts(new Date())
			.find((part) => part.type === 'timeZoneName')?.value;
		if (name && !OFFSET_NAME.test(name)) return name;
	} catch {
		/* An engine without generic zone names: the city. */
	}
	return zoneCity(zone);
}

/** A zone's name on the button that opens the chooser: "Eastern Time". */
export function zoneLabel(zone: string, language: Language = 'en'): string {
	return language === 'en' ? (BUTTON_NAMES[zone] ?? zoneCity(zone)) : localName(zone, language);
}

/** A zone's name in the chooser's list: "Eastern Time - US & Canada". */
export function zoneListLabel(zone: string, language: Language = 'en'): string {
	return language === 'en' ? (LIST_NAMES[zone] ?? zoneCity(zone)) : localName(zone, language);
}

/** The current time in a zone, naming it: "5:05 PM GMT". */
export function currentTime(zone: string, format: BookingTimeFormat, now: number = Date.now()) {
	return isValidZone(zone) ? formatTime(now, zone, format) : '--:--';
}
