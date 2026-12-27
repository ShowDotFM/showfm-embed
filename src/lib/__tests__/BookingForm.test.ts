/**
 * The booking form as a guest meets it, in jsdom: the roles and names of
 * each step, every kind of field, the sections and their chips, what the
 * form says when something is refused, each whole-form state with its link
 * to the booking page, and the events it sends. jest-axe runs on every
 * state. Layout, focus and the keyboard are in tests/browser/booking.spec.ts.
 *
 * jsdom applies no styles, so what one layout hides is still found here:
 * a control that both layouts draw is taken with `first()`.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { axe } from 'jest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BookingForm from '../booking/BookingForm.svelte';
import { BOOKING_DE, BOOKING_EN, BOOKING_FR } from '../booking/strings';
import { TIME_FORMAT_KEY } from '../booking/time';
import type { BookingLinkData } from '../booking/types';
import {
	BOOKING_ORIGIN,
	DAY,
	NOW,
	accepted,
	bookingMock,
	linkData,
	mockFetch,
	openDays,
	refusal,
	type BookingMock
} from '../../../tests/fixtures/booking-host';

process.env.TZ = 'Europe/London';

const PAGE_URL = `${BOOKING_ORIGIN}/test-signal/guest-interview`;
const first = <T>(list: T[]): T => list[0];

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: NOW });
	localStorage.clear();
	// The visitor is on the page. (jsdom's document says it has the focus only
	// while one of its elements does; a page in a browser has it either way.)
	vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

type Props = Record<string, unknown>;

/** Draws the form against `mock` and waits for the link to load. */
async function draw(mock: BookingMock = bookingMock(), props: Props = {}) {
	const view = render(BookingForm, {
		props: {
			link: 'test-signal/guest-interview',
			host: BOOKING_ORIGIN,
			fetch: mockFetch(mock),
			...props
		}
	});
	const root = view.container.querySelector<HTMLElement>('.bk')!;
	await waitFor(() => expect(root.dataset.phase).not.toBe('loading'));
	return { ...view, root, mock };
}

/** Draws the form and waits for the month's days. */
async function open(mock: BookingMock = bookingMock(), props: Props = {}) {
	const drawn = await draw(mock, props);
	await screen.findByText('Choose an available date.');
	return drawn;
}

const dayButton = (root: HTMLElement, day = DAY) =>
	root.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)!;

/** Picks the test day and 9:00, and opens the details. */
async function toDetails(mock: BookingMock = bookingMock(), props: Props = {}) {
	const drawn = await open(mock, props);
	await fireEvent.click(dayButton(drawn.root));
	await fireEvent.click(await screen.findByRole('button', { name: '9:00 AM' }));
	await fireEvent.click(screen.getByRole('button', { name: 'Confirm 9:00 AM' }));
	await screen.findByRole('heading', { name: 'Enter your details' });
	return drawn;
}

async function type(field: HTMLElement, value: string) {
	await fireEvent.input(field, { target: { value } });
}

/** Fills in the name, the email and the legal acceptance. */
async function fill() {
	await type(screen.getByRole('textbox', { name: 'Name' }), 'Ada Lovelace');
	await type(screen.getByRole('textbox', { name: 'Email' }), 'ada@example.test');
	await fireEvent.click(screen.getByRole('checkbox', { name: /^I agree to the/ }));
}

const send = (name: string | RegExp = 'Schedule Interview') =>
	fireEvent.click(screen.getByRole('button', { name }));

const fallbackLink = () => screen.getByRole('link', { name: 'Open the booking page' });

/** The rows of extra guests (the link's facts are a list too). */
const guestRows = () => [...document.querySelectorAll<HTMLElement>('.fd-guest')];
const guestRow = () => {
	expect(guestRows()).toHaveLength(1);
	return guestRows()[0];
};

/** A link that asks for the check before a request, or requires it. */
function checking(required: boolean, submit: BookingMock['submit'] = [accepted()]) {
	const mock = bookingMock({ submit });
	mock.data = { ...mock.data, check: { ...mock.data.check, request: true, required } };
	return mock;
}
/** The frame the form puts the check page in, once it is drawn. */
const checkFrame = () =>
	waitFor(() => {
		const frame = document.querySelector<HTMLIFrameElement>('iframe');
		expect(frame).not.toBeNull();
		return frame!;
	});
/** A message as the page hears it from the check page in `frame`. */
function checkSays(frame: HTMLIFrameElement, type: string, more: object = {}) {
	window.dispatchEvent(
		new MessageEvent('message', {
			data: { source: 'showfm-check', contract: 1, type, ...more },
			origin: BOOKING_ORIGIN,
			source: frame.contentWindow
		})
	);
}

/** Waits for the form's alert to say `sentence`: a state of the whole form, or a warning after a request. */
const alertSays = (sentence: string) =>
	waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(sentence));

/** The form's one line about a request (it is in the page, empty, until there is something to say). */
const requestLine = () => document.querySelector<HTMLElement>('.fd-error')!;
/** The form's own status line, which is read out and not seen. */
const statusLine = () => document.querySelector<HTMLElement>('p.bk-vh[role="status"]')!;
const SENT_WORDS =
	'Booking Request Sent! Your booking request has been submitted. The host will review and confirm shortly.';
/** Waits for that line to say `sentence`: as a status, once on the page, with no alert. */
const formSays = (sentence: string) =>
	waitFor(() => {
		expect(requestLine()).toHaveTextContent(sentence);
		expect(requestLine()).toHaveAttribute('role', 'status');
		expect(screen.getAllByText(sentence, { exact: false })).toHaveLength(1);
		expect(screen.queryByRole('alert')).toBeNull();
	});

describe('the calendar step', () => {
	it('names the link and the show, and says how long and where', async () => {
		await open(
			bookingMock({ data: linkData({ description: 'A conversation.', meeting_platform: 'zoom' }) })
		);
		expect(screen.getByRole('heading', { level: 1, name: 'Guest interview' })).toBeInTheDocument();
		expect(screen.getByText('Test Signal')).toBeInTheDocument();
		expect(screen.getByText('30 min')).toBeInTheDocument();
		expect(screen.getByText('Zoom')).toBeInTheDocument();
		expect(screen.getByText('A conversation.')).toBeInTheDocument();
		const cover = screen.getByRole('img', { name: 'Test Signal' });
		expect(cover).toHaveAttribute('src', 'https://media.example.test/cover.png');
		expect(cover).toHaveAttribute('referrerpolicy', 'no-referrer');
		expect(fallbackLink()).toHaveAttribute('referrerpolicy', 'no-referrer');
		expect(
			screen.getByRole('heading', { level: 2, name: 'Select a date & time' })
		).toBeInTheDocument();
	});

	it.each([
		[null, 'Video Call'],
		['custom', 'Video Call'],
		['google_meet', 'Google Meet'],
		['riverside', 'Riverside'],
		['squadcast', 'SquadCast'],
		['descript_rooms', 'Descript Rooms'],
		['zencastr', 'Zencastr'],
		['in_person', 'In person'],
		['something_new', 'Video Call']
	])('names the platform %s as %s', async (meeting_platform, label) => {
		await open(bookingMock({ data: linkData({ meeting_platform }) }));
		expect(screen.getByText(label)).toBeInTheDocument();
	});

	it('shows the show’s initial when it has no cover', async () => {
		const mock = bookingMock();
		mock.data = { ...mock.data, show: { ...mock.data.show, cover_image_url: null } };
		const { root } = await open(mock);
		expect(root.querySelector('img')).toBeNull();
		expect(root.querySelector('.bk-initial')).toHaveTextContent('T');
	});

	describe('a cover that does not load', () => {
		const OTHER = 'https://media.example.test/other.png';
		const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
		const cover = (root: HTMLElement) => root.querySelector<HTMLImageElement>('img.bk-cover');

		it('gives way to the show’s initial', async () => {
			const { root } = await open();
			await fireEvent.error(cover(root)!);
			expect(root.querySelector('img')).toBeNull();
			const initial = root.querySelector('.bk-initial')!;
			expect(initial).toHaveTextContent('T');
			expect(initial).toHaveAttribute('aria-hidden', 'true');
			expect(initial).toHaveClass('bk-cover');
			// The show is still named beside it.
			expect(screen.getByText('Test Signal')).toBeInTheDocument();
			expect(await axe(root)).toHaveNoViolations();
		});

		it('keeps a cover that loads, and draws no initial while it loads', async () => {
			const { root } = await open();
			const image = cover(root)!;
			expect(root.querySelector('.bk-initial')).toBeNull();
			await tick();
			expect(root.querySelector('.bk-initial')).toBeNull();
			await fireEvent.load(image);
			await tick();
			expect(cover(root)).toBe(image);
			expect(root.querySelector('.bk-initial')).toBeNull();
		});

		it('asks for nothing more while the cover is still loading', async () => {
			const made = vi.spyOn(document, 'createElement');
			const { root } = await open();
			made.mockClear();
			await tick();
			expect(made.mock.calls.filter(([name]) => name === 'img')).toEqual([]);
			expect(cover(root)).not.toBeNull();
		});

		it('asks for nothing more when the cover fails after the form began to listen', async () => {
			const made = vi.spyOn(document, 'createElement');
			const { root } = await open();
			made.mockClear();
			// The image has failed and its event has yet to come.
			vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
			await tick();
			expect(made.mock.calls.filter(([name]) => name === 'img')).toEqual([]);
			await fireEvent.error(cover(root)!);
			await tick();
			expect(made.mock.calls.filter(([name]) => name === 'img')).toEqual([]);
			expect(root.querySelector('.bk-initial')).toHaveTextContent('T');
		});

		it('takes a failure for the address the image itself holds, not for another the form has', async () => {
			const { root } = await open();
			const image = cover(root)!;
			// The error of an address that is not the form's cover.
			image.setAttribute('src', OTHER);
			await fireEvent.error(image);
			expect(cover(root)).toBe(image);
			expect(root.querySelector('.bk-initial')).toBeNull();
			// The error of the cover's own address.
			image.setAttribute('src', 'https://media.example.test/cover.png');
			await fireEvent.error(image);
			expect(cover(root)).toBeNull();
			expect(root.querySelector('.bk-initial')).toHaveTextContent('T');
		});

		it('tries a new address after one failed', async () => {
			const mock = bookingMock();
			const { root, rerender } = await open(mock);
			await fireEvent.error(cover(root)!);
			expect(cover(root)).toBeNull();
			mock.data = { ...mock.data, show: { ...mock.data.show, cover_image_url: OTHER } };
			await rerender({ link: 'test-signal/another-link' });
			await waitFor(() => expect(cover(root)).toHaveAttribute('src', OTHER));
			expect(root.querySelector('.bk-initial')).toBeNull();
			// And that one can fail in its turn.
			await fireEvent.error(cover(root)!);
			expect(cover(root)).toBeNull();
			expect(root.querySelector('.bk-initial')).toHaveTextContent('T');
		});

		describe('before the form could hear it, as in markup drawn on a server', () => {
			/** The images the form makes off the page. */
			let asked: HTMLImageElement[];
			beforeEach(() => {
				// A browser's image that has failed: complete, with nothing to draw.
				vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
				asked = [];
				const make = document.createElement.bind(document);
				vi.spyOn(document, 'createElement').mockImplementation(((name: string) => {
					const element = make(name);
					if (name === 'img') asked.push(element as HTMLImageElement);
					return element;
				}) as typeof document.createElement);
			});

			it('asks for the address once more, sending no referrer, and draws the initial when that fails', async () => {
				const { root } = await open();
				asked = [];
				await tick();
				expect(asked).toHaveLength(1);
				expect(asked[0]).toHaveAttribute('src', 'https://media.example.test/cover.png');
				expect(asked[0]).toHaveAttribute('referrerpolicy', 'no-referrer');
				expect(asked[0].isConnected).toBe(false);
				// Until it answers, the cover stays.
				expect(cover(root)).not.toBeNull();
				await fireEvent.error(asked[0]);
				expect(cover(root)).toBeNull();
				expect(root.querySelector('.bk-initial')).toHaveTextContent('T');
			});

			it('keeps the cover when the address answers', async () => {
				const { root } = await open();
				asked = [];
				await tick();
				expect(asked).toHaveLength(1);
				await fireEvent.load(asked[0]);
				expect(cover(root)).not.toBeNull();
				expect(root.querySelector('.bk-initial')).toBeNull();
			});

			it('makes the image on the page load again when the address answers: its address is taken away and given back', async () => {
				const { root } = await open();
				const image = cover(root)!;
				const calls: string[] = [];
				const remove = image.removeAttribute.bind(image);
				const set = image.setAttribute.bind(image);
				image.removeAttribute = (name) => (calls.push(`remove ${name}`), remove(name));
				image.setAttribute = (name, value) => (
					calls.push(`set ${name} ${value}`),
					set(name, value)
				);
				asked = [];
				await tick();
				expect(calls).toEqual([]);
				await fireEvent.load(asked[0]);
				expect(calls).toEqual(['remove src', 'set src https://media.example.test/cover.png']);
				// The same image, in its place, and nothing asked a third time off the page.
				expect(cover(root)).toBe(image);
				expect(image).toHaveAttribute('src', 'https://media.example.test/cover.png');
				expect(root.querySelector('.bk-initial')).toBeNull();
				await tick();
				expect(asked).toHaveLength(1);
				// It is still heard: a failure now draws the initial.
				await fireEvent.error(image);
				expect(cover(root)).toBeNull();
				expect(root.querySelector('.bk-initial')).toHaveTextContent('T');
			});

			it('takes no answer about an address the form has left', async () => {
				const FIRST = 'https://media.example.test/cover.png';
				const data = bookingMock().data;
				const withCover = (address: string) => ({
					...data,
					show: { ...data.show, cover_image_url: address }
				});
				// The page hands the form its data, as a Svelte app does, and changes the cover.
				const view = render(BookingForm, {
					props: {
						initial: withCover(FIRST),
						host: BOOKING_ORIGIN,
						fetch: mockFetch(bookingMock())
					}
				});
				const root = view.container;
				const image = cover(root)!;
				asked = [];
				await tick();
				expect(asked).toHaveLength(1);
				await view.rerender({ initial: withCover(OTHER) });
				expect(cover(root)).toBe(image);
				expect(image).toHaveAttribute('src', OTHER);
				// The first address fails, late: the new cover stays, and the first is not marked.
				await fireEvent.error(asked[0]);
				expect(cover(root)).toBe(image);
				await view.rerender({ initial: withCover(FIRST) });
				expect(cover(root)).toBe(image);
				expect(image).toHaveAttribute('src', FIRST);
				expect(root.querySelector('.bk-initial')).toBeNull();
				// Nor does a late load of it touch the image.
				await view.rerender({ initial: withCover(OTHER) });
				const touched = vi.spyOn(image, 'removeAttribute');
				await fireEvent.load(asked[0]);
				expect(touched).not.toHaveBeenCalled();
				expect(cover(root)).toBe(image);
				expect(image).toHaveAttribute('src', OTHER);
			});

			it('asks nothing when the cover’s own error came first', async () => {
				const { root } = await open();
				asked = [];
				await fireEvent.error(cover(root)!);
				await tick();
				expect(asked).toEqual([]);
				expect(root.querySelector('.bk-initial')).toHaveTextContent('T');
			});
		});
	});

	it('draws a month from Monday, with a button for each of its days', async () => {
		const { root } = await open();
		expect(screen.getByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
		expect(root.querySelectorAll('[data-day]')).toHaveLength(31);
		const saturday = screen.getByRole('button', { name: 'Saturday, December 26, 2026' });
		expect(saturday).toBe(dayButton(root));
		expect(saturday).toBeEnabled();
		expect(saturday).toHaveAttribute('aria-pressed', 'false');
		// Today and the days before it have no times.
		expect(screen.getByRole('button', { name: 'Monday, December 21, 2026' })).toBeDisabled();
		expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
		expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
	});

	it('lets Tab reach one day only', async () => {
		const { root } = await open();
		const reachable = [...root.querySelectorAll('[data-day]')].filter(
			(day) => day.getAttribute('tabindex') === '0'
		);
		expect(reachable).toHaveLength(1);
		expect(reachable[0]).toHaveAttribute('data-day', '2026-12-22');
	});

	it('says when a month has no days to offer', async () => {
		await draw(bookingMock({ dates: () => [] }));
		expect(
			await screen.findByText('No available dates this month. Try another month.')
		).toHaveAttribute('role', 'status');
	});

	it('changes month, and forgets the day', async () => {
		const { root } = await open();
		await fireEvent.click(dayButton(root));
		await screen.findByRole('button', { name: '9:00 AM' });
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		expect(await screen.findByRole('heading', { name: 'January 2027' })).toBeInTheDocument();
		expect(root.dataset.step).toBe('calendar');
		expect(screen.queryByRole('button', { name: '9:00 AM' })).toBeNull();
		expect(screen.getByText('Select a date to see available times.')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
	});

	it('turns the month with Page Down and Page Up, and the focus lands on a day each time', async () => {
		const { root } = await open();
		const key = (name: string) =>
			fireEvent.keyDown(document.activeElement!, { key: name, bubbles: true });
		dayButton(root, '2026-12-22').focus();
		await key('PageDown');
		await screen.findByRole('heading', { name: 'January 2027' });
		await waitFor(() => expect(dayButton(root, '2027-01-01')).toHaveFocus());
		// Back again, and forward again: the focus is never left behind.
		await key('PageUp');
		await screen.findByRole('heading', { name: 'December 2026' });
		await waitFor(() => expect(dayButton(root, '2026-12-22')).toHaveFocus());
		await key('PageDown');
		await screen.findByRole('heading', { name: 'January 2027' });
		await waitFor(() => expect(dayButton(root, '2027-01-01')).toHaveFocus());
	});

	it('puts the focus on the month button when the keyboard turns to a month with no days', async () => {
		const mock = bookingMock({
			dates: (year, month) => (month === 12 ? ['2026-12-22', '2026-12-23'] : [])
		});
		const { root } = await open(mock);
		dayButton(root, '2026-12-22').focus();
		await fireEvent.keyDown(document.activeElement!, { key: 'PageDown', bubbles: true });
		await screen.findByText('No available dates this month. Try another month.');
		await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus());
		// The pointer's month buttons leave the focus where it is.
		await fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
		await screen.findByText('Choose an available date.');
		expect(dayButton(root, '2026-12-22')).not.toHaveFocus();
	});

	it('offers a retry when the days cannot be read', async () => {
		const mock = bookingMock({ month: 'drop' });
		await draw(mock);
		const retry = await screen.findByRole('button', { name: 'Retry availability' });
		expect(
			screen.getByText('Unable to load available dates. Please try again.')
		).toBeInTheDocument();
		mock.month = undefined;
		await fireEvent.click(retry);
		expect(await screen.findByText('Choose an available date.')).toBeInTheDocument();
	});

	it('gives the focus of a pressed "Retry availability" to the name of the month', async () => {
		const mock = bookingMock({ month: 'drop' });
		await draw(mock);
		const retry = await screen.findByRole('button', { name: 'Retry availability' });
		const month = screen.getByRole('heading', { name: 'December 2026' });
		// Not a stop of the keyboard until it is sent there.
		expect(month).not.toHaveAttribute('tabindex');
		mock.month = undefined;
		retry.focus();
		await fireEvent.click(retry);
		expect(month).toHaveFocus();
		expect(month).toHaveAttribute('tabindex', '-1');
		expect(await screen.findByText('Choose an available date.')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Retry availability' })).toBeNull();
	});

	it('gives the focus of a month button that its press turned off to the other one', async () => {
		const until = '2027-01-31';
		const mock = bookingMock({
			data: linkData({
				max_advance_days: 40,
				bookable: { from: null, until, state: 'open', opening_month: null }
			}),
			dates: (year, month) => openDays(year, month).filter((day) => day <= until)
		});
		await draw(mock);
		await screen.findByText('Choose an available date.');
		const next = screen.getByRole('button', { name: 'Next' });
		const previous = screen.getByRole('button', { name: 'Previous' });
		for (let turns = 0; turns < 4 && !next.hasAttribute('disabled'); turns++) {
			next.focus();
			await fireEvent.click(next);
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		expect(next).toBeDisabled();
		expect(previous).toHaveFocus();
		// A press without the focus moves none.
		const outside = document.createElement('button');
		document.body.append(outside);
		for (let turns = 0; turns < 4 && !previous.hasAttribute('disabled'); turns++) {
			outside.focus();
			await fireEvent.click(previous);
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		expect(previous).toBeDisabled();
		expect(outside).toHaveFocus();
		outside.remove();
	});

	it.each([
		[
			'upcoming',
			{
				from: '2027-02-01',
				until: null,
				state: 'upcoming',
				opening_month: { year: 2027, month: 2 }
			},
			'This link takes bookings from 1 February 2027 (Europe/London).'
		],
		[
			'upcoming with an end',
			{
				from: '2027-02-01',
				until: '2027-03-31',
				state: 'upcoming',
				opening_month: { year: 2027, month: 2 }
			},
			'This link takes bookings from 1 February 2027 to 31 March 2027 (Europe/London).'
		],
		[
			'open until a day',
			{ from: null, until: '2027-01-15', state: 'open', opening_month: null },
			'This link takes bookings until 15 January 2027 (Europe/London).'
		]
	])('shows the notice for a link that is %s', async (_name, bookable, notice) => {
		await draw(bookingMock({ data: linkData({ bookable } as Partial<BookingLinkData['link']>) }));
		expect(await screen.findByText(notice)).toHaveAttribute('role', 'status');
		expect(screen.getByRole('heading', { name: 'Select a date & time' })).toBeInTheDocument();
	});

	it('shows the notice and no calendar for a link whose bookings have ended', async () => {
		const { root, container } = await draw(
			bookingMock({
				data: linkData({
					bookable: { from: null, until: '2026-12-01', state: 'ended', opening_month: null }
				})
			})
		);
		expect(
			screen.getByText('This link stopped taking bookings after 1 December 2026 (Europe/London).')
		).toBeInTheDocument();
		expect(screen.queryByRole('heading', { name: 'Select a date & time' })).toBeNull();
		expect(root.querySelector('[data-day]')).toBeNull();
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		expect(await axe(container)).toHaveNoViolations();
	});
});

describe('the chosen day, said to a screen reader', () => {
	const SAID = 'Selected date: Saturday, December 26, 2026';
	/** Every line of the form a screen reader follows, with what each says. */
	const lines = (root: HTMLElement) =>
		[...root.querySelectorAll('[role="status"], [role="alert"]')].map(
			(line) => line.textContent?.trim() ?? ''
		);
	/** Counts the times the status line's words change from here on. */
	function changes() {
		const seen: string[] = [];
		const observer = new MutationObserver(() => seen.push(statusLine().textContent ?? ''));
		observer.observe(statusLine(), { childList: true, characterData: true, subtree: true });
		return { seen, stop: () => observer.disconnect() };
	}

	it('says nothing before a day is chosen', async () => {
		await open();
		expect(statusLine().textContent).toBe('');
	});

	it('says the day at the press, in the form’s own polite line, which is not drawn', async () => {
		const { root } = await open();
		await fireEvent.click(dayButton(root));
		const line = statusLine();
		expect(line.textContent).toBe(SAID);
		// A status line is polite and read whole.
		expect(line).toHaveAttribute('role', 'status');
		expect(line).not.toHaveAttribute('aria-live', 'assertive');
		expect(line).toHaveClass('bk-vh');
		expect(root.contains(line)).toBe(true);
		expect(await axe(root)).toHaveNoViolations();
	});

	it('says it once: before the count of times, which has its own line and does not repeat the day', async () => {
		const { root } = await open();
		const { seen, stop } = changes();
		await fireEvent.click(dayButton(root));
		// The day's times have not answered yet.
		expect(lines(root).filter((text) => text === SAID)).toHaveLength(1);
		expect(lines(root).some((text) => /times? available/.test(text))).toBe(false);
		await screen.findByRole('button', { name: '9:00 AM' });
		await waitFor(() => expect(lines(root)).toContain('11 times available'));
		stop();
		// One change of the status line for the choice, and none when the times came.
		expect(seen).toEqual([SAID]);
		expect(statusLine().textContent).toBe(SAID);
		expect(lines(root).filter((text) => text.includes('December 26'))).toEqual([SAID]);
		expect(lines(root).filter((text) => text.includes('Selected date'))).toHaveLength(1);
	});

	it('writes the day to the page before the times open', async () => {
		const { root } = await open();
		// Each change to the form, in the order it was made.
		const order: string[] = [];
		const observer = new MutationObserver((records) => {
			for (const record of records) {
				const target =
					record.target instanceof Element ? record.target : record.target.parentElement!;
				if (target.closest('.bk-vh')) order.push('the status line');
				for (const node of record.addedNodes) {
					if (node instanceof Element && (node.matches('.ts') || node.querySelector('.ts'))) {
						order.push('the times');
					}
				}
			}
		});
		observer.observe(root, { childList: true, characterData: true, subtree: true });
		await fireEvent.click(dayButton(root));
		await screen.findByRole('button', { name: '9:00 AM' });
		observer.disconnect();
		expect(order.filter((what) => what === 'the status line')).toHaveLength(1);
		expect(order.indexOf('the times')).toBeGreaterThan(-1);
		expect(order.indexOf('the status line')).toBeLessThan(order.indexOf('the times'));
	});

	it('says the next day that is chosen, once', async () => {
		const { root } = await open(bookingMock(), { wide: true });
		await fireEvent.click(dayButton(root));
		await screen.findAllByRole('button', { name: '9:00 AM' });
		const { seen, stop } = changes();
		await fireEvent.click(dayButton(root, '2026-12-28'));
		await waitFor(() => expect(statusLine().textContent).toContain('December 28'));
		await screen.findAllByRole('button', { name: '9:00 AM' });
		stop();
		expect(seen).toEqual(['Selected date: Monday, December 28, 2026']);
	});

	it('says nothing when the month turns', async () => {
		const { root } = await open(bookingMock(), { wide: true });
		await fireEvent.click(dayButton(root));
		await screen.findAllByRole('button', { name: '9:00 AM' });
		const { seen, stop } = changes();
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		await waitFor(() => expect(root.querySelector('[data-day="2027-01-04"]')).not.toBeNull());
		stop();
		// The last day's sentence is taken away, and no sentence takes its place.
		expect(seen.filter(Boolean)).toEqual([]);
		expect(statusLine().textContent).toBe('');
		expect(lines(root).some((text) => text.includes('Selected date'))).toBe(false);
	});

	it('keeps the times of a chosen day that is pressed a second time, and says nothing again', async () => {
		const { root, mock } = await open(bookingMock(), { wide: true });
		await fireEvent.click(dayButton(root));
		await screen.findAllByRole('button', { name: '9:00 AM' });
		const { seen, stop } = changes();
		await fireEvent.click(dayButton(root));
		await new Promise((resolve) => setTimeout(resolve, 30));
		stop();
		expect(seen).toEqual([]);
		expect(statusLine().textContent).toBe(SAID);
		expect(dayButton(root)).toHaveAttribute('aria-pressed', 'true');
		// The times are still there, counted, with nothing loading.
		expect(screen.getAllByRole('button', { name: '9:00 AM' }).length).toBeGreaterThan(0);
		expect(lines(root)).toContain('11 times available');
		expect(lines(root)).not.toContain('Finding times…');
		expect(mock.requests.filter((request) => request.includes('/availability/day?'))).toHaveLength(
			1
		);
	});

	it('does not say it again when the language changes, and does not leave it in the old language', async () => {
		const { root, rerender } = await open();
		await fireEvent.click(dayButton(root));
		await screen.findByRole('button', { name: '9:00 AM' });
		const { seen, stop } = changes();
		await rerender({ lang: 'de' });
		await screen.findByRole('button', { name: '9:00' });
		stop();
		// The line is emptied, which says nothing; no sentence takes its place.
		expect(seen.filter(Boolean)).toEqual([]);
		expect(statusLine().textContent).toBe('');
		expect(lines(root).some((text) => /Selected date|Ausgewähltes Datum/.test(text))).toBe(false);
	});

	it.each([
		['de', 'Ausgewähltes Datum: Samstag, 26. Dezember 2026'],
		['fr', 'Date sélectionnée : samedi 26 décembre 2026']
	])('says it in %s', async (lang, said) => {
		const { root } = await draw(bookingMock(), { lang });
		await waitFor(() => expect(dayButton(root)).not.toBeNull());
		await waitFor(() => expect(dayButton(root)).toBeEnabled());
		await fireEvent.click(dayButton(root));
		expect(statusLine().textContent).toBe(said);
	});

	it('says it in a site’s own words', async () => {
		const { root } = await open(bookingMock(), { strings: { dateSelected: 'You chose {date}.' } });
		await fireEvent.click(dayButton(root));
		expect(statusLine().textContent).toBe('You chose Saturday, December 26, 2026.');
	});

	it('changes nothing that is drawn: the calendar’s days keep their names and their pressed state', async () => {
		const { root } = await open();
		const day = dayButton(root);
		expect(day).toHaveAttribute('aria-label', 'Saturday, December 26, 2026');
		expect(day).toHaveAttribute('aria-pressed', 'false');
		expect(day.localName).toBe('button');
		await fireEvent.click(day);
		expect(statusLine().textContent).toBe(SAID);
	});
});

describe('the times step', () => {
	it('lists the day’s times as toggle buttons, and counts them', async () => {
		const { root } = await open();
		await fireEvent.click(dayButton(root));
		expect(root.dataset.step).toBe('times');
		expect(dayButton(root)).toHaveAttribute('aria-pressed', 'true');
		expect(first(screen.getAllByRole('heading', { name: 'Select a time' }))).toBeInTheDocument();
		expect(screen.getByText('Saturday 26 December 2026')).toBeInTheDocument();
		expect(screen.getByRole('heading', { name: 'Sat 26 Dec' })).toBeInTheDocument();
		const nine = await screen.findByRole('button', { name: '9:00 AM' });
		expect(first(screen.getAllByText('11 times available'))).toHaveAttribute('role', 'status');
		const times = screen
			.getAllByRole('button')
			.filter((button) => /^\d{1,2}:\d{2} (AM|PM)$/.test(button.textContent!.trim()));
		expect(times).toHaveLength(11);
		expect(times.at(-1)).toHaveTextContent('2:00 PM');

		const confirm = screen.getByRole('button', { name: 'Select a time' });
		expect(confirm).toBeDisabled();
		expect(nine).toHaveAttribute('aria-pressed', 'false');
		await fireEvent.click(nine);
		expect(nine).toHaveAttribute('aria-pressed', 'true');
		expect(screen.getByRole('button', { name: 'Confirm 9:00 AM' })).toBeEnabled();
		expect(screen.getByText('30 min · UK, Ireland Time')).toBeInTheDocument();
		// A wide form names the chosen time beside the link's details.
		expect(screen.getByText('9:00 AM - 9:30 AM')).toBeInTheDocument();
	});

	it('counts one time in the singular', async () => {
		const mock = bookingMock();
		mock.day = {
			status: 200,
			body: {
				data: { slots: [{ start: `${DAY}T09:00:00.000Z`, end: `${DAY}T09:30:00.000Z` }] }
			}
		};
		const { root } = await open(mock);
		await fireEvent.click(dayButton(root));
		expect(first(await screen.findAllByText('1 time available'))).toBeInTheDocument();
	});

	it('says when a day has no times', async () => {
		const mock = bookingMock();
		mock.day = { status: 200, body: { data: { slots: [] } } };
		const { root } = await open(mock);
		await fireEvent.click(dayButton(root));
		expect(await screen.findByText('No available times for this date')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Select a time' })).toBeDisabled();
	});

	it('offers a retry when the times cannot be read', async () => {
		const mock = bookingMock({ day: 'drop' });
		const { root } = await open(mock);
		await fireEvent.click(dayButton(root));
		const retry = await screen.findByRole('button', { name: 'Retry times' });
		expect(
			first(screen.getAllByText('Unable to load times. Please try again.'))
		).toBeInTheDocument();
		mock.day = undefined;
		await fireEvent.click(retry);
		expect(await screen.findByRole('button', { name: '9:00 AM' })).toBeInTheDocument();
	});

	it('gives the focus of a pressed "Retry times" to a heading over the times', async () => {
		const mock = bookingMock({ day: 'drop' });
		const { root } = await open(mock);
		await fireEvent.click(dayButton(root));
		const retry = await screen.findByRole('button', { name: 'Retry times' });
		mock.day = undefined;
		retry.focus();
		await fireEvent.click(retry);
		expect(document.activeElement).toHaveAttribute('data-focus', 'times');
		expect(await screen.findByRole('button', { name: '9:00 AM' })).toBeInTheDocument();
		expect(document.activeElement).toHaveAttribute('data-focus', 'times');
	});

	it('goes back to the calendar and forgets the day', async () => {
		const { root } = await open();
		await fireEvent.click(dayButton(root));
		await screen.findByRole('button', { name: '9:00 AM' });
		await fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
		expect(root.dataset.step).toBe('calendar');
		expect(dayButton(root)).toHaveAttribute('aria-pressed', 'false');
		expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
	});
});

describe('the 12 or 24 hour switch', () => {
	it('is a named group of two radios, and rewrites every time', async () => {
		const { root, mock } = await open();
		await fireEvent.click(dayButton(root));
		await screen.findByRole('button', { name: '9:00 AM' });
		const group = first(screen.getAllByRole('group', { name: 'Time format' }));
		const twelve = within(group).getByRole('radio', { name: '12h' });
		const twentyFour = within(group).getByRole('radio', { name: '24h' });
		expect(twelve).toBeChecked();
		expect(localStorage.length).toBe(0);

		await fireEvent.click(twentyFour);
		expect(twentyFour).toBeChecked();
		expect(await screen.findByRole('button', { name: '9:00' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: '14:00' })).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: '9:00 AM' })).toBeNull();
		expect(localStorage.getItem(TIME_FORMAT_KEY)).toBe('24h');

		await fireEvent.click(screen.getByRole('button', { name: '9:00' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Confirm 9:00' }));
		await fill();
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(mock.sent[0].time_format).toBe('24h');
		expect(screen.getByText(/9:00 - 9:30 · UK, Ireland Time/)).toBeInTheDocument();
	});

	it('stores nothing until it is pressed, whatever else the guest does', async () => {
		const set = vi.spyOn(Storage.prototype, 'setItem');
		await toDetails();
		await fill();
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(set).not.toHaveBeenCalled();
		expect(localStorage.length).toBe(0);
		expect(sessionStorage.length).toBe(0);
		expect(document.cookie).toBe('');
	});

	it('opens on a returning visitor’s choice', async () => {
		localStorage.setItem(TIME_FORMAT_KEY, '24h');
		const { root } = await open();
		await fireEvent.click(dayButton(root));
		expect(await screen.findByRole('button', { name: '9:00' })).toBeInTheDocument();
	});
});

describe('the time zone chooser', () => {
	it('opens as a named dialog with a search, and lists zones with their time', async () => {
		await open();
		await fireEvent.click(first(screen.getAllByRole('button', { name: /Change time zone$/ })));
		const dialog = screen.getByRole('dialog', { name: 'Choose your time zone' });
		expect(within(dialog).getByRole('textbox', { name: 'Search time zones' })).toBeInTheDocument();
		expect(within(dialog).getByRole('group', { name: 'US/Canada' })).toBeInTheDocument();
		const london = within(dialog).getByRole('button', { name: /^UK, Ireland, Lisbon Time/ });
		expect(london).toHaveAttribute('aria-pressed', 'true');
		expect(london).toHaveTextContent('10:00 AM GMT');
		expect(
			within(dialog).getByRole('button', { name: /^Eastern Time - US & Canada/ })
		).toHaveAttribute('aria-pressed', 'false');
	});

	it('searches by name, by zone and by group, and says when nothing matches', async () => {
		await open();
		await fireEvent.click(first(screen.getAllByRole('button', { name: /Change time zone$/ })));
		const dialog = screen.getByRole('dialog');
		const search = within(dialog).getByRole('textbox', { name: 'Search time zones' });
		const zones = () =>
			within(dialog)
				.getAllByRole('button')
				.filter((button) => button.hasAttribute('aria-pressed'));

		await type(search, 'japan');
		expect(zones()).toHaveLength(1);
		expect(zones()[0]).toHaveTextContent('Japan, Korea Time');
		await type(search, 'Europe/Berlin');
		expect(zones()[0]).toHaveTextContent('Berlin Time');
		await type(search, 'australia');
		expect(zones().length).toBeGreaterThan(3);
		await type(search, 'atlantis<b>');
		expect(zones()).toHaveLength(0);
		expect(within(dialog).getByText('No timezones found for "atlantis<b>"')).toBeInTheDocument();
	});

	it('says what a search finds in one status line: the count, or that there is none', async () => {
		await open();
		await fireEvent.click(first(screen.getAllByRole('button', { name: /Change time zone$/ })));
		const dialog = screen.getByRole('dialog');
		const search = within(dialog).getByRole('textbox', { name: 'Search time zones' });
		const status = within(dialog).getByRole('status');
		// The whole list is not news.
		expect(status).toHaveTextContent(/^$/);
		await type(search, 'japan');
		expect(status).toHaveTextContent(/^1 time zone$/);
		// The same line, so that its change is what is heard.
		expect(within(dialog).getByRole('status')).toBe(status);
		await type(search, 'australia');
		expect(status.textContent).toMatch(/^[2-9] time zones$/);
		await type(search, 'atlantis');
		expect(status).toHaveTextContent('No timezones found for "atlantis"');
		expect(within(dialog).getAllByText('No timezones found for "atlantis"')).toHaveLength(1);
		await type(search, ' ');
		expect(status).toHaveTextContent(/^$/);
	});

	it('names each button that opens it by the zone it shows, then by what it does', async () => {
		const { root } = await open();
		const named = () => {
			const buttons = screen.getAllByRole('button', { name: /Change time zone$/ });
			for (const button of buttons) {
				// No label that hides the words: the name is the button's own text.
				expect(button).not.toHaveAttribute('aria-label');
				expect(button).toHaveAccessibleName(/^UK, Ireland Time\b.* Change time zone$/);
			}
			return buttons;
		};
		expect(named()).toHaveLength(1);
		// With a day chosen the times have a button of their own, which is the
		// one a narrow form shows.
		await fireEvent.click(dayButton(root));
		await screen.findByRole('button', { name: '9:00 AM' });
		const zone = root.querySelector('.ts-zone');
		expect(named()).toContain(zone);
		expect(named()).toHaveLength(2);
	});

	it('changes the zone: the day stays, the time goes, and the times are read again', async () => {
		const { root, mock } = await open();
		await fireEvent.click(dayButton(root));
		await fireEvent.click(await screen.findByRole('button', { name: '9:00 AM' }));
		await fireEvent.click(first(screen.getAllByRole('button', { name: /Change time zone$/ })));
		await fireEvent.click(
			within(screen.getByRole('dialog')).getByRole('button', {
				name: /^Eastern Time - US & Canada/
			})
		);
		expect(screen.queryByRole('dialog')).toBeNull();
		// 09:00 in London is 04:00 in New York.
		expect(await screen.findByRole('button', { name: '4:00 AM' })).toHaveAttribute(
			'aria-pressed',
			'false'
		);
		expect(dayButton(root)).toHaveAttribute('aria-pressed', 'true');
		expect(screen.getByRole('button', { name: 'Select a time' })).toBeDisabled();
		expect(mock.requests.at(-1)).toContain('timezone=America%2FNew_York');
		expect(screen.getByText('30 min · Eastern Time')).toBeInTheDocument();
	});

	it('closes without a change', async () => {
		await open();
		await fireEvent.click(first(screen.getAllByRole('button', { name: /Change time zone$/ })));
		await fireEvent.click(screen.getByRole('button', { name: 'Close time zone chooser' }));
		expect(screen.queryByRole('dialog')).toBeNull();
	});
});

describe('the details step', () => {
	it('is a flat form for a link with only the standard fields', async () => {
		const { root, container } = await toDetails();
		expect(root.dataset.step).toBe('form');
		expect(
			screen.getByRole('heading', { level: 2, name: 'Enter your details' })
		).toBeInTheDocument();
		expect(screen.getByText('Sat 26 Dec at 9:00 AM GMT')).toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: 'Name' })).toBeRequired();
		expect(screen.getByRole('textbox', { name: 'Email' })).toBeRequired();
		expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute('type', 'email');
		expect(screen.queryByRole('textbox', { name: 'Phone' })).toBeNull();
		const notes = screen.getByRole('textbox', {
			name: 'Please share anything that will help prepare for our interview'
		});
		expect(notes).toHaveAttribute(
			'placeholder',
			"Topics you'd like to discuss, your background, questions you have..."
		);
		expect(screen.queryByRole('button', { name: 'Your details' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Add another guest' })).toBeNull();
		expect(screen.getByRole('button', { name: 'Schedule Interview' })).toBeEnabled();
		// The star beside a required field is for the eye: the field says it is required.
		expect(root.querySelector('.fd-star')).toHaveAttribute('aria-hidden', 'true');
		expect(await axe(container)).toHaveNoViolations();
	});

	it('shows the phone field when the link collects it, optional and limited', async () => {
		await toDetails(bookingMock({ data: linkData({ collect_phone: true }) }));
		const phone = screen.getByRole('textbox', { name: 'Phone' });
		expect(phone).not.toBeRequired();
		expect(phone).toHaveAttribute('type', 'tel');
		expect(phone).toHaveAttribute('maxlength', '50');
	});

	it('words the notes for a meeting, and the button too', async () => {
		await toDetails(bookingMock({ data: linkData({ kind: 'meeting' }) }));
		expect(
			screen.getByRole('textbox', {
				name: 'Please share anything that will help prepare for our meeting'
			})
		).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Book Meeting' })).toBeInTheDocument();
	});

	it('uses the link’s own text for the button', async () => {
		await toDetails(bookingMock({ data: linkData({ submit_label: 'Request my slot' }) }));
		expect(screen.getByRole('button', { name: 'Request my slot' })).toBeInTheDocument();
	});

	it('goes back to the times with the time still chosen', async () => {
		const { root } = await toDetails();
		await type(screen.getByRole('textbox', { name: 'Name' }), 'Ada Lovelace');
		await fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
		expect(root.dataset.step).toBe('times');
		expect(screen.getByRole('button', { name: '9:00 AM' })).toHaveAttribute('aria-pressed', 'true');
		await fireEvent.click(screen.getByRole('button', { name: 'Confirm 9:00 AM' }));
		// What was typed is still there.
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada Lovelace');
	});

	it('has a second way back for the wide layout, named for what it does', async () => {
		const { root } = await toDetails();
		await fireEvent.click(
			screen.getByRole('button', { name: 'Go back to select a different time' })
		);
		expect(root.dataset.step).toBe('times');
	});

	it('links the legal texts the link read names, and needs the box ticked', async () => {
		const { mock } = await toDetails();
		const box = screen.getByRole('checkbox', {
			name: 'I agree to the Terms of Service and acknowledge the Privacy Policy.'
		});
		expect(box).toBeRequired();
		expect(box).not.toBeChecked();
		const terms = screen.getByRole('link', { name: 'Terms of Service' });
		const privacy = screen.getByRole('link', { name: 'Privacy Policy' });
		expect(terms).toHaveAttribute('href', `${BOOKING_ORIGIN}/terms`);
		expect(privacy).toHaveAttribute('href', `${BOOKING_ORIGIN}/privacy`);
		for (const link of [terms, privacy]) {
			expect(link).toHaveAttribute('target', '_blank');
			expect(link).toHaveAttribute('rel', 'noopener noreferrer');
			expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
		}
		await type(screen.getByRole('textbox', { name: 'Name' }), 'Ada Lovelace');
		await type(screen.getByRole('textbox', { name: 'Email' }), 'ada@example.test');
		await send();
		expect(mock.sent).toEqual([]);
	});

	it('sends nothing while a required field is empty', async () => {
		const { mock } = await toDetails();
		await fireEvent.click(screen.getByRole('checkbox', { name: /^I agree to the/ }));
		await send();
		expect(mock.sent).toEqual([]);
		expect(screen.getByRole('heading', { name: 'Enter your details' })).toBeInTheDocument();
	});

	it('says what is missing when the browser lets a blank name through', async () => {
		const { mock } = await toDetails();
		await type(screen.getByRole('textbox', { name: 'Name' }), '   ');
		await type(screen.getByRole('textbox', { name: 'Email' }), 'ada@example.test');
		await fireEvent.click(screen.getByRole('checkbox', { name: /^I agree to the/ }));
		await send();
		await formSays('Please fill in all required fields');
		expect(mock.sent).toEqual([]);
	});
});

describe('the link’s own questions', () => {
	const questions = () =>
		bookingMock({
			data: linkData({
				custom_fields: [
					{ key: 'company', label: 'Company', type: 'text', required: true, placeholder: 'Acme' },
					{
						key: 'story',
						label: 'Your story',
						type: 'textarea',
						required: false,
						placeholder: 'A few lines'
					},
					{
						key: 'size',
						label: 'Team size',
						type: 'dropdown',
						required: true,
						placeholder: null,
						options: ['Just me', '2 to 10', 'More']
					},
					{
						key: 'news',
						label: 'Newsletter',
						type: 'checkbox',
						required: false,
						placeholder: 'Send me the newsletter'
					},
					{
						key: 'rules',
						label: 'House rules',
						type: 'checkbox',
						required: true,
						placeholder: null
					}
				]
			})
		});

	it('draws each kind of question, with its hint', async () => {
		const { container } = await toDetails(questions());
		const company = screen.getByRole('textbox', { name: 'Company' });
		expect(company).toBeRequired();
		expect(company).toHaveAttribute('placeholder', 'Acme');
		const story = screen.getByRole('textbox', { name: 'Your story' });
		expect(story.tagName).toBe('TEXTAREA');
		expect(story).toHaveAttribute('placeholder', 'A few lines');
		expect(story).not.toBeRequired();
		const size = screen.getByRole('combobox', { name: 'Team size' });
		expect(size).toBeRequired();
		expect(
			within(size)
				.getAllByRole('option')
				.map((option) => option.textContent)
		).toEqual(['Select an option', 'Just me', '2 to 10', 'More']);
		// A checkbox question reads its label and then its own words, or "Yes".
		expect(
			screen.getByRole('checkbox', { name: 'Newsletter Send me the newsletter' })
		).not.toBeRequired();
		expect(screen.getByRole('checkbox', { name: 'House rules Yes' })).toBeRequired();
		expect(await axe(container)).toHaveNoViolations();
	});

	it('sends each answer under its key', async () => {
		const { mock } = await toDetails(questions());
		await fill();
		await type(screen.getByRole('textbox', { name: 'Company' }), 'Analytical Engines');
		await type(screen.getByRole('textbox', { name: 'Your story' }), 'It began with a loom.');
		await fireEvent.change(screen.getByRole('combobox', { name: 'Team size' }), {
			target: { value: '2 to 10' }
		});
		await fireEvent.click(screen.getByRole('checkbox', { name: 'House rules Yes' }));
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(mock.sent[0].answers).toEqual({
			company: 'Analytical Engines',
			story: 'It began with a loom.',
			size: '2 to 10',
			rules: true
		});
	});

	it('folds the form into sections, each with a chip that follows the answers', async () => {
		await toDetails(questions());
		const details = screen.getByRole('button', { name: /^Your details/ });
		const own = screen.getByRole('button', { name: /^Additional questions/ });
		expect(details).toHaveAttribute('aria-expanded', 'true');
		expect(details).toHaveTextContent('Required');
		expect(own).toHaveTextContent('0 of 6 answered');
		expect(screen.getByRole('region', { name: /^Your details/ })).toBeVisible();

		await type(screen.getByRole('textbox', { name: 'Name' }), 'Ada Lovelace');
		expect(details).toHaveTextContent('Required');
		await type(screen.getByRole('textbox', { name: 'Email' }), 'ada@example.test');
		expect(details).toHaveTextContent('Complete');
		await type(screen.getByRole('textbox', { name: 'Company' }), 'Engines');
		await fireEvent.click(screen.getByRole('checkbox', { name: 'House rules Yes' }));
		expect(own).toHaveTextContent('2 of 6 answered');

		// A folded section stays in the page, hidden.
		await fireEvent.click(details);
		expect(details).toHaveAttribute('aria-expanded', 'false');
		const panel = document.getElementById(details.getAttribute('aria-controls')!)!;
		expect(panel).toHaveAttribute('hidden');
		expect(panel.querySelector('input')).toHaveValue('Ada Lovelace');
	});

	it('opens every section when a folded one still needs an answer', async () => {
		const { mock } = await toDetails(questions());
		const details = screen.getByRole('button', { name: /^Your details/ });
		await fireEvent.click(details);
		await fireEvent.click(screen.getByRole('checkbox', { name: /^I agree to the/ }));
		await send();
		await waitFor(() => expect(details).toHaveAttribute('aria-expanded', 'true'));
		expect(mock.sent).toEqual([]);
	});
});

describe('research questions', () => {
	const research = (required = false) =>
		bookingMock({
			data: linkData({
				research: {
					enabled: true,
					fields: [
						{ kind: 'website', label: 'Your website', required },
						{ kind: 'topic', label: 'Your topic', required: false },
						{ kind: 'bio', label: 'About you', required: false },
						{ kind: 'talking_points', label: 'Talking points', required: false },
						{ kind: 'avoid', label: 'Topics to avoid', required: false }
					]
				}
			})
		});

	it('puts them in a section of their own, folded, with the notes in a last "Anything else?" card', async () => {
		const { container } = await toDetails(research());
		const section = screen.getByRole('button', { name: /^Help your host prepare/ });
		expect(section).toHaveAttribute('aria-expanded', 'false');
		expect(section).toHaveTextContent('Optional');
		// With research on there is no "Additional questions" card: the notes move.
		expect(screen.queryByRole('button', { name: /^Additional questions/ })).toBeNull();
		const other = screen.getByRole('button', { name: /^Anything else\?/ });
		expect(other).toHaveTextContent('Optional');
		const notes = screen.getByRole('textbox', { name: 'Anything else your host should know?' });
		expect(notes).toHaveAttribute(
			'placeholder',
			'Scheduling constraints, accessibility needs, anything not covered above...'
		);
		await type(notes, 'Mornings only.');
		expect(other).toHaveTextContent('Added');

		await fireEvent.click(section);
		expect(section).toHaveAttribute('aria-expanded', 'true');
		expect(
			screen.getByText(
				'These answers help the host prepare for your conversation, with AI assistance.'
			)
		).toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: 'Your topic' }).tagName).toBe('INPUT');
		for (const name of ['About you', 'Talking points', 'Topics to avoid']) {
			expect(screen.getByRole('textbox', { name }).tagName).toBe('TEXTAREA');
		}
		expect(screen.getByRole('textbox', { name: 'Your topic' })).toHaveAttribute(
			'placeholder',
			'The topic or story you want to talk about'
		);
		expect(await axe(container)).toHaveNoViolations();
	});

	it('gives the focus of a removed link’s button to "Add another link"', async () => {
		await toDetails(research());
		await fireEvent.click(screen.getByRole('button', { name: /^Help your host prepare/ }));
		const add = screen.getByRole('button', { name: 'Add another link' });
		await fireEvent.click(add);
		const remove = screen.getByRole('button', { name: 'Remove link 2' });
		remove.focus();
		await fireEvent.click(remove);
		await waitFor(() =>
			expect(screen.getByRole('button', { name: 'Add another link' })).toHaveFocus()
		);
		// A press that did not hold the focus moves none.
		await fireEvent.click(screen.getByRole('button', { name: 'Add another link' }));
		const website = screen.getByRole('textbox', { name: 'Your website' });
		website.focus();
		await fireEvent.click(screen.getByRole('button', { name: 'Remove link 2' }));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(website).toHaveFocus();
	});

	it('takes up to three links, each a web address', async () => {
		const { mock } = await toDetails(research());
		await fireEvent.click(screen.getByRole('button', { name: /^Help your host prepare/ }));
		const website = screen.getByRole('textbox', { name: 'Your website' });
		expect(website).toHaveAttribute('type', 'url');
		expect(website).toHaveAttribute('pattern', 'https?://.*');
		expect(website).toHaveAttribute('title', 'Link must start with http:// or https://');
		expect(website).toHaveAttribute('maxlength', '500');
		expect(screen.queryByRole('button', { name: 'Remove link 1' })).toBeNull();

		const add = screen.getByRole('button', { name: 'Add another link' });
		await fireEvent.click(add);
		await fireEvent.click(add);
		expect(screen.queryByRole('button', { name: 'Add another link' })).toBeNull();
		await type(website, 'https://example.test/one');
		await type(screen.getByRole('textbox', { name: 'Your website 2' }), 'https://example.test/two');
		await type(
			screen.getByRole('textbox', { name: 'Your website 3' }),
			'https://example.test/three'
		);
		await fireEvent.click(screen.getByRole('button', { name: 'Remove link 2' }));
		expect(screen.getByRole('textbox', { name: 'Your website 2' })).toHaveValue(
			'https://example.test/three'
		);
		expect(screen.getByRole('button', { name: /^Help your host prepare/ })).toHaveTextContent(
			'1 added'
		);
		await type(screen.getByRole('textbox', { name: 'Your topic' }), 'The first program');
		expect(screen.getByRole('button', { name: /^Help your host prepare/ })).toHaveTextContent(
			'2 added'
		);

		await fill();
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(mock.sent[0].research).toEqual({
			website: ['https://example.test/one', 'https://example.test/three'],
			topic: 'The first program'
		});
	});

	it('starts open and says "Required" while a required question is unanswered', async () => {
		await toDetails(research(true));
		const section = screen.getByRole('button', { name: /^Help your host prepare/ });
		expect(section).toHaveAttribute('aria-expanded', 'true');
		expect(section).toHaveTextContent('Required');
		expect(screen.getByRole('textbox', { name: 'Your website' })).toBeRequired();
		await type(screen.getByRole('textbox', { name: 'Your website' }), 'https://example.test');
		expect(section).toHaveTextContent('1 added');
	});

	it('words the section for a meeting', async () => {
		const mock = research();
		mock.data = { ...mock.data, link: { ...mock.data.link, kind: 'meeting' } };
		await toDetails(mock);
		expect(
			screen.getByRole('button', { name: /^Help your organiser prepare/ })
		).toBeInTheDocument();
		expect(
			screen.getByRole('textbox', { name: 'Anything else your organiser should know?' })
		).toBeInTheDocument();
	});

	it('keeps the questions card for the link’s own questions', async () => {
		const mock = research();
		mock.data = {
			...mock.data,
			link: {
				...mock.data.link,
				custom_fields: [
					{ key: 'company', label: 'Company', type: 'text', required: false, placeholder: null }
				]
			}
		};
		await toDetails(mock);
		expect(screen.getByRole('button', { name: /^Additional questions/ })).toHaveTextContent(
			'0 of 1 answered'
		);
	});
});

describe('extra guests', () => {
	const allowing = (max = 2, kind: 'episode' | 'meeting' = 'episode') =>
		bookingMock({
			data: linkData({ allow_additional_guests: true, max_additional_guests: max, kind })
		});
	const informed = () =>
		screen.getByRole('checkbox', {
			name: 'I have told these people about this invitation and have permission to share their email addresses.'
		});

	it('says how many may be added and what happens to them', async () => {
		await toDetails(allowing());
		expect(
			screen.getByRole('heading', { level: 3, name: 'Additional guests' })
		).toBeInTheDocument();
		expect(screen.getByText('0 / 2')).toBeInTheDocument();
		expect(
			screen.getByText(
				'Invite up to 2 other people to join this recording. Each person will receive an invitation to accept or decline. Joining details and guest portal access follow only after they accept and the host confirms.'
			)
		).toBeInTheDocument();
	});

	it('words the help for one guest and for a meeting', async () => {
		await toDetails(allowing(1, 'meeting'));
		expect(
			screen.getByText(
				'Invite up to 1 other person to join this meeting. Each person will receive an invitation to accept or decline. Joining details follow only after they accept and the organiser confirms.'
			)
		).toBeInTheDocument();
	});

	it('adds and removes guests, up to the link’s limit', async () => {
		const { container } = await toDetails(allowing());
		const add = screen.getByRole('button', { name: 'Add another guest' });
		expect(guestRows()).toHaveLength(0);
		await fireEvent.click(add);
		const row = guestRow();
		expect(within(row).getByText('Guest 1')).toBeInTheDocument();
		expect(within(row).getByRole('textbox', { name: 'Name' })).toBeRequired();
		expect(within(row).getByRole('textbox', { name: 'Email' })).toHaveAttribute('type', 'email');
		expect(informed()).toBeRequired();
		expect(screen.getByText('1 / 2')).toBeInTheDocument();
		expect(await axe(container)).toHaveNoViolations();

		await fireEvent.click(add);
		expect(guestRows()).toHaveLength(2);
		expect(add).toBeDisabled();
		expect(
			screen.getByText("You've added the maximum number of additional guests for this booking.")
		).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Remove guest 1' }));
		expect(guestRows()).toHaveLength(1);
		expect(add).toBeEnabled();
	});

	it('puts each guest’s fields in a group named for the guest, inside the list', async () => {
		await toDetails(allowing());
		const add = screen.getByRole('button', { name: 'Add another guest' });
		await fireEvent.click(add);
		await fireEvent.click(add);
		for (const guest of ['Guest 1', 'Guest 2']) {
			const group = screen.getByRole('group', { name: guest });
			expect(within(group).getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
			expect(within(group).getByRole('textbox', { name: 'Email' })).toBeInTheDocument();
			expect(within(group).getByRole('button', { name: `Remove ${guest.toLowerCase()}` })).toBe(
				within(group).getAllByRole('button')[0]
			);
			// The group is in the list's item: the list is still a list of guests.
			expect(group.parentElement).toBe(group.closest('li'));
		}
		expect(guestRows()).toHaveLength(2);
	});

	it('moves the focus to a new guest’s name, and to the button when a guest is removed', async () => {
		await toDetails(allowing());
		const add = screen.getByRole('button', { name: 'Add another guest' });
		await fireEvent.click(add);
		const name = () => within(guestRows().at(-1)!).getByRole('textbox', { name: 'Name' });
		await waitFor(() => expect(name()).toHaveFocus());
		// Typing keeps the focus where the guest is typing.
		const email = within(guestRow()).getByRole('textbox', { name: 'Email' });
		email.focus();
		await type(email, 'charles@example.test');
		expect(email).toHaveFocus();
		// The second guest is the last the link allows: the button is then off.
		await fireEvent.click(add);
		expect(guestRows()).toHaveLength(2);
		await waitFor(() => expect(name()).toHaveFocus());
		expect(add).toBeDisabled();
		await fireEvent.click(screen.getByRole('button', { name: 'Remove guest 2' }));
		await waitFor(() => expect(add).toHaveFocus());
		expect(add).toBeEnabled();
	});

	it('unticks the consent whenever the guests change', async () => {
		await toDetails(allowing());
		const add = screen.getByRole('button', { name: 'Add another guest' });
		await fireEvent.click(add);
		await fireEvent.click(informed());
		expect(informed()).toBeChecked();

		await type(within(guestRow()).getByRole('textbox', { name: 'Name' }), 'Charles');
		expect(informed()).not.toBeChecked();

		await fireEvent.click(informed());
		await type(within(guestRow()).getByRole('textbox', { name: 'Email' }), 'charles@example.test');
		expect(informed()).not.toBeChecked();

		await fireEvent.click(informed());
		await fireEvent.click(add);
		expect(informed()).not.toBeChecked();

		await fireEvent.click(informed());
		await fireEvent.click(screen.getByRole('button', { name: 'Remove guest 2' }));
		expect(informed()).not.toBeChecked();
	});

	it('sends the guests and the consent', async () => {
		const { mock } = await toDetails(allowing());
		await fill();
		await fireEvent.click(screen.getByRole('button', { name: 'Add another guest' }));
		const row = guestRow();
		await type(within(row).getByRole('textbox', { name: 'Name' }), 'Charles Babbage');
		await type(within(row).getByRole('textbox', { name: 'Email' }), 'charles@example.test');
		await fireEvent.click(informed());
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(mock.sent[0].additional_guests).toEqual([
			{ name: 'Charles Babbage', email: 'charles@example.test' }
		]);
		expect(mock.sent[0].additional_guests_informed).toBe(true);
	});

	it('does not send while the consent is unticked', async () => {
		const { mock } = await toDetails(allowing());
		await fill();
		await fireEvent.click(screen.getByRole('button', { name: 'Add another guest' }));
		const row = guestRow();
		await type(within(row).getByRole('textbox', { name: 'Name' }), 'Charles Babbage');
		await type(within(row).getByRole('textbox', { name: 'Email' }), 'charles@example.test');
		await send();
		expect(mock.sent).toEqual([]);
	});

	it('is a section with a chip in a form that has sections', async () => {
		const mock = allowing();
		mock.data = {
			...mock.data,
			link: {
				...mock.data.link,
				custom_fields: [
					{ key: 'company', label: 'Company', type: 'text', required: false, placeholder: null }
				]
			}
		};
		await toDetails(mock);
		const section = screen.getByRole('button', { name: /^Additional guests/ });
		expect(section).toHaveTextContent('Optional');
		await fireEvent.click(screen.getByRole('button', { name: 'Add another guest' }));
		expect(section).toHaveTextContent('1 added');
	});
});

describe('sending', () => {
	it('says "Scheduling..." and locks the form while the request is on its way', async () => {
		const { container } = await toDetails(bookingMock({ submit: ['pending'] }));
		await fill();
		await send();
		const button = await screen.findByRole('button', { name: 'Scheduling...' });
		expect(button).toBeDisabled();
		expect(screen.getByRole('textbox', { name: 'Name' })).toBeDisabled();
		expect(screen.getByRole('checkbox', { name: /^I agree to the/ })).toBeDisabled();
		for (const back of screen.getAllByRole('button', { name: /^Go back/ }))
			expect(back).toBeDisabled();
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		expect(await axe(container)).toHaveNoViolations();
	});

	it('keeps the form locked while it asks again, then offers "Check again" with the same request', async () => {
		vi.useRealTimers();
		vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
		const mock = bookingMock({ submit: ['drop', 'drop', 'drop', 'drop', accepted()] });
		const { container } = await toDetails(mock);
		await fill();
		await send();
		// Said once, in the line a screen reader follows.
		await formSays('Still checking that your request arrived. Please wait…');
		expect(screen.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
		expect(screen.getByRole('textbox', { name: 'Name' })).toBeDisabled();
		expect(await axe(container)).toHaveNoViolations();

		// One send, then one after 1, 3 and 6 seconds.
		await vi.advanceTimersByTimeAsync(11_000);
		const again = await screen.findByRole('button', { name: 'Check again' });
		expect(again).toBeEnabled();
		await formSays(
			'We could not confirm that your request arrived. Check your connection and try again. Your request will not be sent twice.'
		);
		// The keyboard is on the button that asks again.
		expect(again).toHaveFocus();
		expect(mock.sent).toHaveLength(4);
		// Still locked: nothing can be edited until the request is settled.
		expect(screen.getByRole('textbox', { name: 'Name' })).toBeDisabled();
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		expect(await axe(container)).toHaveNoViolations();

		await fireEvent.click(again);
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(mock.sent).toHaveLength(5);
		expect(new Set(mock.sent.map((body) => body.idempotency_key)).size).toBe(1);
	});

	it('says a refusal once, as a status, and keeps the guest on the form', async () => {
		const mock = bookingMock({
			submit: [refusal(409, 'session_full', 'That time has just been taken.'), accepted()]
		});
		const { container } = await toDetails(mock);
		await fill();
		await send();
		await formSays('That time has just been taken.');
		// Nothing is left over from the sending.
		expect(container.querySelector('.bk-vh')?.textContent).toBe('');
		expect(screen.queryByText('Scheduling...')).toBeNull();
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada Lovelace');
		expect(screen.getByRole('textbox', { name: 'Name' })).toBeEnabled();
		expect(screen.getByRole('button', { name: 'Schedule Interview' })).toBeEnabled();
		expect(await axe(container)).toHaveNoViolations();
		// A change, then a new attempt with a new key.
		await type(screen.getByRole('textbox', { name: 'Name' }), 'Ada King');
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(mock.sent[1].idempotency_key).not.toBe(mock.sent[0].idempotency_key);
		expect(mock.sent[1].guest.name).toBe('Ada King');
	});

	it.each([
		['de', BOOKING_DE.error_session_full],
		['fr', BOOKING_FR.error_session_full]
	])('shows its own sentence for the code in %s', async (lang, sentence) => {
		const strings = lang === 'de' ? BOOKING_DE : BOOKING_FR;
		const drawn = await draw(
			bookingMock({ submit: [refusal(409, 'session_full', 'That time has just been taken.')] }),
			{ lang }
		);
		await screen.findByText(strings.chooseDate);
		await fireEvent.click(dayButton(drawn.root));
		await fireEvent.click(await screen.findByRole('button', { name: '9:00' }));
		await fireEvent.click(
			screen.getByRole('button', { name: strings.confirmTime.replace('{time}', '9:00') })
		);
		await screen.findByRole('heading', { name: strings.enterDetails });
		await type(screen.getByRole('textbox', { name: strings.name }), 'Ada Lovelace');
		await type(screen.getByRole('textbox', { name: strings.email }), 'ada@example.test');
		await fireEvent.click(
			screen.getByRole('checkbox', { name: new RegExp(strings.termsOfService) })
		);
		await fireEvent.click(screen.getByRole('button', { name: strings.submitEpisode }));
		await formSays(sentence);
	});

	it('marks the fields a refusal names, each with its own sentence, and goes to the first', async () => {
		const mock = bookingMock({
			data: linkData({
				collect_phone: true,
				allow_additional_guests: true,
				max_additional_guests: 2,
				custom_fields: [
					{ key: 'company', label: 'Company', type: 'text', required: false, placeholder: null }
				],
				research: {
					enabled: true,
					fields: [{ kind: 'topic', label: 'Your topic', required: false }]
				}
			}),
			submit: [
				refusal(400, 'validation_failed', 'Some answers need another look.', {
					fields: [
						{ key: 'guest.email', code: 'invalid' },
						{ key: 'guest.phone', code: 'too_long' },
						{ key: 'answers.company', code: 'required' },
						{ key: 'additional_guests.0.email', code: 'invalid' },
						{ key: 'research.topic', code: 'too_long' },
						{ key: 'guest.notes', code: 'too_long' },
						{ key: 'somewhere.else', code: 'invalid' }
					]
				}),
				accepted()
			]
		});
		const { container } = await toDetails(mock);
		await fill();
		await fireEvent.click(screen.getByRole('button', { name: 'Add another guest' }));
		const row = guestRow();
		await type(within(row).getByRole('textbox', { name: 'Name' }), 'Charles Babbage');
		await type(within(row).getByRole('textbox', { name: 'Email' }), 'charles@example.test');
		await fireEvent.click(screen.getByRole('checkbox', { name: /^I have told these people/ }));
		// The research section is folded when the request goes.
		expect(screen.getByRole('button', { name: /^Help your host prepare/ })).toHaveAttribute(
			'aria-expanded',
			'false'
		);
		await send();

		await formSays('Some answers need another look.');
		const email = first(screen.getAllByRole('textbox', { name: 'Email' }));
		const marked = (field: HTMLElement, sentence: string) => {
			expect(field).toHaveAttribute('aria-invalid', 'true');
			const described = document.getElementById(field.getAttribute('aria-describedby')!);
			expect(described).toHaveTextContent(sentence);
		};
		marked(email, 'Please check this answer.');
		marked(screen.getByRole('textbox', { name: 'Phone' }), 'This answer is too long.');
		marked(screen.getByRole('textbox', { name: 'Company' }), 'This field is required.');
		marked(within(guestRow()).getByRole('textbox', { name: 'Email' }), 'Please check this answer.');
		marked(screen.getByRole('textbox', { name: 'Your topic' }), 'This answer is too long.');
		marked(
			screen.getByRole('textbox', { name: 'Anything else your host should know?' }),
			'This answer is too long.'
		);
		// The name was not named, so it is not marked.
		expect(first(screen.getAllByRole('textbox', { name: 'Name' }))).not.toHaveAttribute(
			'aria-invalid'
		);
		// Every section is open, and the first marked field has the focus.
		expect(screen.getByRole('button', { name: /^Help your host prepare/ })).toHaveAttribute(
			'aria-expanded',
			'true'
		);
		await waitFor(() => expect(email).toHaveFocus());
		expect(await axe(container)).toHaveNoViolations();

		// The marks go with the next send.
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
	});

	it('shows only the sentence when a refusal names no field', async () => {
		await toDetails(
			bookingMock({ submit: [refusal(400, 'validation_failed', 'Please check your answers.')] })
		);
		await fill();
		await send();
		await formSays('Please check your answers.');
		expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
	});
});

describe('after an accepted request', () => {
	it('shows the success screen, with what was booked and what comes next', async () => {
		const mock = bookingMock({
			data: linkData({
				confirmation_message: 'Bring your own microphone.',
				will_send_calendar_invite: true
			})
		});
		const { container } = await toDetails(mock);
		await fill();
		await send();
		const heading = await screen.findByRole('heading', { level: 1, name: 'Booking Request Sent!' });
		await waitFor(() => expect(heading).toHaveFocus());
		expect(
			screen.getByText(
				'Your booking request has been submitted. The host will review and confirm shortly.'
			)
		).toBeInTheDocument();
		expect(screen.getByText('Guest interview')).toBeInTheDocument();
		expect(screen.getByText('Test Signal')).toBeInTheDocument();
		expect(
			screen.getByText(/Saturday 26 December 2026\s*9:00 AM - 9:30 AM · UK, Ireland Time/)
		).toBeInTheDocument();
		expect(
			screen.getByRole('heading', { level: 2, name: 'What happens next?' })
		).toBeInTheDocument();
		expect(
			screen.getByText("You'll receive a confirmation email once the host accepts your booking.")
		).toBeInTheDocument();
		expect(
			screen.getByText('A calendar invite will be sent with meeting details.')
		).toBeInTheDocument();
		expect(
			screen.getByText('The host will review your request and respond shortly.')
		).toBeInTheDocument();
		expect(screen.getByRole('heading', { name: 'Message from the host' })).toBeInTheDocument();
		expect(screen.getByText('Bring your own microphone.')).toBeInTheDocument();
		const another = screen.getByRole('link', { name: 'Book Another Time' });
		expect(another).toHaveAttribute('href', PAGE_URL);
		expect(another).toHaveAttribute('target', '_blank');
		expect(another).toHaveAttribute('rel', 'noopener noreferrer');
		expect(another).toHaveAttribute('referrerpolicy', 'no-referrer');
		// The page offers nothing to add the booking to a calendar.
		expect(screen.queryByText(/add to (your )?calendar/i)).toBeNull();
		expect(await axe(container)).toHaveNoViolations();
	});

	it('leaves out the calendar line and the host’s message when there are none', async () => {
		await toDetails(bookingMock({ data: linkData({ kind: 'meeting' }) }));
		await fill();
		await send('Book Meeting');
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(
			screen.getByText(
				'Your booking request has been submitted. The organiser will review and confirm shortly.'
			)
		).toBeInTheDocument();
		expect(screen.queryByText('A calendar invite will be sent with meeting details.')).toBeNull();
		expect(screen.queryByRole('heading', { name: /^Message from/ })).toBeNull();
	});

	it('warns when an invitation could not be sent', async () => {
		await toDetails(bookingMock({ submit: [accepted(null, 1)] }));
		await fill();
		await send();
		await alertSays(
			'Your booking request is saved, but an additional-guest invitation could not be sent. Please tell the organiser which guests need an invitation.'
		);
	});

	it('shows a notice before another site’s page: its host, Continue and Stay', async () => {
		const url = 'https://thanks.example.test/after?showfm_receipt=r1';
		const { container } = await toDetails(bookingMock({ submit: [accepted(url)] }));
		await fill();
		await send();
		const heading = await screen.findByRole('heading', { name: 'Your request has been sent' });
		await waitFor(() => expect(heading).toHaveFocus());
		expect(screen.getByText('Next, continue to thanks.example.test.')).toBeInTheDocument();
		const go = screen.getByRole('link', { name: 'Continue' });
		expect(go).toHaveAttribute('href', url);
		expect(go).not.toHaveAttribute('target');
		expect(go).toHaveAttribute('referrerpolicy', 'no-referrer');
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		expect(await axe(container)).toHaveNoViolations();

		await fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
		expect(
			await screen.findByRole('heading', { name: 'Booking Request Sent!' })
		).toBeInTheDocument();
	});

	it('in a frame, opens the next page in the whole window and writes its address out', async () => {
		const url = 'https://thanks.example.test/after';
		await toDetails(bookingMock({ submit: [accepted(url)] }), { framed: true });
		await fill();
		await send();
		const go = await screen.findByRole('link', { name: 'Continue' });
		expect(go).toHaveAttribute('target', '_top');
		expect(go).toHaveAttribute('href', url);
		expect(screen.getByText(`Address: ${url}`)).toBeInTheDocument();
	});
});

describe('whole-form states', () => {
	it('is loading until the link answers', async () => {
		const mock = bookingMock({ link: 'pending' });
		const { container } = render(BookingForm, {
			props: { link: 'test-signal/guest-interview', host: BOOKING_ORIGIN, fetch: mockFetch(mock) }
		});
		expect(await screen.findByText('Loading booking form…')).toHaveAttribute('role', 'status');
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		expect(await axe(container)).toHaveNoViolations();
	});

	it.each([
		[
			'link not found',
			refusal(404, 'not_found'),
			"This booking link is no longer active or doesn't exist. The host may have disabled it or changed their availability settings.",
			false
		],
		[
			'not accepting',
			refusal(503, 'not_accepting'),
			'This podcast is not currently accepting bookings. Please check back later.',
			false
		],
		[
			'upgrade required',
			refusal(426, 'upgrade_required'),
			'This booking form is out of date. Please use the booking page instead.',
			false
		],
		[
			'rate limited',
			refusal(429, 'rate_limited'),
			'Too many requests. Please try again later.',
			true
		],
		[
			'network error',
			'drop' as const,
			'The booking form could not be loaded. Please check your connection and try again.',
			true
		]
	])('shows the %s state with a link to the booking page', async (_name, link, sentence, retry) => {
		const { container } = await draw(bookingMock({ link }));
		expect(
			screen.getByRole('heading', { level: 1, name: 'Booking Unavailable' })
		).toBeInTheDocument();
		expect(screen.getByRole('alert')).toHaveTextContent(sentence);
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		expect(fallbackLink()).toHaveAttribute('rel', 'noopener noreferrer');
		expect(!!screen.queryByRole('button', { name: 'Try again' })).toBe(retry);
		expect(await axe(container)).toHaveNoViolations();
	});

	it('tries again from the network error state', async () => {
		const mock = bookingMock({ link: 'drop' });
		await draw(mock);
		mock.link = undefined;
		await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
		expect(await screen.findByText('Choose an available date.')).toBeInTheDocument();
	});

	it('shows the upgrade state when the request is refused as out of date', async () => {
		const { container } = await toDetails(
			bookingMock({ submit: [refusal(426, 'upgrade_required')] })
		);
		await fill();
		await send();
		await alertSays('This booking form is out of date. Please use the booking page instead.');
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		expect(screen.queryByRole('textbox')).toBeNull();
		expect(await axe(container)).toHaveNoViolations();
	});

	it('shows the "check could not load" state, with the booking page’s address in full, when a check the link requires fails', async () => {
		const { container } = await toDetails(checking(true));
		await fill();
		await send();
		checkSays(await checkFrame(), 'error');
		await alertSays(
			'The security check could not load. Please try again, or use the booking page instead.'
		);
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		expect(screen.getByText(PAGE_URL)).toBeInTheDocument();
		expect(screen.queryByRole('textbox')).toBeNull();
		expect(document.querySelector('iframe')).toBeNull();
		expect(await axe(container)).toHaveNoViolations();
	});

	it('can be drawn without the link to the booking page, for the booking page itself', async () => {
		await open(bookingMock(), { fallbackLink: false });
		expect(screen.queryByRole('link', { name: 'Open the booking page' })).toBeNull();
	});

	it('is axe-clean on the calendar and on the times', async () => {
		const { root, container } = await open();
		expect(await axe(container)).toHaveNoViolations();
		await fireEvent.click(dayButton(root));
		await fireEvent.click(await screen.findByRole('button', { name: '9:00 AM' }));
		expect(await axe(container)).toHaveNoViolations();
		await fireEvent.click(first(screen.getAllByRole('button', { name: /Change time zone$/ })));
		expect(await axe(container)).toHaveNoViolations();
	});
});

describe('what the page is told', () => {
	it('sends showfm:booking-requested with a receipt and whether a page follows, and nothing else', async () => {
		const onrequested = vi.fn();
		const { root } = await toDetails(bookingMock(), { onrequested });
		const heard: CustomEvent[] = [];
		document.body.addEventListener('showfm:booking-requested', (event) =>
			heard.push(event as CustomEvent)
		);
		await fill();
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(heard).toHaveLength(1);
		expect(heard[0].target).toBe(root);
		expect(heard[0].bubbles).toBe(true);
		expect(heard[0].composed).toBe(true);
		expect(heard[0].detail).toEqual({ receipt: 'rcpt_test_reference', redirecting: false });
		expect(Object.keys(heard[0].detail).sort()).toEqual(['receipt', 'redirecting']);
		// Nothing the guest typed is in it.
		expect(JSON.stringify(heard[0].detail)).not.toMatch(/Ada|example\.test/);
		expect(onrequested).toHaveBeenCalledWith({
			receipt: 'rcpt_test_reference',
			redirecting: false
		});
	});

	it('says a page follows when one does', async () => {
		const onrequested = vi.fn();
		await toDetails(bookingMock({ submit: [accepted('https://thanks.example.test/after')] }), {
			onrequested
		});
		await fill();
		await send();
		await screen.findByRole('heading', { name: 'Your request has been sent' });
		expect(onrequested).toHaveBeenCalledWith({ receipt: 'rcpt_test_reference', redirecting: true });
	});

	it('sends nothing for a refused request', async () => {
		const onrequested = vi.fn();
		await toDetails(bookingMock({ submit: [refusal(409, 'session_full')] }), { onrequested });
		await fill();
		await send();
		await formSays(BOOKING_EN.error_session_full);
		expect(onrequested).not.toHaveBeenCalled();
	});
});

describe('text from the booking host', () => {
	const MARKUP = '<img src=x onerror="window.ran=1"><script>window.ran=1</script>';

	it('is drawn as text everywhere, never as markup', async () => {
		const mock = bookingMock({
			data: linkData({
				name: `Name ${MARKUP}`,
				description: `Description ${MARKUP}`,
				submit_label: `Send ${MARKUP}`,
				confirmation_message: `Message ${MARKUP}`,
				allow_additional_guests: true,
				max_additional_guests: 1,
				custom_fields: [
					{
						key: 'q1',
						label: `Text ${MARKUP}`,
						type: 'text',
						required: false,
						placeholder: `Hint ${MARKUP}`
					},
					{
						key: 'q2',
						label: `Choice ${MARKUP}`,
						type: 'dropdown',
						required: false,
						placeholder: null,
						options: [`Option ${MARKUP}`]
					},
					{
						key: 'q3',
						label: `Tick ${MARKUP}`,
						type: 'checkbox',
						required: false,
						placeholder: `Beside ${MARKUP}`
					}
				],
				research: {
					enabled: true,
					fields: [{ kind: 'topic', label: `Research ${MARKUP}`, required: true }]
				}
			}),
			submit: [refusal(422, 'session_full', `Refused ${MARKUP} and more`), accepted()]
		});
		mock.data = { ...mock.data, show: { ...mock.data.show, title: `Show ${MARKUP}` } };
		const { container } = await toDetails(mock);
		const clean = () => {
			expect(container.querySelector('script')).toBeNull();
			expect(container.querySelector('img[onerror]')).toBeNull();
			expect(container.querySelector('img[src="x"]')).toBeNull();
			expect((window as unknown as { ran?: number }).ran).toBeUndefined();
		};
		clean();
		expect(screen.getByText(`Text ${MARKUP}`)).toBeInTheDocument();
		expect(screen.getByRole('option', { name: `Option ${MARKUP}` })).toBeInTheDocument();
		expect(screen.getByText(`Beside ${MARKUP}`)).toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: `Research ${MARKUP}` })).toBeInTheDocument();

		await fill();
		await type(screen.getByRole('textbox', { name: `Research ${MARKUP}` }), 'Engines');
		await send(`Send ${MARKUP}`);
		await formSays(`Refused ${MARKUP} and more`);
		clean();

		await send(`Send ${MARKUP}`);
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		expect(screen.getByText(`Message ${MARKUP}`)).toBeInTheDocument();
		expect(screen.getByText(`Name ${MARKUP}`)).toBeInTheDocument();
		expect(screen.getByText(`Show ${MARKUP}`)).toBeInTheDocument();
		clean();
	});

	it('links only to web addresses', async () => {
		const mock = bookingMock();
		mock.data = {
			...mock.data,
			page_url: 'javascript:alert(1)',
			show: { ...mock.data.show, cover_image_url: 'javascript:alert(2)' },
			legal: {
				...mock.data.legal,
				terms_url: 'javascript:alert(3)',
				privacy_url: 'data:text/html,x'
			}
		};
		const { root, container } = await toDetails(mock);
		// The booking page's address falls back to the one made from the slugs.
		expect(fallbackLink()).toHaveAttribute('href', PAGE_URL);
		// No cover it can show: the show's initial. The legal texts are named, not linked.
		expect(root.querySelector('img')).toBeNull();
		expect(screen.queryByRole('link', { name: 'Terms of Service' })).toBeNull();
		expect(screen.queryByRole('link', { name: 'Privacy Policy' })).toBeNull();
		expect(
			screen.getByRole('checkbox', {
				name: 'I agree to the Terms of Service and acknowledge the Privacy Policy.'
			})
		).toBeInTheDocument();
		for (const link of container.querySelectorAll('a')) {
			expect(link.getAttribute('href')).toMatch(/^https:\/\//);
		}
	});
});

describe('languages and wording', () => {
	it('draws the form in German, formally, with the 24 hour clock', async () => {
		const { root } = await draw(bookingMock(), { lang: 'de' });
		expect(await screen.findByText(BOOKING_DE.chooseDate)).toBeInTheDocument();
		expect(root).toHaveAttribute('lang', 'de');
		expect(screen.getByRole('heading', { name: 'Dezember 2026' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Samstag, 26. Dezember 2026' })).toBeInTheDocument();
		await fireEvent.click(dayButton(root));
		expect(await screen.findByRole('button', { name: '9:00' })).toBeInTheDocument();
		expect(BOOKING_DE.guestsInformed).toMatch(/Ich habe/);
		expect(BOOKING_DE.requiredFields).toMatch(/Sie/);
	});

	it('draws the form in French', async () => {
		const { root } = await draw(bookingMock(), { lang: 'fr-CA' });
		expect(await screen.findByText(BOOKING_FR.chooseDate)).toBeInTheDocument();
		expect(screen.getByRole('heading', { name: 'décembre 2026' })).toBeInTheDocument();
		expect(root).toHaveAttribute('lang', 'fr-CA');
	});

	it('takes other wording for any string', async () => {
		await open(bookingMock(), {
			strings: { selectDateTime: 'Pick a day', openBookingPage: 'Use the full page' }
		});
		expect(screen.getByRole('heading', { name: 'Pick a day' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Use the full page' })).toBeInTheDocument();
	});

	it('starts its headings at the second level inside a page, with heading elements', async () => {
		await toDetails(
			bookingMock({ data: linkData({ allow_additional_guests: true, max_additional_guests: 1 }) }),
			{ headingLevel: 2 }
		);
		expect(screen.getByRole('heading', { level: 3, name: 'Enter your details' }).tagName).toBe(
			'H3'
		);
		expect(screen.getByRole('heading', { level: 4, name: 'Additional guests' }).tagName).toBe('H4');
		expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
		// Every heading is a heading element.
		expect(document.querySelectorAll('[role="heading"]')).toHaveLength(0);
	});
});

describe('colours', () => {
	const vars = (root: HTMLElement) => root.getAttribute('style') ?? '';

	it('takes the show’s accent, and a pinned one over it', async () => {
		const shown = await open();
		expect(vars(shown.root)).toMatch(/--pp-accent: ?#7e22ce/i);
		shown.unmount();
		const pinned = await open(bookingMock(), { accent: '#0ea5e9' });
		expect(vars(pinned.root)).not.toMatch(/--pp-accent: ?#7e22ce/i);
		expect(vars(pinned.root)).toMatch(/--pp-accent: ?#0[0-9a-f]{5}/i);
	});

	// The filled controls take the booking page's own colours: the show's
	// colour moved until the text on it reads, white in light and ink in dark.
	const fill = (root: HTMLElement) => [
		root.style.getPropertyValue('--pp-accent'),
		root.style.getPropertyValue('--pp-accent-fg')
	];
	it.each([
		['show.fm’s purple', '#7E22CE', 'light', '#7e22ce', '#ffffff'],
		['show.fm’s purple', '#7E22CE', 'dark', '#a564dd', '#111827'],
		['an amber show', '#f59e0b', 'light', '#a26807', '#ffffff'],
		['an amber show', '#f59e0b', 'dark', '#f59e0b', '#111827']
	])(
		'fills its buttons as the booking page does for %s (%s, %s)',
		async (_n, show, theme, accent, on) => {
			const mock = bookingMock();
			mock.data.show.accent_color = show;
			const { root } = await open(mock, { theme });
			expect(fill(root)).toEqual([accent, on]);
		}
	);

	it('gives a pinned colour the same treatment', async () => {
		const { root } = await open(bookingMock(), { accent: '#f59e0b', theme: 'light' });
		expect(fill(root)).toEqual(['#a26807', '#ffffff']);
	});

	it('draws dark when asked', async () => {
		const light = await open(bookingMock(), { theme: 'light' });
		expect(vars(light.root)).toMatch(/--pp-bg: ?#ffffff/i);
		light.unmount();
		const dark = await open(bookingMock(), { theme: 'dark' });
		expect(vars(dark.root)).not.toMatch(/--pp-bg: ?#ffffff/i);
		expect(vars(dark.root)).toContain('--pp-error:');
	});
});

describe('the confirmation and the page it is on', () => {
	/** Books the test time and waits for the confirmation. */
	async function book(mock: BookingMock = bookingMock(), props: Props = {}) {
		const drawn = await toDetails(mock, props);
		await fill();
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		return drawn;
	}
	const another = () => screen.getByRole('link', { name: 'Book Another Time' });

	it('leads "Book Another Time" to the address the page gives', async () => {
		await book(bookingMock(), { bookAnotherHref: '/test-signal/guest-interview' });
		expect(another()).toHaveAttribute('href', '/test-signal/guest-interview');
		expect(another()).toHaveAttribute('target', '_blank');
	});

	it('writes that address from the root when the page is on the booking host', async () => {
		const mock = bookingMock();
		mock.data.page_url = `${location.origin}/test-signal/guest-interview?from=form`;
		await book(mock, { host: location.origin });
		expect(another()).toHaveAttribute('href', '/test-signal/guest-interview?from=form');
	});

	it('writes it in full on any other page', async () => {
		await book();
		expect(another()).toHaveAttribute('href', PAGE_URL);
	});

	it('draws what the page gives at the foot of the confirmation card, and nowhere before it', async () => {
		const successFooter = createRawSnippet(() => ({
			render: () => '<a href="https://show.fm">Learn About show.fm</a>'
		}));
		await toDetails(bookingMock(), { successFooter });
		expect(screen.queryByRole('link', { name: 'Learn About show.fm' })).toBeNull();
		await fill();
		await send();
		await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		const learn = screen.getByRole('link', { name: 'Learn About show.fm' });
		const card = document.querySelector('.af-card')!;
		expect(card).toContainElement(learn);
		expect(card.lastElementChild).toBe(learn);
		expect(another().compareDocumentPosition(learn)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
	});

	it('leaves it out of the notice before the host’s own page', async () => {
		const successFooter = createRawSnippet(() => ({ render: () => '<p>From the page</p>' }));
		const mock = bookingMock({ submit: [accepted('https://guests.example.test/welcome')] });
		await toDetails(mock, { successFooter });
		await fill();
		await send();
		await screen.findByRole('link', { name: 'Continue' });
		expect(screen.queryByText('From the page')).toBeNull();
	});

	it('shows the confirmation of the request made when the page names another link while it is on its way', async () => {
		const mock = bookingMock();
		const inner = mockFetch(mock);
		let answer!: () => void;
		const held = new Promise<void>((resolve) => (answer = resolve));
		const gated = (async (input: RequestInfo | URL, init?: RequestInit) => {
			if (init?.method === 'POST') await held;
			return inner(input, init);
		}) as typeof fetch;
		const { rerender, root } = await toDetails(mock, { fetch: gated });
		await fill();
		await send();
		await screen.findByRole('button', { name: 'Scheduling...' });

		await rerender({ link: 'test-signal/second-link' });
		// The form the guest filled in is still there, waiting for its answer.
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada Lovelace');
		expect(root.dataset.phase).toBe('ready');

		// The other link's own read will never be answered.
		mock.link = 'pending';
		answer();
		const heading = await screen.findByRole('heading', { name: 'Booking Request Sent!' });
		await waitFor(() => expect(heading).toHaveFocus());
		// It stays, with what was booked, while the other link loads behind it.
		await waitFor(() =>
			expect(
				mock.requests.some((request) => request.includes('/links/test-signal/second-link'))
			).toBe(true)
		);
		await waitFor(() => expect(root.dataset.phase).toBe('loading'));
		expect(screen.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		expect(
			screen.getByText(/Saturday 26 December 2026\s*9:00 AM - 9:30 AM · UK, Ireland Time/)
		).toBeInTheDocument();
		expect(another()).toHaveAttribute('href', PAGE_URL);
		expect(screen.queryByText('Loading booking form...')).toBeNull();
	});
});

describe('going back on a narrow form', () => {
	it('puts the focus on the first day with a time, not on the day just left', async () => {
		const { root } = await open();
		const chosen = dayButton(root);
		chosen.focus();
		await fireEvent.click(chosen);
		await screen.findByRole('button', { name: '9:00 AM' });

		await fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
		const firstDay = root.querySelector<HTMLButtonElement>('[data-day]:not([disabled])')!;
		expect(firstDay).not.toBe(chosen);
		await waitFor(() => expect(firstDay).toHaveFocus());
		expect(firstDay).toHaveAttribute('tabindex', '0');
		expect(chosen).toHaveAttribute('tabindex', '-1');
		expect(chosen).toHaveAttribute('aria-pressed', 'false');
	});
});

describe('fresher data for the same link', () => {
	const TAKEN = 'Sorry, that time has just been taken. Please choose another slot.';
	const given = (mock: BookingMock, data = linkData()) => ({
		link: 'test-signal/guest-interview',
		host: BOOKING_ORIGIN,
		fetch: mockFetch(mock),
		initial: data
	});

	it('changes nothing at the details when the page gives the same data again, and the request is sent', async () => {
		const mock = bookingMock();
		const { rerender } = await toDetails(mock, given(mock));
		await fill();
		const reads = mock.requests.length;

		await rerender(given(mock));
		expect(screen.getByRole('heading', { name: 'Enter your details' })).toBeInTheDocument();
		expect(screen.getByText('9:00 AM - 9:30 AM')).toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada Lovelace');
		expect(screen.getByRole('checkbox', { name: /^I agree to the/ })).toBeChecked();
		expect(requestLine()).toHaveTextContent('');
		expect(mock.requests).toHaveLength(reads);

		await send();
		expect(
			await screen.findByRole('heading', { name: 'Booking Request Sent!' })
		).toBeInTheDocument();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].start_time).toBe('2026-12-26T09:00:00.000Z');
	});

	it('says above the button that the time has gone when the link’s length changes, as a status, once', async () => {
		const mock = bookingMock();
		const { rerender } = await toDetails(mock, given(mock));
		await fill();
		const button = screen.getByRole('button', { name: 'Schedule Interview' });
		button.focus();

		await rerender(given(mock, linkData({ duration_minutes: 60 })));
		formSays(TAKEN);
		expect(button).toHaveFocus();
		expect(screen.queryByText('9:00 AM - 9:30 AM')).toBeNull();
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada Lovelace');

		await send();
		formSays(TAKEN);
		expect(mock.sent).toEqual([]);
	});

	it('says it at the times when the time was chosen there, until another is chosen', async () => {
		const mock = bookingMock();
		const { rerender, root, container } = await open(mock, given(mock));
		await fireEvent.click(dayButton(root));
		const time = await screen.findByRole('button', { name: '9:00 AM' });
		await fireEvent.click(time);
		expect(screen.queryByText(TAKEN)).toBeNull();

		await rerender(given(mock, linkData({ duration_minutes: 60 })));
		const told = await screen.findByText(TAKEN);
		expect(told).toHaveAttribute('role', 'status');
		expect(screen.getAllByText(TAKEN)).toHaveLength(1);
		expect(screen.queryByRole('alert')).toBeNull();
		expect(screen.queryByRole('button', { name: 'Confirm 9:00 AM' })).toBeNull();
		expect(await axe(container)).toHaveNoViolations();

		await fireEvent.click(await screen.findByRole('button', { name: '9:30 AM' }));
		expect(screen.queryByText(TAKEN)).toBeNull();
		expect(screen.getByRole('button', { name: 'Confirm 9:30 AM' })).toBeInTheDocument();
	});
});

describe('the check before a request is sent', () => {
	// jsdom loads no frame, so there is nothing in one to look at: the frame
	// itself is checked here, and its page in tests/browser/booking.spec.ts.
	const FRAMES_APART = { iframes: false };

	it('draws no frame for a link that does not ask for the check', async () => {
		const mock = bookingMock({ submit: ['pending'] });
		await toDetails(mock);
		await fill();
		await send();
		await waitFor(() => expect(mock.sent).toHaveLength(1));
		expect(document.querySelector('iframe')).toBeNull();
	});

	it('puts the check page in a frame out of the visitor’s way, and sends the request with its token', async () => {
		const mock = checking(true);
		const { container } = await toDetails(mock);
		await fill();
		expect(document.querySelector('iframe')).toBeNull();
		await send();
		const frame = await checkFrame();
		expect(document.querySelectorAll('iframe')).toHaveLength(1);
		expect(frame).toHaveAttribute('title', 'Security check');
		expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
		expect(frame.inert).toBe(true);
		expect(frame).not.toHaveAttribute('sandbox');
		expect(frame.parentElement).not.toHaveAttribute('data-shown');
		const src = new URL(frame.src);
		expect(src.origin + src.pathname).toBe(`${BOOKING_ORIGIN}/embed/check`);
		expect(Object.fromEntries(src.searchParams)).toEqual({
			link: 'test-signal/guest-interview',
			origin: location.origin,
			contract: '1'
		});
		// The form waits, as for any send, and says nothing new.
		expect(screen.getByRole('button', { name: BOOKING_EN.submitting })).toBeDisabled();
		expect(requestLine().textContent?.trim()).toBe('');
		expect(mock.sent).toEqual([]);
		expect(await axe(container, FRAMES_APART)).toHaveNoViolations();

		checkSays(frame, 'ready');
		checkSays(frame, 'token', { token: 'tok-1' });
		expect(await screen.findByText('Booking Request Sent!')).toBeInTheDocument();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].check_token).toBe('tok-1');
		expect(document.querySelector('iframe')).toBeNull();
	});

	it('shows the frame and says so when the check needs the visitor', async () => {
		const mock = checking(true);
		const { container } = await toDetails(mock);
		await fill();
		await send();
		const frame = await checkFrame();
		checkSays(frame, 'ready');
		checkSays(frame, 'interactive');
		await formSays('Please complete the security check to send your request.');
		expect(frame.inert).toBe(false);
		// The keyboard is in the check: the next key goes to it.
		await waitFor(() => expect(frame).toHaveFocus());
		expect(frame.parentElement).toHaveAttribute('data-shown');
		expect(requestLine()).toHaveAttribute('data-wait');
		// It is the same frame: the check page is not loaded again.
		expect(document.querySelector('iframe')).toBe(frame);
		// The frame sits between the line that says so and the button.
		const foot = requestLine().parentElement!;
		expect([...foot.children].map((child) => child.className.split(' ')[0])).toEqual([
			'fd-error',
			'fd-check',
			'fd-submit'
		]);
		expect(mock.sent).toEqual([]);
		expect(await axe(container, FRAMES_APART)).toHaveNoViolations();

		checkSays(frame, 'token', { token: 'solved' });
		expect(await screen.findByText('Booking Request Sent!')).toBeInTheDocument();
		expect(mock.sent[0].check_token).toBe('solved');
	});

	it.each([
		['de', 'Sicherheitsprüfung', BOOKING_DE.checkPrompt],
		['fr', 'Contrôle de sécurité', BOOKING_FR.checkPrompt]
	])('names the frame and asks in the form’s language: %s', async (lang, title, prompt) => {
		const { rerender } = await toDetails(checking(true));
		await fill();
		await send();
		const frame = await checkFrame();
		await rerender({ lang });
		expect(frame).toHaveAttribute('title', title);
		checkSays(frame, 'interactive');
		await waitFor(() => expect(requestLine()).toHaveTextContent(prompt));
		expect(document.querySelector('iframe')).toBe(frame);
	});

	it('sends the request without a token when a check the link only asks for fails', async () => {
		const mock = checking(false);
		await toDetails(mock);
		await fill();
		await send();
		checkSays(await checkFrame(), 'error');
		expect(await screen.findByText('Booking Request Sent!')).toBeInTheDocument();
		expect(mock.sent).toHaveLength(1);
		expect('check_token' in mock.sent[0]).toBe(false);
		expect(document.querySelector('iframe')).toBeNull();
	});

	it('draws a new frame for each send of an unanswered request', async () => {
		const mock = checking(true, ['drop', accepted()]);
		await toDetails(mock);
		await fill();
		await send();
		const first = await checkFrame();
		checkSays(first, 'token', { token: 'tok-1' });
		await waitFor(() => expect(mock.sent).toHaveLength(1));
		const second = await waitFor(() => {
			const frame = document.querySelector<HTMLIFrameElement>('iframe');
			expect(frame).not.toBeNull();
			expect(frame).not.toBe(first);
			return frame!;
		});
		checkSays(second, 'token', { token: 'tok-2' });
		expect(await screen.findByText('Booking Request Sent!')).toBeInTheDocument();
		expect(mock.sent.map((body) => body.check_token)).toEqual(['tok-1', 'tok-2']);
	});

	it('ends the check when the form is taken out of the page', async () => {
		const mock = checking(false);
		const { unmount } = await toDetails(mock);
		await fill();
		await send();
		checkSays(await checkFrame(), 'ready');
		unmount();
		// A link that only asks for the check: the request goes without a token.
		await waitFor(() => expect(mock.sent).toHaveLength(1));
		expect('check_token' in mock.sent[0]).toBe(false);
	});

	it('does not send the focus to the check while it is out of sight', async () => {
		await toDetails(checking(true));
		await fill();
		await send();
		const frame = await checkFrame();
		checkSays(frame, 'ready');
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(frame).not.toHaveFocus();
		checkSays(frame, 'token', { token: 'tok-1' });
		expect(await screen.findByText('Booking Request Sent!')).toBeInTheDocument();
	});

	it('sends the focus to the submit button when the request is refused after the check had it', async () => {
		const mock = checking(true, [refusal(409, 'session_full')]);
		await toDetails(mock);
		await fill();
		await send();
		const frame = await checkFrame();
		checkSays(frame, 'interactive');
		await waitFor(() => expect(frame).toHaveFocus());
		checkSays(frame, 'token', { token: 'solved' });
		await formSays('Sorry, that time has just been taken. Please choose another slot.');
		const button = screen.getByRole('button', { name: 'Schedule Interview' });
		await waitFor(() => expect(button).toHaveFocus());
		expect(document.querySelector('iframe')).toBeNull();
	});

	describe('the page’s window when the check’s frame has gone', () => {
		/**
		 * A shown check with the focus in its frame. `after` says whether the
		 * form's document still has the focus once the frame has gone; it has it
		 * again when its window takes it. Each time the window takes the focus is
		 * noted: was the frame still in the page?
		 */
		async function shown(after: boolean) {
			await toDetails(checking(true));
			await fill();
			await send();
			const frame = await checkFrame();
			checkSays(frame, 'interactive');
			await waitFor(() => expect(frame).toHaveFocus());
			const taken: boolean[] = [];
			vi.mocked(document.hasFocus).mockImplementation(
				() => frame.isConnected || after || taken.length > 0
			);
			vi.spyOn(window, 'focus').mockImplementation(() => {
				taken.push(frame.isConnected);
			});
			return { frame, taken };
		}
		const sent = () => screen.findByRole('heading', { name: 'Booking Request Sent!' });

		it('takes the focus back once the frame has gone, when the frame held it and the document has lost it', async () => {
			const { frame, taken } = await shown(false);
			checkSays(frame, 'token', { token: 'solved' });
			const heading = await sent();
			expect(taken).toEqual([false]);
			await waitFor(() => expect(heading).toHaveFocus());
		});

		it('takes nothing when the document still has the focus once the frame has gone', async () => {
			const { frame, taken } = await shown(true);
			checkSays(frame, 'token', { token: 'solved' });
			await sent();
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(taken).toEqual([]);
		});

		it('takes nothing when the visitor had gone on to a field of the page', async () => {
			const { frame, taken } = await shown(false);
			const field = document.body.appendChild(document.createElement('input'));
			field.focus();
			vi.mocked(document.hasFocus).mockImplementation(() => frame.isConnected);
			checkSays(frame, 'token', { token: 'solved' });
			await sent();
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(taken).toEqual([]);
			field.remove();
		});

		it('takes nothing when the form’s document did not have the focus before', async () => {
			const { frame, taken } = await shown(false);
			vi.mocked(document.hasFocus).mockReturnValue(false);
			checkSays(frame, 'token', { token: 'solved' });
			await sent();
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(taken).toEqual([]);
		});
	});

	describe('the focus when the visitor has moved on meanwhile', () => {
		const PROMPT = 'Please complete the security check to send your request.';
		const TAKEN = 'Sorry, that time has just been taken. Please choose another slot.';
		/** A field of the page the form is on, outside the form. */
		function fieldOfThePage() {
			const field = document.createElement('input');
			field.setAttribute('aria-label', 'Search the site');
			document.body.append(field);
			return field;
		}
		let outside: HTMLInputElement | undefined;
		afterEach(() => {
			outside?.remove();
			outside = undefined;
		});
		const nowhere = () => {
			(document.activeElement as HTMLElement | null)?.blur();
			expect(document.body).toHaveFocus();
		};

		it('leaves the focus in another field of the page when the check is shown, and still says the check is waiting', async () => {
			await toDetails(checking(true));
			await fill();
			await send();
			const frame = await checkFrame();
			outside = fieldOfThePage();
			outside.focus();
			checkSays(frame, 'ready');
			checkSays(frame, 'interactive');
			await formSays(PROMPT);
			expect(frame.inert).toBe(false);
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(outside).toHaveFocus();
		});

		it.each([
			['on nothing', nowhere],
			['on the link under the form', () => fallbackLink().focus()]
		])('sends the focus to the check when it is %s', async (_where, place) => {
			await toDetails(checking(true));
			await fill();
			await send();
			const frame = await checkFrame();
			place();
			checkSays(frame, 'interactive');
			await waitFor(() => expect(frame).toHaveFocus());
		});

		it('sends the focus to the submit button after a refusal with a sentence when it is on nothing', async () => {
			await toDetails(checking(true, [refusal(409, 'session_full')]));
			await fill();
			await send();
			const frame = await checkFrame();
			nowhere();
			checkSays(frame, 'token', { token: 'tok-1' });
			await formSays(TAKEN);
			await waitFor(() =>
				expect(screen.getByRole('button', { name: 'Schedule Interview' })).toHaveFocus()
			);
		});

		it.each([
			['in another field of the page', () => (outside = fieldOfThePage())],
			['on the link under the form', () => fallbackLink()]
		])('leaves the focus %s after a refusal with a sentence', async (_where, place) => {
			await toDetails(checking(true, [refusal(409, 'session_full')]));
			await fill();
			await send();
			const frame = await checkFrame();
			const held = place();
			held.focus();
			checkSays(frame, 'token', { token: 'tok-1' });
			await formSays(TAKEN);
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(held).toHaveFocus();
		});

		it('leaves the focus in another field of the page when "Check again" appears, and still says why', async () => {
			vi.useRealTimers();
			vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
			await toDetails(bookingMock({ submit: ['drop', 'drop', 'drop', 'drop'] }));
			await fill();
			await send();
			outside = fieldOfThePage();
			outside.focus();
			await vi.advanceTimersByTimeAsync(11_000);
			const again = await screen.findByRole('button', { name: 'Check again' });
			await formSays(
				'We could not confirm that your request arrived. Check your connection and try again. Your request will not be sent twice.'
			);
			await vi.advanceTimersByTimeAsync(50);
			expect(outside).toHaveFocus();
			expect(again).not.toHaveFocus();
		});

		it('gives "Check again" the focus from the link under the form', async () => {
			vi.useRealTimers();
			vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
			await toDetails(bookingMock({ submit: ['drop', 'drop', 'drop', 'drop'] }));
			await fill();
			await send();
			fallbackLink().focus();
			await vi.advanceTimersByTimeAsync(11_000);
			const again = await screen.findByRole('button', { name: 'Check again' });
			await waitFor(() => expect(again).toHaveFocus());
		});

		it('leaves the focus in another field of the page when the request is accepted', async () => {
			await toDetails(bookingMock());
			await fill();
			outside = fieldOfThePage();
			outside.focus();
			await send();
			const heading = await screen.findByRole('heading', { name: 'Booking Request Sent!' });
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(outside).toHaveFocus();
			expect(heading).not.toHaveFocus();
			// The heading has not spoken by taking the focus: the status line says it.
			expect(statusLine()).toHaveTextContent(SENT_WORDS);
		});

		it('says nothing in the status line when the confirmation’s heading takes the focus', async () => {
			await toDetails(bookingMock());
			await fill();
			await send();
			const heading = await screen.findByRole('heading', { name: 'Booking Request Sent!' });
			await waitFor(() => expect(heading).toHaveFocus());
			expect(statusLine().textContent).toBe('');
		});

		it.each([
			['de', BOOKING_DE],
			['fr', BOOKING_FR]
		] as const)('says the confirmation in the form’s language: %s', async (lang, strings) => {
			const { rerender } = await toDetails(bookingMock());
			await fill();
			outside = fieldOfThePage();
			outside.focus();
			await send();
			await screen.findByRole('heading', { name: 'Booking Request Sent!' });
			await rerender({ lang });
			await screen.findByRole('heading', { name: strings.successTitle });
			await waitFor(() =>
				expect(statusLine()).toHaveTextContent(
					`${strings.successTitle} ${strings.successBodyEpisode}`
				)
			);
			expect(strings.successTitle).not.toBe(BOOKING_EN.successTitle);
			expect(outside).toHaveFocus();
		});

		it.each([
			['de', BOOKING_DE, 'Ihre Anfrage wurde gesendet. '],
			['fr', BOOKING_FR, 'Votre demande a été envoyée. ']
		] as const)(
			'ends the notice’s title with a full stop in the status line: %s',
			async (lang, strings, start) => {
				const url = 'https://thanks.example.test/after?showfm_receipt=r1';
				const { rerender } = await toDetails(bookingMock({ submit: [accepted(url)] }));
				await fill();
				outside = fieldOfThePage();
				outside.focus();
				await send();
				await screen.findByRole('heading', { name: 'Your request has been sent' });
				await rerender({ lang });
				await screen.findByRole('heading', { name: strings.redirectTitle });
				const body = strings.redirectBody.replace('{host}', 'thanks.example.test');
				await waitFor(() => expect(statusLine().textContent).toBe(start + body));
				expect(start).toBe(`${strings.redirectTitle}. `);
			}
		);

		it.each([
			['en', BOOKING_EN],
			['de', BOOKING_DE],
			['fr', BOOKING_FR]
		] as const)(
			'adds no full stop to a title that ends with a mark of its own: %s',
			async (lang, strings) => {
				const { rerender } = await toDetails(bookingMock());
				await fill();
				outside = fieldOfThePage();
				outside.focus();
				await send();
				await screen.findByRole('heading', { name: 'Booking Request Sent!' });
				await rerender({ lang });
				await waitFor(() =>
					expect(statusLine().textContent).toBe(
						`${strings.successTitle} ${strings.successBodyEpisode}`
					)
				);
				expect(strings.successTitle).toMatch(/!$/);
			}
		);

		it('says the notice before another site’s page when its heading does not take the focus, and stops when it does', async () => {
			const url = 'https://thanks.example.test/after?showfm_receipt=r1';
			await toDetails(bookingMock({ submit: [accepted(url)] }));
			await fill();
			outside = fieldOfThePage();
			outside.focus();
			await send();
			await screen.findByRole('heading', { name: 'Your request has been sent' });
			// The title has no closing mark of its own: the line gives it a full stop.
			await waitFor(() =>
				expect(statusLine().textContent).toBe(
					'Your request has been sent. Next, continue to thanks.example.test.'
				)
			);
			expect(outside).toHaveFocus();
			// The visitor comes back and stays: the heading takes the focus and speaks for itself.
			outside.blur();
			await fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
			const heading = await screen.findByRole('heading', { name: 'Booking Request Sent!' });
			await waitFor(() => expect(heading).toHaveFocus());
			expect(statusLine().textContent).toBe('');
		});

		it('leaves the focus in another field of the page when a state takes the form’s place', async () => {
			await toDetails(checking(true));
			await fill();
			await send();
			const frame = await checkFrame();
			outside = fieldOfThePage();
			outside.focus();
			checkSays(frame, 'error');
			await alertSays(
				'The security check could not load. Please try again, or use the booking page instead.'
			);
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(outside).toHaveFocus();
		});

		it('leaves the focus in another field of the page when a refusal names a field', async () => {
			await toDetails(
				bookingMock({
					submit: [
						refusal(400, 'validation_failed', '', {
							fields: [{ key: 'guest.email', code: 'invalid' }]
						})
					]
				})
			);
			await fill();
			outside = fieldOfThePage();
			outside.focus();
			await send();
			const email = screen.getByRole('textbox', { name: 'Email' });
			await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
			await formSays(
				'Some of the details could not be accepted. Please check the form and try again.'
			);
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(outside).toHaveFocus();
			expect(email).not.toHaveFocus();
		});

		it('sends the focus to the field a refusal names from the link under the form', async () => {
			await toDetails(
				bookingMock({
					submit: [
						refusal(400, 'validation_failed', '', {
							fields: [{ key: 'guest.email', code: 'invalid' }]
						})
					]
				})
			);
			await fill();
			fallbackLink().focus();
			await send();
			await waitFor(() => expect(screen.getByRole('textbox', { name: 'Email' })).toHaveFocus());
		});

		it('leaves the focus in another field of the page when the days of a month the keyboard turned to arrive', async () => {
			const { root } = await open();
			dayButton(root, '2026-12-22').focus();
			// The key, and at once the visitor is elsewhere: the days are still on their way.
			const turned = fireEvent.keyDown(document.activeElement!, { key: 'PageDown', bubbles: true });
			outside = fieldOfThePage();
			outside.focus();
			await turned;
			await screen.findByRole('heading', { name: 'January 2027' });
			await waitFor(() => expect(dayButton(root, '2027-01-01')).toBeEnabled());
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(outside).toHaveFocus();
			// The calendar's own line says the days are there.
			const line = screen.getByText('Choose an available date.');
			expect(line).toHaveAttribute('role', 'status');
		});
	});

	describe('the focus when the form’s document does not have it', () => {
		const TAKEN = 'Sorry, that time has just been taken. Please choose another slot.';
		const away = () => vi.mocked(document.hasFocus).mockReturnValue(false);
		/** The window has the focus again: the visitor is back. */
		const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
		/**
		 * The window has the focus again: the visitor is back. `gesture` is what
		 * their press or key does next, in the same turn, such as focusing what
		 * they pressed. The form looks one turn later.
		 */
		const back = async (gesture: () => void = () => {}) => {
			vi.mocked(document.hasFocus).mockReturnValue(true);
			window.dispatchEvent(new Event('focus'));
			gesture();
			await settle();
		};
		const nowhere = () => {
			(document.activeElement as HTMLElement | null)?.blur();
			expect(document.body).toHaveFocus();
		};
		/** An accepted request whose answer came while the visitor was away. */
		async function acceptedWhileAway() {
			const drawn = await toDetails(bookingMock());
			await fill();
			nowhere();
			away();
			await send();
			const heading = await screen.findByRole('heading', { name: 'Booking Request Sent!' });
			await settle();
			return { ...drawn, heading };
		}

		it('makes no move while the visitor is away, and one when the window has the focus again', async () => {
			const { heading } = await acceptedWhileAway();
			expect(heading).not.toHaveFocus();
			expect(document.body).toHaveFocus();
			// Said at the time of the answer, in the status line.
			expect(statusLine()).toHaveTextContent(SENT_WORDS);
			await back();
			expect(heading).toHaveFocus();
			await waitFor(() => expect(statusLine().textContent).toBe(''));
		});

		it('makes the waiting move without scrolling the page', async () => {
			const { heading } = await acceptedWhileAway();
			const focus = vi.spyOn(heading, 'focus');
			await back();
			expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
			expect(heading).toHaveFocus();
		});

		it('makes a move at once with no option, so the browser brings its target into view', async () => {
			await toDetails(bookingMock());
			await fill();
			const focus = vi.spyOn(HTMLElement.prototype, 'focus');
			await send();
			const heading = await screen.findByRole('heading', { name: 'Booking Request Sent!' });
			await waitFor(() => expect(heading).toHaveFocus());
			expect(focus.mock.contexts).toContain(heading);
			expect(focus.mock.calls[focus.mock.contexts.indexOf(heading)]).toEqual([undefined]);
		});

		it('looks one turn after the window’s focus, not at it', async () => {
			const { heading } = await acceptedWhileAway();
			vi.mocked(document.hasFocus).mockReturnValue(true);
			window.dispatchEvent(new Event('focus'));
			expect(heading).not.toHaveFocus();
			await settle();
			expect(heading).toHaveFocus();
		});

		it('waits for the next return when the visitor is gone again within the turn', async () => {
			const { heading } = await acceptedWhileAway();
			await back(away);
			expect(heading).not.toHaveFocus();
			await back();
			expect(heading).toHaveFocus();
		});

		it('makes no move when the form leaves the page within the turn', async () => {
			const { heading, unmount } = await acceptedWhileAway();
			const focus = vi.spyOn(heading, 'focus');
			await back(unmount);
			expect(focus).not.toHaveBeenCalled();
		});

		it('makes the move only once: a later focus of the window moves nothing', async () => {
			const { heading } = await acceptedWhileAway();
			await back();
			expect(heading).toHaveFocus();
			nowhere();
			await back();
			expect(document.body).toHaveFocus();
		});

		it.each([
			['a field of the page', () => document.body.appendChild(document.createElement('input'))],
			[
				'something in the form',
				(root: HTMLElement) => root.querySelector<HTMLElement>('a, button')!
			]
		])('makes no move when the visitor comes back to %s', async (_where, place) => {
			const { heading, root } = await acceptedWhileAway();
			const chosen = place(root);
			// What they pressed takes the focus after the window's focus event, in the same turn.
			await back(() => chosen.focus());
			expect(chosen).toHaveFocus();
			expect(heading).not.toHaveFocus();
			// And not later either: the one chance has been used.
			nowhere();
			await back();
			expect(document.body).toHaveFocus();
			if (chosen instanceof HTMLInputElement) chosen.remove();
		});

		/** A refusal that names a field, answered while the visitor was away. */
		async function namedWhileAway() {
			const drawn = await toDetails(
				bookingMock({
					submit: [
						refusal(400, 'validation_failed', '', {
							fields: [{ key: 'guest.email', code: 'invalid' }]
						})
					]
				})
			);
			await fill();
			nowhere();
			away();
			await send();
			const email = screen.getByRole('textbox', { name: 'Email' });
			await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
			await settle();
			return { ...drawn, email };
		}
		/** A month turned by keyboard whose days came while the visitor was away. */
		async function turnedWhileAway() {
			const drawn = await open();
			dayButton(drawn.root, '2026-12-22').focus();
			const turned = fireEvent.keyDown(document.activeElement!, { key: 'PageDown', bubbles: true });
			away();
			await turned;
			await screen.findByRole('heading', { name: 'January 2027' });
			await waitFor(() => expect(dayButton(drawn.root, '2027-01-01')).toBeEnabled());
			await settle();
			return drawn;
		}

		it.each([
			['the confirmation', acceptedWhileAway],
			['a field a refusal names', namedWhileAway],
			['a day of a month the keyboard turned to', turnedWhileAway]
		])('stops listening when the form leaves the page: %s', async (_move, reach) => {
			const listen = vi.spyOn(window, 'addEventListener');
			const unlisten = vi.spyOn(window, 'removeEventListener');
			const { unmount } = await reach();
			const waiting = listen.mock.calls.filter(([type]) => type === 'focus');
			expect(waiting).toHaveLength(1);
			unmount();
			expect(unlisten).toHaveBeenCalledWith('focus', waiting[0][1]);
		});

		it('says its sentence at the time of the answer, and sends the focus to the submit button afterwards', async () => {
			await toDetails(bookingMock({ submit: [refusal(409, 'session_full')] }));
			await fill();
			nowhere();
			away();
			await send();
			await formSays(TAKEN);
			await settle();
			const button = screen.getByRole('button', { name: 'Schedule Interview' });
			expect(button).not.toHaveFocus();
			await back();
			expect(button).toHaveFocus();
		});

		it('holds the field a refusal names until the visitor is back', async () => {
			const { email } = await namedWhileAway();
			expect(email).not.toHaveFocus();
			await back();
			expect(email).toHaveFocus();
		});

		it('holds the day of a month the keyboard turned to until the visitor is back', async () => {
			const { root } = await turnedWhileAway();
			expect(dayButton(root, '2027-01-01')).not.toHaveFocus();
			nowhere();
			await back();
			expect(dayButton(root, '2027-01-01')).toHaveFocus();
		});

		it('makes the waiting move to the field a refusal names without scrolling the page', async () => {
			const { email } = await namedWhileAway();
			const focus = vi.spyOn(email, 'focus');
			await back();
			expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
			expect(email).toHaveFocus();
		});

		it('makes the waiting move to the day of a turned month without scrolling the page', async () => {
			const { root } = await turnedWhileAway();
			nowhere();
			const day = dayButton(root, '2027-01-01');
			const focus = vi.spyOn(day, 'focus');
			await back();
			expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
			expect(day).toHaveFocus();
		});

		it('makes the waiting move to the month button, when the turned month has no days, without scrolling the page', async () => {
			const { root } = await open(
				bookingMock({
					dates: (year, month) => (month === 12 ? ['2026-12-22', '2026-12-23'] : [])
				})
			);
			dayButton(root, '2026-12-22').focus();
			const turned = fireEvent.keyDown(document.activeElement!, { key: 'PageDown', bubbles: true });
			away();
			await turned;
			await screen.findByText('No available dates this month. Try another month.');
			await settle();
			const next = screen.getByRole('button', { name: 'Next' });
			expect(next).not.toHaveFocus();
			nowhere();
			const focus = vi.spyOn(next, 'focus');
			await back();
			expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
			expect(next).toHaveFocus();
		});
	});

	describe('"Try again" after a check that gave no token', () => {
		const COULD_NOT =
			'The security check could not load. Please try again, or use the booking page instead.';
		/** A link that requires the check and asks for a phone number. */
		function requiring() {
			const mock = checking(true);
			mock.data = { ...mock.data, link: { ...mock.data.link, collect_phone: true } };
			return mock;
		}
		/** A form whose required check has failed. */
		async function failed(mock = requiring()) {
			const rendered = await toDetails(mock);
			await type(screen.getByRole('textbox', { name: 'Phone' }), '+44 20 7946 0000');
			await fill();
			await send();
			checkSays(await checkFrame(), 'error');
			await alertSays(COULD_NOT);
			return { ...rendered, mock };
		}
		const stateHeading = () => screen.getByRole('heading', { name: 'Booking Unavailable' });

		it('is a button after the message and before the address and the link, and the state’s heading takes the focus', async () => {
			const { container } = await failed();
			// The sentence names both ways out: the button and the link.
			expect(BOOKING_EN.stateCheck).toBe(COULD_NOT);
			expect(COULD_NOT).toMatch(/try again, or use the booking page/);
			await waitFor(() => expect(stateHeading()).toHaveFocus());
			const again = screen.getByRole('button', { name: 'Try again' });
			expect(again).toHaveAttribute('type', 'button');
			expect(
				[...stateHeading().parentElement!.children].map((part) => part.className.split(' ')[0])
			).toEqual([
				'bk-state-mark',
				'bk-state-title',
				'bk-state-text',
				'bk-retry',
				'bk-state-address'
			]);
			expect(
				again.compareDocumentPosition(fallbackLink()) & Node.DOCUMENT_POSITION_FOLLOWING
			).toBeTruthy();
			expect(screen.queryByRole('textbox')).toBeNull();
			expect(await axe(container)).toHaveNoViolations();
		});

		it('brings the form back as it was, runs the check again and sends the request', async () => {
			const { container, mock } = await failed();
			await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

			const heading = await screen.findByRole('heading', { name: 'Enter your details' });
			await waitFor(() => expect(heading).toHaveFocus());
			expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada Lovelace');
			expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('ada@example.test');
			expect(screen.getByRole('textbox', { name: 'Phone' })).toHaveValue('+44 20 7946 0000');
			expect(screen.getByRole('checkbox', { name: /^I agree to the/ })).toBeChecked();
			expect(screen.getByRole('button', { name: BOOKING_EN.submitting })).toBeDisabled();
			expect(screen.queryByRole('alert')).toBeNull();
			expect(mock.sent).toEqual([]);
			const frame = await checkFrame();
			expect(frame.inert).toBe(true);
			expect(await axe(container, FRAMES_APART)).toHaveNoViolations();

			checkSays(frame, 'ready');
			checkSays(frame, 'token', { token: 'tok-2' });
			expect(await screen.findByText('Booking Request Sent!')).toBeInTheDocument();
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].check_token).toBe('tok-2');
			expect(mock.sent[0].guest).toMatchObject({
				name: 'Ada Lovelace',
				email: 'ada@example.test',
				phone: '+44 20 7946 0000'
			});
		});

		it('shows the state again, with the focus on its heading, when the check fails again', async () => {
			const { mock } = await failed();
			await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
			checkSays(await checkFrame(), 'error');
			await alertSays(COULD_NOT);
			await waitFor(() => expect(stateHeading()).toHaveFocus());
			expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
			expect(mock.sent).toEqual([]);
		});

		it.each([
			['de', BOOKING_DE],
			['fr', BOOKING_FR]
		] as const)('is in the form’s language: %s', async (lang, strings) => {
			const { rerender } = await failed();
			await rerender({ lang });
			expect(screen.getByRole('button', { name: strings.retry })).toBeInTheDocument();
			expect(strings.retry).not.toBe(BOOKING_EN.retry);
			// The sentence names both ways out, in that language.
			await alertSays(strings.stateCheck);
			expect(strings.stateCheck).toMatch(
				lang === 'de' ? /erneut.*Buchungsseite/ : /réessayer.*page de réservation/
			);
		});

		it('shows the same state when the booking host refuses a request that went without a token', async () => {
			const mock = bookingMock({ submit: [refusal(403, 'check_required'), accepted()] });
			await toDetails(mock);
			await fill();
			await send();
			await alertSays(COULD_NOT);
			await waitFor(() => expect(stateHeading()).toHaveFocus());
			await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
			const frame = await checkFrame();
			checkSays(frame, 'token', { token: 'tok-2' });
			expect(await screen.findByText('Booking Request Sent!')).toBeInTheDocument();
			expect(mock.sent).toHaveLength(2);
			expect(mock.sent[1].check_token).toBe('tok-2');
			expect(mock.sent[1].idempotency_key).toBe(mock.sent[0].idempotency_key);
		});
	});
});
