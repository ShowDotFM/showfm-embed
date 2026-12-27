/**
 * The booking form's state machine, on its own: the steps and where the
 * focus is sent, what a change of month or time zone forgets, the request
 * it builds, what it does with each kind of answer, and where it may send
 * the guest afterwards.
 */
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBooking, type Booking, type BookingOptions } from '../booking/state.svelte';
import { BOOKING_DE, BOOKING_EN, BOOKING_FR, type BookingStrings } from '../booking/strings';
import { TIME_FORMAT_KEY } from '../booking/time';
import type { BookingRequestedDetail } from '../booking/types';
import {
	BOOKING_ORIGIN,
	DAY,
	NOW,
	accepted,
	bookingMock,
	linkData,
	mockFetch,
	refusal,
	type BookingMock
} from '../../../tests/fixtures/booking-host';

process.env.TZ = 'Europe/London';

let stop: (() => void) | undefined;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: NOW });
	localStorage.clear();
});

afterEach(() => {
	stop?.();
	stop = undefined;
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** Lets the pending reads answer and the effects run. */
async function settle() {
	for (let turn = 0; turn < 6; turn++) {
		await new Promise((resolve) => setTimeout(resolve, 0));
		flushSync();
	}
}

interface Started {
	booking: Booking;
	mock: BookingMock;
	requested: BookingRequestedDetail[];
	navigated: string[];
	layout: { wide: boolean };
}

async function start(
	mock: BookingMock = bookingMock(),
	options: Partial<BookingOptions> = {}
): Promise<Started> {
	const requested: BookingRequestedDetail[] = [];
	const navigated: string[] = [];
	const layout = { wide: false };
	let booking!: Booking;
	stop = $effect.root(() => {
		booking = createBooking({
			initial: () => null,
			link: () => 'test-signal/guest-interview',
			host: () => BOOKING_ORIGIN,
			language: () => 'en',
			strings: () => BOOKING_EN,
			framed: () => false,
			wide: () => layout.wide,
			fetch: mockFetch(mock),
			onRequested: (detail) => requested.push(detail),
			navigate: (url) => navigated.push(url),
			resendDelays: [0, 0],
			...options
		});
	});
	await settle();
	return { booking, mock, requested, navigated, layout };
}

/** Picks the test day and its first time, and opens the details. */
async function toDetails(started: Started) {
	const { booking } = started;
	booking.selectDate(DAY);
	await settle();
	booking.selectSlot(booking.slots[0]);
	booking.confirmSlot();
	flushSync();
}

/** Fills in what every request needs. */
function fill(booking: Booking) {
	booking.setField('name', 'Ada Lovelace');
	booking.setField('email', 'ada@example.test');
	booking.setLegal(true);
}

describe('loading the link', () => {
	it('reads the link, then the month in the visitor’s zone', async () => {
		const { booking, mock } = await start();
		expect(booking.phase).toBe('ready');
		expect(booking.zone).toBe('Europe/London');
		expect(mock.requests).toEqual([
			'GET /api/embed/v1/links/test-signal/guest-interview?contract=1',
			'GET /api/embed/v1/links/test-signal/guest-interview/availability/month?year=2026&month=12&timezone=Europe%2FLondon&contract=1'
		]);
		expect(booking.month).toEqual({ year: 2026, month: 12 });
		expect(booking.datesStatus).toBe('ready');
		expect(booking.dates).toContain(DAY);
		expect(booking.step).toBe('calendar');
	});

	it('is loading until the link answers', async () => {
		const { booking } = await start(bookingMock({ link: 'pending' }));
		expect(booking.phase).toBe('loading');
		expect(booking.data).toBeNull();
	});

	it('reads nothing for the link when the page already has its data', async () => {
		const mock = bookingMock();
		const { booking } = await start(mock, { initial: () => mock.data, link: () => null });
		expect(booking.phase).toBe('ready');
		expect(mock.requests).toHaveLength(1);
		expect(mock.requests[0]).toContain('/availability/month');
	});

	it('uses the slugs the booking host answers with, so a renamed show still works', async () => {
		const mock = bookingMock();
		mock.data = {
			...mock.data,
			show: { ...mock.data.show, slug: 'signal-renamed' },
			page_url: `${BOOKING_ORIGIN}/signal-renamed/guest-interview`
		};
		const started = await start(mock);
		expect(mock.requests[1]).toContain('/links/signal-renamed/guest-interview/availability/month');
		expect(started.booking.pageUrl).toBe(`${BOOKING_ORIGIN}/signal-renamed/guest-interview`);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(mock.sent[0].link).toEqual({
			podcast_slug: 'signal-renamed',
			booking_slug: 'guest-interview'
		});
	});

	it.each([
		['link not found', refusal(404, 'not_found'), 'not_found'],
		['not accepting', refusal(503, 'not_accepting'), 'not_accepting'],
		['upgrade required', refusal(426, 'upgrade_required'), 'upgrade'],
		['rate limited', refusal(429, 'rate_limited'), 'rate_limited'],
		['a server error', { status: 500, body: {} }, 'network'],
		['no connection', 'drop' as const, 'network']
	])('shows the %s state', async (_name, link, phase) => {
		const { booking } = await start(bookingMock({ link }));
		expect(booking.phase).toBe(phase);
		expect(booking.data).toBeNull();
		// Every state still knows the booking page's address.
		expect(booking.pageUrl).toBe(`${BOOKING_ORIGIN}/test-signal/guest-interview`);
	});

	it('is "not found" at once for a link that is not two slugs', async () => {
		const mock = bookingMock();
		const { booking } = await start(mock, { link: () => 'just-one-part' });
		expect(booking.phase).toBe('not_found');
		expect(mock.requests).toEqual([]);
		expect(booking.pageUrl).toBe(BOOKING_ORIGIN);
	});

	it('reads the link again on retry', async () => {
		const mock = bookingMock({ link: 'drop' });
		const { booking } = await start(mock);
		expect(booking.phase).toBe('network');
		mock.link = undefined;
		booking.retry();
		await settle();
		expect(booking.phase).toBe('ready');
	});

	it('shows the upgrade state when a later read says the form is out of date', async () => {
		const mock = bookingMock({ month: refusal(426, 'upgrade_required') });
		const { booking } = await start(mock);
		expect(booking.phase).toBe('upgrade');
	});
});

describe('the calendar', () => {
	it('cannot go back before this month, and stops at the last month a link books', async () => {
		const { booking } = await start(bookingMock({ data: linkData({ max_advance_days: 60 }) }));
		expect(booking.canGoBack).toBe(false);
		expect(booking.canGoForward).toBe(true);
		booking.changeMonth(-1);
		expect(booking.month).toEqual({ year: 2026, month: 12 });
		booking.changeMonth(1);
		booking.changeMonth(1);
		// 60 days after 21 December 2026 is 19 February 2027.
		expect(booking.month).toEqual({ year: 2027, month: 2 });
		expect(booking.canGoForward).toBe(false);
		booking.changeMonth(1);
		expect(booking.month).toEqual({ year: 2027, month: 2 });
	});

	it('goes on past the month a link’s last bookable day is in, as far as bookings can be made ahead', async () => {
		const { booking } = await start(
			bookingMock({
				data: linkData({
					max_advance_days: 90,
					bookable: { from: null, until: '2027-01-31', state: 'open', opening_month: null }
				})
			})
		);
		booking.changeMonth(1);
		expect(booking.month).toEqual({ year: 2027, month: 1 });
		expect(booking.canGoForward).toBe(true);
		booking.changeMonth(1);
		booking.changeMonth(1);
		// 90 days after 21 December 2026 is 21 March 2027.
		expect(booking.month).toEqual({ year: 2027, month: 3 });
		expect(booking.canGoForward).toBe(false);
	});

	it('opens on the month a link starts taking bookings', async () => {
		const mock = bookingMock({
			data: linkData({
				bookable: {
					from: '2027-02-01',
					until: null,
					state: 'upcoming',
					opening_month: { year: 2027, month: 2 }
				}
			})
		});
		const { booking } = await start(mock);
		expect(booking.month).toEqual({ year: 2027, month: 2 });
		expect(mock.requests[1]).toContain('year=2027&month=2');
		expect(booking.rangeNotice).toBe(
			'This link takes bookings from 1 February 2027 (Europe/London).'
		);
	});

	it('reads no month for a link whose bookings have ended, and says so', async () => {
		const mock = bookingMock({
			data: linkData({
				bookable: { from: null, until: '2026-12-01', state: 'ended', opening_month: null }
			})
		});
		const { booking } = await start(mock);
		expect(booking.phase).toBe('ready');
		expect(booking.ended).toBe(true);
		expect(mock.requests).toHaveLength(1);
		expect(booking.rangeNotice).toContain('1 December 2026');
	});

	it('says until when an open link takes bookings', async () => {
		const { booking } = await start(
			bookingMock({
				data: linkData({
					bookable: { from: null, until: '2027-01-15', state: 'open', opening_month: null }
				})
			})
		);
		expect(booking.rangeNotice).toContain('15 January 2027');
	});

	it('has no notice for a link with no range', async () => {
		const { booking } = await start();
		expect(booking.rangeNotice).toBeNull();
	});

	it('offers a retry when the days cannot be read', async () => {
		const mock = bookingMock({ month: 'drop' });
		const { booking } = await start(mock);
		expect(booking.phase).toBe('ready');
		expect(booking.datesStatus).toBe('error');
		mock.month = undefined;
		booking.retryDates();
		await settle();
		expect(booking.datesStatus).toBe('ready');
		expect(booking.dates.length).toBeGreaterThan(0);
	});
});

describe('the steps', () => {
	it('opens the times for a day, and sends the focus to them on a narrow form', async () => {
		const { booking, mock } = await start();
		booking.selectDate(DAY);
		expect(booking.step).toBe('times');
		expect(booking.selectedDate).toBe(DAY);
		expect(booking.hasOpenedTimes).toBe(true);
		expect(booking.focus?.target).toBe('times');
		expect(booking.slotsStatus).toBe('loading');
		await settle();
		expect(mock.requests.at(-1)).toBe(
			`GET /api/embed/v1/links/test-signal/guest-interview/availability/day?date=${DAY}&timezone=Europe%2FLondon&contract=1`
		);
		expect(booking.slotsStatus).toBe('ready');
		expect(booking.slots).toHaveLength(11);
	});

	it('leaves the focus on the day on a wide form, where the times open beside it', async () => {
		const { booking, layout } = await start();
		layout.wide = true;
		booking.selectDate(DAY);
		expect(booking.step).toBe('times');
		expect(booking.focus).toBeNull();
		// The form's status line says which day; the count of its times
		// follows in the times' own line.
		expect(booking.announcement).toBe('Selected date: Saturday, December 26, 2026');
	});

	describe('says the chosen day in its status line', () => {
		const SAID = 'Selected date: Saturday, December 26, 2026';

		it.each([
			['narrow', false],
			['wide', true]
		])('at the press, on a %s form, before the day’s times are here', async (_name, wide) => {
			const { booking, layout } = await start();
			layout.wide = wide;
			expect(booking.announcement).toBe('');
			booking.selectDate(DAY);
			expect(booking.announcement).toBe(SAID);
			expect(booking.slotsStatus).toBe('loading');
			await settle();
			// The times arriving change nothing in it: their count has its own line.
			expect(booking.slotsStatus).toBe('ready');
			expect(booking.announcement).toBe(SAID);
		});

		it('says each day that is chosen, and the same sentence for the same day', async () => {
			const { booking, layout } = await start();
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			booking.selectDate('2026-12-28');
			expect(booking.announcement).toBe('Selected date: Monday, December 28, 2026');
			await settle();
			booking.selectDate(DAY);
			expect(booking.announcement).toBe(SAID);
		});

		it('says nothing for a day that cannot be chosen', async () => {
			const { booking } = await start();
			booking.selectDate('2026-12-20');
			expect(booking.announcement).toBe('');
		});

		it('says nothing when the month turns, and takes the last day’s sentence away', async () => {
			const { booking, layout } = await start();
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			booking.changeMonth(1);
			expect(booking.selectedDate).toBeNull();
			expect(booking.announcement).toBe('');
			await settle();
			expect(booking.announcement).toBe('');
		});

		it('takes the sentence away on the way back to the calendar', async () => {
			const { booking } = await start();
			booking.selectDate(DAY);
			await settle();
			booking.back();
			expect(booking.step).toBe('calendar');
			expect(booking.announcement).toBe('');
		});

		it('takes the sentence away when the page names another link', async () => {
			const page = $state({ link: 'test-signal/guest-interview' });
			const { booking, layout } = await start(bookingMock(), { link: () => page.link });
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			expect(booking.announcement).toBe(SAID);
			page.link = 'test-signal/second-link';
			flushSync();
			expect(booking.announcement).toBe('');
			await settle();
			expect(booking.selectedDate).toBeNull();
			expect(booking.announcement).toBe('');
		});

		it('takes the sentence away when the language changes: it is not left in the old one, nor said again in the new', async () => {
			const page = $state({ language: 'en' as 'en' | 'de' });
			const { booking, layout } = await start(bookingMock(), {
				language: () => page.language,
				strings: () => (page.language === 'de' ? BOOKING_DE : BOOKING_EN)
			});
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			expect(booking.announcement).toBe(SAID);
			const times = booking.slots;
			page.language = 'de';
			flushSync();
			expect(booking.announcement).toBe('');
			await settle();
			expect(booking.announcement).toBe('');
			// The day and its times are kept.
			expect(booking.selectedDate).toBe(DAY);
			expect(booking.slots).toBe(times);
			// The next choice is said in the new language.
			booking.selectDate('2026-12-28');
			expect(booking.announcement).toBe('Ausgewähltes Datum: Montag, 28. Dezember 2026');
		});

		it('keeps the sentence when the form is drawn again in the same language', async () => {
			const page = $state({ strings: { ...BOOKING_EN } });
			const { booking } = await start(bookingMock(), { strings: () => page.strings });
			booking.selectDate(DAY);
			await settle();
			// A page that hands the form its strings again, as a new object.
			page.strings = { ...BOOKING_EN };
			flushSync();
			expect(booking.announcement).toBe(SAID);
		});

		it('keeps the sentence when what the language is read from changes and the language does not', async () => {
			const page = $state({ lang: 'en-GB' });
			const { booking } = await start(bookingMock(), {
				language: () => (page.lang.startsWith('de') ? 'de' : 'en')
			});
			booking.selectDate(DAY);
			await settle();
			expect(booking.announcement).toBe(SAID);
			page.lang = 'en-US';
			flushSync();
			expect(booking.announcement).toBe(SAID);
			page.lang = 'de-AT';
			flushSync();
			expect(booking.announcement).toBe('');
		});

		it('keeps the sentence as it was said when the time zone changes', async () => {
			const { booking, layout } = await start();
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			booking.changeZone('America/New_York');
			expect(booking.selectedDate).toBe(DAY);
			expect(booking.announcement).toBe(SAID);
		});

		it.each([
			['de', BOOKING_DE, 'Ausgewähltes Datum: Samstag, 26. Dezember 2026'],
			['fr', BOOKING_FR, 'Date sélectionnée : samedi 26 décembre 2026']
		] as const)('in %s', async (language, strings, said) => {
			const { booking } = await start(bookingMock(), {
				language: () => language,
				strings: () => strings
			});
			booking.selectDate(DAY);
			expect(booking.announcement).toBe(said);
		});

		it('in a site’s own words', async () => {
			const { booking } = await start(bookingMock(), {
				strings: () => ({ ...BOOKING_EN, dateSelected: 'You chose {date}.' })
			});
			booking.selectDate(DAY);
			expect(booking.announcement).toBe('You chose Saturday, December 26, 2026.');
		});

		it('gives way to the sending of the request, and is not said again after it', async () => {
			const started = await start();
			await toDetails(started);
			expect(started.booking.announcement).toBe(SAID);
			fill(started.booking);
			const sending = started.booking.submit();
			expect(started.booking.announcement).toBe(BOOKING_EN.submitting);
			await sending;
			expect(started.booking.announcement).toBe('');
		});
	});

	describe('the chosen day, pressed a second time', () => {
		const dayReads = (mock: BookingMock) =>
			mock.requests.filter((request) => request.includes('/availability/day?'));

		it('keeps its times as they are: no second read, no loading, nothing said again', async () => {
			const { booking, layout, mock } = await start();
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			const times = booking.slots;
			expect(times).toHaveLength(11);
			const said = booking.announcement;
			booking.selectDate(DAY);
			expect(booking.slotsStatus).toBe('ready');
			expect(booking.slots).toBe(times);
			await settle();
			expect(booking.slotsStatus).toBe('ready');
			expect(booking.slots).toBe(times);
			expect(booking.step).toBe('times');
			expect(booking.selectedDate).toBe(DAY);
			expect(booking.announcement).toBe(said);
			expect(booking.focus).toBeNull();
			expect(dayReads(mock)).toHaveLength(1);
		});

		it('keeps the time that was chosen on it', async () => {
			const { booking, layout } = await start();
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			booking.selectSlot(booking.slots[2]);
			const chosen = booking.selectedSlot;
			expect(chosen).not.toBeNull();
			booking.selectDate(DAY);
			await settle();
			expect(booking.selectedSlot).toBe(chosen);
		});

		it('while its times are still on their way: they arrive, from the one read', async () => {
			const { booking, layout, mock } = await start();
			layout.wide = true;
			booking.selectDate(DAY);
			booking.selectDate(DAY);
			expect(booking.slotsStatus).toBe('loading');
			await settle();
			expect(booking.slotsStatus).toBe('ready');
			expect(booking.slots).toHaveLength(11);
			expect(dayReads(mock)).toHaveLength(1);
		});

		it('after its times could not be read: the message and its retry stay', async () => {
			const { booking, layout, mock } = await start(bookingMock({ day: 'drop' }));
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			expect(booking.slotsStatus).toBe('error');
			booking.selectDate(DAY);
			await settle();
			expect(booking.slotsStatus).toBe('error');
			expect(dayReads(mock)).toHaveLength(1);
			mock.day = undefined;
			booking.retryTimes();
			await settle();
			expect(booking.slotsStatus).toBe('ready');
			expect(booking.slots).toHaveLength(11);
		});

		it('another day and then the first again reads the first day’s times again', async () => {
			const { booking, layout, mock } = await start();
			layout.wide = true;
			booking.selectDate(DAY);
			await settle();
			booking.selectDate('2026-12-28');
			await settle();
			booking.selectDate(DAY);
			expect(booking.slotsStatus).toBe('loading');
			await settle();
			expect(booking.slotsStatus).toBe('ready');
			expect(dayReads(mock)).toHaveLength(3);
		});

		it('on a narrow form, after the way back: the day is chosen anew, its times read and its sentence said', async () => {
			const { booking, mock } = await start();
			booking.selectDate(DAY);
			await settle();
			booking.back();
			expect(booking.selectedDate).toBeNull();
			booking.selectDate(DAY);
			expect(booking.step).toBe('times');
			expect(booking.focus?.target).toBe('times');
			expect(booking.announcement).toBe('Selected date: Saturday, December 26, 2026');
			await settle();
			expect(booking.slotsStatus).toBe('ready');
			expect(booking.slots).toHaveLength(11);
			expect(dayReads(mock)).toHaveLength(2);
		});
	});

	it('ignores a day with no times', async () => {
		const { booking } = await start();
		booking.selectDate('2026-12-20');
		expect(booking.step).toBe('calendar');
		expect(booking.selectedDate).toBeNull();
	});

	it('leaves out the times the booking host marks as taken', async () => {
		const mock = bookingMock();
		mock.day = {
			status: 200,
			body: {
				data: {
					date: DAY,
					slots: [
						{ start: `${DAY}T09:00:00.000Z`, end: `${DAY}T09:30:00.000Z`, available: true },
						{ start: `${DAY}T09:30:00.000Z`, end: `${DAY}T10:00:00.000Z`, available: false }
					]
				}
			}
		};
		const { booking } = await start(mock);
		booking.selectDate(DAY);
		await settle();
		expect(booking.slots.map((slot) => slot.start)).toEqual([`${DAY}T09:00:00.000Z`]);
	});

	it('opens the details only once a time is chosen, and sends the focus to their heading', async () => {
		const { booking } = await start();
		booking.selectDate(DAY);
		await settle();
		booking.confirmSlot();
		expect(booking.step).toBe('times');
		booking.selectSlot(booking.slots[2]);
		booking.confirmSlot();
		expect(booking.step).toBe('form');
		expect(booking.focus?.target).toBe('details');
	});

	it('goes back from the details to the times, keeping the time, in every layout', async () => {
		const started = await start();
		await toDetails(started);
		const { booking, layout } = started;
		const slot = booking.selectedSlot;
		booking.back();
		expect(booking.step).toBe('times');
		expect(booking.selectedSlot).toBe(slot);
		expect(booking.focus?.target).toBe('times');

		// One step for every width: a wide form goes back to the same place.
		booking.confirmSlot();
		layout.wide = true;
		booking.back();
		expect(booking.step).toBe('times');
		expect(booking.selectedDate).toBe(DAY);
	});

	it('goes back from the times to the calendar, forgets the day and sends the focus to it', async () => {
		const { booking } = await start();
		booking.selectDate(DAY);
		await settle();
		booking.selectSlot(booking.slots[0]);
		booking.back();
		expect(booking.step).toBe('calendar');
		expect(booking.selectedDate).toBeNull();
		expect(booking.selectedSlot).toBeNull();
		expect(booking.focus?.target).toBe('day');
		// The times have been open once, so a wide form keeps their column.
		expect(booking.hasOpenedTimes).toBe(true);
		booking.back();
		expect(booking.step).toBe('calendar');
	});

	it('forgets the day and the time when the month changes', async () => {
		const { booking } = await start();
		booking.selectDate(DAY);
		await settle();
		booking.selectSlot(booking.slots[0]);
		booking.changeMonth(1);
		expect(booking.step).toBe('calendar');
		expect(booking.selectedDate).toBeNull();
		expect(booking.selectedSlot).toBeNull();
		await settle();
		expect(booking.slots).toEqual([]);
	});

	it('offers a retry when the times cannot be read', async () => {
		const mock = bookingMock({ day: 'drop' });
		const { booking } = await start(mock);
		booking.selectDate(DAY);
		await settle();
		expect(booking.slotsStatus).toBe('error');
		booking.confirmSlot();
		expect(booking.step).toBe('times');
		mock.day = undefined;
		booking.retryTimes();
		await settle();
		expect(booking.slotsStatus).toBe('ready');
		expect(booking.slots).toHaveLength(11);
	});
});

describe('the time zone', () => {
	it('keeps the day and what was typed, clears the time, and reads both again', async () => {
		const started = await start();
		await toDetails(started);
		const { booking, mock } = started;
		booking.setField('name', 'Ada Lovelace');
		booking.setField('notes', 'About engines');
		const before = mock.requests.length;

		booking.changeZone('America/New_York');
		expect(booking.zone).toBe('America/New_York');
		expect(booking.selectedDate).toBe(DAY);
		expect(booking.selectedSlot).toBeNull();
		expect(booking.step).toBe('times');
		expect(booking.fields.name).toBe('Ada Lovelace');
		expect(booking.fields.notes).toBe('About engines');
		await settle();
		const asked = mock.requests.slice(before);
		expect(asked).toHaveLength(2);
		expect(asked.every((request) => request.includes('timezone=America%2FNew_York'))).toBe(true);
		expect(asked.some((request) => request.includes('/availability/month'))).toBe(true);
		expect(asked.some((request) => request.includes(`/availability/day?date=${DAY}`))).toBe(true);
	});

	it('stays on the calendar when no day is chosen', async () => {
		const { booking } = await start();
		booking.changeZone('Asia/Tokyo');
		expect(booking.step).toBe('calendar');
		expect(booking.zone).toBe('Asia/Tokyo');
	});

	it('ignores the zone it already has and a name that is not a zone', async () => {
		const { booking, mock } = await start();
		const before = mock.requests.length;
		booking.changeZone('Europe/London');
		booking.changeZone('Mars/Olympus');
		await settle();
		expect(booking.zone).toBe('Europe/London');
		expect(mock.requests).toHaveLength(before);
	});

	it('sends the zone with the request', async () => {
		const started = await start();
		started.booking.changeZone('America/New_York');
		await settle();
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.mock.sent[0].timezone).toBe('America/New_York');
	});
});

describe('the 12 or 24 hour clock', () => {
	it('opens on the language’s clock and stores nothing', async () => {
		const english = await start();
		expect(english.booking.timeFormat).toBe('12h');
		stop?.();
		const german = await start(bookingMock(), { language: () => 'de' });
		expect(german.booking.timeFormat).toBe('24h');
		expect(localStorage.length).toBe(0);
	});

	it('stores the choice when the visitor presses the toggle, and only then', async () => {
		const started = await start();
		const { booking } = started;
		await toDetails(started);
		fill(booking);
		expect(localStorage.length).toBe(0);
		booking.setTimeFormat('24h');
		expect(booking.timeFormat).toBe('24h');
		expect(localStorage.getItem(TIME_FORMAT_KEY)).toBe('24h');
		expect(localStorage.length).toBe(1);
		await booking.submit();
		expect(started.mock.sent[0].time_format).toBe('24h');
		// The whole visit stored that one value.
		expect(Object.keys(localStorage)).toEqual([TIME_FORMAT_KEY]);
		expect(sessionStorage.length).toBe(0);
		expect(document.cookie).toBe('');
	});

	it('opens on a returning visitor’s stored choice', async () => {
		localStorage.setItem(TIME_FORMAT_KEY, '24h');
		const { booking } = await start();
		expect(booking.timeFormat).toBe('24h');
	});
});

describe('the request', () => {
	it('carries exactly what the contract lists', async () => {
		const mock = bookingMock({
			data: linkData({
				collect_phone: true,
				allow_additional_guests: true,
				max_additional_guests: 3,
				custom_fields: [
					{ key: 'company', label: 'Company', type: 'text', required: false, placeholder: null },
					{ key: 'news', label: 'Newsletter', type: 'checkbox', required: false, placeholder: null }
				],
				research: {
					enabled: true,
					fields: [
						{ kind: 'website', label: 'Your website', required: false },
						{ kind: 'topic', label: 'Topic', required: false },
						{ kind: 'bio', label: 'Bio', required: false }
					]
				}
			})
		});
		const started = await start(mock);
		await toDetails(started);
		const { booking } = started;
		booking.setField('name', '  Ada Lovelace  ');
		booking.setField('email', ' ada@example.test ');
		booking.setField('phone', ' +44 20 7946 0000 ');
		booking.setField('notes', 'Mornings suit me.');
		booking.setAnswer('company', 'Analytical Engines');
		booking.setAnswer('news', true);
		booking.setLinks(['https://example.test/ada', '  ', 'ftp://example.test/file', 'notes']);
		booking.setResearch('topic', '  The first program  ');
		booking.setResearch('bio', '   ');
		booking.setGuests([
			{ name: ' Charles Babbage ', email: ' charles@example.test ' },
			{ name: '', email: '' }
		]);
		booking.setGuestsInformed(true);
		booking.setLegal(true);
		await booking.submit();

		expect(mock.sent).toHaveLength(1);
		const { idempotency_key: key, ...body } = mock.sent[0];
		expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(body).toEqual({
			contract: 1,
			link: { podcast_slug: 'test-signal', booking_slug: 'guest-interview' },
			start_time: `${DAY}T09:00:00.000Z`,
			timezone: 'Europe/London',
			time_format: '12h',
			guest: {
				name: 'Ada Lovelace',
				email: 'ada@example.test',
				phone: '+44 20 7946 0000',
				notes: 'Mornings suit me.'
			},
			answers: { company: 'Analytical Engines', news: true },
			research: { website: ['https://example.test/ada'], topic: 'The first program' },
			additional_guests: [{ name: 'Charles Babbage', email: 'charles@example.test' }],
			additional_guests_informed: true,
			legal_acceptance: {
				terms_accepted: true,
				privacy_acknowledged: true,
				terms_version: '2026-01-01',
				privacy_version: '2026-01-01'
			},
			embed_origin: location.origin
		});
	});

	it('leaves out what the guest left empty', async () => {
		const started = await start();
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		const body = started.mock.sent[0];
		expect(Object.keys(body).sort()).toEqual(
			[
				'additional_guests_informed',
				'contract',
				'embed_origin',
				'guest',
				'idempotency_key',
				'legal_acceptance',
				'link',
				'start_time',
				'time_format',
				'timezone'
			].sort()
		);
		expect(body.guest).toEqual({ name: 'Ada Lovelace', email: 'ada@example.test' });
		expect(body.additional_guests_informed).toBe(false);
	});

	it('takes the legal versions from the link read', async () => {
		const mock = bookingMock();
		mock.data = {
			...mock.data,
			legal: { ...mock.data.legal, terms_version: '2027-03-01', privacy_version: '2027-04-01' }
		};
		const started = await start(mock);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(mock.sent[0].legal_acceptance).toEqual({
			terms_accepted: true,
			privacy_acknowledged: true,
			terms_version: '2027-03-01',
			privacy_version: '2027-04-01'
		});
	});

	it('sends no extra guests for a link that does not allow them', async () => {
		const started = await start();
		await toDetails(started);
		fill(started.booking);
		started.booking.setGuests([{ name: 'Charles', email: 'charles@example.test' }]);
		await started.booking.submit();
		expect('additional_guests' in started.mock.sent[0]).toBe(false);
	});

	it('sends no research answers for a link with research switched off', async () => {
		const started = await start();
		await toDetails(started);
		fill(started.booking);
		started.booking.setResearch('topic', 'Engines');
		await started.booking.submit();
		expect('research' in started.mock.sent[0]).toBe(false);
	});

	it('sends at most three links', async () => {
		const mock = bookingMock({
			data: linkData({
				research: { enabled: true, fields: [{ kind: 'website', label: 'Links', required: false }] }
			})
		});
		const started = await start(mock);
		await toDetails(started);
		fill(started.booking);
		started.booking.setLinks(['1', '2', '3', '4', '5'].map((n) => `https://example.test/${n}`));
		expect(started.booking.fields.links).toHaveLength(3);
		await started.booking.submit();
		expect(mock.sent[0].research?.website).toHaveLength(3);
	});

	it('does not send without a name and an email', async () => {
		const started = await start();
		await toDetails(started);
		started.booking.setLegal(true);
		started.booking.setField('name', '   ');
		started.booking.setField('email', 'ada@example.test');
		await started.booking.submit();
		expect(started.booking.error).toBe('Please fill in all required fields');
		expect(started.mock.sent).toEqual([]);
		expect(started.booking.step).toBe('form');
	});

	it('does not send without the legal acceptance', async () => {
		const started = await start();
		await toDetails(started);
		started.booking.setField('name', 'Ada Lovelace');
		started.booking.setField('email', 'ada@example.test');
		await started.booking.submit();
		expect(started.booking.error).toBe(
			'Please agree to the Terms of Service and acknowledge the Privacy Policy.'
		);
		expect(started.mock.sent).toEqual([]);
	});
});

describe('extra guests', () => {
	const allowing = () =>
		bookingMock({ data: linkData({ allow_additional_guests: true, max_additional_guests: 2 }) });

	it('asks for the consent again after any change to the guests', async () => {
		const started = await start(allowing());
		await toDetails(started);
		const { booking } = started;
		booking.setGuests([{ name: 'Charles', email: 'charles@example.test' }]);
		booking.setGuestsInformed(true);
		expect(booking.fields.guestsInformed).toBe(true);

		booking.setGuests([{ name: 'Charles Babbage', email: 'charles@example.test' }]);
		expect(booking.fields.guestsInformed).toBe(false);

		booking.setGuestsInformed(true);
		booking.setGuests([...booking.fields.guests, { name: '', email: '' }]);
		expect(booking.fields.guestsInformed).toBe(false);

		booking.setGuestsInformed(true);
		booking.setGuests([]);
		expect(booking.fields.guestsInformed).toBe(false);
	});

	it('takes no more guests than the link allows', async () => {
		const started = await start(allowing());
		await toDetails(started);
		started.booking.setGuests([
			{ name: 'A', email: 'a@example.test' },
			{ name: 'B', email: 'b@example.test' },
			{ name: 'C', email: 'c@example.test' }
		]);
		expect(started.booking.fields.guests).toHaveLength(2);
	});

	it('says the guests were told only when there are guests and the box is ticked', async () => {
		const started = await start(allowing());
		await toDetails(started);
		fill(started.booking);
		started.booking.setGuestsInformed(true);
		await started.booking.submit();
		expect(started.mock.sent[0].additional_guests_informed).toBe(false);
	});
});

describe('an accepted request', () => {
	it('shows the success screen and tells the page, with no personal data', async () => {
		const started = await start();
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		const { booking, requested, navigated } = started;
		expect(booking.view).toBe('success');
		expect(booking.sending).toBe('idle');
		expect(booking.focus?.target).toBe('done');
		expect(requested).toEqual([{ receipt: 'rcpt_test_reference', redirecting: false }]);
		expect(Object.keys(requested[0]).sort()).toEqual(['receipt', 'redirecting']);
		expect(navigated).toEqual([]);
		expect(booking.invitationFailed).toBe(false);
	});

	it('says so when an invitation to an extra guest could not be sent', async () => {
		const started = await start(bookingMock({ submit: [accepted(null, 1)] }));
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.booking.invitationFailed).toBe(true);
		expect(started.booking.view).toBe('success');
	});

	it('shows a notice before another site’s page, and goes nowhere by itself', async () => {
		const started = await start(
			bookingMock({ submit: [accepted('https://thanks.example.test/after?showfm_receipt=r1')] })
		);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		const { booking, requested, navigated } = started;
		expect(booking.view).toBe('redirect');
		expect(booking.redirect).toEqual({
			url: 'https://thanks.example.test/after?showfm_receipt=r1',
			host: 'thanks.example.test',
			framed: false
		});
		expect(requested).toEqual([{ receipt: 'rcpt_test_reference', redirecting: true }]);
		expect(navigated).toEqual([]);
		booking.stay();
		expect(booking.view).toBe('success');
		expect(navigated).toEqual([]);
	});

	it.each([
		['the page’s own host', `https://${location.hostname}/thanks`],
		['the page’s host with www.', `https://www.${location.hostname}/thanks`]
	])('goes straight to a page on %s', async (_name, url) => {
		const started = await start(bookingMock({ submit: [accepted(url)] }));
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.navigated).toEqual([url]);
		expect(started.requested[0].redirecting).toBe(true);
	});

	it('never leaves by itself inside a frame, even for the page’s own host', async () => {
		const url = `https://${location.hostname}/thanks`;
		const started = await start(bookingMock({ submit: [accepted(url)] }), { framed: () => true });
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.navigated).toEqual([]);
		expect(started.booking.view).toBe('redirect');
		expect(started.booking.redirect?.framed).toBe(true);
	});

	it('notices a frame without being told', async () => {
		const top = Object.getOwnPropertyDescriptor(window, 'top')!;
		Object.defineProperty(window, 'top', { configurable: true, value: {} });
		try {
			const url = `https://${location.hostname}/thanks`;
			const started = await start(bookingMock({ submit: [accepted(url)] }));
			await toDetails(started);
			fill(started.booking);
			await started.booking.submit();
			expect(started.navigated).toEqual([]);
			expect(started.booking.redirect?.framed).toBe(true);
		} finally {
			Object.defineProperty(window, 'top', top);
		}
	});

	it.each([
		['http', 'http://thanks.example.test/after'],
		['javascript', 'javascript:alert(1)'],
		['data', 'data:text/html,hello'],
		['an address with a password', 'https://user:secret@thanks.example.test/'],
		['text that is not an address', 'thanks.example.test/after']
	])('goes nowhere for an address that is %s', async (_name, url) => {
		const started = await start(bookingMock({ submit: [accepted(url)] }));
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.navigated).toEqual([]);
		expect(started.booking.view).toBe('success');
		expect(started.booking.redirect).toBeNull();
		expect(started.requested).toEqual([{ receipt: 'rcpt_test_reference', redirecting: false }]);
	});

	it('names the host of the next page in ASCII', async () => {
		const started = await start(bookingMock({ submit: [accepted('https://exämple.test/after')] }));
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.booking.redirect?.host).toBe('xn--exmple-cua.test');
	});
});

describe('a refused request', () => {
	it('shows the booking host’s sentence and keeps the guest on the details', async () => {
		const started = await start(
			bookingMock({
				submit: [refusal(409, 'session_full', 'That time has just been taken.'), accepted()]
			})
		);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		const { booking, mock, requested } = started;
		expect(booking.error).toBe('That time has just been taken.');
		expect(booking.step).toBe('form');
		expect(booking.view).toBe('flow');
		expect(booking.sending).toBe('idle');
		expect(booking.locked).toBe(false);
		expect(booking.fields.name).toBe('Ada Lovelace');
		expect(requested).toEqual([]);

		// Pressing again is a new attempt with a new key.
		await booking.submit();
		expect(mock.sent).toHaveLength(2);
		expect(mock.sent[1].idempotency_key).not.toBe(mock.sent[0].idempotency_key);
		expect(booking.view).toBe('success');
		expect(booking.error).toBe('');
	});

	it('shows the form’s own sentence for a bare code, and the general one for a code it does not know', async () => {
		const started = await start(
			bookingMock({ submit: [refusal(422, 'month_full', 'month_full'), refusal(400, 'brand_new')] })
		);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.booking.error).toBe(BOOKING_EN.error_month_full);
		await started.booking.submit();
		expect(started.booking.error).toBe(BOOKING_EN.errorGeneric);
	});

	it('shows the upgrade state when the booking host says the form is out of date', async () => {
		const started = await start(bookingMock({ submit: [refusal(426, 'upgrade_required')] }));
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.booking.phase).toBe('upgrade');
		expect(started.booking.pageUrl).toBe(`${BOOKING_ORIGIN}/test-signal/guest-interview`);
	});

	it('marks the fields a refusal names, and sends the focus to the first', async () => {
		const started = await start(
			bookingMock({
				submit: [
					refusal(400, 'validation_failed', 'Some answers need another look.', {
						fields: [
							{ key: 'guest.email', code: 'invalid' },
							{ key: 'guest.notes', code: 'too_long' },
							{ key: 'guest.name', code: 'unheard_of' }
						]
					}),
					accepted()
				]
			})
		);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		const { booking } = started;
		expect(booking.error).toBe('Some answers need another look.');
		expect(booking.fieldErrors).toEqual({ 'guest.email': 'invalid', 'guest.notes': 'too_long' });
		expect(booking.focus?.target).toBe('invalid');
		// The marks go when the guest sends again.
		await booking.submit();
		expect(booking.fieldErrors).toEqual({});
	});

	it('marks no field when a refusal names none', async () => {
		const started = await start(
			bookingMock({ submit: [refusal(400, 'validation_failed', 'Please check your answers.')] })
		);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.booking.error).toBe('Please check your answers.');
		expect(started.booking.fieldErrors).toEqual({});
		expect(started.booking.focus?.target).not.toBe('invalid');
	});
});

describe('a request with no answer', () => {
	it('is sent again with the same key, and the form stays locked until it is settled', async () => {
		const started = await start(bookingMock({ submit: ['drop', 'drop', 'drop', accepted()] }));
		await toDetails(started);
		fill(started.booking);
		const { booking, mock } = started;

		const states: string[] = [];
		const watch = $effect.root(() => {
			$effect(() => {
				states.push(booking.sending);
			});
		});
		await booking.submit();
		flushSync();
		watch();

		// One send and one after each wait, all with one key.
		expect(mock.sent).toHaveLength(3);
		expect(new Set(mock.sent.map((body) => body.idempotency_key)).size).toBe(1);
		expect(states).toContain('sending');
		expect(states).toContain('resolving');
		expect(booking.sending).toBe('unresolved');
		expect(booking.locked).toBe(true);
		expect(booking.view).toBe('flow');
		// The form's own line says it: nothing is said a second time.
		expect(booking.announcement).toBe('');
		expect(booking.focus?.target).toBe('submit');

		// Nothing can be changed while the request is unsettled.
		booking.setField('name', 'Someone Else');
		booking.setLegal(false);
		booking.setGuests([{ name: 'x', email: 'x@example.test' }]);
		booking.back();
		booking.changeZone('Asia/Tokyo');
		booking.setTimeFormat('24h');
		expect(booking.fields.name).toBe('Ada Lovelace');
		expect(booking.fields.legal).toBe(true);
		expect(booking.step).toBe('form');
		expect(booking.zone).toBe('Europe/London');
		expect(localStorage.length).toBe(0);

		// "Check again" sends the same request with the same key.
		await booking.submit();
		expect(mock.sent).toHaveLength(4);
		expect(mock.sent[3].idempotency_key).toBe(mock.sent[0].idempotency_key);
		expect(mock.sent[3]).toEqual(mock.sent[0]);
		expect(booking.view).toBe('success');
		expect(booking.locked).toBe(false);
	});

	it('unlocks with the answer when a later send is refused', async () => {
		const started = await start(
			bookingMock({ submit: ['drop', refusal(409, 'session_full', 'That time has gone.')] })
		);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.mock.sent).toHaveLength(2);
		expect(started.booking.sending).toBe('idle');
		expect(started.booking.error).toBe('That time has gone.');
		expect(started.booking.locked).toBe(false);
	});

	it('treats a server error with no code the same way', async () => {
		const started = await start(
			bookingMock({ submit: [{ status: 502, body: '<html>' }, accepted()] })
		);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.mock.sent).toHaveLength(2);
		expect(started.mock.sent[1].idempotency_key).toBe(started.mock.sent[0].idempotency_key);
		expect(started.booking.view).toBe('success');
	});

	it('treats a 500 `internal_error` the same way: the same key until it is settled', async () => {
		const started = await start(
			bookingMock({
				submit: [
					refusal(500, 'internal_error', 'Something went wrong. Please try again.'),
					accepted()
				]
			})
		);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.mock.sent).toHaveLength(2);
		expect(started.mock.sent[1].idempotency_key).toBe(started.mock.sent[0].idempotency_key);
		expect(started.booking.view).toBe('success');
		expect(started.requested).toHaveLength(1);
	});

	it('stays locked on "Check again" while the booking host keeps failing', async () => {
		const started = await start(bookingMock({ submit: [refusal(500, 'internal_error')] }));
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.booking.sending).toBe('unresolved');
		expect(started.booking.locked).toBe(true);
		expect(new Set(started.mock.sent.map((body) => body.idempotency_key)).size).toBe(1);
	});

	it('shows the network state, with a retry, when the link read fails that way', async () => {
		const { booking } = await start(bookingMock({ link: refusal(500, 'internal_error') }));
		expect(booking.phase).toBe('network');
	});

	it('ignores a second press while a request is on its way', async () => {
		const started = await start(bookingMock({ submit: ['pending'] }));
		await toDetails(started);
		fill(started.booking);
		void started.booking.submit();
		await settle();
		expect(started.booking.sending).toBe('sending');
		void started.booking.submit();
		await settle();
		expect(started.mock.sent).toHaveLength(1);
	});
});

describe('the check before a request is sent', () => {
	const PROMPT_FREE = '';
	const TAKEN_SENTENCE = 'Sorry, that time has just been taken. Please choose another slot.';
	/** A link that asks for the check, or requires it. */
	const asking = (required: boolean, submit: BookingMock['submit'] = [accepted()]) => {
		const mock = bookingMock({ submit });
		mock.data = { ...mock.data, check: { ...mock.data.check, request: true, required } };
		return mock;
	};
	const frames: HTMLIFrameElement[] = [];
	afterEach(() => {
		for (const frame of frames.splice(0)) frame.remove();
	});

	/** Stands in for the form's markup: a frame for the check page, given to the state. */
	function draw(booking: Booking) {
		const frame = document.body.appendChild(document.createElement('iframe'));
		frames.push(frame);
		const gone = booking.checkFrame(frame);
		return { frame, gone };
	}
	/** A message as the page hears it from the check page in `frame`. */
	function says(
		frame: HTMLIFrameElement,
		type: string,
		more: object = {},
		origin = BOOKING_ORIGIN
	) {
		window.dispatchEvent(
			new MessageEvent('message', {
				data: { source: 'showfm-check', contract: 1, type, ...more },
				origin,
				source: frame.contentWindow
			})
		);
	}
	/** A wait for the check page short enough for a test to sit out. */
	const SOON = { checkWait: 40 };
	/**
	 * A form at the details, filled in, whose submit has been pressed. The
	 * check page has a minute to start, so no test is a race with it: one
	 * that means the time to run out gives `SOON`.
	 */
	async function pressed(mock: BookingMock, options: Partial<BookingOptions> = {}) {
		const started = await start(mock, { checkWait: 60_000, ...options });
		await toDetails(started);
		fill(started.booking);
		const done = started.booking.submit();
		await settle();
		return { ...started, done };
	}
	const wait = (milliseconds: number) =>
		new Promise((resolve) => setTimeout(resolve, milliseconds));

	it('runs no check for a link that does not ask for one', async () => {
		const { booking, mock, done } = await pressed(bookingMock());
		expect(booking.check).toBeNull();
		await done;
		expect(mock.sent).toHaveLength(1);
		expect('check_token' in mock.sent[0]).toBe(false);
		expect(booking.view).toBe('success');
	});

	it('opens the check page for the link, the page the form is on and the contract, out of sight', async () => {
		const { booking, mock, done } = await pressed(asking(true));
		expect(booking.check).toEqual({
			src: `${BOOKING_ORIGIN}/embed/check?link=test-signal%2Fguest-interview&origin=${encodeURIComponent(location.origin)}&contract=1`,
			shown: false
		});
		expect(booking.sending).toBe('sending');
		expect(booking.locked).toBe(true);
		expect(booking.announcement).toBe(BOOKING_EN.submitting);
		expect(mock.sent).toEqual([]);
		const { frame } = draw(booking);
		says(frame, 'ready');
		says(frame, 'token', { token: 'tok-1' });
		await done;
	});

	it.each([
		['asks for', false],
		['requires', true]
	])('sends the token with the request when the link %s the check', async (_name, required) => {
		const { booking, mock, done } = await pressed(asking(required));
		const { frame } = draw(booking);
		says(frame, 'ready');
		await settle();
		expect(mock.sent).toEqual([]);
		says(frame, 'token', { token: 'tok-1' });
		await done;
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].check_token).toBe('tok-1');
		expect(booking.check).toBeNull();
		expect(booking.view).toBe('success');
		expect(booking.error).toBe(PROMPT_FREE);
	});

	it('shows the frame when the check needs the visitor, and sends once they have passed it', async () => {
		const { booking, mock, done } = await pressed(asking(true));
		const { frame } = draw(booking);
		says(frame, 'ready');
		expect(booking.check?.shown).toBe(false);
		expect(booking.focus?.target).toBe('details');
		says(frame, 'interactive');
		expect(booking.check?.shown).toBe(true);
		expect(booking.focus?.target).toBe('check');
		// The visitor can take as long as they need.
		await wait(120);
		expect(booking.sending).toBe('sending');
		expect(mock.sent).toEqual([]);
		says(frame, 'token', { token: 'solved' });
		await done;
		expect(mock.sent[0].check_token).toBe('solved');
		expect(booking.check).toBeNull();
		expect(booking.view).toBe('success');
		expect(booking.focus?.target).toBe('done');
	});

	describe('where the focus goes around a check that needs the visitor', () => {
		it('sends it to the check once, when the frame is first shown', async () => {
			const { booking, done } = await pressed(asking(true));
			const { frame } = draw(booking);
			says(frame, 'interactive');
			const sent = booking.focus;
			expect(sent?.target).toBe('check');
			// The check asks again: the visitor is in it already.
			says(frame, 'expired');
			says(frame, 'interactive');
			expect(booking.focus).toBe(sent);
			says(frame, 'token', { token: 'solved' });
			await done;
		});

		it('leaves it where it was while the check stays out of sight', async () => {
			const { booking, done } = await pressed(asking(true));
			const before = booking.focus;
			const { frame } = draw(booking);
			says(frame, 'ready');
			says(frame, 'token', { token: 'tok-1' });
			await done;
			expect(before?.target).toBe('details');
			expect(booking.focus?.target).toBe('done');
		});

		it('names the submit button when the booking host then refuses the request with a sentence', async () => {
			const { booking, done } = await pressed(asking(true, [refusal(409, 'session_full')]));
			const { frame } = draw(booking);
			says(frame, 'interactive');
			says(frame, 'token', { token: 'solved' });
			await done;
			expect(booking.error).toBe(TAKEN_SENTENCE);
			expect(booking.sending).toBe('idle');
			expect(booking.focus?.target).toBe('refused');
		});

		it('names the submit button after a refusal with a sentence when there was no check at all', async () => {
			const started = await start(bookingMock({ submit: [refusal(409, 'session_full')] }));
			await toDetails(started);
			fill(started.booking);
			await started.booking.submit();
			expect(started.booking.error).toBe(TAKEN_SENTENCE);
			expect(started.booking.focus?.target).toBe('refused');
		});

		it('sends it to the field the booking host names, as after any refusal', async () => {
			const { booking, done } = await pressed(
				asking(true, [
					refusal(400, 'validation_failed', '', {
						fields: [{ key: 'guest.email', code: 'invalid' }]
					})
				])
			);
			const { frame } = draw(booking);
			says(frame, 'interactive');
			says(frame, 'token', { token: 'solved' });
			await done;
			expect(booking.focus?.target).toBe('invalid');
		});
	});

	describe('a link that only asks for the check', () => {
		it('sends the request without a token when the check page is not ready in time', async () => {
			const { booking, mock, done } = await pressed(asking(false), SOON);
			draw(booking);
			await done;
			expect(mock.sent).toHaveLength(1);
			expect('check_token' in mock.sent[0]).toBe(false);
			expect(booking.check).toBeNull();
			expect(booking.view).toBe('success');
		});

		it.each([
			['before it is ready', false],
			['after it is ready', true]
		])(
			'sends the request without a token when the check page reports an error %s',
			async (_name, ready) => {
				const { booking, mock, done } = await pressed(asking(false));
				const { frame } = draw(booking);
				if (ready) says(frame, 'ready');
				says(frame, 'error');
				await done;
				expect(mock.sent).toHaveLength(1);
				expect('check_token' in mock.sent[0]).toBe(false);
				expect(booking.view).toBe('success');
			}
		);

		it('sends the request without a token when the form has no frame to put the check in', async () => {
			const { booking, mock, done } = await pressed(asking(false), SOON);
			await done;
			expect(mock.sent).toHaveLength(1);
			expect(booking.view).toBe('success');
		});

		it('sends the request without a token when the check page is not the booking host’s', async () => {
			const mock = asking(false);
			mock.data = {
				...mock.data,
				check: { ...mock.data.check, url: 'https://check.example.test/embed/check' }
			};
			const { booking, done } = await pressed(mock);
			expect(booking.check).toBeNull();
			await done;
			expect(mock.sent).toHaveLength(1);
			expect('check_token' in mock.sent[0]).toBe(false);
		});
	});

	describe('a link that requires the check', () => {
		async function refusedByTheCheck(started: Awaited<ReturnType<typeof pressed>>) {
			await started.done;
			const { booking, mock } = started;
			expect(mock.sent).toEqual([]);
			expect(booking.phase).toBe('check');
			expect(booking.sending).toBe('idle');
			expect(booking.locked).toBe(false);
			expect(booking.check).toBeNull();
			expect(booking.announcement).toBe('');
			expect(booking.pageUrl).toBe(`${BOOKING_ORIGIN}/test-signal/guest-interview`);
		}

		it('sends nothing and points to the booking page when the check page is not ready in time', async () => {
			const started = await pressed(asking(true), SOON);
			draw(started.booking);
			await refusedByTheCheck(started);
		});

		it.each([
			['before it is ready', false],
			['after it is ready', true]
		])(
			'sends nothing and points to the booking page when the check page reports an error %s',
			async (_name, ready) => {
				const started = await pressed(asking(true));
				const { frame } = draw(started.booking);
				if (ready) says(frame, 'ready');
				says(frame, 'error');
				await refusedByTheCheck(started);
			}
		);

		it('sends nothing and points to the booking page when the form has no frame to put the check in', async () => {
			await refusedByTheCheck(await pressed(asking(true), SOON));
		});

		it('sends nothing and points to the booking page when the check page is not the booking host’s', async () => {
			const mock = asking(true);
			mock.data = {
				...mock.data,
				check: { ...mock.data.check, url: 'https://check.example.test/embed/check' }
			};
			const started = await pressed(mock);
			expect(started.booking.check).toBeNull();
			await refusedByTheCheck(started);
		});

		it('sends nothing and points to the booking page when the frame goes while the check is running', async () => {
			const started = await pressed(asking(true));
			const { frame, gone } = draw(started.booking);
			says(frame, 'ready');
			gone();
			await refusedByTheCheck(started);
		});

		it('requires it even when the link’s data says the check is not asked for', async () => {
			const mock = asking(true);
			mock.data = { ...mock.data, check: { ...mock.data.check, request: false } };
			const started = await pressed(mock, SOON);
			expect(started.booking.check).not.toBeNull();
			draw(started.booking);
			await refusedByTheCheck(started);
		});
	});

	it('takes no token from a message that is not the check page’s', async () => {
		const { booking, mock, done } = await pressed(asking(true));
		const { frame } = draw(booking);
		const other = document.body.appendChild(document.createElement('iframe'));
		frames.push(other);
		// From the page's own origin, before the check page is ready.
		window.dispatchEvent(
			new MessageEvent('message', {
				data: { type: 'PassClientScriptReady' },
				origin: location.origin,
				source: window
			})
		);
		says(frame, 'ready');
		// Between ready and the token: the check's own words from elsewhere.
		says(frame, 'token', { token: 'not-ours' }, 'https://elsewhere.example.test');
		says(other, 'token', { token: 'not-ours' });
		says(other, 'interactive');
		says(other, 'error');
		await settle();
		expect(mock.sent).toEqual([]);
		expect(booking.check).toEqual(expect.objectContaining({ shown: false }));
		expect(booking.sending).toBe('sending');
		says(frame, 'token', { token: 'ours' });
		await done;
		expect(mock.sent.map((body) => body.check_token)).toEqual(['ours']);
	});

	it('runs the check again for each send of an unanswered request, and sends a fresh token under the same key', async () => {
		const { booking, mock, done } = await pressed(asking(true, ['drop', accepted()]));
		const first = draw(booking);
		says(first.frame, 'ready');
		says(first.frame, 'token', { token: 'tok-1' });
		await settle();
		first.gone();
		expect(mock.sent).toHaveLength(1);
		expect(booking.sending).toBe('resolving');
		expect(booking.check).toEqual(expect.objectContaining({ shown: false }));
		const second = draw(booking);
		// A late word from the first frame is not the second check's.
		says(first.frame, 'token', { token: 'tok-1' });
		await settle();
		expect(mock.sent).toHaveLength(1);
		says(second.frame, 'ready');
		says(second.frame, 'token', { token: 'tok-2' });
		await done;
		expect(mock.sent.map((body) => body.check_token)).toEqual(['tok-1', 'tok-2']);
		expect(mock.sent[1].idempotency_key).toBe(mock.sent[0].idempotency_key);
		expect(booking.view).toBe('success');
	});

	it('still hears the new frame when the old one leaves the page after it is drawn', async () => {
		const { booking, mock, done } = await pressed(asking(true, ['drop', accepted()]));
		const first = draw(booking);
		says(first.frame, 'token', { token: 'tok-1' });
		await settle();
		expect(mock.sent).toHaveLength(1);
		expect(booking.check).not.toBeNull();
		const second = draw(booking);
		first.gone();
		says(second.frame, 'ready');
		says(second.frame, 'token', { token: 'tok-2' });
		await done;
		expect(mock.sent.map((body) => body.check_token)).toEqual(['tok-1', 'tok-2']);
		expect(booking.view).toBe('success');
	});

	it('sends an unanswered request again without a token when the check then fails, and shows the host’s answer', async () => {
		const { booking, mock, done } = await pressed(asking(true, ['drop', accepted()]));
		const first = draw(booking);
		says(first.frame, 'ready');
		says(first.frame, 'token', { token: 'tok-1' });
		await settle();
		first.gone();
		const second = draw(booking);
		says(second.frame, 'error');
		await done;
		expect(mock.sent).toHaveLength(2);
		expect('check_token' in mock.sent[1]).toBe(false);
		expect(mock.sent[1].idempotency_key).toBe(mock.sent[0].idempotency_key);
		expect({ ...mock.sent[1] }).toEqual({ ...mock.sent[0], check_token: undefined });
		expect(booking.phase).toBe('ready');
		expect(booking.view).toBe('success');
	});

	it('checks again from "Check again", and sends without a token when that check fails', async () => {
		const { booking, mock, done } = await pressed(
			asking(true, ['drop', 'drop', 'drop', accepted()]),
			{ token: undefined }
		);
		// Three sends, each after a check that passes.
		for (let sends = 1; sends <= 3; sends++) {
			const { frame, gone } = draw(booking);
			says(frame, 'token', { token: `tok-${sends}` });
			await settle();
			gone();
		}
		await done;
		expect(booking.sending).toBe('unresolved');
		expect(mock.sent.map((body) => body.check_token)).toEqual(['tok-1', 'tok-2', 'tok-3']);

		const again = booking.submit();
		await settle();
		expect(booking.check).not.toBeNull();
		const { frame } = draw(booking);
		says(frame, 'error');
		await again;
		expect(mock.sent).toHaveLength(4);
		expect('check_token' in mock.sent[3]).toBe(false);
		expect(mock.sent[3].idempotency_key).toBe(mock.sent[0].idempotency_key);
		expect(booking.view).toBe('success');
	});

	it('says so and keeps the form when the booking host does not accept the token; the next press checks again under a new key', async () => {
		const { booking, mock, done } = await pressed(
			asking(true, [refusal(403, 'check_required'), accepted()])
		);
		const first = draw(booking);
		says(first.frame, 'token', { token: 'tok-1' });
		await done;
		first.gone();
		expect(booking.phase).toBe('ready');
		expect(booking.step).toBe('form');
		expect(booking.error).toBe('We could not confirm the security check. Please try again.');
		expect(booking.fields.name).toBe('Ada Lovelace');

		const again = booking.submit();
		await settle();
		const second = draw(booking);
		says(second.frame, 'token', { token: 'tok-2' });
		await again;
		expect(mock.sent.map((body) => body.check_token)).toEqual(['tok-1', 'tok-2']);
		expect(mock.sent[1].idempotency_key).not.toBe(mock.sent[0].idempotency_key);
		expect(booking.view).toBe('success');
	});

	it('uses the token it is given in place of its own check, a fresh one for each send', async () => {
		let made = 0;
		const { booking, mock, done } = await pressed(asking(true, ['drop', accepted()]), {
			token: async () => `token-${++made}`
		});
		expect(booking.check).toBeNull();
		await done;
		expect(mock.sent.map((body) => body.check_token)).toEqual(['token-1', 'token-2']);
		expect(booking.view).toBe('success');
	});

	it('shows the check state when the booking host asks for a check the link’s data did not name', async () => {
		const started = await start(bookingMock({ submit: [refusal(403, 'check_required')] }));
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.booking.phase).toBe('check');
		expect(started.booking.focus?.target).toBe('state');
	});

	describe('the time a check has', () => {
		/** Lets `milliseconds` pass, and what they set off happen. */
		async function pass(milliseconds: number) {
			await vi.advanceTimersByTimeAsync(milliseconds);
			flushSync();
		}
		/** A form whose submit is pressed and whose check page is in its frame. Every timer is counted from the press. */
		async function timed(mock: BookingMock) {
			const started = await start(mock);
			await toDetails(started);
			fill(started.booking);
			vi.useFakeTimers({ now: NOW });
			let settled = false;
			void started.booking.submit().then(() => (settled = true));
			await pass(0);
			return { ...started, ...draw(started.booking), settled: () => settled };
		}
		const waiting = (booking: Booking) =>
			booking.phase === 'ready' && booking.sending === 'sending' && booking.check !== null;

		describe('for a link that requires the check', () => {
			it('gives a check that has started 20 seconds to answer, and then sends nothing', async () => {
				const { booking, mock, frame } = await timed(asking(true));
				await pass(6_000);
				says(frame, 'ready');
				await pass(19_999);
				expect(waiting(booking)).toBe(true);
				expect(booking.locked).toBe(true);
				await pass(1);
				expect(mock.sent).toEqual([]);
				expect(booking.phase).toBe('check');
				expect(booking.locked).toBe(false);
				expect(booking.check).toBeNull();
				expect(booking.focus?.target).toBe('state');
			});

			it('gives the visitor as long as it takes once the frame is shown', async () => {
				const { booking, mock, frame, settled } = await timed(asking(true));
				says(frame, 'ready');
				await pass(3_000);
				says(frame, 'interactive');
				await pass(600_000);
				says(frame, 'expired');
				await pass(600_000);
				expect(waiting(booking)).toBe(true);
				expect(booking.check?.shown).toBe(true);
				expect(mock.sent).toEqual([]);
				says(frame, 'token', { token: 'solved' });
				await pass(0);
				expect(settled()).toBe(true);
				expect(mock.sent).toHaveLength(1);
				expect(mock.sent[0].check_token).toBe('solved');
				expect(booking.view).toBe('success');
			});

			it('counts a check that asks for the visitor as started, though it never said it was ready', async () => {
				const { booking, mock, frame } = await timed(asking(true));
				await pass(9_000);
				says(frame, 'interactive');
				await pass(600_000);
				expect(waiting(booking)).toBe(true);
				expect(booking.check?.shown).toBe(true);
				expect(mock.sent).toEqual([]);
			});

			it('takes nothing from the check page after the 20 seconds', async () => {
				const { booking, mock, frame } = await timed(asking(true));
				says(frame, 'ready');
				await pass(20_000);
				expect(booking.phase).toBe('check');
				says(frame, 'interactive');
				says(frame, 'token', { token: 'too late' });
				await pass(60_000);
				expect(mock.sent).toEqual([]);
				expect(booking.phase).toBe('check');
				expect(booking.check).toBeNull();
				expect(booking.sending).toBe('idle');
			});
		});

		describe('for a link that only asks for the check', () => {
			it('gives a check that has started 20 seconds to answer, and then sends without a token', async () => {
				const { booking, mock, frame, settled } = await timed(asking(false));
				await pass(6_000);
				says(frame, 'ready');
				await pass(19_999);
				expect(waiting(booking)).toBe(true);
				expect(mock.sent).toEqual([]);
				await pass(1);
				expect(settled()).toBe(true);
				expect(mock.sent).toHaveLength(1);
				expect('check_token' in mock.sent[0]).toBe(false);
				expect(booking.check).toBeNull();
				expect(booking.view).toBe('success');
			});

			it('gives the visitor 30 seconds once the frame is shown, then puts it away and sends without a token', async () => {
				const { booking, mock, frame, settled } = await timed(asking(false));
				says(frame, 'ready');
				await pass(19_000);
				says(frame, 'interactive');
				await pass(29_999);
				expect(waiting(booking)).toBe(true);
				expect(booking.check?.shown).toBe(true);
				expect(mock.sent).toEqual([]);
				await pass(1);
				expect(settled()).toBe(true);
				expect(booking.check).toBeNull();
				expect(mock.sent).toHaveLength(1);
				expect('check_token' in mock.sent[0]).toBe(false);
				expect(booking.view).toBe('success');
			});

			it('sends the token of a visitor who passes the check inside the 30 seconds', async () => {
				const { booking, mock, frame } = await timed(asking(false));
				says(frame, 'ready');
				says(frame, 'interactive');
				await pass(29_999);
				says(frame, 'token', { token: 'in time' });
				await pass(60_000);
				expect(mock.sent).toHaveLength(1);
				expect(mock.sent[0].check_token).toBe('in time');
				expect(booking.view).toBe('success');
			});

			it.each([
				['20 seconds after it started', false],
				['30 seconds after the frame was shown', true]
			])('takes nothing from the check page %s', async (_name, shown) => {
				const { booking, mock, frame } = await timed(asking(false));
				says(frame, 'ready');
				if (shown) says(frame, 'interactive');
				await pass(shown ? 30_000 : 20_000);
				expect(mock.sent).toHaveLength(1);
				says(frame, 'interactive');
				says(frame, 'token', { token: 'too late' });
				await pass(60_000);
				expect(mock.sent).toHaveLength(1);
				expect('check_token' in mock.sent[0]).toBe(false);
				expect(booking.check).toBeNull();
				expect(booking.view).toBe('success');
			});
		});
	});

	it('gives the visitor as long as it takes once the booking host has asked for the check, though the link only asked', async () => {
		const started = await pressed(asking(false, [refusal(403, 'check_required'), accepted()]));
		const { booking, mock } = started;
		says(draw(booking).frame, 'error');
		await started.done;
		expect(booking.phase).toBe('check');
		expect(mock.sent).toHaveLength(1);

		vi.useFakeTimers({ now: NOW });
		booking.retry();
		await vi.advanceTimersByTimeAsync(0);
		const { frame } = draw(booking);
		says(frame, 'ready');
		says(frame, 'interactive');
		await vi.advanceTimersByTimeAsync(600_000);
		flushSync();
		expect(booking.phase).toBe('ready');
		expect(booking.sending).toBe('sending');
		expect(booking.check?.shown).toBe(true);
		expect(mock.sent).toHaveLength(1);

		says(frame, 'token', { token: 'solved' });
		await vi.advanceTimersByTimeAsync(0);
		expect(mock.sent).toHaveLength(2);
		expect(mock.sent[1].check_token).toBe('solved');
		expect(booking.view).toBe('success');
	});

	describe('"Try again" after a check that gave no token', () => {
		/** A form whose required check has failed: nothing is sent and the check state shows. */
		async function failed(submit: BookingMock['submit'] = [accepted()]) {
			const started = await pressed(asking(true, submit));
			says(draw(started.booking).frame, 'error');
			await started.done;
			expect(started.booking.phase).toBe('check');
			expect(started.mock.sent).toEqual([]);
			return started;
		}

		it('sends the focus to the state, and keeps everything the visitor gave', async () => {
			const { booking } = await failed();
			expect(booking.focus?.target).toBe('state');
			expect(booking.fields.name).toBe('Ada Lovelace');
			expect(booking.fields.legal).toBe(true);
			expect(booking.selectedSlot).not.toBeNull();
			expect(booking.step).toBe('form');
		});

		it('shows the form again, runs the check again, and sends the request as it was', async () => {
			const { booking, mock } = await failed();
			const slot = booking.selectedSlot;
			booking.retry();
			await settle();
			expect(booking.phase).toBe('ready');
			expect(booking.step).toBe('form');
			expect(booking.focus?.target).toBe('details');
			expect(booking.sending).toBe('sending');
			expect(booking.locked).toBe(true);
			expect(booking.announcement).toBe(BOOKING_EN.submitting);
			expect(booking.check).toEqual({
				src: expect.stringContaining(`${BOOKING_ORIGIN}/embed/check?link=`),
				shown: false
			});
			expect(mock.sent).toEqual([]);
			says(draw(booking).frame, 'token', { token: 'tok-2' });
			await settle();
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].check_token).toBe('tok-2');
			expect(mock.sent[0].start_time).toBe(slot!.start);
			expect(mock.sent[0].guest).toMatchObject({ name: 'Ada Lovelace' });
			expect(booking.view).toBe('success');
		});

		it('reads the link and the day’s times no more; only the month’s open days, as after any state', async () => {
			const { booking, mock } = await failed();
			const reads = [...mock.requests];
			booking.retry();
			await settle();
			says(draw(booking).frame, 'token', { token: 'tok-2' });
			await settle();
			const month = reads.find((request) => request.includes('/availability/month'));
			expect(mock.requests).toEqual([...reads, month, 'POST /api/embed/v1/requests']);
		});

		it('shows the state again, and still sends nothing, when the check fails again', async () => {
			const { booking, mock } = await failed();
			for (let turn = 0; turn < 2; turn++) {
				booking.retry();
				await settle();
				expect(booking.phase).toBe('ready');
				says(draw(booking).frame, 'error');
				await settle();
				expect(booking.phase).toBe('check');
				expect(booking.focus?.target).toBe('state');
				expect(booking.sending).toBe('idle');
				expect(mock.sent).toEqual([]);
			}
			booking.retry();
			await settle();
			says(draw(booking).frame, 'token', { token: 'tok-4' });
			await settle();
			expect(mock.sent).toHaveLength(1);
			expect(booking.view).toBe('success');
		});

		it('does nothing while its request is on the way', async () => {
			const { booking, mock } = await failed();
			booking.retry();
			booking.retry();
			await settle();
			const { frame } = draw(booking);
			booking.retry();
			await settle();
			says(frame, 'token', { token: 'tok-2' });
			await settle();
			expect(mock.sent).toHaveLength(1);
			expect(booking.view).toBe('success');
		});

		it('only shows the form when the page has named another link meanwhile', async () => {
			let given = $state.raw(asking(true).data);
			const mock = asking(true);
			const started = await start(mock, { checkWait: 60_000, initial: () => given });
			await toDetails(started);
			fill(started.booking);
			const done = started.booking.submit();
			await settle();
			says(draw(started.booking).frame, 'error');
			await done;
			expect(started.booking.phase).toBe('check');

			given = { ...given, link: { ...given.link, slug: 'another-link' } };
			await settle();
			started.booking.retry();
			await settle();
			expect(started.booking.phase).toBe('ready');
			expect(started.booking.step).toBe('calendar');
			expect(started.booking.sending).toBe('idle');
			expect(started.booking.check).toBeNull();
			expect(started.booking.error).toBe('');
			expect(started.booking.focus?.target).toBe('state');
			expect(mock.sent).toEqual([]);
		});
	});

	describe('a request the booking host refuses for want of the check', () => {
		/** A request that went unanswered with its token, and again without one, to the host's refusal. */
		async function refusedBare(more: BookingMock['submit'] = [accepted()]) {
			const started = await pressed(
				asking(true, ['drop', refusal(403, 'check_required'), ...more])
			);
			const first = draw(started.booking);
			says(first.frame, 'token', { token: 'tok-1' });
			await settle();
			first.gone();
			says(draw(started.booking).frame, 'error');
			await started.done;
			return started;
		}

		it('shows the check state, not a sentence in the form, when the request went without a token', async () => {
			const { booking, mock } = await refusedBare();
			expect(mock.sent).toHaveLength(2);
			expect('check_token' in mock.sent[1]).toBe(false);
			expect(booking.phase).toBe('check');
			expect(booking.error).toBe('');
			expect(booking.sending).toBe('idle');
			expect(booking.focus?.target).toBe('state');
			expect(booking.fields.name).toBe('Ada Lovelace');
		});

		it('sends it again from "Try again" under the same key, once the check has passed', async () => {
			const { booking, mock } = await refusedBare();
			booking.retry();
			await settle();
			says(draw(booking).frame, 'token', { token: 'tok-3' });
			await settle();
			expect(mock.sent).toHaveLength(3);
			expect(mock.sent[2].check_token).toBe('tok-3');
			expect(new Set(mock.sent.map((body) => body.idempotency_key)).size).toBe(1);
			expect({ ...mock.sent[2], check_token: 'tok-1' }).toEqual(mock.sent[0]);
			expect(booking.view).toBe('success');
		});

		it('sends nothing more from "Try again" while the check fails', async () => {
			const { booking, mock } = await refusedBare();
			booking.retry();
			await settle();
			says(draw(booking).frame, 'error');
			await settle();
			expect(mock.sent).toHaveLength(2);
			expect(booking.phase).toBe('check');
		});

		it('runs the check from "Try again" when the link’s data did not name one, and requires it', async () => {
			const started = await start(
				bookingMock({ submit: [refusal(403, 'check_required'), accepted()] })
			);
			await toDetails(started);
			fill(started.booking);
			const { booking, mock } = started;
			await booking.submit();
			expect(booking.phase).toBe('check');
			expect(mock.sent).toHaveLength(1);

			booking.retry();
			await settle();
			expect(booking.check).not.toBeNull();
			says(draw(booking).frame, 'error');
			await settle();
			expect(booking.phase).toBe('check');
			expect(mock.sent).toHaveLength(1);

			booking.retry();
			await settle();
			says(draw(booking).frame, 'token', { token: 'tok-3' });
			await settle();
			expect(mock.sent).toHaveLength(2);
			expect(mock.sent[1].check_token).toBe('tok-3');
			expect(mock.sent[1].idempotency_key).toBe(mock.sent[0].idempotency_key);
			expect(booking.view).toBe('success');
		});

		it('requires the check from then on for a link that only asked for it', async () => {
			const started = await pressed(asking(false, [refusal(403, 'check_required'), accepted()]), {
				checkWait: 60_000
			});
			const { booking, mock } = started;
			says(draw(booking).frame, 'error');
			await started.done;
			expect(mock.sent).toHaveLength(1);
			expect(booking.phase).toBe('check');

			booking.retry();
			await settle();
			says(draw(booking).frame, 'error');
			await settle();
			expect(mock.sent).toHaveLength(1);
			expect(booking.phase).toBe('check');
		});

		it('asks nothing of another link because this one’s host asked', async () => {
			let named = $state('test-signal/guest-interview');
			const started = await start(
				bookingMock({ submit: [refusal(403, 'check_required'), accepted()] }),
				{ checkWait: 60_000, link: () => named }
			);
			await toDetails(started);
			fill(started.booking);
			const { booking, mock } = started;
			await booking.submit();
			expect(booking.phase).toBe('check');

			named = 'test-signal/another-link';
			await settle();
			expect(booking.phase).toBe('ready');
			await toDetails(started);
			fill(booking);
			await booking.submit();
			expect(booking.check).toBeNull();
			expect(mock.sent).toHaveLength(2);
			expect('check_token' in mock.sent[1]).toBe(false);
			expect(booking.view).toBe('success');
		});
	});

	it('sends the focus to the state when the booking host asks for a newer form', async () => {
		const started = await start(bookingMock({ submit: [refusal(426, 'upgrade_required')] }));
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		expect(started.booking.phase).toBe('upgrade');
		expect(started.booking.focus?.target).toBe('state');
	});
});

describe('what the page changes while a request is unanswered', () => {
	/** What the page gives the form, as values a test can change. */
	const page = $state({
		link: 'test-signal/guest-interview',
		host: BOOKING_ORIGIN,
		language: 'en' as 'en' | 'de'
	});
	beforeEach(() => {
		page.link = 'test-signal/guest-interview';
		page.host = BOOKING_ORIGIN;
		page.language = 'en';
	});
	const live: Partial<BookingOptions> = {
		link: () => page.link,
		host: () => page.host,
		language: () => page.language
	};
	const reads = (mock: BookingMock, path: string) =>
		mock.requests.filter((request) => request.startsWith(`GET /api/embed/v1/links/${path}`));

	/** A form whose request has gone unanswered three times and now offers to check again. */
	async function unanswered(then: BookingMock['submit'][number]) {
		const started = await start(bookingMock({ submit: ['drop', 'drop', 'drop', then] }), live);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		flushSync();
		expect(started.booking.sending).toBe('unresolved');
		expect(started.mock.sent).toHaveLength(3);
		return started;
	}

	it('sends the request again exactly as it was sent, under its one key, when the language changes', async () => {
		const { booking, mock } = await unanswered(accepted());
		expect(mock.sent[0].time_format).toBe('12h');

		page.language = 'de';
		flushSync();
		// The form itself now shows 24 hours.
		expect(booking.timeFormat).toBe('24h');

		await booking.submit();
		expect(mock.sent).toHaveLength(4);
		expect(mock.sent[3]).toEqual(mock.sent[0]);
		expect(new Set(mock.sent.map((body) => body.idempotency_key)).size).toBe(1);
		expect(booking.view).toBe('success');
	});

	it('keeps the link it was sent for until the request is settled, then shows the confirmation over the new link', async () => {
		const { booking, mock } = await unanswered(accepted());
		page.link = 'test-signal/second-link';
		await settle();

		// Nothing has moved: the form still holds the request and can ask again.
		expect(reads(mock, 'test-signal/second-link')).toEqual([]);
		expect(booking.sending).toBe('unresolved');
		expect(booking.step).toBe('form');
		expect(booking.selectedSlot).not.toBeNull();

		await booking.submit();
		expect(mock.sent).toHaveLength(4);
		expect(mock.sent[3]).toEqual(mock.sent[0]);
		expect(booking.locked).toBe(false);
		expect(booking.view).toBe('success');

		// Now the other link is read, under the confirmation of the request made.
		await settle();
		expect(reads(mock, 'test-signal/second-link').length).toBeGreaterThan(0);
		expect(booking.view).toBe('success');
		expect(booking.confirmed).toMatchObject({
			date: DAY,
			slot: { start: mock.sent[0].start_time },
			zone: 'Europe/London',
			pageUrl: `${BOOKING_ORIGIN}/test-signal/guest-interview`
		});
		expect(booking.pageUrl).toBe(`${BOOKING_ORIGIN}/test-signal/guest-interview`);
		// Underneath, the form has started again for the other link.
		expect(booking.step).toBe('calendar');
		expect(booking.selectedDate).toBeNull();
		expect(booking.fields.legal).toBe(false);
	});

	it('starts again on the new link once the request it held is refused', async () => {
		const { booking, mock } = await unanswered(refusal(409, 'session_full', 'That time is taken.'));
		page.link = 'test-signal/second-link';
		await settle();
		expect(booking.locked).toBe(true);

		await booking.submit();
		await settle();
		expect(mock.sent).toHaveLength(4);
		expect(booking.locked).toBe(false);
		expect(booking.view).toBe('flow');
		expect(booking.confirmed).toBeNull();
		expect(reads(mock, 'test-signal/second-link').length).toBeGreaterThan(0);
		expect(booking.phase).toBe('ready');
		expect(booking.step).toBe('calendar');
		expect(booking.selectedDate).toBeNull();
		expect(booking.selectedSlot).toBeNull();
		// What the guest typed about themselves is kept.
		expect(booking.fields.name).toBe('Ada Lovelace');
	});

	it('keeps sending to the host the request was made on when the host changes', async () => {
		const mock = bookingMock({ submit: ['drop', 'drop', 'drop', accepted()] });
		const inner = mockFetch(mock);
		const hosts: string[] = [];
		const sentTo: string[] = [];
		const started = await start(mock, {
			...live,
			fetch: ((input: RequestInfo | URL, init?: RequestInit) => {
				const origin = new URL(String(input)).origin;
				hosts.push(origin);
				if (init?.method === 'POST') sentTo.push(origin);
				return inner(input, init);
			}) as typeof fetch
		});
		await toDetails(started);
		fill(started.booking);
		const { booking } = started;
		await booking.submit();
		flushSync();
		expect(booking.sending).toBe('unresolved');

		page.host = 'https://other.example.test';
		await settle();
		expect(new Set(hosts)).toEqual(new Set([BOOKING_ORIGIN]));

		await booking.submit();
		expect(mock.sent).toHaveLength(4);
		expect(sentTo).toEqual(Array(4).fill(BOOKING_ORIGIN));
		expect(booking.view).toBe('success');
		expect(booking.confirmed?.pageUrl).toBe(`${BOOKING_ORIGIN}/test-signal/guest-interview`);

		// Settled: now the form reads from the host the page named.
		await settle();
		expect(hosts.at(-1)).toBe('https://other.example.test');
		expect(booking.view).toBe('success');
	});

	it('shows the confirmation of a request that was on its way when the link changed', async () => {
		const mock = bookingMock();
		const inner = mockFetch(mock);
		let answer!: () => void;
		const held = new Promise<void>((resolve) => (answer = resolve));
		const started = await start(mock, {
			...live,
			fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
				if (init?.method === 'POST') await held;
				return inner(input, init);
			}) as typeof fetch
		});
		await toDetails(started);
		fill(started.booking);
		const { booking } = started;
		const sending = booking.submit();
		flushSync();
		expect(booking.sending).toBe('sending');

		page.link = 'test-signal/second-link';
		await settle();
		expect(reads(mock, 'test-signal/second-link')).toEqual([]);

		answer();
		await sending;
		await settle();
		expect(booking.view).toBe('success');
		expect(booking.confirmed).toMatchObject({ date: DAY });
		expect(started.requested).toEqual([{ receipt: 'rcpt_test_reference', redirecting: false }]);
	});

	it('starts a new form when the page names another link after a confirmation', async () => {
		const started = await start(bookingMock(), live);
		await toDetails(started);
		fill(started.booking);
		await started.booking.submit();
		await settle();
		expect(started.booking.view).toBe('success');

		page.link = 'test-signal/second-link';
		await settle();
		expect(started.booking.view).toBe('flow');
		expect(started.booking.confirmed).toBeNull();
		expect(started.booking.step).toBe('calendar');
	});

	it('forgets the day, the time and the answers when the page names another link', async () => {
		const started = await start(bookingMock(), live);
		await toDetails(started);
		fill(started.booking);
		started.booking.setAnswer('topic', 'Engines');

		page.link = 'test-signal/second-link';
		await settle();
		expect(started.booking.step).toBe('calendar');
		expect(started.booking.selectedDate).toBeNull();
		expect(started.booking.selectedSlot).toBeNull();
		expect(started.booking.fields.answers).toEqual({});
		expect(started.booking.fields.legal).toBe(false);
		expect(started.booking.fields.email).toBe('ada@example.test');
	});
});

describe('fresher data for the link the visitor is on', () => {
	const QUESTIONS = [
		{ key: 'topic', label: 'Topic', type: 'text' as const, placeholder: null },
		{
			key: 'format',
			label: 'Format',
			type: 'dropdown' as const,
			options: ['Audio', 'Video'],
			placeholder: null
		},
		{ key: 'newsletter', label: 'Newsletter', type: 'checkbox' as const, placeholder: 'Yes please' }
	];
	const LINK = {
		custom_fields: QUESTIONS,
		collect_phone: true,
		allow_additional_guests: true,
		max_additional_guests: 2,
		research: {
			enabled: true,
			fields: [
				{ kind: 'topic' as const, label: 'What is your topic?', required: false },
				{ kind: 'website' as const, label: 'Links', required: false }
			]
		}
	};
	/** What the page gives the form, as values a test can change. */
	let given = $state.raw(linkData(LINK));
	let named = $state('test-signal/guest-interview');
	beforeEach(() => {
		given = linkData(LINK);
		named = 'test-signal/guest-interview';
	});
	const live: Partial<BookingOptions> = { initial: () => given, link: () => named };

	/** A form at the details, with every kind of answer given. */
	async function answered() {
		const started = await start(bookingMock({ data: linkData(LINK) }), live);
		await toDetails(started);
		const { booking } = started;
		fill(booking);
		booking.setField('phone', '+44 20 7946 0000');
		booking.setAnswer('topic', 'Engines');
		booking.setAnswer('format', 'Video');
		booking.setAnswer('newsletter', true);
		booking.setResearch('topic', 'The analytical engine');
		booking.setLinks(['https://example.test/ada']);
		booking.setGuests([{ name: 'Charles Babbage', email: 'charles@example.test' }]);
		booking.setGuestsInformed(true);
		flushSync();
		return started;
	}
	const TAKEN = 'Sorry, that time has just been taken. Please choose another slot.';
	const NOT_TAKEN = 'One of your answers could not be accepted. Please check it and try again.';

	it('keeps the day, the time and every answer, reads nothing again, and sends the request', async () => {
		const { booking, mock } = await answered();
		const slot = booking.selectedSlot;
		const focus = booking.focus;
		const answers = JSON.stringify(booking.fields);
		const reads = mock.requests.length;

		given = linkData(LINK);
		await settle();
		expect(booking.data).toBe(given);
		expect(booking.step).toBe('form');
		expect(booking.selectedDate).toBe(DAY);
		expect(booking.selectedSlot).toBe(slot);
		expect(JSON.stringify(booking.fields)).toBe(answers);
		expect(booking.error).toBe('');
		expect(booking.focus).toBe(focus);
		expect(mock.requests).toHaveLength(reads);

		await booking.submit();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].start_time).toBe(slot!.start);
		expect(mock.sent[0].answers).toEqual({ topic: 'Engines', format: 'Video', newsletter: true });
		expect(booking.view).toBe('success');
	});

	it('uses what the fresher data says from then on', async () => {
		const { booking } = await answered();
		given = linkData({ ...LINK, name: 'Guest interview, renamed', max_advance_days: 10 });
		await settle();
		expect(booking.data?.link.name).toBe('Guest interview, renamed');
		expect(booking.canGoForward).toBe(false);
		expect(booking.selectedSlot).not.toBeNull();
	});

	it('drops the answer to a question that has gone, and says nothing', async () => {
		const { booking } = await answered();
		given = linkData({ ...LINK, custom_fields: QUESTIONS.slice(1) });
		await settle();
		expect(booking.fields.answers).toEqual({ format: 'Video', newsletter: true });
		expect(booking.error).toBe('');
		expect(booking.selectedSlot).not.toBeNull();
	});

	it('drops a choice the question no longer offers, says so, and keeps the rest and the time', async () => {
		const { booking } = await answered();
		const focus = booking.focus;
		given = linkData({
			...LINK,
			custom_fields: [QUESTIONS[0], { ...QUESTIONS[1], options: ['Audio'] }, QUESTIONS[2]]
		});
		await settle();
		expect(booking.fields.answers).toEqual({ topic: 'Engines', newsletter: true });
		expect(booking.error).toBe(NOT_TAKEN);
		expect(booking.step).toBe('form');
		expect(booking.selectedSlot).not.toBeNull();
		expect(booking.focus).toBe(focus);
	});

	it('keeps a choice the question still offers, and an empty one', async () => {
		const { booking } = await answered();
		booking.setAnswer('format', '');
		given = linkData({
			...LINK,
			custom_fields: [QUESTIONS[0], { ...QUESTIONS[1], options: ['Video'] }, QUESTIONS[2]]
		});
		await settle();
		expect(booking.fields.answers).toEqual({ topic: 'Engines', format: '', newsletter: true });
		expect(booking.error).toBe('');
	});

	it('sends no research answer, extra guest or phone number the link no longer asks for', async () => {
		const { booking, mock } = await answered();
		given = linkData({
			...LINK,
			collect_phone: false,
			allow_additional_guests: false,
			research: { enabled: true, fields: [] }
		});
		await settle();
		expect(booking.error).toBe('');
		expect(booking.selectedSlot).not.toBeNull();

		await booking.submit();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].guest).toEqual({ name: 'Ada Lovelace', email: 'ada@example.test' });
		expect(mock.sent[0].research).toBeUndefined();
		expect(mock.sent[0].additional_guests).toBeUndefined();
		expect(mock.sent[0].additional_guests_informed).toBe(false);
		expect(mock.sent[0].answers).toEqual({ topic: 'Engines', format: 'Video', newsletter: true });
	});

	it('sends the phone number, the research answers and the extra guests while the link asks for them', async () => {
		const { booking, mock } = await answered();
		given = linkData(LINK);
		await settle();
		await booking.submit();
		expect(mock.sent[0].guest.phone).toBe('+44 20 7946 0000');
		expect(mock.sent[0].research).toEqual({
			topic: 'The analytical engine',
			website: ['https://example.test/ada']
		});
		expect(mock.sent[0].additional_guests).toEqual([
			{ name: 'Charles Babbage', email: 'charles@example.test' }
		]);
		expect(mock.sent[0].additional_guests_informed).toBe(true);
	});

	it.each([
		['length', { duration_minutes: 60 }],
		['time zone', { timezone: 'Europe/Berlin' }]
	])(
		'drops the time when the link’s %s has changed, says so at the details, and reads the day again',
		async (_name, change) => {
			const { booking, mock } = await answered();
			const focus = booking.focus;
			const reads = mock.requests.length;

			given = linkData({ ...LINK, ...change });
			await settle();
			expect(booking.selectedSlot).toBeNull();
			expect(booking.selectedDate).toBe(DAY);
			expect(booking.step).toBe('form');
			expect(booking.error).toBe(TAKEN);
			expect(booking.focus).toBe(focus);
			expect(booking.fields.answers).toEqual({
				topic: 'Engines',
				format: 'Video',
				newsletter: true
			});
			const again = mock.requests.slice(reads).map((request) => request.split('?')[0]);
			expect(again).toEqual(
				expect.arrayContaining([
					'GET /api/embed/v1/links/test-signal/guest-interview/availability/month',
					'GET /api/embed/v1/links/test-signal/guest-interview/availability/day'
				])
			);
			expect(again).toHaveLength(2);

			// Nothing is sent without a time, and the form says why.
			booking.setField('name', 'Ada King');
			await booking.submit();
			expect(mock.sent).toEqual([]);
			expect(booking.error).toBe(TAKEN);

			// Back to the times, another time, and the request goes.
			booking.back();
			expect(booking.error).toBe('');
			expect(booking.step).toBe('times');
			booking.selectSlot(booking.slots[1]);
			booking.confirmSlot();
			await booking.submit();
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].start_time).toBe(booking.slots[1].start);
			expect(booking.view).toBe('success');
		}
	);

	it('says both sentences, each once, when a choice and the time have both gone', async () => {
		const { booking } = await answered();
		given = linkData({
			...LINK,
			duration_minutes: 60,
			custom_fields: [QUESTIONS[0], { ...QUESTIONS[1], options: ['Audio'] }, QUESTIONS[2]]
		});
		await settle();
		expect(booking.fields.answers).toEqual({ topic: 'Engines', newsletter: true });
		expect(booking.error).toBe(`${NOT_TAKEN} ${TAKEN}`);
	});

	it('says so at the times when the time was chosen and not yet confirmed, until another is chosen', async () => {
		const started = await start(bookingMock({ data: linkData(LINK) }), live);
		const { booking } = started;
		booking.selectDate(DAY);
		await settle();
		booking.selectSlot(booking.slots[0]);
		flushSync();

		given = linkData({ ...LINK, duration_minutes: 60 });
		await settle();
		expect(booking.step).toBe('times');
		expect(booking.selectedSlot).toBeNull();
		expect(booking.slotsStatus).toBe('ready');
		expect(booking.error).toBe(TAKEN);

		booking.selectSlot(booking.slots[0]);
		expect(booking.error).toBe('');
	});

	it('stops saying so when another day is chosen', async () => {
		const started = await start(bookingMock({ data: linkData(LINK) }), live);
		const { booking } = started;
		booking.selectDate(DAY);
		await settle();
		booking.selectSlot(booking.slots[0]);
		given = linkData({ ...LINK, duration_minutes: 60 });
		await settle();
		expect(booking.error).toBe(TAKEN);

		booking.selectDate('2026-12-28');
		expect(booking.error).toBe('');
	});

	it('reads the times again and says nothing when no time was chosen', async () => {
		const started = await start(bookingMock({ data: linkData(LINK) }), live);
		const { booking, mock } = started;
		booking.selectDate(DAY);
		await settle();
		const reads = mock.requests.length;

		given = linkData({ ...LINK, duration_minutes: 60 });
		await settle();
		expect(mock.requests.length).toBe(reads + 2);
		expect(booking.selectedDate).toBe(DAY);
		expect(booking.error).toBe('');
	});

	it('leaves a confirmation as it is', async () => {
		const { booking } = await answered();
		await booking.submit();
		expect(booking.view).toBe('success');
		const confirmed = booking.confirmed;

		given = linkData({ ...LINK, duration_minutes: 60, custom_fields: [] });
		await settle();
		expect(booking.view).toBe('success');
		expect(booking.confirmed).toBe(confirmed);
		expect(booking.error).toBe('');
	});

	it('waits for an unanswered request, which is sent again as it was', async () => {
		const started = await start(
			bookingMock({ data: linkData(LINK), submit: ['drop', 'drop', 'drop', accepted()] }),
			live
		);
		await toDetails(started);
		const { booking, mock } = started;
		fill(booking);
		await booking.submit();
		expect(booking.sending).toBe('unresolved');

		given = linkData({ ...LINK, duration_minutes: 60 });
		await settle();
		expect(booking.selectedSlot).not.toBeNull();
		expect(booking.error).toBe('');

		await booking.submit();
		expect(mock.sent).toHaveLength(4);
		expect(mock.sent[3]).toEqual(mock.sent[0]);
		expect(booking.view).toBe('success');
	});

	it('reads nothing again for a link whose days have not started', async () => {
		const upcoming = {
			...LINK,
			bookable: {
				from: '2027-02-01',
				until: null,
				state: 'upcoming' as const,
				opening_month: { year: 2027, month: 2 }
			}
		};
		given = linkData(upcoming);
		const { booking, mock } = await start(bookingMock({ data: linkData(upcoming) }), live);
		expect(booking.month).toEqual({ year: 2027, month: 2 });
		const month = booking.month;
		const reads = mock.requests.length;

		given = linkData(upcoming);
		await settle();
		expect(booking.month).toBe(month);
		expect(mock.requests).toHaveLength(reads);

		// Another first month is followed.
		given = linkData({
			...upcoming,
			bookable: { ...upcoming.bookable, opening_month: { year: 2027, month: 12 } }
		});
		await settle();
		expect(booking.month).toEqual({ year: 2027, month: 12 });
	});

	describe('a tick stands for the words it was given under', () => {
		const AGREE = 'Please agree to the Terms of Service and acknowledge the Privacy Policy.';
		const NEWER = { terms_version: '2027-02-02', privacy_version: '2027-03-03' };
		const withLegal = (change: Partial<ReturnType<typeof linkData>['legal']>) => {
			const data = linkData(LINK);
			return { ...data, legal: { ...data.legal, ...change } };
		};

		it.each([
			['version of the terms', { terms_version: '2027-02-02' }],
			['version of the privacy policy', { privacy_version: '2027-03-03' }],
			['address of the terms', { terms_url: `${BOOKING_ORIGIN}/terms/2027` }],
			['address of the privacy policy', { privacy_url: `${BOOKING_ORIGIN}/privacy/2027` }]
		])(
			'asks for the legal tick again when the %s has changed, and says so',
			async (_name, change) => {
				const { booking } = await answered();
				const focus = booking.focus;
				const slot = booking.selectedSlot;

				given = withLegal(change);
				await settle();
				expect(booking.fields.legal).toBe(false);
				expect(booking.error).toBe(AGREE);
				expect(booking.step).toBe('form');
				expect(booking.selectedSlot).toBe(slot);
				expect(booking.focus).toBe(focus);
				expect(booking.fields.answers).toEqual({
					topic: 'Engines',
					format: 'Video',
					newsletter: true
				});
				expect(booking.fields.guestsInformed).toBe(true);
			}
		);

		it('keeps the legal tick when the same four values come in another order, or with something more beside them', async () => {
			const { booking } = await answered();
			const data = linkData(LINK);
			const { terms_version, privacy_version, terms_url, privacy_url } = data.legal;

			given = { ...data, legal: { privacy_url, terms_url, privacy_version, terms_version } };
			await settle();
			expect(booking.fields.legal).toBe(true);
			expect(booking.error).toBe('');

			given = {
				...data,
				legal: { ...data.legal, effective_from: '2027-01-01' } as typeof data.legal
			};
			await settle();
			expect(booking.fields.legal).toBe(true);
			expect(booking.error).toBe('');

			// One of the four still counts.
			given = {
				...data,
				legal: { privacy_url, terms_url, privacy_version, terms_version: 'next' }
			};
			await settle();
			expect(booking.fields.legal).toBe(false);
			expect(booking.error).toBe(AGREE);
		});

		it('keeps the legal tick when an address that was not given is not given in another way', async () => {
			const data = linkData(LINK);
			const without = (terms_url: string | null | undefined) =>
				({ ...data, legal: { ...data.legal, terms_url } }) as typeof data;
			given = without('');
			const started = await start(bookingMock({ data: given }), live);
			await toDetails(started);
			fill(started.booking);
			for (const none of [null, undefined, '']) {
				given = without(none);
				await settle();
				expect(started.booking.fields.legal).toBe(true);
				expect(started.booking.error).toBe('');
			}
			given = without(`${BOOKING_ORIGIN}/terms`);
			await settle();
			expect(started.booking.fields.legal).toBe(false);
			expect(started.booking.error).toBe(AGREE);
		});

		describe('a question with no words of its own', () => {
			type Words = { label?: string | null; placeholder?: string | null };
			const NONE: [string, Words][] = [
				['left out', {}],
				['null', { placeholder: null }],
				['empty', { placeholder: '' }]
			];
			const box = (words: Words) =>
				({
					key: 'newsletter',
					type: 'checkbox',
					label: 'Newsletter',
					...words
				}) as (typeof QUESTIONS)[2];
			/** A form at the details whose one question, a box, is ticked. */
			async function ticked(words: Words) {
				given = linkData({ ...LINK, custom_fields: [box(words)] });
				const started = await start(bookingMock({ data: given }), live);
				await toDetails(started);
				fill(started.booking);
				started.booking.setAnswer('newsletter', true);
				flushSync();
				return started;
			}
			const PAIRS = NONE.flatMap(([from, was]) =>
				NONE.filter(([to]) => to !== from).map(
					([to, now]) => [from, to, was, now] as [string, string, Words, Words]
				)
			);

			it.each(PAIRS)(
				'keeps the tick when the words beside the box were %s and are now %s',
				async (_from, _to, was, now) => {
					const { booking } = await ticked(was);
					given = linkData({ ...LINK, custom_fields: [box(now)] });
					await settle();
					expect(booking.fields.answers).toEqual({ newsletter: true });
					expect(booking.error).toBe('');
				}
			);

			it.each([
				['null', 'empty', { label: null }, { label: '' }],
				['empty', 'null', { label: '' }, { label: null }]
			] as [string, string, Words, Words][])(
				'keeps the tick when the question above the box was %s and is now %s',
				async (_from, _to, was, now) => {
					const { booking } = await ticked({ ...was, placeholder: 'Yes please' });
					given = linkData({
						...LINK,
						custom_fields: [box({ ...now, placeholder: 'Yes please' })]
					});
					await settle();
					expect(booking.fields.answers).toEqual({ newsletter: true });
					expect(booking.error).toBe('');
				}
			);

			it.each(NONE)(
				'clears the tick when the words beside the box were %s and are now given',
				async (_from, was) => {
					const { booking } = await ticked(was);
					given = linkData({ ...LINK, custom_fields: [box({ placeholder: 'Yes, and offers' })] });
					await settle();
					expect(booking.fields.answers).toEqual({});
					expect(booking.error).toBe(NOT_TAKEN);
				}
			);

			it.each(NONE)(
				'clears the tick when the words beside the box are taken away: now %s',
				async (_to, now) => {
					const { booking } = await ticked({ placeholder: 'Yes, and offers' });
					given = linkData({ ...LINK, custom_fields: [box(now)] });
					await settle();
					expect(booking.fields.answers).toEqual({});
					expect(booking.error).toBe(NOT_TAKEN);
				}
			);
		});

		it('sends nothing until the box is ticked again, and then names the texts now shown', async () => {
			const { booking, mock } = await answered();
			given = withLegal(NEWER);
			await settle();

			await booking.submit();
			expect(mock.sent).toEqual([]);
			expect(booking.error).toBe(AGREE);

			booking.setLegal(true);
			await booking.submit();
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].legal_acceptance).toEqual({
				terms_accepted: true,
				privacy_acknowledged: true,
				...NEWER
			});
			expect(booking.view).toBe('success');
		});

		it('keeps the legal tick when the texts are the same, and says nothing of a box that was not ticked', async () => {
			const { booking } = await answered();
			given = withLegal({});
			await settle();
			expect(booking.fields.legal).toBe(true);
			expect(booking.error).toBe('');

			booking.setLegal(false);
			given = withLegal(NEWER);
			await settle();
			expect(booking.fields.legal).toBe(false);
			expect(booking.error).toBe('');
		});

		it('says so on the step the visitor has gone back to', async () => {
			const { booking } = await answered();
			booking.back();
			flushSync();
			given = withLegal(NEWER);
			await settle();
			expect(booking.step).toBe('times');
			expect(booking.fields.legal).toBe(false);
			expect(booking.error).toBe(AGREE);
		});

		it('asks for the legal tick again when the form itself reads the link again and the texts have changed', async () => {
			const started = await start();
			await toDetails(started);
			const { booking, mock } = started;
			fill(booking);
			const slot = booking.selectedSlot;

			mock.data = { ...mock.data, legal: { ...mock.data.legal, ...NEWER } };
			booking.retry();
			await settle();
			expect(booking.phase).toBe('ready');
			expect(booking.data?.legal.terms_version).toBe('2027-02-02');
			expect(booking.step).toBe('form');
			expect(booking.selectedSlot).toBe(slot);
			expect(booking.fields.legal).toBe(false);
			expect(booking.error).toBe(AGREE);

			await booking.submit();
			expect(mock.sent).toEqual([]);
			booking.setLegal(true);
			await booking.submit();
			expect(mock.sent[0].legal_acceptance).toMatchObject(NEWER);
		});

		it('keeps the legal tick when the form reads the link again and the texts are the same', async () => {
			const started = await start();
			await toDetails(started);
			fill(started.booking);
			started.booking.retry();
			await settle();
			expect(started.booking.fields.legal).toBe(true);
			expect(started.booking.error).toBe('');
		});

		it('does not touch a request already sent: it goes again with the texts it was sent under', async () => {
			const started = await start(
				bookingMock({ data: linkData(LINK), submit: ['drop', 'drop', 'drop', accepted()] }),
				live
			);
			await toDetails(started);
			const { booking, mock } = started;
			fill(booking);
			await booking.submit();
			expect(booking.sending).toBe('unresolved');

			given = withLegal(NEWER);
			await settle();
			expect(booking.fields.legal).toBe(true);
			await booking.submit();
			expect(mock.sent).toHaveLength(4);
			expect(mock.sent[3]).toEqual(mock.sent[0]);
			expect(mock.sent[3].legal_acceptance).toMatchObject({
				terms_version: '2026-01-01',
				privacy_version: '2026-01-01'
			});
			expect(booking.view).toBe('success');
		});

		it.each([
			['the question', { label: 'Newsletter and offers' }],
			['the words beside the box', { placeholder: 'Yes please, and offers from partners' }]
		])('clears a ticked question when %s changed, and says so', async (_name, change) => {
			const { booking, mock } = await answered();
			given = linkData({
				...LINK,
				custom_fields: [QUESTIONS[0], QUESTIONS[1], { ...QUESTIONS[2], ...change }]
			});
			await settle();
			expect(booking.fields.answers).toEqual({ topic: 'Engines', format: 'Video' });
			expect(booking.error).toBe(NOT_TAKEN);
			expect(booking.fields.legal).toBe(true);
			expect(booking.selectedSlot).not.toBeNull();

			await booking.submit();
			expect(mock.sent[0].answers).toEqual({ topic: 'Engines', format: 'Video' });
		});

		it('keeps a tick whose question reads as it did', async () => {
			const { booking } = await answered();
			given = linkData({
				...LINK,
				custom_fields: [QUESTIONS[0], QUESTIONS[1], { ...QUESTIONS[2], required: true }]
			});
			await settle();
			expect(booking.fields.answers.newsletter).toBe(true);
			expect(booking.error).toBe('');
		});

		it('drops a box left unticked under changed words, and says nothing', async () => {
			const { booking } = await answered();
			booking.setAnswer('newsletter', false);
			given = linkData({
				...LINK,
				custom_fields: [QUESTIONS[0], QUESTIONS[1], { ...QUESTIONS[2], label: 'Offers' }]
			});
			await settle();
			expect(booking.fields.answers).toEqual({ topic: 'Engines', format: 'Video' });
			expect(booking.error).toBe('');
		});

		it.each([
			[
				'words where the question is now a box to tick',
				[{ ...QUESTIONS[0], type: 'checkbox' as const }, QUESTIONS[1], QUESTIONS[2]],
				{ format: 'Video', newsletter: true }
			],
			[
				'a tick where the question now takes words',
				[QUESTIONS[0], QUESTIONS[1], { ...QUESTIONS[2], type: 'text' as const }],
				{ topic: 'Engines', format: 'Video' }
			],
			[
				'a choice where the question now takes words',
				[QUESTIONS[0], { ...QUESTIONS[1], type: 'text' as const }, QUESTIONS[2]],
				{ topic: 'Engines', newsletter: true }
			]
		])('drops %s, says so, and does not send it', async (_name, custom_fields, left) => {
			const { booking, mock } = await answered();
			given = linkData({ ...LINK, custom_fields });
			await settle();
			expect(booking.fields.answers).toEqual(left);
			expect(booking.error).toBe(NOT_TAKEN);

			await booking.submit();
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].answers).toEqual(left);
		});

		it('keeps words and a choice under a question that is worded anew', async () => {
			const { booking } = await answered();
			given = linkData({
				...LINK,
				custom_fields: [
					{ ...QUESTIONS[0], label: 'Your subject', placeholder: 'One line' },
					{ ...QUESTIONS[1], label: 'How shall we record?', type: 'dropdown' as const },
					QUESTIONS[2]
				]
			});
			await settle();
			expect(booking.fields.answers).toEqual({
				topic: 'Engines',
				format: 'Video',
				newsletter: true
			});
			expect(booking.error).toBe('');
		});

		it('says each thing once when a tick, the time and the legal texts have all changed', async () => {
			const { booking } = await answered();
			const data = linkData({
				...LINK,
				duration_minutes: 60,
				custom_fields: [
					QUESTIONS[0],
					{ ...QUESTIONS[1], options: ['Audio'] },
					{ ...QUESTIONS[2], label: 'Offers' }
				]
			});
			given = { ...data, legal: { ...data.legal, ...NEWER } };
			await settle();
			expect(booking.fields.answers).toEqual({ topic: 'Engines' });
			expect(booking.fields.legal).toBe(false);
			expect(booking.error).toBe(`${NOT_TAKEN} ${TAKEN} ${AGREE}`);
		});
	});

	it('starts again when the new data names another link', async () => {
		const { booking } = await answered();
		const other = linkData(LINK);
		given = { ...other, link: { ...other.link, slug: 'second-link' } };
		await settle();
		expect(booking.step).toBe('calendar');
		expect(booking.selectedDate).toBeNull();
		expect(booking.fields.answers).toEqual({});
		expect(booking.error).toBe('');
	});

	it('starts again when the page names another link beside the same data', async () => {
		const { booking } = await answered();
		named = 'test-signal/second-link';
		await settle();
		expect(booking.step).toBe('calendar');
		expect(booking.selectedDate).toBeNull();
		expect(booking.fields.answers).toEqual({});
	});

	it('keeps everything when the page first gives the data the form had read itself', async () => {
		let late = $state.raw<ReturnType<typeof linkData> | null>(null);
		const started = await start(bookingMock(), { initial: () => late });
		await toDetails(started);
		const { booking, mock } = started;
		fill(booking);
		const slot = booking.selectedSlot;
		const reads = mock.requests.length;

		late = linkData();
		await settle();
		expect(booking.data).toBe(late);
		expect(booking.step).toBe('form');
		expect(booking.selectedSlot).toBe(slot);
		expect(mock.requests).toHaveLength(reads);
	});
});

describe('a form taken out of the page while a request is unanswered', () => {
	const keys = (mock: BookingMock) => new Set(mock.sent.map((body) => body.idempotency_key));

	/** A form whose first send has gone unanswered, then taken out for good. Every timer is counted from here. */
	async function removedAfterTheFirstSend(submit: BookingMock['submit']) {
		const started = await start(bookingMock({ submit }), { resendDelays: [1000, 3000] });
		await toDetails(started);
		fill(started.booking);
		vi.useFakeTimers({ now: NOW });
		const answer = started.booking.submit();
		await vi.advanceTimersByTimeAsync(0);
		expect(started.mock.sent).toHaveLength(1);
		stop!();
		stop = undefined;
		return { ...started, answer };
	}

	it('sends the request again under the same key, to the usual limit, and then stops', async () => {
		const { booking, mock, answer, navigated, requested } = await removedAfterTheFirstSend([
			'drop'
		]);
		await vi.advanceTimersByTimeAsync(999);
		expect(mock.sent).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(mock.sent).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(3000);
		await expect(answer).resolves.toBeUndefined();
		expect(mock.sent).toHaveLength(3);
		expect(keys(mock).size).toBe(1);
		expect(mock.sent[2]).toEqual(mock.sent[0]);
		expect(booking.sending).toBe('unresolved');

		// Nothing is left running, and nothing more is sent.
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(mock.sent).toHaveLength(3);
		expect(navigated).toEqual([]);
		expect(requested).toEqual([]);
	});

	it('still takes the visitor to a page on the site the form was on when the request is accepted', async () => {
		const url = `https://${location.hostname}/thanks?showfm_receipt=r1`;
		const { mock, answer, navigated, requested } = await removedAfterTheFirstSend([
			'drop',
			accepted(url)
		]);
		await vi.advanceTimersByTimeAsync(1000);
		await expect(answer).resolves.toBeUndefined();
		expect(mock.sent).toHaveLength(2);
		expect(keys(mock).size).toBe(1);
		expect(navigated).toEqual([url]);
		expect(requested).toEqual([{ receipt: 'rcpt_test_reference', redirecting: true }]);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('goes nowhere when the accepted request names no page, and leaves nothing running', async () => {
		const { booking, mock, answer, navigated } = await removedAfterTheFirstSend([
			'drop',
			accepted()
		]);
		await vi.advanceTimersByTimeAsync(1000);
		await expect(answer).resolves.toBeUndefined();
		expect(mock.sent).toHaveLength(2);
		expect(booking.view).toBe('success');
		expect(navigated).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(mock.sent).toHaveLength(2);
	});

	it('goes nowhere by itself when the accepted request names another site’s page', async () => {
		const { answer, navigated } = await removedAfterTheFirstSend([
			'drop',
			accepted('https://thanks.example.test/after')
		]);
		await vi.advanceTimersByTimeAsync(1000);
		await expect(answer).resolves.toBeUndefined();
		expect(navigated).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('shows nothing of a refusal and leaves nothing running', async () => {
		const { booking, mock, answer } = await removedAfterTheFirstSend([
			'drop',
			refusal(409, 'session_full')
		]);
		await vi.advanceTimersByTimeAsync(1000);
		await expect(answer).resolves.toBeUndefined();
		expect(mock.sent).toHaveLength(2);
		expect(booking.sending).toBe('idle');
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('the words beside a ticked consent', () => {
	const LINK = { allow_additional_guests: true, max_additional_guests: 2 };
	const QUESTION = { key: 'topic', label: 'Topic', type: 'text' as const, placeholder: null };
	/** What the page gives the form, as values a test can change. */
	let language = $state<'en' | 'de' | 'fr'>('en');
	let wording = $state.raw<BookingStrings>(BOOKING_EN);
	beforeEach(() => {
		language = 'en';
		wording = BOOKING_EN;
	});
	const live: Partial<BookingOptions> = { language: () => language, strings: () => wording };
	/** The page turns to German: the form's language and all its words. */
	const german = () => {
		language = 'de';
		wording = BOOKING_DE;
	};

	/** A form at the details with a guest, an answer and both consents ticked. */
	async function consented(submit: BookingMock['submit'] = [accepted()]) {
		const started = await start(
			bookingMock({ data: linkData({ ...LINK, custom_fields: [QUESTION] }), submit }),
			live
		);
		await toDetails(started);
		const { booking } = started;
		fill(booking);
		booking.setAnswer('topic', 'Engines');
		booking.setGuests([{ name: 'Charles Babbage', email: 'charles@example.test' }]);
		booking.setGuestsInformed(true);
		flushSync();
		return started;
	}

	it('asks for the legal tick again in the new language, and says so there', async () => {
		const { booking } = await consented();
		booking.setGuestsInformed(false);
		german();
		await settle();
		expect(booking.fields.legal).toBe(false);
		expect(booking.error).toBe(BOOKING_DE.legalRequired);
	});

	it('asks for the extra guests’ consent again in the new language, and says so there', async () => {
		const { booking } = await consented();
		booking.setLegal(false);
		german();
		await settle();
		expect(booking.fields.guestsInformed).toBe(false);
		expect(booking.error).toBe(BOOKING_DE.error_guests_not_informed);
	});

	it('asks for both again when both were ticked, and says each once', async () => {
		const { booking } = await consented();
		german();
		await settle();
		expect(booking.fields.legal).toBe(false);
		expect(booking.fields.guestsInformed).toBe(false);
		expect(booking.error).toBe(
			`${BOOKING_DE.legalRequired} ${BOOKING_DE.error_guests_not_informed}`
		);
	});

	it.each([
		['its sentence', { legalAgree: 'I accept the {terms} and the {privacy}.' }],
		['the name of the terms', { termsOfService: 'House Rules' }],
		['the name of the privacy policy', { privacyPolicy: 'Data Notice' }]
	])(
		'asks for the legal tick again when the page words %s differently, and leaves the other consent',
		async (_name, change) => {
			const { booking } = await consented();
			wording = { ...BOOKING_EN, ...change };
			await settle();
			expect(booking.fields.legal).toBe(false);
			expect(booking.fields.guestsInformed).toBe(true);
			expect(booking.error).toBe(BOOKING_EN.legalRequired);
		}
	);

	it('asks for the extra guests’ consent again when the page words it differently, and leaves the legal tick', async () => {
		const { booking } = await consented();
		wording = { ...BOOKING_EN, guestsInformed: 'They know, and I may share their addresses.' };
		await settle();
		expect(booking.fields.guestsInformed).toBe(false);
		expect(booking.fields.legal).toBe(true);
		expect(booking.error).toBe(BOOKING_EN.error_guests_not_informed);
	});

	it('clears nothing when the page gives the same words again, other words elsewhere, or a language that reads the same', async () => {
		const { booking } = await consented();
		wording = { ...BOOKING_EN };
		await settle();
		wording = { ...BOOKING_EN, selectTime: 'Pick a time', legalRequired: 'Tick the box, please.' };
		await settle();
		language = 'fr';
		await settle();
		expect(booking.fields.legal).toBe(true);
		expect(booking.fields.guestsInformed).toBe(true);
		expect(booking.error).toBe('');
	});

	it('keeps the step, the day, the time, the name and the answers through a change of language', async () => {
		const { booking, mock } = await consented();
		const slot = booking.selectedSlot;
		const reads = mock.requests.length;
		german();
		await settle();
		expect(booking.step).toBe('form');
		expect(booking.selectedDate).toBe(DAY);
		expect(booking.selectedSlot).toBe(slot);
		expect(booking.fields.name).toBe('Ada Lovelace');
		expect(booking.fields.email).toBe('ada@example.test');
		expect(booking.fields.answers).toEqual({ topic: 'Engines' });
		expect(booking.fields.guests).toEqual([
			{ name: 'Charles Babbage', email: 'charles@example.test' }
		]);
		expect(mock.requests).toHaveLength(reads);
	});

	it('says nothing of boxes that were not ticked', async () => {
		const { booking } = await consented();
		booking.setLegal(false);
		booking.setGuestsInformed(false);
		german();
		await settle();
		expect(booking.error).toBe('');
	});

	it('sends nothing until the boxes are ticked again', async () => {
		const { booking, mock } = await consented();
		german();
		await settle();
		await booking.submit();
		expect(mock.sent).toEqual([]);
		expect(booking.error).toBe(BOOKING_DE.legalRequired);

		booking.setLegal(true);
		booking.setGuestsInformed(true);
		await booking.submit();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].additional_guests_informed).toBe(true);
		expect(mock.sent[0].legal_acceptance.terms_accepted).toBe(true);
		expect(booking.view).toBe('success');
	});

	it('does not touch a request already sent: the ticks wait, and it goes again as it was', async () => {
		const { booking, mock } = await consented(['drop', 'drop', 'drop', accepted()]);
		await booking.submit();
		expect(booking.sending).toBe('unresolved');

		german();
		await settle();
		expect(booking.fields.legal).toBe(true);
		expect(booking.fields.guestsInformed).toBe(true);

		await booking.submit();
		expect(mock.sent).toHaveLength(4);
		expect(mock.sent[3]).toEqual(mock.sent[0]);
		expect(mock.sent[3].additional_guests_informed).toBe(true);
		expect(booking.view).toBe('success');
		expect(booking.error).toBe('');
	});

	it('asks for the ticks again once a request that was waiting is refused', async () => {
		const { booking, mock } = await consented([
			'drop',
			'drop',
			'drop',
			refusal(409, 'session_full')
		]);
		await booking.submit();
		german();
		await settle();
		await booking.submit();
		await settle();
		expect(mock.sent).toHaveLength(4);
		expect(booking.sending).toBe('idle');
		expect(booking.fields.legal).toBe(false);
		expect(booking.fields.guestsInformed).toBe(false);
		expect(booking.error).toBe(
			`${BOOKING_DE.legalRequired} ${BOOKING_DE.error_guests_not_informed}`
		);
	});
});

describe('more than one change in the same turn', () => {
	const QUESTION = {
		key: 'format',
		label: 'Format',
		type: 'dropdown' as const,
		options: ['Audio', 'Video'],
		placeholder: null
	};
	const LINK = {
		custom_fields: [QUESTION],
		allow_additional_guests: true,
		max_additional_guests: 2
	};
	/** What the page gives the form, as values a test can change. */
	let given = $state.raw(linkData(LINK));
	let language = $state<'en' | 'de'>('en');
	let wording = $state.raw<BookingStrings>(BOOKING_EN);
	beforeEach(() => {
		given = linkData(LINK);
		language = 'en';
		wording = BOOKING_EN;
	});
	const live: Partial<BookingOptions> = {
		initial: () => given,
		language: () => language,
		strings: () => wording
	};
	const german = () => {
		language = 'de';
		wording = BOOKING_DE;
	};

	/** A form at the details with a choice, a guest and both consents ticked. */
	async function consented() {
		const started = await start(bookingMock({ data: linkData(LINK) }), live);
		await toDetails(started);
		const { booking } = started;
		fill(booking);
		booking.setAnswer('format', 'Video');
		booking.setGuests([{ name: 'Charles Babbage', email: 'charles@example.test' }]);
		booking.setGuestsInformed(true);
		flushSync();
		return started;
	}

	it('says the consents’ sentences and the time’s when the language changes with data that drops the time', async () => {
		const { booking } = await consented();
		german();
		given = linkData({ ...LINK, duration_minutes: 60 });
		await settle();
		expect(booking.fields.legal).toBe(false);
		expect(booking.fields.guestsInformed).toBe(false);
		expect(booking.selectedSlot).toBeNull();
		expect(booking.error).toBe(
			`${BOOKING_DE.legalRequired} ${BOOKING_DE.error_guests_not_informed} ${BOOKING_DE.error_session_full}`
		);
	});

	it('says the consents’ sentences and the answer’s when the language changes with data that drops a choice', async () => {
		const { booking } = await consented();
		german();
		given = linkData({ ...LINK, custom_fields: [{ ...QUESTION, options: ['Audio'] }] });
		await settle();
		expect(booking.fields.legal).toBe(false);
		expect(booking.fields.guestsInformed).toBe(false);
		expect(booking.fields.answers).toEqual({});
		expect(booking.error).toBe(
			`${BOOKING_DE.legalRequired} ${BOOKING_DE.error_guests_not_informed} ${BOOKING_DE.error_custom_field_invalid_value}`
		);
	});

	it('says the legal sentence once when the language and the legal texts change together', async () => {
		const { booking } = await consented();
		booking.setGuestsInformed(false);
		const data = linkData(LINK);
		german();
		given = { ...data, legal: { ...data.legal, terms_version: '2027-02-02' } };
		await settle();
		expect(booking.fields.legal).toBe(false);
		expect(booking.error).toBe(BOOKING_DE.legalRequired);
	});

	it('says only what the later change did when the two come one after the other', async () => {
		const { booking } = await consented();
		german();
		await settle();
		expect(booking.error).toBe(
			`${BOOKING_DE.legalRequired} ${BOOKING_DE.error_guests_not_informed}`
		);

		given = linkData({ ...LINK, duration_minutes: 60 });
		await settle();
		expect(booking.error).toBe(BOOKING_DE.error_session_full);
	});
});
