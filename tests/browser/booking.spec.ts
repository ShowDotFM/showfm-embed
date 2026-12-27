/**
 * <showfm-booking> and <showfm-booking-receipt> in Chromium, Firefox and
 * WebKit, against the built v1.js and its booking chunk and a mock of the
 * booking host (booking-harness.ts).
 *
 * - The two layouts and their card sizes, and the width they switch at.
 * - Where the focus goes at each step, and the whole form by keyboard.
 * - 320px wide, and text at 200%.
 * - Every state: axe, its link to the booking page, and every text colour
 *   and background from the element's palette at WCAG AA.
 * - What happens after a request: the confirmation, the notice before
 *   another site's page, the same site's page, and a form inside a frame.
 * - The thank-you message.
 *
 * No test may reach a host it did not mock.
 */
import {
	expect,
	test,
	type FrameLocator,
	type Locator,
	type Page,
	type Route
} from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { episodePayload } from '../fixtures/episode';
import {
	BOOKING_ORIGIN,
	CLICK_LOADERS,
	DAY,
	PAGE_ORIGIN,
	PNG,
	accepted,
	bookingFormPage,
	bookingFormServerHtml,
	bookingFormServerPage,
	bookingMock,
	bookingTag,
	checkTokenOf,
	linkData,
	openDays,
	refusal,
	serveBooking,
	slotsFor,
	type BookingMock,
	type BookingPage
} from './booking-harness';
import { nonceAttribute, underPolicies, type Served } from './policy';

test.use({ timezoneId: 'Europe/London', locale: 'en-GB' });

const PAGE_URL = `${BOOKING_ORIGIN}/test-signal/guest-interview`;
const RECEIPT = {
	first_name: 'Ada',
	start_time: '2026-12-26T09:00:00.000Z',
	end_time: '2026-12-26T09:30:00.000Z',
	timezone: 'Europe/London',
	link_name: 'Guest interview',
	show_name: 'Test Signal',
	status: 'requested'
};
/** Records both booking events on the page, as a page's own script would hear them. */
const LISTEN = `<script>window.heard=[];for(const name of ['showfm:booking-requested','showfm:booking-receipt'])document.addEventListener(name,(event)=>window.heard.push({name,detail:event.detail,target:event.target.localName}));</script>`;

let mocks: BookingMock[] = [];
test.afterEach(() => {
	const unexpected = mocks.flatMap((mock) => mock.unexpected);
	const referrers = mocks.flatMap((mock) => mock.referrers);
	mocks = [];
	expect(unexpected).toEqual([]);
	expect(referrers).toEqual([]);
});

interface Open extends BookingPage {
	mock?: BookingMock;
	viewport?: number;
	attributes?: string;
	body?: string;
}

/** Opens a page with the booking form and returns the form. */
async function open(page: Page, options: Open = {}): Promise<Locator> {
	const { mock = bookingMock(), viewport = 1280, attributes = '', body, ...rest } = options;
	await page.setViewportSize({ width: viewport, height: 900 });
	mocks.push(mock);
	await serveBooking(page, body ?? bookingTag(attributes), mock, { head: LISTEN, ...rest });
	return page.locator('showfm-booking');
}

type Scope = Locator | FrameLocator;
const dayButton = (form: Scope, day = DAY) => form.locator(`[data-day="${day}"]`);
/** A time in the list, by its whole name ("9:00 AM" is not "Confirm 9:00 AM"). */
const slot = (form: Scope, name: string) => form.getByRole('button', { name, exact: true });

/** From the calendar to the details, by pointer. */
async function toDetails(form: Scope) {
	await dayButton(form).click();
	await slot(form, '9:00 AM').click();
	await form.getByRole('button', { name: 'Confirm 9:00 AM' }).click();
	await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeVisible();
}

async function fill(form: Scope) {
	await form.getByRole('textbox', { name: 'Name' }).first().fill('Ada Lovelace');
	await form.getByRole('textbox', { name: 'Email' }).first().fill('ada@example.test');
	await form.getByRole('checkbox', { name: /^I agree to the/ }).check();
}

const send = (form: Scope) => form.getByRole('button', { name: 'Schedule Interview' }).click();

const cardBox = async (form: Scope) => (await form.locator('.bk-card').boundingBox())!;
const cardWidth = (form: Scope) =>
	expect.poll(async () => Math.round((await cardBox(form)).width), { timeout: 3000 });

/** The page is no wider than its window: nothing overflows sideways. */
async function expectNoSidewaysScroll(page: Page) {
	const { scroll, client } = await page.evaluate(() => ({
		scroll: document.documentElement.scrollWidth,
		client: document.documentElement.clientWidth
	}));
	expect(scroll).toBeLessThanOrEqual(client);
}

interface Finding {
	text: string;
	problem: string;
}

/**
 * Runs in the page: every piece of visible text in the booking elements'
 * shadow trees against the element's palette, as states.spec.ts holds the
 * other elements. Text in a disabled control is exempt (WCAG 1.4.3).
 */
function audit(): { findings: Finding[]; texts: number } {
	type Rgba = [number, number, number, number];
	const TEXT = [
		'--pp-fg-strong',
		'--pp-fg',
		'--pp-muted',
		'--pp-accent-text',
		'--pp-accent-fg',
		'--pp-error'
	];
	const SURFACE = ['--pp-bg', '--pp-tint', '--pp-ctrl-bg', '--pp-ctrl-hover', '--pp-accent'];
	const probe = document.createElement('i');
	document.body.append(probe);
	const asColor = (value: string) => {
		probe.style.color = '';
		probe.style.color = value;
		return getComputedStyle(probe).color;
	};
	const tokens = (element: Element, names: string[]) => {
		const style = getComputedStyle(element);
		return names
			.map((name) => style.getPropertyValue(name).trim())
			.filter(Boolean)
			.map(asColor);
	};
	const parse = (value: string): Rgba | null => {
		const match = /rgba?\(([^)]+)\)/.exec(value);
		if (!match) return null;
		const parts = match[1]
			.split(/[\s,/]+/)
			.filter(Boolean)
			.map(Number);
		return [parts[0], parts[1], parts[2], parts[3] ?? 1];
	};
	const over = (top: Rgba, bottom: Rgba): Rgba => {
		const a = top[3];
		return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as Rgba;
	};
	const luminance = ([r, g, b]: Rgba) => {
		const linear = (channel: number) => {
			const c = channel / 255;
			return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
		};
		return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
	};
	const ratio = (a: Rgba, b: Rgba) => {
		const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
		return (light + 0.05) / (dark + 0.05);
	};
	const parentOf = (element: Element): Element | null =>
		element.parentElement ?? ((element.parentNode as ShadowRoot | null)?.host || null);
	const inShadow = (element: Element) => element.getRootNode() instanceof ShadowRoot;
	const shown = (element: Element) => {
		const box = element.getBoundingClientRect();
		return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== 'hidden';
	};
	const exempt = (element: Element) =>
		!!element.closest('button:disabled, input:disabled, select:disabled, textarea:disabled');
	const findings: Finding[] = [];
	let texts = 0;
	const check = (element: Element, text: string) => {
		const style = getComputedStyle(element);
		const size = parseFloat(style.fontSize);
		if (size < 1) return;
		texts += 1;
		const report = (problem: string) => findings.push({ text: text.slice(0, 40), problem });
		const color = style.color;
		if (!tokens(element, TEXT).includes(color)) report(`colour ${color} is not from the palette`);
		const layers: Rgba[] = [];
		for (let at: Element | null = element; at; at = parentOf(at)) {
			const background = getComputedStyle(at).backgroundColor;
			const layer = parse(background);
			if (!layer || layer[3] === 0) continue;
			if (inShadow(at) && !tokens(at, SURFACE).includes(background)) {
				report(`background ${background} on <${at.localName}> is not from the palette`);
			}
			layers.push(layer);
			if (layer[3] === 1) break;
		}
		const bg = layers
			.reverse()
			.reduce<Rgba>((under, layer) => over(layer, under), [255, 255, 255, 1]);
		const fg = parse(color)!;
		let opacity = 1;
		for (let at: Element | null = element; at; at = parentOf(at)) {
			opacity *= Number(getComputedStyle(at).opacity);
		}
		const value = ratio(over([fg[0], fg[1], fg[2], fg[3] * opacity], bg), bg);
		const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
		if (value < (large ? 3 : 4.5)) {
			report(`${value.toFixed(2)}:1 on rgb(${bg.slice(0, 3).map(Math.round).join(', ')})`);
		}
	};
	for (const host of document.querySelectorAll('showfm-booking, showfm-booking-receipt')) {
		for (const element of host.shadowRoot?.querySelectorAll('*') ?? []) {
			if (element.closest('svg, style') || !shown(element) || exempt(element)) continue;
			for (const node of element.childNodes) {
				const text = node.nodeType === 3 ? node.textContent!.trim() : '';
				if (text) check(element, text);
			}
		}
	}
	probe.remove();
	return { findings, texts };
}

async function expectPalette(page: Page) {
	const result = await page.evaluate(audit);
	expect(result.findings).toEqual([]);
	expect(result.texts).toBeGreaterThan(0);
}

// ── Layouts ───────────────────────────────────────────────────────────
test.describe('the wide layout', () => {
	test('shows the details, the calendar and the times side by side, at the page’s sizes', async ({
		page
	}) => {
		const form = await open(page);
		await expect(form.getByText('Choose an available date.')).toBeVisible();
		await cardWidth(form).toBe(660);
		await expect(form.getByRole('heading', { level: 2, name: 'Guest interview' })).toBeVisible();
		await expect(
			form.getByRole('heading', { level: 3, name: 'Select a date & time' })
		).toBeVisible();
		// One of each control is on show: the other layout's are not.
		await expect(form.getByRole('button', { name: 'Change time zone' })).toHaveCount(1);
		await expect(form.getByRole('button', { name: /^Go back/ })).toHaveCount(0);
		await expectNoAxeViolations(page);

		// A day: the times open beside the calendar and the focus stays put.
		await dayButton(form).click();
		await cardWidth(form).toBe(960);
		await expect(dayButton(form)).toBeFocused();
		await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'true');
		await expect(form.getByRole('heading', { name: 'Sat 26 Dec' })).toBeVisible();
		await expect(form.getByText('11 times available').filter({ visible: true })).toHaveCount(1);
		await expect(form.getByRole('group', { name: 'Time format' })).toHaveCount(1);
		const calendar = (await form.locator('.cal-grid').boundingBox())!;
		const times = (await slot(form, '9:00 AM').boundingBox())!;
		expect(times.x).toBeGreaterThan(calendar.x + calendar.width);
		await expectNoAxeViolations(page);

		// A time and Confirm: the details take the calendar's place.
		await slot(form, '9:00 AM').click();
		await expect(form.getByText('9:00 AM - 9:30 AM')).toBeVisible();
		await form.getByRole('button', { name: 'Confirm 9:00 AM' }).click();
		await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeFocused();
		await cardWidth(form).toBe(722);
		expect(Math.round((await cardBox(form)).height)).toBe(648);
		await expect(form.getByRole('button', { name: /^Go back/ })).toHaveCount(1);
		await expectNoAxeViolations(page);

		// Back keeps the time.
		await form.getByRole('button', { name: 'Go back to select a different time' }).click();
		await cardWidth(form).toBe(960);
		await expect(slot(form, '9:00 AM')).toHaveAttribute('aria-pressed', 'true');
	});

	test('scrolls a long form inside the card, with the button always in reach', async ({ page }) => {
		const form = await open(page, {
			mock: bookingMock({
				data: linkData({
					collect_phone: true,
					allow_additional_guests: true,
					max_additional_guests: 3,
					custom_fields: [
						{ key: 'a', label: 'Company', type: 'text', required: true, placeholder: null },
						{ key: 'b', label: 'Your story', type: 'textarea', required: false, placeholder: null }
					],
					research: {
						enabled: true,
						fields: [
							{ kind: 'website', label: 'Your website', required: true },
							{ kind: 'bio', label: 'About you', required: false }
						]
					}
				})
			})
		});
		await toDetails(form);
		expect(Math.round((await cardBox(form)).height)).toBe(648);
		const card = await cardBox(form);
		const button = (await form.getByRole('button', { name: 'Schedule Interview' }).boundingBox())!;
		expect(button.y + button.height).toBeLessThanOrEqual(card.y + card.height);
		await expectNoAxeViolations(page);
		await expectPalette(page);
	});
});

test.describe('the narrow layout', () => {
	test('shows one step at a time and moves the focus with it', async ({ page }) => {
		const form = await open(page, { viewport: 390 });
		await expect(form.getByText('Choose an available date.')).toBeVisible();
		expect((await cardBox(form)).width).toBeLessThanOrEqual(358);
		await expect(form.getByRole('button', { name: 'Change time zone' })).toHaveCount(1);
		await expectNoAxeViolations(page);

		// A day: the times replace the calendar and take the focus.
		await dayButton(form).click();
		await expect(form.getByRole('heading', { name: 'Select a time' })).toBeFocused();
		await expect(form.getByText('Saturday 26 December 2026')).toBeVisible();
		await expect(dayButton(form)).toBeHidden();
		await expect(form.getByText('11 times available').filter({ visible: true })).toHaveCount(1);
		await expect(form.getByRole('button', { name: 'Change time zone' })).toHaveCount(1);
		await expect(form.getByRole('group', { name: 'Time format' })).toHaveCount(1);
		await expectNoAxeViolations(page);

		await slot(form, '9:00 AM').click();
		await form.getByRole('button', { name: 'Confirm 9:00 AM' }).click();
		await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeFocused();
		await expect(slot(form, '9:00 AM')).toBeHidden();
		await expectNoAxeViolations(page);

		// Back to the times, with the time kept; back again to the day.
		await form.getByRole('button', { name: 'Go back' }).click();
		await expect(form.getByRole('heading', { name: 'Select a time' })).toBeFocused();
		await expect(slot(form, '9:00 AM')).toHaveAttribute('aria-pressed', 'true');
		// The day is no longer chosen: the focus is on the first day with a time.
		await form.getByRole('button', { name: 'Go back' }).click();
		const firstDay = form.locator('[data-day]:not([disabled])').first();
		await expect(firstDay).toBeFocused();
		await expect(firstDay).toHaveAttribute('data-day', '2026-12-22');
		await expect(firstDay).toHaveAttribute('tabindex', '0');
		await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'false');
		await expect(form.getByRole('button', { name: 'Go back' })).toHaveCount(0);
	});

	test('Back from the times puts the focus on the first day with a time and forgets the time', async ({
		page
	}) => {
		const form = await open(page, { viewport: 390 });
		await dayButton(form).click();
		await slot(form, '9:30 AM').click();
		await form.getByRole('button', { name: 'Go back' }).click();
		await expect(form.getByRole('heading', { name: 'Select a time' })).toBeHidden();
		const firstDay = form.locator('[data-day]:not([disabled])').first();
		await expect(firstDay).toBeFocused();
		await expect(firstDay).toHaveAttribute('data-day', '2026-12-22');
		await expect(dayButton(form)).toHaveAttribute('tabindex', '-1');

		await dayButton(form).click();
		await expect(slot(form, '9:30 AM')).toHaveAttribute('aria-pressed', 'false');
	});

	test('keeps Confirm in reach without covering the last time', async ({ page }) => {
		const form = await open(page, { viewport: 390 });
		await page.setViewportSize({ width: 390, height: 560 });
		await dayButton(form).click();
		const confirm = form.getByRole('button', { name: 'Select a time' });
		await expect(confirm).toBeInViewport();
		const last = slot(form, '2:00 PM');
		await last.scrollIntoViewIfNeeded();
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await expect(confirm).toBeInViewport();
		const lastBox = (await last.boundingBox())!;
		const bar = (await form.locator('.ts-confirm').boundingBox())!;
		expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(bar.y + 1);
		await last.click();
		await expect(form.getByRole('button', { name: 'Confirm 2:00 PM' })).toBeEnabled();
	});
});

test.describe('the width the layouts switch at', () => {
	test('is 960px of the form’s own width', async ({ page }) => {
		const narrow = await open(page, { viewport: 1280, width: 959 + 32 });
		await expect(narrow.getByText('Choose an available date.')).toBeVisible();
		expect(await narrow.evaluate((element) => element.getBoundingClientRect().width)).toBe(959);
		await dayButton(narrow).click();
		await expect(narrow.getByRole('heading', { name: 'Select a time' })).toBeFocused();
		await expect(dayButton(narrow)).toBeHidden();

		const wide = await open(page, { viewport: 1280, width: 960 + 32 });
		expect(await wide.evaluate((element) => element.getBoundingClientRect().width)).toBe(960);
		await dayButton(wide).click();
		await expect(dayButton(wide)).toBeVisible();
		await cardWidth(wide).toBe(960);
	});

	test('follows --showfm-booking-wide, which a page can set by the width of its window', async ({
		page
	}) => {
		// The booking page's own rule: wide from a 1024px window.
		const head = `${LISTEN}<style>showfm-booking{--showfm-booking-wide:100000px}@media (min-width:1024px){showfm-booking{--showfm-booking-wide:0px}}</style>`;
		const form = await open(page, { viewport: 1023, head });
		await expect(form.getByText('Choose an available date.')).toBeVisible();
		await dayButton(form).click();
		await expect(dayButton(form)).toBeHidden();
		await expect(form.getByRole('heading', { name: 'Select a time' })).toBeVisible();
		// One pixel wider, with nothing reloaded: the same step, side by side.
		await page.setViewportSize({ width: 1024, height: 900 });
		await expect(dayButton(form)).toBeVisible();
		await expect(form.getByRole('heading', { name: 'Sat 26 Dec' })).toBeVisible();
		await cardWidth(form).toBe(960);
		await page.setViewportSize({ width: 1023, height: 900 });
		await expect(dayButton(form)).toBeHidden();
		// The type is the same size in both: the property moves only the switch.
		const size = await form
			.locator('.bk-body')
			.evaluate((element) => getComputedStyle(element).fontSize);
		expect(size).toBe('14px');
	});

	test('can be set on the element itself', async ({ page }) => {
		const form = await open(page, {
			viewport: 700,
			attributes: 'style="--showfm-booking-wide:600px"'
		});
		await expect(form.getByText('Choose an available date.')).toBeVisible();
		await dayButton(form).click();
		await expect(dayButton(form)).toBeVisible();
		await expect(form.getByRole('heading', { name: 'Sat 26 Dec' })).toBeVisible();
	});
});

for (const viewport of [320, 390]) {
	test(`fits a ${viewport}px window at every step`, async ({ page }) => {
		const form = await open(page, {
			viewport,
			mock: bookingMock({
				data: linkData({
					description: 'A conversation for the show, about anything you like to talk about.',
					collect_phone: true,
					allow_additional_guests: true,
					max_additional_guests: 2,
					custom_fields: [
						{
							key: 'a',
							label: 'What would you most like to talk about on the show?',
							type: 'dropdown',
							required: true,
							placeholder: null,
							options: ['Something with a very long name that has to wrap somewhere', 'Other']
						}
					]
				})
			})
		});
		await expect(form.getByText('Choose an available date.')).toBeVisible();
		await expectNoSidewaysScroll(page);
		await expectNoAxeViolations(page);
		await dayButton(form).click();
		await expect(slot(form, '9:00 AM')).toBeVisible();
		await expectNoSidewaysScroll(page);
		await form.getByRole('button', { name: 'Change time zone' }).click();
		await expect(form.getByRole('dialog', { name: 'Choose your time zone' })).toBeVisible();
		await expectNoSidewaysScroll(page);
		const dialog = (await form.getByRole('dialog').boundingBox())!;
		expect(dialog.x).toBeGreaterThanOrEqual(0);
		expect(dialog.x + dialog.width).toBeLessThanOrEqual(viewport);
		await page.keyboard.press('Escape');
		await slot(form, '9:00 AM').click();
		await form.getByRole('button', { name: 'Confirm 9:00 AM' }).click();
		await form.getByRole('button', { name: 'Add another guest' }).click();
		await expectNoSidewaysScroll(page);
		await expectNoAxeViolations(page);
		// Every control is inside the window.
		for (const control of await form
			.locator('input:visible, select:visible, textarea:visible')
			.all()) {
			const box = (await control.boundingBox())!;
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(viewport);
		}
		await form.getByRole('button', { name: 'Remove guest 1' }).click();
		await fill(form);
		await form.getByRole('combobox').selectOption('Other');
		await send(form);
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
		await expectNoSidewaysScroll(page);
		await expectNoAxeViolations(page);
	});
}

for (const viewport of [1280, 390, 320]) {
	test(`holds with text at 200% in a ${viewport}px window`, async ({ page }) => {
		const form = await open(page, {
			viewport,
			head: `${LISTEN}<style>html{font-size:200%}</style>`,
			mock: bookingMock({ data: linkData({ collect_phone: true }) })
		});
		await expect(form.getByText('Choose an available date.')).toBeVisible();
		// The form's type follows the page's: 14px of a 16px page, doubled.
		const size = (locator: Locator) =>
			locator.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
		expect(await size(form.locator('.bk-body'))).toBe(28);
		expect(await size(form.getByText('Choose an available date.'))).toBeGreaterThanOrEqual(24);
		await expectNoSidewaysScroll(page);
		await dayButton(form).click();
		await slot(form, '9:00 AM').click();
		await expectNoSidewaysScroll(page);
		await form.getByRole('button', { name: 'Confirm 9:00 AM' }).click();
		await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeVisible();
		await expectNoSidewaysScroll(page);
		expect(await size(form.getByRole('textbox', { name: 'Name' }))).toBeGreaterThanOrEqual(28);
		// No text is cut off: nothing that holds text is narrower than its content.
		const clipped = await form.evaluate((host) =>
			[...host.shadowRoot!.querySelectorAll<HTMLElement>('p, label, button, a, h1, h2, h3, h4')]
				.filter(
					(element) =>
						// Text for screen readers only is one pixel on purpose, and an
						// inline box has no width of its own to be narrower than.
						!/-vh\b/.test(element.className) &&
						getComputedStyle(element).display !== 'inline' &&
						element.getClientRects().length &&
						element.scrollWidth > element.clientWidth + 1
				)
				.map((element) => `${element.className}: ${element.textContent!.trim().slice(0, 30)}`)
		);
		expect(clipped).toEqual([]);
		await fill(form);
		await send(form);
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		await expectNoSidewaysScroll(page);
		await expectNoAxeViolations(page);
	});
}

// ── Keyboard ──────────────────────────────────────────────────────────
test('books a time with the keyboard alone', async ({ page, browserName }) => {
	const mock = bookingMock({
		data: linkData({ allow_additional_guests: true, max_additional_guests: 1 })
	});
	const form = await open(page, { viewport: 390, mock });
	await expect(form.getByText('Choose an available date.')).toBeVisible();
	// WebKit tabs to links and buttons only with Option held, as Safari does by default.
	const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
	const tabTo = async (target: Locator) => {
		for (let presses = 0; presses < 40; presses++) {
			if (await target.evaluate((element) => element.matches(':focus'))) return;
			await page.keyboard.press(tab);
		}
		await expect(target).toBeFocused();
	};

	// The calendar is one stop: its first day with times.
	const first = dayButton(form, '2026-12-22');
	await tabTo(first);
	await page.keyboard.press('ArrowRight');
	await expect(dayButton(form, '2026-12-23')).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(dayButton(form, '2026-12-30')).toBeFocused();
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('ArrowLeft');
	await expect(first).toBeFocused();
	await page.keyboard.press('End');
	await expect(dayButton(form, '2026-12-31')).toBeFocused();
	await page.keyboard.press('Home');
	await expect(first).toBeFocused();
	// Only the day the keyboard is on can be tabbed to.
	await expect(form.locator('[data-day][tabindex="0"]')).toHaveCount(1);
	// Page Down turns the month and lands on a day of it; Page Up comes back.
	await page.keyboard.press('PageDown');
	await expect(form.getByRole('heading', { name: 'January 2027' })).toBeVisible();
	await expect(dayButton(form, '2027-01-01')).toBeFocused();
	await page.keyboard.press('PageUp');
	await expect(form.getByRole('heading', { name: 'December 2026' })).toBeVisible();
	await expect(first).toBeFocused();
	for (let presses = 0; presses < 4; presses++) await page.keyboard.press('ArrowRight');
	await expect(dayButton(form)).toBeFocused();
	await page.keyboard.press('Enter');

	// The times: the heading has the focus, then each time is a stop.
	await expect(form.getByRole('heading', { name: 'Select a time' })).toBeFocused();
	const twentyFour = form.getByRole('radio', { name: '24h' });
	await tabTo(form.getByRole('radio', { name: '12h' }));
	await page.keyboard.press('ArrowRight');
	await expect(twentyFour).toBeChecked();
	await expect(slot(form, '9:00')).toBeVisible();
	await page.keyboard.press('ArrowLeft');
	await expect(form.getByRole('radio', { name: '12h' })).toBeChecked();
	await tabTo(slot(form, '9:30 AM'));
	await page.keyboard.press('Space');
	await expect(slot(form, '9:30 AM')).toHaveAttribute('aria-pressed', 'true');
	await tabTo(form.getByRole('button', { name: 'Confirm 9:30 AM' }));
	await page.keyboard.press('Enter');

	// The details.
	await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeFocused();
	await tabTo(form.getByRole('textbox', { name: 'Name' }));
	await page.keyboard.type('Ada Lovelace');
	await tabTo(form.getByRole('textbox', { name: 'Email' }));
	await page.keyboard.type('ada@example.test');
	const add = form.getByRole('button', { name: 'Add another guest' });
	await tabTo(add);
	await page.keyboard.press('Enter');
	// The one guest the link allows: the button is off, and the focus is in
	// the new guest's name. Remove is one step back, and gives it back.
	await expect(form.locator('.fd-guest').getByRole('textbox', { name: 'Name' })).toBeFocused();
	await expect(add).toBeDisabled();
	await page.keyboard.press(`Shift+${tab}`);
	await expect(form.getByRole('button', { name: 'Remove guest 1' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(form.locator('.fd-guest')).toHaveCount(0);
	await expect(add).toBeFocused();
	await tabTo(form.getByRole('checkbox', { name: /^I agree to the/ }));
	await page.keyboard.press('Space');
	await tabTo(form.getByRole('button', { name: 'Schedule Interview' }));
	await page.keyboard.press('Enter');
	await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
	expect(mock.sent).toHaveLength(1);
	expect(mock.sent[0]).toMatchObject({
		start_time: '2026-12-26T09:30:00.000Z',
		time_format: '12h',
		guest: { name: 'Ada Lovelace', email: 'ada@example.test' }
	});
});

test('Enter in a field sends the form, and a missing answer is asked for', async ({ page }) => {
	const mock = bookingMock();
	const form = await open(page, { mock });
	await toDetails(form);
	await form.getByRole('textbox', { name: 'Email' }).fill('ada@example.test');
	await form.getByRole('checkbox', { name: /^I agree to the/ }).check();
	await form.getByRole('textbox', { name: 'Email' }).press('Enter');
	// The browser stops at the empty name and puts the focus on it.
	await expect(form.getByRole('textbox', { name: 'Name' })).toBeFocused();
	expect(mock.sent).toEqual([]);
	await page.keyboard.type('Ada Lovelace');
	await page.keyboard.press('Enter');
	await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
	expect(mock.sent).toHaveLength(1);
});

// ── The time zone chooser and the clock ───────────────────────────────
test('the time zone chooser is a modal dialog that gives the focus back', async ({ page }) => {
	const mock = bookingMock();
	const form = await open(page, { mock });
	await dayButton(form).click();
	await slot(form, '9:00 AM').click();
	const opener = form.getByRole('button', { name: 'Change time zone' });
	await expect(opener).toContainText('UK, Ireland Time');
	await opener.click();
	const dialog = form.getByRole('dialog', { name: 'Choose your time zone' });
	await expect(dialog).toBeVisible();
	const search = dialog.getByRole('textbox', { name: 'Search time zones' });
	await expect(search).toBeFocused();
	await expectNoAxeViolations(page);
	await expectPalette(page);
	// What is behind the dialog cannot be reached.
	expect(await dayButton(form).evaluate((day) => day.matches(':focus'))).toBe(false);
	await page.keyboard.press('Shift+Tab');
	expect(await form.evaluate((host) => !!host.shadowRoot!.activeElement?.closest('dialog'))).toBe(
		true
	);

	// Escape closes it with nothing changed, and the focus goes back.
	await page.keyboard.press('Escape');
	await expect(form.locator('dialog')).toHaveCount(0);
	await expect(opener).toBeFocused();
	await expect(slot(form, '9:00 AM')).toHaveAttribute('aria-pressed', 'true');

	// Search, then choose with the keyboard.
	await opener.press('Enter');
	await search.fill('eastern');
	const zone = dialog.getByRole('button', { name: /^Eastern Time - US & Canada/ });
	await expect(zone).toContainText('5:00 AM');
	await zone.press('Enter');
	await expect(dialog).toBeHidden();
	await expect(opener).toContainText('Eastern Time');
	await expect(opener).toBeFocused();
	// The day stays, the time goes, and the times are New York's.
	await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'true');
	await expect(slot(form, '4:00 AM')).toHaveAttribute('aria-pressed', 'false');
	await expect(form.getByRole('button', { name: 'Select a time' })).toBeDisabled();
	expect(mock.requests.at(-1)).toContain('timezone=America%2FNew_York');
});

test('the 12 or 24 hour choice is stored at the press, and nothing else ever is', async ({
	page
}) => {
	const mock = bookingMock();
	const form = await open(page, { mock });
	const stored = () =>
		page.evaluate(() => ({
			local: Object.fromEntries(Object.entries(localStorage)),
			session: sessionStorage.length,
			cookie: document.cookie
		}));
	await toDetails(form);
	await fill(form);
	await form.getByRole('button', { name: 'Go back to select a different time' }).click();
	expect(await stored()).toEqual({ local: {}, session: 0, cookie: '' });

	await form.getByRole('radio', { name: '24h' }).check();
	await expect(form.getByRole('button', { name: '14:00' })).toBeVisible();
	expect(await stored()).toEqual({
		local: { 'showfm:booking-time-format': '24h' },
		session: 0,
		cookie: ''
	});
	await form.getByRole('button', { name: 'Confirm 9:00' }).click();
	await send(form);
	await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
	expect(mock.sent[0].time_format).toBe('24h');
	expect(await stored()).toEqual({
		local: { 'showfm:booking-time-format': '24h' },
		session: 0,
		cookie: ''
	});

	// A returning visitor sees their clock.
	await page.reload();
	await dayButton(form).click();
	await expect(slot(form, '9:00')).toBeVisible();
	await expect(form.getByRole('radio', { name: '24h' })).toBeChecked();
});

// ── Every state ───────────────────────────────────────────────────────
const LOOKS: Record<string, { attributes: string; head: string }> = {
	light: { attributes: 'theme="light"', head: '' },
	dark: {
		attributes: 'theme="dark"',
		head: '<style>body{background:#0e0d13;color:#ecebf0}</style>'
	},
	// Pale text hooks on a light surface: they must be darkened.
	cream: {
		attributes: 'theme="light"',
		head: '<style>body{background:#fbf7ef}:root{--showfm-surface:#fbf7ef;--showfm-accent:#0e7c66;--showfm-text:#8a8a8a;--showfm-muted:#b5b5b5;--showfm-error:#ffb4ab}</style>'
	},
	// A dark surface under theme="light": a fixed light-theme colour fails here.
	night: {
		attributes: 'theme="light"',
		head: '<style>body{background:#0b0b0c;color:#f2f2f2}:root{--showfm-surface:#111113;--showfm-accent:#b8f400;--showfm-muted:#555555;--showfm-error:#5c0b0b}</style>'
	}
};

const SECTIONS = () =>
	linkData({
		collect_phone: true,
		allow_additional_guests: true,
		max_additional_guests: 2,
		confirmation_message: 'Bring your own microphone.',
		will_send_calendar_invite: true,
		custom_fields: [
			{ key: 'company', label: 'Company', type: 'text', required: true, placeholder: 'Acme' },
			{
				key: 'size',
				label: 'Team size',
				type: 'dropdown',
				required: false,
				placeholder: null,
				options: ['Just me', 'More']
			},
			{ key: 'news', label: 'Newsletter', type: 'checkbox', required: false, placeholder: null }
		],
		research: {
			enabled: true,
			fields: [
				{ kind: 'website', label: 'Your website', required: true },
				{ kind: 'topic', label: 'Your topic', required: false }
			]
		}
	});

interface State {
	mock: () => BookingMock;
	/** Brings the form to the state. */
	reach: (form: Locator, page: Page) => Promise<void>;
	/** The state's link to the booking page, when it is not "Open the booking page". */
	link?: string;
}

/** A field of the page the form is on, outside the form. */
async function fieldOfThePage(page: Page) {
	await page.evaluate(() => {
		const field = document.createElement('input');
		field.setAttribute('aria-label', 'Search the site');
		document.body.prepend(field);
	});
	return page.getByRole('textbox', { name: 'Search the site' });
}

/** A link that asks for the check before a request, or requires it. */
function checking(required: boolean, overrides: Partial<BookingMock> = {}) {
	const mock = bookingMock(overrides);
	mock.data = { ...mock.data, check: { ...mock.data.check, request: true, required } };
	return mock;
}

const refusedWith = (submit: BookingMock['submit']) => async (form: Locator) => {
	void submit;
	await toDetails(form);
	await fill(form);
	await send(form);
};

const STATES: Record<string, State> = {
	loading: {
		mock: () => bookingMock({ link: 'pending' }),
		reach: (form) => expect(form.getByText('Loading booking form…')).toBeVisible()
	},
	calendar: {
		mock: () => bookingMock({ data: linkData({ description: 'A conversation for the show.' }) }),
		reach: (form) => expect(form.getByText('Choose an available date.')).toBeVisible()
	},
	'calendar, no days': {
		mock: () => bookingMock({ dates: () => [] }),
		reach: (form) =>
			expect(form.getByText('No available dates this month. Try another month.')).toBeVisible()
	},
	'calendar, days not loaded': {
		mock: () => bookingMock({ month: 'drop' }),
		reach: (form) => expect(form.getByRole('button', { name: 'Retry availability' })).toBeVisible()
	},
	'calendar, upcoming range': {
		mock: () =>
			bookingMock({
				data: linkData({
					bookable: {
						from: '2027-02-01',
						until: '2027-03-31',
						state: 'upcoming',
						opening_month: { year: 2027, month: 2 }
					}
				})
			}),
		reach: (form) =>
			expect(
				form.getByText(
					'This link takes bookings from 1 February 2027 to 31 March 2027 (Europe/London).'
				)
			).toBeVisible()
	},
	times: {
		mock: () => bookingMock(),
		reach: async (form) => {
			await dayButton(form).click();
			await slot(form, '9:00 AM').click();
			await expect(form.getByRole('button', { name: 'Confirm 9:00 AM' })).toBeVisible();
		}
	},
	'times, none': {
		mock: () => bookingMock({ day: { status: 200, body: { data: { slots: [] } } } }),
		reach: async (form) => {
			await dayButton(form).click();
			// The narrow layout names the date; the wide one has it above the list.
			await expect(
				form.getByText(/^No available times( for this date)?$/).filter({ visible: true })
			).toHaveCount(1);
		}
	},
	'times, not loaded': {
		mock: () => bookingMock({ day: 'drop' }),
		reach: async (form) => {
			await dayButton(form).click();
			await expect(form.getByRole('button', { name: 'Retry times' })).toBeVisible();
		}
	},
	form: {
		mock: () => bookingMock(),
		reach: toDetails
	},
	'form, in sections': {
		mock: () => bookingMock({ data: SECTIONS() }),
		reach: async (form) => {
			await toDetails(form);
			await form.getByRole('button', { name: 'Add another guest' }).click();
			await form.getByRole('textbox', { name: 'Name' }).first().fill('Ada Lovelace');
			await form.getByRole('textbox', { name: 'Email' }).first().fill('ada@example.test');
			await expect(form.getByRole('button', { name: /^Your details/ })).toContainText('Complete');
		}
	},
	sending: {
		mock: () => bookingMock({ submit: ['pending'] }),
		reach: async (form) => {
			await refusedWith([])(form);
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
		}
	},
	'resolving an uncertain response': {
		mock: () => bookingMock({ submit: ['drop', 'pending'] }),
		reach: async (form) => {
			await refusedWith([])(form);
			await expect(
				form.getByText('Still checking that your request arrived. Please wait…').last()
			).toBeVisible();
			await expect(form.getByRole('textbox', { name: 'Name' })).toBeDisabled();
		}
	},
	'unresolved, check again': {
		mock: () => bookingMock({ submit: ['drop'] }),
		reach: async (form, page) => {
			await refusedWith([])(form);
			// The form asks again after 1, 3 and 6 seconds, then leaves it to the guest.
			await expect(async () => {
				await page.clock.fastForward(6_000);
				await expect(form.getByRole('button', { name: 'Check again' })).toBeEnabled({
					timeout: 500
				});
			}).toPass({ timeout: 15_000 });
			await expect(
				form.getByRole('status').filter({ hasText: 'will not be sent twice' })
			).toHaveCount(1);
			await expect(form.getByRole('alert')).toHaveCount(0);
		}
	},
	'refused, with fields': {
		mock: () =>
			bookingMock({
				data: SECTIONS(),
				submit: [
					refusal(400, 'validation_failed', 'Some answers need another look.', {
						fields: [
							{ key: 'guest.email', code: 'invalid' },
							{ key: 'answers.company', code: 'required' },
							{ key: 'research.topic', code: 'too_long' }
						]
					})
				]
			}),
		reach: async (form) => {
			await toDetails(form);
			await fill(form);
			await form.getByRole('textbox', { name: 'Company' }).fill('Engines');
			await form.getByRole('textbox', { name: 'Your website' }).fill('https://example.test');
			await send(form);
			await expect(
				form.getByRole('status').filter({ hasText: 'Some answers need another look.' })
			).toHaveCount(1);
			await expect(form.getByRole('alert')).toHaveCount(0);
			await expect(form.getByRole('textbox', { name: 'Email' })).toBeFocused();
			await expect(form.getByText('Please check this answer.')).toBeVisible();
			await expect(form.getByText('This answer is too long.')).toBeVisible();
		}
	},
	success: {
		mock: () => bookingMock({ data: SECTIONS(), submit: [accepted(null, 1)] }),
		reach: async (form) => {
			await toDetails(form);
			await fill(form);
			await form.getByRole('textbox', { name: 'Company' }).fill('Engines');
			await form.getByRole('textbox', { name: 'Your website' }).fill('https://example.test');
			await send(form);
			await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
			await expect(form.getByText('Bring your own microphone.')).toBeVisible();
			await expect(form.getByRole('alert')).toContainText('could not be sent');
		},
		link: 'Book Another Time'
	},
	'redirect notice': {
		mock: () => bookingMock({ submit: [accepted('https://thanks.example.test/after')] }),
		reach: async (form) => {
			await refusedWith([])(form);
			await expect(form.getByRole('heading', { name: 'Your request has been sent' })).toBeFocused();
			await expect(form.getByText('Next, continue to thanks.example.test.')).toBeVisible();
		}
	},
	'link not found': {
		mock: () => bookingMock({ link: refusal(404, 'not_found') }),
		reach: (form) => expect(form.getByRole('alert')).toContainText('no longer active')
	},
	'not accepting': {
		mock: () => bookingMock({ link: refusal(503, 'not_accepting') }),
		reach: (form) => expect(form.getByRole('alert')).toContainText('not currently accepting')
	},
	'bookings ended': {
		mock: () =>
			bookingMock({
				data: linkData({
					bookable: { from: null, until: '2026-12-01', state: 'ended', opening_month: null }
				})
			}),
		reach: (form) =>
			expect(
				form.getByText('This link stopped taking bookings after 1 December 2026 (Europe/London).')
			).toBeVisible()
	},
	'check could not load': {
		mock: () => checking(true, { check: [{ say: 'error' }] }),
		reach: async (form) => {
			await refusedWith([])(form);
			await expect(form.getByRole('alert')).toContainText('The security check could not load.');
			await expect(form.getByRole('button', { name: 'Try again' })).toBeVisible();
			await expect(form.getByText(PAGE_URL, { exact: true })).toBeVisible();
		}
	},
	'the check needs the visitor': {
		mock: () =>
			checking(true, {
				check: [{ say: 'ready' }, { say: 'interactive' }, { press: 'I am human' }, { say: 'token' }]
			}),
		reach: async (form) => {
			await refusedWith([])(form);
			await expect(
				form.getByRole('status').filter({ hasText: 'Please complete the security check' })
			).toBeVisible();
			await expect(
				form.frameLocator('iframe').getByRole('button', { name: 'I am human' })
			).toBeVisible();
		}
	},
	'upgrade required': {
		mock: () => bookingMock({ link: refusal(426, 'upgrade_required') }),
		reach: (form) => expect(form.getByRole('alert')).toContainText('out of date')
	},
	'rate limited': {
		mock: () => bookingMock({ link: refusal(429, 'rate_limited') }),
		reach: async (form) => {
			await expect(form.getByRole('alert')).toContainText('Too many requests.');
			await expect(form.getByRole('button', { name: 'Try again' })).toBeVisible();
		}
	},
	'network error': {
		mock: () => bookingMock({ link: 'drop' }),
		reach: async (form) => {
			await expect(form.getByRole('alert')).toContainText('could not be loaded');
			await expect(form.getByRole('button', { name: 'Try again' })).toBeVisible();
		}
	}
};

for (const [look, { attributes, head }] of Object.entries(LOOKS)) {
	test.describe(`every state, ${look}`, () => {
		// The two looks with hooks run in one engine: the palette is computed, not drawn.
		test.skip(
			({ browserName }) => browserName !== 'chromium' && (look === 'cream' || look === 'night'),
			'light and dark run in every engine'
		);
		for (const [name, state] of Object.entries(STATES)) {
			for (const viewport of look === 'light' ? [1280, 390] : [1280]) {
				test(`${name}, ${viewport}px`, async ({ page }) => {
					const mock = state.mock();
					const form = await open(page, { mock, viewport, attributes, head: LISTEN + head });
					await state.reach(form, page);
					// Each state has a way to the booking page.
					const link = form.getByRole('link', { name: state.link ?? 'Open the booking page' });
					await expect(link).toBeVisible();
					await expect(link).toHaveAttribute('href', PAGE_URL);
					await expectNoAxeViolations(page);
					await expectPalette(page);
					await expectNoSidewaysScroll(page);
				});
			}
		}
	});
}

test('a state’s Try again loads the form, and the link to the booking page opens it apart', async ({
	page
}) => {
	const mock = bookingMock({ link: 'drop' });
	const form = await open(page, { mock });
	await expect(form.getByRole('heading', { level: 2, name: 'Booking Unavailable' })).toBeVisible();
	const link = form.getByRole('link', { name: 'Open the booking page' });
	await expect(link).toHaveAttribute('target', '_blank');
	await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
	mock.link = undefined;
	await form.getByRole('button', { name: 'Try again' }).click();
	await expect(form.getByText('Choose an available date.')).toBeVisible();
});

// ── Languages ─────────────────────────────────────────────────────────
for (const [lang, words] of Object.entries({
	de: {
		choose: 'Wählen Sie ein verfügbares Datum.',
		month: 'Dezember 2026',
		day: 'Samstag, 26. Dezember 2026'
	},
	fr: {
		choose: 'Choisissez une date disponible.',
		month: 'décembre 2026',
		day: 'samedi 26 décembre 2026'
	}
})) {
	test(`speaks ${lang} from the page’s language, with the 24 hour clock`, async ({ page }) => {
		const form = await open(page, { lang, viewport: 390 });
		await expect(form.getByText(words.choose)).toBeVisible();
		await expect(form.getByRole('heading', { name: words.month })).toBeVisible();
		await form.getByRole('button', { name: words.day }).click();
		await expect(slot(form, '9:00')).toBeVisible();
		await expect(slot(form, '14:00')).toBeVisible();
		await expectNoAxeViolations(page);
		await expectNoSidewaysScroll(page);
	});
}

// ── After a request ───────────────────────────────────────────────────
test.describe('after a request', () => {
	test('tells the page once, with a receipt and nothing the guest typed', async ({ page }) => {
		const mock = bookingMock();
		const form = await open(page, { mock });
		await toDetails(form);
		await fill(form);
		await send(form);
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
		expect(await page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([
			{
				name: 'showfm:booking-requested',
				detail: { receipt: 'rcpt_test_reference', redirecting: false },
				target: 'showfm-booking'
			}
		]);
		// The request: what the contract lists, from this page's origin.
		expect(Object.keys(mock.sent[0]).sort()).toEqual(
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
		expect(mock.sent[0]).toMatchObject({
			contract: 1,
			embed_origin: PAGE_ORIGIN,
			timezone: 'Europe/London',
			start_time: '2026-12-26T09:00:00.000Z'
		});
		expect(mock.sent[0].idempotency_key).toMatch(/^[A-Za-z0-9_-]{43}$/);
		// Every read carries the contract number too.
		const reads = mock.requests.filter((request) => request.startsWith('GET '));
		expect(reads.length).toBeGreaterThanOrEqual(3);
		for (const request of reads) expect(request).toContain('contract=1');
	});

	test('shows a notice before another site’s page, and goes only when asked', async ({ page }) => {
		const url = 'https://thanks.example.test/after?showfm_receipt=rcpt_test_reference';
		const mock = bookingMock({ submit: [accepted(url)] });
		const form = await open(page, { mock });
		await page.route('https://thanks.example.test/**', (route) =>
			route.fulfill({
				contentType: 'text/html',
				body: '<!doctype html><title>Thanks</title><h1>Thanks page</h1>'
			})
		);
		await toDetails(form);
		await fill(form);
		await send(form);
		await expect(form.getByRole('heading', { name: 'Your request has been sent' })).toBeFocused();
		const go = form.getByRole('link', { name: 'Continue' });
		await expect(go).toHaveAttribute('href', url);
		// Nothing happens by itself, however long the guest waits.
		await page.clock.fastForward(120_000);
		expect(page.url()).toBe(`${PAGE_ORIGIN}/`);
		expect(
			await page.evaluate(
				() => (window as unknown as { heard: { detail: unknown }[] }).heard[0].detail
			)
		).toEqual({ receipt: 'rcpt_test_reference', redirecting: true });

		// Stay shows the confirmation.
		await form.getByRole('button', { name: 'Stay here' }).click();
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
		expect(page.url()).toBe(`${PAGE_ORIGIN}/`);
	});

	test('Continue goes to the page the notice names', async ({ page }) => {
		const url = 'https://thanks.example.test/after';
		const form = await open(page, { mock: bookingMock({ submit: [accepted(url)] }) });
		await page.route('https://thanks.example.test/**', (route) =>
			route.fulfill({
				contentType: 'text/html',
				body: '<!doctype html><title>Thanks</title><h1>Thanks page</h1>'
			})
		);
		await toDetails(form);
		await fill(form);
		await send(form);
		await form.getByRole('link', { name: 'Continue' }).click();
		await page.waitForURL(url);
	});

	test('names a host in another script as the address bar will show it', async ({ page }) => {
		const form = await open(page, {
			mock: bookingMock({ submit: [accepted('https://exämple.test/after')] })
		});
		await toDetails(form);
		await fill(form);
		await send(form);
		await expect(form.getByText('Next, continue to xn--exmple-cua.test.')).toBeVisible();
	});

	test('goes straight to a page on the same site, where the thank-you message reads the receipt', async ({
		page
	}) => {
		const url = 'https://www.host.example.test/thanks?showfm_receipt=rcpt_test_reference&from=form';
		const mock = bookingMock({
			submit: [accepted(url)],
			receipt: { status: 200, body: { data: RECEIPT } }
		});
		const form = await open(page, {
			mock,
			origins: ['https://www.host.example.test'],
			pages: {
				'/thanks': `<showfm-booking-receipt host="${BOOKING_ORIGIN}"><p>Thanks. Your request has been sent.</p></showfm-booking-receipt>`
			}
		});
		await toDetails(form);
		await fill(form);
		await send(form);
		// No notice: the page changes at once, and the reference leaves its address.
		await page.waitForURL('https://www.host.example.test/thanks?from=form');
		const message = page.locator('showfm-booking-receipt');
		await expect(message.getByText('Thanks, Ada.')).toBeVisible();
		await expect(message.getByText('Guest interview with Test Signal')).toBeVisible();
		await expect(message.getByText('Saturday 26 December 2026, 9:00 AM')).toBeVisible();
		expect(mock.requests.at(-1)).toBe('GET /api/embed/v1/receipts/rcpt_test_reference?contract=1');
		expect(await page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([
			{
				name: 'showfm:booking-receipt',
				detail: { state: 'shown' },
				target: 'showfm-booking-receipt'
			}
		]);
		await expectNoAxeViolations(page);
		await expectPalette(page);
	});

	for (const [name, url] of Object.entries({
		'an http address': 'http://host.example.test/thanks',
		'a script address': 'javascript:document.title="went"',
		'no address': null
	})) {
		test(`stays on the confirmation with ${name}`, async ({ page }) => {
			const form = await open(page, { mock: bookingMock({ submit: [accepted(url)] }) });
			await toDetails(form);
			await fill(form);
			await send(form);
			await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
			await expect(form.getByRole('link', { name: 'Continue' })).toHaveCount(0);
			expect(page.url()).toBe(`${PAGE_ORIGIN}/`);
			expect(await page.title()).not.toBe('went');
		});
	}

	test('inside a frame it never leaves by itself: Continue opens the page in the whole window', async ({
		page
	}) => {
		// The same site, where a form outside a frame would go at once.
		const url = `${PAGE_ORIGIN}/thanks?showfm_receipt=rcpt_test_reference`;
		const mock = bookingMock({
			submit: [accepted(url)],
			receipt: { status: 200, body: { data: RECEIPT } }
		});
		mocks.push(mock);
		await page.setViewportSize({ width: 1280, height: 1000 });
		await serveBooking(
			page,
			'<iframe src="/inner" title="Booking" style="width:100%;height:900px;border:0"></iframe>',
			mock,
			{
				pages: {
					'/inner': bookingTag(),
					'/thanks': `<showfm-booking-receipt host="${BOOKING_ORIGIN}"></showfm-booking-receipt>`
				}
			}
		);
		const frame = page.frameLocator('iframe');
		const form = frame.locator('showfm-booking');
		await toDetails(form);
		await fill(form);
		await send(form);
		await expect(form.getByRole('heading', { name: 'Your request has been sent' })).toBeVisible();
		await page.clock.fastForward(60_000);
		expect(page.url()).toBe(`${PAGE_ORIGIN}/`);
		expect(page.frames().map((frame) => new URL(frame.url()).pathname)).toEqual(['/', '/inner']);
		const go = form.getByRole('link', { name: 'Continue' });
		await expect(go).toHaveAttribute('target', '_top');
		await expect(go).toHaveAttribute('href', url);
		await expect(form.getByText(`Address: ${url}`)).toBeVisible();
		// The whole window goes, not the frame.
		await go.click();
		await page.waitForURL(`${PAGE_ORIGIN}/thanks`);
		await expect(page.locator('showfm-booking-receipt').getByText('Thanks, Ada.')).toBeVisible();
	});
});

// ── The thank-you message ─────────────────────────────────────────────
test.describe('a request the host has not answered', () => {
	const SENTENCE =
		'We could not confirm that your request arrived. Check your connection and try again. Your request will not be sent twice.';

	/** Sends a request by keyboard and waits out the form's own tries, to "Check again". */
	async function unanswered(page: Page, mock: BookingMock) {
		const form = await open(page, { mock });
		await toDetails(form);
		await fill(form);
		await form.getByRole('button', { name: 'Schedule Interview' }).focus();
		await page.keyboard.press('Enter');
		// While it tries again the guest reads why they are waiting, once.
		await expect(
			form.getByRole('status').filter({ hasText: 'Still checking that your request arrived.' })
		).toHaveCount(1);
		await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
		const again = form.getByRole('button', { name: 'Check again' });
		await expect(async () => {
			await page.clock.fastForward(6_000);
			await expect(again).toBeEnabled({ timeout: 500 });
		}).toPass({ timeout: 15_000 });
		expect(mock.sent).toHaveLength(4);
		return { form, again };
	}
	const keys = (mock: BookingMock) => new Set(mock.sent.map((body) => body.idempotency_key));
	const readsOf = (mock: BookingMock, link: string) =>
		mock.requests.filter((request) => request.startsWith(`GET /api/embed/v1/links/${link}`));

	test('carries on when the page takes the form out: it asks again under the same key and goes to the page on its own site', async ({
		page
	}) => {
		const url = `${PAGE_ORIGIN}/thanks?from=form`;
		const mock = bookingMock({ submit: ['drop', accepted(url)] });
		const form = await open(page, { mock, pages: { '/thanks': '<p>Thank you for booking.</p>' } });
		await toDetails(form);
		await fill(form);
		await send(form);
		await expect.poll(() => mock.sent.length).toBe(1);

		await form.evaluate((element) => element.remove());
		await expect(page.locator('showfm-booking')).toHaveCount(0);
		await expect(async () => {
			await page.clock.fastForward(1_000);
			expect(mock.sent).toHaveLength(2);
		}).toPass({ timeout: 10_000 });
		await page.waitForURL(url);
		await expect(page.getByText('Thank you for booking.')).toBeVisible();
		expect(mock.sent).toHaveLength(2);
		expect(keys(mock).size).toBe(1);
		expect(mock.sent[1]).toEqual(mock.sent[0]);
	});

	test('stops at the usual limit when the page takes the form out and no answer comes', async ({
		page
	}) => {
		const mock = bookingMock({ submit: ['drop'] });
		const form = await open(page, { mock });
		await toDetails(form);
		await fill(form);
		await send(form);
		await expect.poll(() => mock.sent.length).toBe(1);

		await form.evaluate((element) => element.remove());
		await expect(async () => {
			await page.clock.fastForward(6_000);
			expect(mock.sent).toHaveLength(4);
		}).toPass({ timeout: 15_000 });
		await page.clock.fastForward(120_000);
		expect(mock.sent).toHaveLength(4);
		expect(keys(mock).size).toBe(1);
		expect(page.url()).toBe(`${PAGE_ORIGIN}/`);
	});

	test('gives "Check again" to the keyboard, says why once, and sends the same request', async ({
		page
	}) => {
		const mock = bookingMock({ submit: ['drop', 'drop', 'drop', 'drop', accepted()] });
		const { form, again } = await unanswered(page, mock);
		await expect(again).toBeFocused();
		await expect(form.getByRole('status').filter({ hasText: SENTENCE })).toHaveCount(1);
		await expect(form.getByText(SENTENCE)).toHaveCount(1);
		await expect(form.getByRole('alert')).toHaveCount(0);
		await expect(form.getByRole('textbox', { name: 'Name' })).toBeDisabled();
		await expectNoAxeViolations(page);

		await page.keyboard.press('Enter');
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
		expect(mock.sent).toHaveLength(5);
		expect(keys(mock).size).toBe(1);
		expect(mock.sent[4]).toEqual(mock.sent[0]);
	});

	test('leaves the focus in another field of the page when "Check again" appears, and what is typed lands there', async ({
		page
	}) => {
		const mock = bookingMock({ submit: ['drop', 'drop', 'drop', 'drop', accepted()] });
		const form = await open(page, { mock });
		await toDetails(form);
		await fill(form);
		await form.getByRole('button', { name: 'Schedule Interview' }).focus();
		await page.keyboard.press('Enter');
		await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
		// The visitor goes on to something else on the page while the form asks again.
		const field = await fieldOfThePage(page);
		await field.click();
		await page.keyboard.type('pod');
		const again = form.getByRole('button', { name: 'Check again' });
		await expect(async () => {
			await page.clock.fastForward(6_000);
			await expect(again).toBeEnabled({ timeout: 500 });
		}).toPass({ timeout: 15_000 });
		await expect(form.getByRole('status').filter({ hasText: SENTENCE })).toHaveCount(1);
		await expect(field).toBeFocused();
		await page.keyboard.type('cast');
		await expect(field).toHaveValue('podcast');
		await expect(again).not.toBeFocused();
		// The button is still there for them, and sends the same request.
		await again.click();
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeFocused();
		// The heading has the focus and speaks for itself: the status line says nothing.
		await expect(form.getByRole('status').filter({ hasText: 'Booking Request Sent!' })).toHaveCount(
			0
		);
		expect(mock.sent).toHaveLength(5);
		expect(keys(mock).size).toBe(1);
	});

	test('gives "Check again" the focus from elsewhere in the form', async ({ page }) => {
		const mock = bookingMock({ submit: ['drop', 'drop', 'drop', 'drop', accepted()] });
		const form = await open(page, { mock });
		await toDetails(form);
		await fill(form);
		await form.getByRole('button', { name: 'Schedule Interview' }).focus();
		await page.keyboard.press('Enter');
		await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
		const link = form.getByRole('link', { name: 'Open the booking page' });
		await link.focus();
		await expect(link).toBeFocused();
		const again = form.getByRole('button', { name: 'Check again' });
		await expect(async () => {
			await page.clock.fastForward(6_000);
			await expect(again).toBeEnabled({ timeout: 500 });
		}).toPass({ timeout: 15_000 });
		await expect(again).toBeFocused();
	});

	test('sends it again as it was sent when the page changes language meanwhile', async ({
		page
	}) => {
		const mock = bookingMock({ submit: ['drop', 'drop', 'drop', 'drop', accepted()] });
		const { form } = await unanswered(page, mock);
		await form.evaluate((element) => element.setAttribute('lang', 'de'));
		const again = form.getByRole('button', { name: 'Erneut prüfen' });
		await again.click();
		await expect(form.getByRole('heading', { name: 'Buchungsanfrage gesendet!' })).toBeVisible();
		expect(mock.sent).toHaveLength(5);
		expect(keys(mock).size).toBe(1);
		expect(mock.sent[4]).toEqual(mock.sent[0]);
		expect(mock.sent[4].time_format).toBe('12h');
	});

	test('keeps its link until the request is settled, then shows the confirmation', async ({
		page
	}) => {
		const mock = bookingMock({ submit: ['drop', 'drop', 'drop', 'drop', accepted()] });
		const { form, again } = await unanswered(page, mock);
		await form.evaluate((element) => element.setAttribute('link', 'test-signal/second-link'));
		await page.clock.fastForward(1_000);
		// Nothing moved: the same form, still able to ask again.
		await expect(again).toBeEnabled();
		await expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada Lovelace');
		expect(readsOf(mock, 'test-signal/second-link')).toEqual([]);

		await again.click();
		const heading = form.getByRole('heading', { name: 'Booking Request Sent!' });
		await expect(heading).toBeVisible();
		expect(mock.sent).toHaveLength(5);
		expect(keys(mock).size).toBe(1);
		expect(mock.sent[4].link).toEqual({
			podcast_slug: 'test-signal',
			booking_slug: 'guest-interview'
		});
		// The other link is read now, behind the confirmation of the request made.
		await expect.poll(() => readsOf(mock, 'test-signal/second-link').length).toBeGreaterThan(0);
		await expect(heading).toBeVisible();
		await expect(form.getByRole('link', { name: 'Book Another Time' })).toHaveAttribute(
			'href',
			PAGE_URL
		);
	});

	test('keeps everything when the page moves the element', async ({ page }) => {
		const mock = bookingMock({ submit: ['drop', 'drop', 'drop', 'drop', accepted()] });
		const { form, again } = await unanswered(page, mock);
		const before = mock.requests.length;
		await form.evaluate((element) => {
			const place = document.createElement('section');
			document.body.append(place);
			place.append(element);
		});
		await page.clock.fastForward(1_000);
		await expect(again).toBeEnabled();
		await expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada Lovelace');
		expect(mock.requests).toHaveLength(before);

		await again.click();
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		expect(mock.sent).toHaveLength(5);
		expect(keys(mock).size).toBe(1);
	});
});

test('the notice breaks a very long host name inside the card, so all of it is read', async ({
	page
}) => {
	const labels = ['a', 'b', 'c'].map((letter) => letter.repeat(63)).join('.');
	const host = `${labels}.${'d'.repeat(253 - labels.length - '..example.test'.length)}.example.test`;
	expect(host).toHaveLength(253);
	const form = await open(page, {
		viewport: 320,
		mock: bookingMock({ submit: [accepted(`https://${host}/after`)] })
	});
	await toDetails(form);
	await fill(form);
	await send(form);
	const lead = form.getByText(`Next, continue to ${host}.`);
	await expect(lead).toBeVisible();
	await expectNoSidewaysScroll(page);
	const card = (await form.locator('.af-card').boundingBox())!;
	const box = (await lead.boundingBox())!;
	expect(box.x).toBeGreaterThanOrEqual(card.x);
	expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
	expect(card.x + card.width).toBeLessThanOrEqual(320);
	// Nothing of it is cut off or runs past the card's edge.
	expect(await lead.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(false);
	// It takes many lines: nothing of it is left on one long line.
	expect(box.height).toBeGreaterThan(100);
	await expectNoAxeViolations(page);
});

test('on a wide form the chosen day is written once', async ({ page }) => {
	const form = await open(page);
	await dayButton(form).click();
	await expect(form.getByText('11 times available').filter({ visible: true })).toHaveCount(1);
	await slot(form, '9:00 AM').click();
	await expect(form.getByText('9:00 AM - 9:30 AM', { exact: true })).toBeVisible();
	await expect(
		form.getByText('Saturday 26 December 2026', { exact: true }).filter({ visible: true })
	).toHaveCount(1);
});

test('the organiser’s message runs on as one paragraph', async ({ page }) => {
	const form = await open(page, {
		mock: bookingMock({
			data: linkData({
				confirmation_message: 'Bring your questions.\nWe will send the room link the day before.'
			})
		})
	});
	await toDetails(form);
	await fill(form);
	await send(form);
	await expect(form.getByRole('heading', { name: 'Message from the host' })).toBeVisible();
	expect(await form.getByText('Bring your questions.').innerText()).toBe(
		'Bring your questions. We will send the room link the day before.'
	);
});

test('the calendar goes as far ahead as bookings can be made, with no day offered after the link’s last', async ({
	page
}) => {
	const until = '2027-01-31';
	const mock = bookingMock({
		data: linkData({
			max_advance_days: 90,
			bookable: { from: null, until, state: 'open', opening_month: null }
		}),
		dates: (year, month) => openDays(year, month).filter((day) => day <= until)
	});
	const form = await open(page, { mock });
	const next = form.getByRole('button', { name: 'Next' });
	await next.click();
	await expect(form.getByRole('heading', { name: 'January 2027' })).toBeVisible();
	await expect(dayButton(form, until)).toBeEnabled();
	// The month after the link's last day can be turned to, and offers nothing.
	await expect(next).toBeEnabled();
	await next.click();
	await expect(form.getByRole('heading', { name: 'February 2027' })).toBeVisible();
	await expect(dayButton(form, '2027-02-01')).toBeDisabled();
	await expect(form.getByText('No available dates this month. Try another month.')).toBeVisible();
	await next.click();
	await expect(form.getByRole('heading', { name: 'March 2027' })).toBeVisible();
	await expect(next).toBeDisabled();
});

test.describe('the colour of the filled controls', () => {
	const rgb = (hex: string) =>
		`rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;
	for (const [show, colour, theme, fill, on] of [
		['show.fm’s purple', '#7E22CE', 'light', '#7e22ce', '#ffffff'],
		['show.fm’s purple', '#7E22CE', 'dark', '#a564dd', '#111827'],
		['an amber show', '#f59e0b', 'light', '#a26807', '#ffffff'],
		['an amber show', '#f59e0b', 'dark', '#f59e0b', '#111827']
	] as const) {
		test(`is the booking page’s own for ${show}, ${theme}`, async ({ page }) => {
			const mock = bookingMock();
			mock.data.show.accent_color = colour;
			const form = await open(page, { mock, attributes: `theme="${theme}"` });
			await dayButton(form).click();
			await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'true');
			await expect(dayButton(form)).toHaveCSS('background-color', rgb(fill));
			await expect(dayButton(form)).toHaveCSS('color', rgb(on));

			await slot(form, '9:00 AM').click();
			const confirm = form.getByRole('button', { name: 'Confirm 9:00 AM' });
			await expect(confirm).toHaveCSS('background-color', rgb(fill));
			await expect(confirm).toHaveCSS('color', rgb(on));

			await confirm.click();
			const submit = form.getByRole('button', { name: 'Schedule Interview' });
			await expect(submit).toHaveCSS('background-color', rgb(fill));
			await expect(submit).toHaveCSS('color', rgb(on));
		});
	}
});

test('every heading is a heading element, from the second level inside a page', async ({
	page
}) => {
	const form = await open(page, { viewport: 390 });
	const tag = (name: string) =>
		form.getByRole('heading', { name }).evaluate((element) => element.tagName);
	expect(await tag('Guest interview')).toBe('H2');
	expect(await tag('Select a date & time')).toBe('H3');
	expect(await tag('December 2026')).toBe('H4');
	await form.getByRole('button', { name: 'Change time zone' }).click();
	expect(await tag('Choose your time zone')).toBe('H3');
	await page.keyboard.press('Escape');
	await expect(form.locator('dialog')).toHaveCount(0);
	await dayButton(form).click();
	expect(await tag('Select a time')).toBe('H3');
	await slot(form, '9:00 AM').click();
	await form.getByRole('button', { name: 'Confirm 9:00 AM' }).click();
	expect(await tag('Enter your details')).toBe('H3');
	await expect(form.locator('[role="heading"]')).toHaveCount(0);
	await fill(form);
	await send(form);
	expect(await tag('Booking Request Sent!')).toBe('H2');
	await expect(form.locator('[role="heading"]')).toHaveCount(0);
});

test.describe('the Svelte form, given the link’s data by its page', () => {
	const props = (data = linkData()) => ({
		link: 'test-signal/guest-interview',
		host: BOOKING_ORIGIN,
		initial: data
	});
	const give = (page: Page, data: unknown) =>
		page.evaluate(
			(initial) =>
				(
					window as unknown as { showfmBookingSet: (next: { initial: unknown }) => void }
				).showfmBookingSet({ initial }),
			data
		);

	test('changes nothing at the details when the page gives the same data again, and the request is sent', async ({
		page
	}) => {
		const mock = bookingMock();
		await open(page, { mock, body: bookingFormPage(props()) });
		const form = page.locator('#app');
		await toDetails(form);
		await fill(form);
		await form.getByRole('textbox', { name: 'Name' }).first().focus();
		const reads = mock.requests.length;
		expect(reads).toBeGreaterThanOrEqual(2);
		// The link's data came from the page: the form did not read it.
		expect(mock.requests.filter((request) => !request.includes('/availability/'))).toEqual([]);

		await give(page, linkData());
		await page.clock.runFor(100);
		await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeVisible();
		await expect(form.getByText('9:00 AM - 9:30 AM')).toBeVisible();
		await expect(form.getByRole('textbox', { name: 'Name' }).first()).toHaveValue('Ada Lovelace');
		await expect(form.getByRole('textbox', { name: 'Name' }).first()).toBeFocused();
		await expect(form.getByRole('checkbox', { name: /^I agree to the/ })).toBeChecked();
		await expect(form.locator('.fd-error')).toHaveText('');
		expect(mock.requests).toHaveLength(reads);

		await send(form);
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].start_time).toBe('2026-12-26T09:00:00.000Z');
	});

	test('says the time has gone, once, when the link’s length has changed, and books another', async ({
		page
	}) => {
		const mock = bookingMock();
		await open(page, { mock, body: bookingFormPage(props()) });
		const form = page.locator('#app');
		await toDetails(form);
		await fill(form);

		await give(page, linkData({ duration_minutes: 60 }));
		const told = form
			.getByRole('status')
			.filter({ hasText: 'Sorry, that time has just been taken. Please choose another slot.' });
		await expect(told).toHaveCount(1);
		await expect(told).toBeVisible();
		await expect(form.getByRole('alert')).toHaveCount(0);
		await expect(form.getByText('9:00 AM - 9:30 AM')).toHaveCount(0);
		await expectNoAxeViolations(page);

		await form.getByRole('button', { name: 'Go back' }).click();
		await expect(told).toHaveCount(0);
		await slot(form, '9:30 AM').click();
		await form.getByRole('button', { name: 'Confirm 9:30 AM' }).click();
		await expect(form.getByRole('textbox', { name: 'Name' }).first()).toHaveValue('Ada Lovelace');
		await send(form);
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].start_time).toBe('2026-12-26T09:30:00.000Z');
	});

	test('asks for the legal tick again when the legal texts have changed, and then sends the versions now shown', async ({
		page
	}) => {
		const AGREE = 'Please agree to the Terms of Service and acknowledge the Privacy Policy.';
		const mock = bookingMock();
		await open(page, { mock, body: bookingFormPage(props()) });
		const form = page.locator('#app');
		await toDetails(form);
		await fill(form);
		const box = form.getByRole('checkbox', { name: /^I agree to the/ });
		await expect(box).toBeChecked();

		const fresh = linkData();
		await give(page, {
			...fresh,
			legal: {
				...fresh.legal,
				terms_version: '2027-02-02',
				privacy_version: '2027-03-03',
				terms_url: `${BOOKING_ORIGIN}/terms/2027`
			}
		});
		await expect(box).not.toBeChecked();
		const told = form.getByRole('status').filter({ hasText: AGREE });
		await expect(told).toHaveCount(1);
		await expect(told).toBeVisible();
		await expect(form.getByRole('alert')).toHaveCount(0);
		await expect(form.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
			'href',
			`${BOOKING_ORIGIN}/terms/2027`
		);
		// The rest of the visitor's work is as it was.
		await expect(form.getByText('9:00 AM - 9:30 AM')).toBeVisible();
		await expect(form.getByRole('textbox', { name: 'Name' }).first()).toHaveValue('Ada Lovelace');
		await expectNoAxeViolations(page);

		// Nothing goes without the tick.
		await send(form);
		await page.clock.runFor(200);
		expect(mock.sent).toEqual([]);
		await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeVisible();

		await box.check();
		await send(form);
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].legal_acceptance).toEqual({
			terms_accepted: true,
			privacy_acknowledged: true,
			terms_version: '2027-02-02',
			privacy_version: '2027-03-03'
		});
	});

	test('clears a ticked question when its words have changed, says so, and sends what is on the screen', async ({
		page
	}) => {
		const SAID = 'One of your answers could not be accepted. Please check it and try again.';
		const topic = { key: 'topic', label: 'Topic', type: 'text' as const, placeholder: null };
		const news = {
			key: 'newsletter',
			label: 'Newsletter',
			type: 'checkbox' as const,
			placeholder: 'Send me the show’s newsletter'
		};
		const mock = bookingMock();
		await open(page, {
			mock,
			body: bookingFormPage(props(linkData({ custom_fields: [topic, news] })))
		});
		const form = page.locator('#app');
		await toDetails(form);
		await fill(form);
		await form.getByRole('textbox', { name: 'Topic' }).fill('Engines');
		await form.getByRole('checkbox', { name: 'Send me the show’s newsletter' }).check();

		await give(
			page,
			linkData({
				custom_fields: [
					{ ...topic, label: 'Your subject' },
					{ ...news, placeholder: 'Send me the show’s newsletter and its partners’ offers' }
				]
			})
		);
		const box = form.getByRole('checkbox', {
			name: 'Send me the show’s newsletter and its partners’ offers'
		});
		await expect(box).toBeVisible();
		await expect(box).not.toBeChecked();
		const told = form.getByRole('status').filter({ hasText: SAID });
		await expect(told).toHaveCount(1);
		await expect(told).toBeVisible();
		await expect(form.getByRole('alert')).toHaveCount(0);
		// Words typed under a question that is worded anew are still there, under the new words.
		await expect(form.getByRole('textbox', { name: 'Your subject' })).toHaveValue('Engines');
		await expect(form.getByRole('checkbox', { name: /^I agree to the/ })).toBeChecked();
		await expect(form.getByText('9:00 AM - 9:30 AM')).toBeVisible();
		await expectNoAxeViolations(page);

		await send(form);
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].answers).toEqual({ topic: 'Engines' });
	});
});

test('a change of language asks for the legal tick again, in the new language, and nothing goes before it', async ({
	page
}) => {
	const AGREE =
		'Bitte stimmen Sie den Nutzungsbedingungen zu und nehmen Sie die Datenschutzerklärung zur Kenntnis.';
	const mock = bookingMock();
	const form = await open(page, { mock });
	await toDetails(form);
	await fill(form);
	await expect(form.getByRole('checkbox', { name: /^I agree to the/ })).toBeChecked();

	await form.evaluate((element) => element.setAttribute('lang', 'de'));
	const box = form.getByRole('checkbox', { name: /^Ich stimme den/ });
	await expect(box).toBeVisible();
	await expect(box).not.toBeChecked();
	const told = form.getByRole('status').filter({ hasText: AGREE });
	await expect(told).toHaveCount(1);
	await expect(told).toBeVisible();
	await expect(form.getByRole('alert')).toHaveCount(0);
	// The rest of the visitor's work is as it was.
	await expect(form.getByRole('heading', { name: 'Geben Sie Ihre Angaben ein' })).toBeVisible();
	await expect(form.getByRole('textbox', { name: 'Name' }).first()).toHaveValue('Ada Lovelace');
	await expect(form.locator('.bk-chosen-time')).toBeVisible();
	await expectNoAxeViolations(page);

	// Nothing goes without the tick.
	await form.getByRole('button', { name: 'Interview planen' }).click();
	await page.clock.runFor(200);
	expect(mock.sent).toEqual([]);

	await box.check();
	await form.getByRole('button', { name: 'Interview planen' }).click();
	await expect(form.getByRole('heading', { name: 'Buchungsanfrage gesendet!' })).toBeVisible();
	expect(mock.sent).toHaveLength(1);
	expect(mock.sent[0].legal_acceptance.terms_accepted).toBe(true);
	expect(mock.sent[0].start_time).toBe('2026-12-26T09:00:00.000Z');
});

// ── The check before a request ────────────────────────────────────────
// The check page here is the harness's stand-in (booking-harness.ts): the
// booking host's own page and its widget are never loaded.
test.describe('the check before a request is sent', () => {
	const COULD_NOT =
		'The security check could not load. Please try again, or use the booking page instead.';
	const PROMPT = 'Please complete the security check to send your request.';
	const checkFrame = (form: Scope) => form.locator('iframe');
	const inCheck = (form: Scope) => form.frameLocator('iframe');
	/** Presses a button of the check page that is out of sight, as its own script would go on. */
	const goOn = (form: Scope, name: string) =>
		inCheck(form).getByRole('button', { name }).dispatchEvent('click');
	const sentHeading = (form: Scope) => form.getByRole('heading', { name: 'Booking Request Sent!' });

	async function pressed(page: Page, mock: BookingMock, options: Open = {}) {
		const form = await open(page, { mock, ...options });
		await toDetails(form);
		await fill(form);
		await send(form);
		return form;
	}

	test('runs out of sight and its token goes with the request', async ({ page }) => {
		const mock = checking(true, {
			check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }]
		});
		const form = await pressed(page, mock);
		const frame = checkFrame(form);
		await expect(frame).toHaveCount(1);
		await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();

		// The check page is the booking host's, for this link and this page.
		expect(mock.checks).toHaveLength(1);
		const asked = new URL(mock.checks[0]);
		expect(asked.origin + asked.pathname).toBe(`${BOOKING_ORIGIN}/embed/check`);
		expect(Object.fromEntries(asked.searchParams)).toEqual({
			link: 'test-signal/guest-interview',
			origin: PAGE_ORIGIN,
			contract: '1'
		});
		await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
		await expect(frame).toHaveAttribute('title', 'Security check');
		await expect(frame).not.toHaveAttribute('sandbox');

		// Out of the visitor's way: nothing to see, to press or to tab into.
		await expect(frame).toHaveAttribute('inert', '');
		const look = await frame.evaluate((element) => {
			const style = getComputedStyle(element);
			const box = element.getBoundingClientRect();
			return {
				width: box.width,
				height: box.height,
				opacity: style.opacity,
				pointer: style.pointerEvents,
				position: style.position
			};
		});
		expect(look).toEqual({
			width: 1,
			height: 1,
			opacity: '0',
			pointer: 'none',
			position: 'absolute'
		});
		// The form waits as for any send and says nothing new.
		await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
		await expect(form.locator('.fd-error')).toHaveText('');
		await expect(form.getByText(PROMPT)).toHaveCount(0);
		expect(mock.sent).toEqual([]);
		await expectNoAxeViolations(page);
		await expectNoSidewaysScroll(page);

		await goOn(form, 'Go on');
		await expect(sentHeading(form)).toBeVisible();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
		expect(mock.sent[0].check_token).toHaveLength(837);
		await expect(frame).toHaveCount(0);
		expect(mock.checks).toHaveLength(1);
	});

	test('a link that does not ask for the check loads no check page', async ({ page }) => {
		const mock = bookingMock();
		const form = await pressed(page, mock);
		await expect(sentHeading(form)).toBeVisible();
		expect(mock.checks).toEqual([]);
		expect('check_token' in mock.sent[0]).toBe(false);
	});

	for (const viewport of [1280, 360, 320]) {
		test(`shows the check when it needs the visitor, and sends once they have passed it, ${viewport}px`, async ({
			page
		}) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { say: 'interactive' }, { press: 'I am human' }, { say: 'token' }]
			});
			const form = await pressed(page, mock, { viewport });
			const frame = checkFrame(form);
			const told = form.getByRole('status').filter({ hasText: PROMPT });
			await expect(told).toHaveCount(1);
			await expect(told).toBeVisible();
			await expect(form.getByRole('alert')).toHaveCount(0);
			await expect(frame).toBeVisible();
			await expect(frame).not.toHaveAttribute('inert');
			await expect(frame).toHaveCSS('opacity', '1');
			await expect(frame).toHaveCSS('pointer-events', 'auto');
			const box = (await frame.boundingBox())!;
			expect(box.height).toBe(110);
			// 320 wide where there is room. On a narrow form it takes the form's
			// side padding too, from one edge of the card to the other.
			const card = await cardBox(form);
			expect(box.width).toBe({ 1280: 320, 360: 320, 320: 288 }[viewport]);
			expect(box.x).toBeGreaterThanOrEqual(card.x);
			expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
			if (viewport !== 1280) {
				expect(box.x - card.x).toBeCloseTo(card.x + card.width - box.x - box.width, 0);
			}
			// From 336px of page the stand-in check page (304px, as the real one asks) is all in view.
			if (viewport !== 320) {
				const inner = await inCheck(form)
					.locator('html')
					.evaluate((html) => html.scrollWidth - html.clientWidth);
				expect(inner).toBe(0);
			}
			// The frame sits between the line that says so and the button.
			const order = await form
				.locator('.fd-foot')
				.evaluate((foot) => [...foot.children].map((child) => child.className.split(' ')[0]));
			expect(order).toEqual(['fd-error', 'fd-check', 'fd-submit']);
			expect(mock.sent).toEqual([]);
			await expectNoAxeViolations(page);
			await expectNoSidewaysScroll(page);

			await inCheck(form).getByRole('button', { name: 'I am human' }).click();
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
			await expect(frame).toHaveCount(0);
			// One check page, loaded once: showing it did not load it again.
			expect(mock.checks).toHaveLength(1);
		});
	}

	test('a visitor with a keyboard alone reaches the check and passes it', async ({
		page,
		browserName
	}) => {
		const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
		const mock = checking(true, {
			check: [{ say: 'ready' }, { say: 'interactive' }, { press: 'I am human' }, { say: 'token' }]
		});
		const form = await open(page, { mock });
		await toDetails(form);
		await fill(form);
		// Enter in a field sends the form; the focus stays where it was.
		await form.getByRole('textbox', { name: 'Email' }).first().press('Enter');
		const human = inCheck(form).getByRole('button', { name: 'I am human' });
		await expect(human).toBeVisible();
		let reached = false;
		for (let presses = 0; presses < 40 && !reached; presses++) {
			await page.keyboard.press(tab);
			reached = await human.evaluate((button) => document.activeElement === button);
		}
		expect(reached).toBe(true);
		await page.keyboard.press('Enter');
		await expect(sentHeading(form)).toBeVisible();
		expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
	});

	test.describe('a link that only asks for the check', () => {
		test('sends the request without a token when the check page reports an error', async ({
			page
		}) => {
			const mock = checking(false, { check: [{ say: 'ready' }, { say: 'error' }] });
			const form = await pressed(page, mock);
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.checks).toHaveLength(1);
			expect(mock.sent).toHaveLength(1);
			expect('check_token' in mock.sent[0]).toBe(false);
		});

		test('sends the request without a token when the check page is not ready in 10 seconds, and not before', async ({
			page
		}) => {
			const mock = checking(false, { check: [] });
			const form = await pressed(page, mock);
			await expect(checkFrame(form)).toHaveCount(1);
			await page.clock.fastForward(9_500);
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			expect(mock.sent).toEqual([]);
			await page.clock.fastForward(600);
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.sent).toHaveLength(1);
			expect('check_token' in mock.sent[0]).toBe(false);
		});

		test('sends the request without a token when a check that has started does not answer in 20 seconds, and not before', async ({
			page
		}) => {
			const mock = checking(false, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }]
			});
			const form = await pressed(page, mock);
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			await page.clock.fastForward(19_000);
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			expect(mock.sent).toEqual([]);
			await page.clock.fastForward(1_100);
			await expect(sentHeading(form)).toBeVisible();
			await expect(checkFrame(form)).toHaveCount(0);
			expect(mock.sent).toHaveLength(1);
			expect('check_token' in mock.sent[0]).toBe(false);
		});

		test('gives the visitor 30 seconds with the check, then puts it away and sends the request without a token', async ({
			page
		}) => {
			const mock = checking(false, {
				check: [{ say: 'ready' }, { say: 'interactive' }, { press: 'I am human' }, { say: 'token' }]
			});
			const form = await pressed(page, mock);
			const human = inCheck(form).getByRole('button', { name: 'I am human' });
			await expect(human).toBeVisible();
			await expect(form.getByRole('status').filter({ hasText: PROMPT })).toBeVisible();
			await page.clock.fastForward(29_000);
			await expect(human).toBeVisible();
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			expect(mock.sent).toEqual([]);
			await page.clock.fastForward(1_100);
			await expect(sentHeading(form)).toBeVisible();
			await expect(checkFrame(form)).toHaveCount(0);
			expect(mock.sent).toHaveLength(1);
			expect('check_token' in mock.sent[0]).toBe(false);
		});

		test('sends the token of a visitor who passes the check inside the 30 seconds', async ({
			page
		}) => {
			const mock = checking(false, {
				check: [{ say: 'ready' }, { say: 'interactive' }, { press: 'I am human' }, { say: 'token' }]
			});
			const form = await pressed(page, mock);
			const human = inCheck(form).getByRole('button', { name: 'I am human' });
			await expect(human).toBeVisible();
			await page.clock.fastForward(29_000);
			await human.click();
			await expect(sentHeading(form)).toBeVisible();
			await page.clock.fastForward(60_000);
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
		});
	});

	test.describe('a link that requires the check', () => {
		async function couldNotLoad(form: Scope, mock: BookingMock) {
			await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
			const link = form.getByRole('link', { name: 'Open the booking page' });
			await expect(link).toBeVisible();
			await expect(link).toHaveAttribute('href', PAGE_URL);
			await expect(form.getByText(PAGE_URL, { exact: true })).toBeVisible();
			await expect(checkFrame(form)).toHaveCount(0);
			await expect(form.getByRole('textbox')).toHaveCount(0);
			expect(mock.sent).toEqual([]);
		}

		test('sends nothing and shows the message and the link when the check page reports an error', async ({
			page
		}) => {
			const mock = checking(true, { check: [{ say: 'ready' }, { say: 'error' }] });
			const form = await pressed(page, mock);
			await couldNotLoad(form, mock);
			await expectNoAxeViolations(page);
		});

		test('sends nothing and shows the message and the link when the check page is not ready in 10 seconds, and not before', async ({
			page
		}) => {
			const mock = checking(true, { check: [] });
			const form = await pressed(page, mock);
			await expect(checkFrame(form)).toHaveCount(1);
			await page.clock.fastForward(9_500);
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			await expect(form.getByRole('alert')).toHaveCount(0);
			await page.clock.fastForward(600);
			await couldNotLoad(form, mock);
		});

		test('waits past 10 seconds once the check page is ready', async ({ page }) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }]
			});
			const form = await pressed(page, mock);
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			await page.clock.fastForward(19_000);
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			await expect(form.getByRole('alert')).toHaveCount(0);
			await goOn(form, 'Go on');
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
		});

		test('sends nothing and shows the message and the link when a check that has started does not answer in 20 seconds', async ({
			page
		}) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }]
			});
			const form = await pressed(page, mock);
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			await page.clock.fastForward(19_000);
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			await expect(form.getByRole('alert')).toHaveCount(0);
			await page.clock.fastForward(1_100);
			await couldNotLoad(form, mock);
			await expect(form.getByRole('button', { name: 'Try again' })).toBeVisible();
		});

		test('gives the visitor as long as it takes once the check is shown', async ({ page }) => {
			const mock = checking(true, {
				check: [
					{ say: 'ready' },
					{ say: 'interactive' },
					{ press: 'I am human' },
					{ say: 'expired' },
					{ press: 'I am human' },
					{ say: 'token' }
				]
			});
			const form = await pressed(page, mock);
			const human = inCheck(form).getByRole('button', { name: 'I am human' });
			await expect(human).toBeVisible();
			await page.clock.fastForward(600_000);
			await human.click();
			await page.clock.fastForward(600_000);
			await expect(human).toBeVisible();
			await expect(form.getByRole('status').filter({ hasText: PROMPT })).toBeVisible();
			await expect(form.getByRole('alert')).toHaveCount(0);
			expect(mock.sent).toEqual([]);
			await human.click();
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
		});
	});

	test.describe('"Try again" after a check that gave no token', () => {
		const stateHeading = (form: Scope) =>
			form.getByRole('heading', { name: 'Booking Unavailable' });
		const again = (form: Scope) => form.getByRole('button', { name: 'Try again' });

		test('a visitor with a keyboard alone tries again, twice, and the request goes as it was typed', async ({
			page,
			browserName
		}) => {
			const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
			const mock = checking(true, { check: [{ say: 'ready' }, { say: 'error' }] });
			const form = await open(page, { mock });
			await toDetails(form);
			await fill(form);
			await form.getByRole('textbox', { name: 'Email' }).first().press('Enter');

			// The state takes the focus; the button is the next stop, before the link.
			await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
			await expect(stateHeading(form)).toBeFocused();
			await page.keyboard.press(tab);
			await expect(again(form)).toBeFocused();
			await page.keyboard.press(tab);
			await expect(form.getByRole('link', { name: 'Open the booking page' })).toBeFocused();
			await expectNoAxeViolations(page);
			await expectNoSidewaysScroll(page);

			// The check fails again: the same state, and still nothing sent.
			await page.keyboard.press('Shift+' + tab);
			await expect(again(form)).toBeFocused();
			await page.keyboard.press('Enter');
			await expect.poll(() => mock.checks.length).toBe(2);
			await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
			await expect(stateHeading(form)).toBeFocused();
			expect(mock.sent).toEqual([]);

			// The check passes: the form comes back as it was, and the request goes.
			mock.check = [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }];
			await page.keyboard.press(tab);
			await expect(again(form)).toBeFocused();
			await page.keyboard.press('Enter');
			await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeFocused();
			await expect(form.getByRole('textbox', { name: 'Name' }).first()).toHaveValue('Ada Lovelace');
			await expect(form.getByRole('textbox', { name: 'Email' }).first()).toHaveValue(
				'ada@example.test'
			);
			await expect(form.getByRole('checkbox', { name: /^I agree to the/ })).toBeChecked();
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			await expect(form.getByRole('alert')).toHaveCount(0);
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			expect(mock.sent).toEqual([]);
			await goOn(form, 'Go on');
			await expect(sentHeading(form)).toBeFocused();
			expect(mock.checks).toHaveLength(3);
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].check_token).toBe(checkTokenOf(3));
			expect(mock.sent[0].guest).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.test' });
		});

		for (const viewport of [1280, 320]) {
			test(`the state with its button fits and is axe-clean at 200% text, ${viewport}px`, async ({
				page
			}) => {
				const mock = checking(true, { check: [{ say: 'error' }] });
				const form = await pressed(page, mock, {
					viewport,
					head: `${LISTEN}<style>html{font-size:200%}</style>`
				});
				await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
				await expect(again(form)).toBeVisible();
				await expectNoAxeViolations(page);
				await expectNoSidewaysScroll(page);
			});
		}

		test('the booking host refuses a request for want of a check the link did not name: the same state, and "Try again" runs the check and sends the request under its key', async ({
			page
		}) => {
			const mock = bookingMock({ submit: [refusal(403, 'check_required'), accepted()] });
			const form = await pressed(page, mock);
			await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
			await expect(stateHeading(form)).toBeFocused();
			expect(mock.checks).toEqual([]);
			expect(mock.sent).toHaveLength(1);

			await again(form).click();
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.checks).toHaveLength(1);
			expect(mock.sent).toHaveLength(2);
			expect(mock.sent[1].check_token).toBe(checkTokenOf(1));
			expect(mock.sent[1].idempotency_key).toBe(mock.sent[0].idempotency_key);
		});
	});

	test('a message that is not the check page’s changes nothing, before it is ready and after', async ({
		page
	}) => {
		const noise: string[] = [];
		page.on('console', (message) => {
			if (message.type() === 'error' || message.type() === 'warning') noise.push(message.text());
		});
		page.on('pageerror', (error) => noise.push(String(error)));
		const mock = checking(true, {
			check: [{ press: 'Start' }, { say: 'ready' }, { press: 'Go on' }, { say: 'token' }]
		});
		const HEAR =
			'<script>window.messages=[];addEventListener("message",(event)=>window.messages.push(event.origin+" "+JSON.stringify(event.data)))</script>';
		const form = await pressed(page, mock, { head: LISTEN + HEAR });
		const frame = checkFrame(form);
		await expect(inCheck(form).getByRole('button', { name: 'Start' })).toBeAttached();

		/** Messages from the page itself, and from another frame of the booking host's. */
		const foreign = async (round: number) => {
			await page.evaluate(
				([origin, round]) => {
					window.postMessage({ type: 'PassClientScriptReady' }, '*');
					for (const type of ['ready', 'interactive', 'token', 'error']) {
						window.postMessage(
							{ source: 'showfm-check', contract: 1, type, token: 'from-the-page' },
							'*'
						);
					}
					const other = document.createElement('iframe');
					other.title = 'Another frame';
					other.referrerPolicy = 'no-referrer';
					other.src = `${origin}/embed/other?round=${round}`;
					document.body.append(other);
				},
				[BOOKING_ORIGIN, round] as const
			);
			// Wait until the page has heard all of them.
			await page.waitForFunction(
				(count) =>
					(window as unknown as { messages: string[] }).messages.filter((message) =>
						message.includes('from-another-frame')
					).length >= count,
				round * 4
			);
		};
		const untouched = async () => {
			await expect(frame).toHaveCount(1);
			await expect(frame).toHaveAttribute('inert', '');
			await expect(frame).toHaveCSS('opacity', '0');
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			await expect(form.getByRole('alert')).toHaveCount(0);
			await expect(form.locator('.fd-error')).toHaveText('');
			await expect(form.getByText(PROMPT)).toHaveCount(0);
			expect(mock.sent).toEqual([]);
		};

		await foreign(1);
		await untouched();
		await goOn(form, 'Start');
		await foreign(2);
		await untouched();
		// The check page did say it was ready: it has its 20 seconds to answer.
		await page.clock.fastForward(15_000);
		await untouched();

		await goOn(form, 'Go on');
		await expect(sentHeading(form)).toBeVisible();
		expect(mock.sent).toHaveLength(1);
		expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
		expect(noise).toEqual([]);
	});

	test.describe('which messages count', () => {
		const HEAR =
			'<script>window.messages=[];addEventListener("message",(event)=>window.messages.push(event.origin+" "+JSON.stringify(event.data)))</script>';
		/** Waits until the page has heard `count` messages that carry `mark`. */
		const heard = (page: Page, mark: string, count: number) =>
			page.waitForFunction(
				([mark, count]) =>
					(window as unknown as { messages: string[] }).messages.filter((message) =>
						message.includes(mark as string)
					).length >= (count as number),
				[mark, count] as const
			);
		/** The check is still out of sight and the form still waits for it: nothing was taken. */
		async function stillWaiting(form: Scope, mock: BookingMock) {
			await expect(checkFrame(form)).toHaveCount(1);
			await expect(checkFrame(form)).toHaveAttribute('inert', '');
			await expect(checkFrame(form)).toHaveCSS('opacity', '0');
			await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
			await expect(form.getByRole('alert')).toHaveCount(0);
			await expect(form.getByText(PROMPT)).toHaveCount(0);
			expect(mock.sent).toEqual([]);
		}

		test('what the form’s own frame says counts only while it is on the booking host', async ({
			page
		}) => {
			const ELSEWHERE = 'https://check.example.test';
			const mock = checking(true, {
				check: [{ press: 'Start' }, { say: 'ready' }, { say: 'token' }]
			});
			const form = await pressed(page, mock, { head: LISTEN + HEAR });
			await expect(inCheck(form).getByRole('button', { name: 'Start' })).toBeAttached();

			// The same frame, and the same window, on a page of another site that
			// says everything the check page can say.
			await page.route(`${ELSEWHERE}/**`, (route) =>
				route.fulfill({
					contentType: 'text/html',
					body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Elsewhere</title></head><body><script>for (const type of ['ready', 'interactive', 'token', 'error']) window.parent.postMessage({ source: 'showfm-check', contract: 1, type, token: 'from-elsewhere' }, '*');</script></body></html>`
				})
			);
			await checkFrame(form).evaluate((frame: HTMLIFrameElement, address) => {
				(window as unknown as { was: unknown }).was = frame.contentWindow;
				frame.contentWindow!.location.replace(address);
			}, `${ELSEWHERE}/says`);
			await heard(page, 'from-elsewhere', 4);
			expect(
				await checkFrame(form).evaluate(
					(frame: HTMLIFrameElement) =>
						frame.contentWindow === (window as unknown as { was: unknown }).was
				)
			).toBe(true);
			expect(
				await page.evaluate(() =>
					(window as unknown as { messages: string[] }).messages
						.filter((message) => message.includes('from-elsewhere'))
						.map((message) => message.split(' ')[0])
				)
			).toEqual(Array(4).fill(ELSEWHERE));

			// None of it counted: not the token, not the failure, not the need
			// for the visitor, and not "ready" either, so the 10 seconds run out.
			await stillWaiting(form, mock);
			await page.clock.fastForward(9_000);
			await stillWaiting(form, mock);
			await page.clock.fastForward(1_100);
			await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
			expect(mock.sent).toEqual([]);
		});

		test('what the check page says counts only with the contract number the form speaks', async ({
			page
		}) => {
			const TYPES = ['ready', 'interactive', 'token', 'error'];
			const others = [2, 0, '1', null].flatMap((contract) =>
				TYPES.map((type) => ({
					post: { source: 'showfm-check', contract, type, token: 'another-contract' }
				}))
			);
			const none = TYPES.map((type) => ({
				post: { source: 'showfm-check', type, token: 'another-contract' }
			}));
			const mock = checking(true, {
				check: [
					...others,
					...none,
					{ press: 'Start' },
					{ say: 'ready' },
					{ press: 'Go on' },
					{ say: 'token' }
				]
			});
			const form = await pressed(page, mock, { head: LISTEN + HEAR });
			await expect(inCheck(form).getByRole('button', { name: 'Start' })).toBeAttached();
			await heard(page, 'another-contract', others.length + none.length);
			expect(
				await page.evaluate(
					() =>
						new Set(
							(window as unknown as { messages: string[] }).messages
								.filter((message) => message.includes('another-contract'))
								.map((message) => message.split(' ')[0])
						).size
				)
			).toBe(1);

			// None of it counted, "ready" included: the check page has what is
			// left of its 10 seconds to say so in the form's contract.
			await stillWaiting(form, mock);
			await page.clock.fastForward(9_000);
			await stillWaiting(form, mock);
			await goOn(form, 'Start');
			await page.clock.fastForward(5_000);
			await stillWaiting(form, mock);
			await goOn(form, 'Go on');
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.sent).toHaveLength(1);
			expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
		});
	});

	test.describe('the focus when the check needs the visitor', () => {
		const PRESSES: Record<string, (form: Scope, page: Page) => Promise<void>> = {
			'Enter on the button': async (form, page) => {
				await form.getByRole('button', { name: 'Schedule Interview' }).focus();
				await page.keyboard.press('Enter');
			},
			'Enter in a field': (form) =>
				form.getByRole('textbox', { name: 'Email' }).first().press('Enter'),
			'a click': (form) => send(form)
		};
		for (const [how, press] of Object.entries(PRESSES)) {
			test(`goes into the check after ${how}, and the next Tab is in it`, async ({
				page,
				browserName
			}) => {
				const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
				const mock = checking(true, {
					check: [
						{ say: 'ready' },
						{ say: 'interactive', after: 300 },
						{ press: 'I am human' },
						{ say: 'token' }
					]
				});
				const form = await open(page, { mock });
				await toDetails(form);
				await fill(form);
				await press(form, page);
				const human = inCheck(form).getByRole('button', { name: 'I am human' });
				await expect(human).toBeVisible();
				await expect(checkFrame(form)).toBeFocused();
				await page.keyboard.press(tab);
				await expect(human).toBeFocused();
				await expect(checkFrame(form)).toBeFocused();
				await page.keyboard.press('Enter');
				await expect(sentHeading(form)).toBeFocused();
				expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
			});
		}

		test('stays in another field of the page when the check is shown, and what is typed lands there', async ({
			page
		}) => {
			const mock = checking(true, {
				check: [
					{ say: 'ready' },
					{ press: 'Ask' },
					{ say: 'interactive' },
					{ press: 'I am human' },
					{ say: 'token' }
				]
			});
			const form = await pressed(page, mock);
			await expect(inCheck(form).getByRole('button', { name: 'Ask' })).toBeAttached();
			// The visitor goes on to something else on the page while the check runs.
			const field = await fieldOfThePage(page);
			await field.click();
			await page.keyboard.type('pod');
			await goOn(form, 'Ask');
			const human = inCheck(form).getByRole('button', { name: 'I am human' });
			await expect(human).toBeVisible();
			await expect(form.getByRole('status').filter({ hasText: PROMPT })).toBeVisible();
			await expect(field).toBeFocused();
			await page.keyboard.type('cast');
			await expect(field).toHaveValue('podcast');
			await expect(checkFrame(form)).not.toBeFocused();
			// The check is still there for them.
			await human.click();
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
		});

		test('goes into the check from elsewhere in the form', async ({ page, browserName }) => {
			const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
			const mock = checking(true, {
				check: [
					{ say: 'ready' },
					{ press: 'Ask' },
					{ say: 'interactive' },
					{ press: 'I am human' },
					{ say: 'token' }
				]
			});
			const form = await pressed(page, mock);
			await expect(inCheck(form).getByRole('button', { name: 'Ask' })).toBeAttached();
			const link = form.getByRole('link', { name: 'Open the booking page' });
			await link.focus();
			await expect(link).toBeFocused();
			await goOn(form, 'Ask');
			const human = inCheck(form).getByRole('button', { name: 'I am human' });
			await expect(human).toBeVisible();
			await expect(checkFrame(form)).toBeFocused();
			await page.keyboard.press(tab);
			await expect(human).toBeFocused();
		});

		/** A press, then the visitor goes on to a field of the page while the check runs out of sight. */
		async function movedOn(page: Page, mock: BookingMock) {
			const form = await pressed(page, mock);
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			const field = await fieldOfThePage(page);
			await field.click();
			await page.keyboard.type('pod');
			return { form, field };
		}
		/** The focus is still in the page's field, and what is typed lands there. */
		async function stillThere(page: Page, field: Locator) {
			await expect(field).toBeFocused();
			await page.keyboard.type('cast');
			await expect(field).toHaveValue('podcast');
		}

		test('stays in another field of the page when the request is accepted, and what is typed lands there', async ({
			page
		}) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }]
			});
			const { form, field } = await movedOn(page, mock);
			await goOn(form, 'Go on');
			await expect(sentHeading(form)).toBeVisible();
			await stillThere(page, field);
			await expect(sentHeading(form)).not.toBeFocused();
			// The heading has not spoken by taking the focus: the status line says it, once.
			const said = form.getByRole('status').filter({ hasText: 'Booking Request Sent!' });
			await expect(said).toHaveCount(1);
			await expect(said).toHaveText(
				'Booking Request Sent! Your booking request has been submitted. The host will review and confirm shortly.'
			);
		});

		test('stays in another field of the page when a state takes the form’s place, and what is typed lands there', async ({
			page
		}) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'error' }]
			});
			const { form, field } = await movedOn(page, mock);
			await goOn(form, 'Go on');
			await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
			await stillThere(page, field);
			await expect(form.getByRole('button', { name: 'Try again' })).toBeVisible();
			expect(mock.sent).toHaveLength(0);
		});

		test('stays in another field of the page when a refusal names a field, and what is typed lands there', async ({
			page
		}) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }],
				submit: [
					refusal(400, 'validation_failed', '', {
						fields: [{ key: 'guest.email', code: 'invalid' }]
					})
				]
			});
			const { form, field } = await movedOn(page, mock);
			await goOn(form, 'Go on');
			const email = form.getByRole('textbox', { name: 'Email' });
			await expect(email).toHaveAttribute('aria-invalid', 'true');
			await expect(
				form.getByRole('status').filter({ hasText: 'Some of the details could not be accepted.' })
			).toHaveCount(1);
			await stillThere(page, field);
			await expect(email).not.toBeFocused();
		});

		for (const [shape, origin] of [
			['of the page’s own origin', ''],
			['of another origin', 'https://frames.elsewhere.test']
		]) {
			for (const [end, required, submit] of [
				['the request is accepted', true, [accepted()]],
				['the request is refused', true, [refusal(409, 'session_full')]],
				['the check’s time runs out', false, [accepted()]]
			] as const) {
				test(`leaves a visitor who went from the check into a frame ${shape} there when ${end}`, async ({
					page
				}) => {
					const mock = checking(required, {
						check: [
							{ say: 'ready' },
							{ say: 'interactive' },
							{ press: 'I am human' },
							{ say: 'token' }
						],
						submit: [...submit]
					});
					const form = await pressed(page, mock, {
						body: `<iframe class="theirs" title="Something of the page" src="${origin}/widget" style="display:block;width:400px;height:60px"></iframe>${bookingTag()}`,
						pages: { '/widget': '<input aria-label="In a frame of the page">' },
						origins: origin ? [origin] : []
					});
					const human = inCheck(form).getByRole('button', { name: 'I am human' });
					await expect(human).toBeVisible();
					await expect(checkFrame(form)).toBeFocused();
					// Straight from the check into something of the page's own, in a frame.
					const field = page
						.frameLocator('iframe.theirs')
						.getByRole('textbox', { name: 'In a frame of the page' });
					await field.click();
					await page.keyboard.type('pod');
					if (required) await human.dispatchEvent('click');
					else await page.clock.fastForward(31_000);
					await expect(checkFrame(form)).toHaveCount(0);
					const button = form.getByRole('button', { name: 'Schedule Interview' });
					if (end.includes('refused')) {
						await expect(form.locator('.fd-error')).toHaveText(
							'Sorry, that time has just been taken. Please choose another slot.'
						);
					} else await expect(sentHeading(form)).toBeVisible();
					await page.keyboard.type('cast');
					await expect(field).toHaveValue('podcast');
					if (end.includes('refused')) await expect(button).not.toBeFocused();
					else {
						await expect(sentHeading(form)).not.toBeFocused();
						await expect(
							form.getByRole('status').filter({ hasText: 'Booking Request Sent!' })
						).toHaveCount(1);
					}
				});
			}
		}

		test('one press on "Book Another Time" presses it when the visitor comes back from outside the page', async ({
			page,
			browserName
		}) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }]
			});
			const form = await open(page, { mock });
			await page.setViewportSize({ width: 1280, height: 420 });
			await toDetails(form);
			await fill(form);
			await form.getByRole('button', { name: 'Schedule Interview' }).focus();
			await page.keyboard.press('Enter');
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			// The keyboard leaves the page for the browser's own controls.
			const here = () => page.evaluate(() => document.hasFocus());
			for (let press = 0; press < 4 && (await here()); press++) {
				await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
			}
			test.skip(await here(), 'the keyboard cannot leave the page in this test browser');
			await goOn(form, 'Go on');
			await expect(sentHeading(form)).toBeVisible();
			await expect(sentHeading(form)).not.toBeFocused();
			await expect(
				form.getByRole('status').filter({ hasText: 'Booking Request Sent!' })
			).toHaveCount(1);
			await form.evaluate((node) => {
				const seen = window as unknown as { pressed: string[] };
				seen.pressed = [];
				node.shadowRoot!.addEventListener('click', (event) => {
					const link = (event.target as Element).closest('a');
					if (!link) return;
					event.preventDefault();
					seen.pressed.push(link.textContent!.trim());
				});
			});
			await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
			const link = form.getByRole('link', { name: 'Book Another Time' });
			await link.scrollIntoViewIfNeeded();
			const box = (await link.boundingBox())!;
			const at = () => page.evaluate(() => Math.round(scrollY));
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			const before = await at();
			await page.mouse.down();
			expect(await at()).toBe(before);
			await page.mouse.up();
			await expect
				.poll(() => page.evaluate(() => (window as unknown as { pressed: string[] }).pressed))
				.toEqual(['Book Another Time']);
		});

		test('does not go to the check while it is out of sight', async ({ page }) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }]
			});
			const form = await open(page, { mock });
			await toDetails(form);
			await fill(form);
			await form.getByRole('textbox', { name: 'Email' }).first().press('Enter');
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			await expect(checkFrame(form)).toHaveAttribute('inert', '');
			await expect(checkFrame(form)).not.toBeFocused();
			await goOn(form, 'Go on');
			await expect(sentHeading(form)).toBeFocused();
		});

		test('goes to the submit button, under the sentence, after a refusal with no check at all', async ({
			page
		}) => {
			const mock = bookingMock({ submit: [refusal(409, 'session_full')] });
			const form = await pressed(page, mock);
			await expect(form.locator('.fd-error')).toHaveText(
				'Sorry, that time has just been taken. Please choose another slot.'
			);
			await expect(form.getByRole('button', { name: 'Schedule Interview' })).toBeFocused();
		});

		test('stays in another field of the page after a refusal, and what is typed lands there', async ({
			page
		}) => {
			const mock = checking(true, {
				check: [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }],
				submit: [refusal(409, 'session_full')]
			});
			const form = await pressed(page, mock);
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			const field = await fieldOfThePage(page);
			await field.click();
			await page.keyboard.type('pod');
			await goOn(form, 'Go on');
			await expect(form.locator('.fd-error')).toHaveText(
				'Sorry, that time has just been taken. Please choose another slot.'
			);
			await expect(field).toBeFocused();
			await page.keyboard.type('cast');
			await expect(field).toHaveValue('podcast');
			await expect(form.getByRole('button', { name: 'Schedule Interview' })).not.toBeFocused();
		});

		test('goes to the submit button, under the sentence, when the request is then refused', async ({
			page
		}) => {
			const mock = checking(true, {
				check: [
					{ say: 'ready' },
					{ say: 'interactive' },
					{ press: 'I am human' },
					{ say: 'token' }
				],
				submit: [refusal(409, 'session_full')]
			});
			const form = await pressed(page, mock);
			const human = inCheck(form).getByRole('button', { name: 'I am human' });
			await expect(checkFrame(form)).toBeFocused();
			await human.click();
			await expect(form.locator('.fd-error')).toHaveText(
				'Sorry, that time has just been taken. Please choose another slot.'
			);
			await expect(checkFrame(form)).toHaveCount(0);
			await expect(form.getByRole('button', { name: 'Schedule Interview' })).toBeFocused();
		});
	});

	test('"ready" from elsewhere does not count: the check page still has 10 seconds', async ({
		page
	}) => {
		const mock = checking(true, { check: [] });
		const form = await pressed(page, mock);
		await expect(checkFrame(form)).toHaveCount(1);
		await page.evaluate((origin) => {
			window.postMessage({ source: 'showfm-check', contract: 1, type: 'ready' }, '*');
			const other = document.createElement('iframe');
			other.title = 'Another frame';
			other.referrerPolicy = 'no-referrer';
			other.src = `${origin}/embed/other`;
			document.body.append(other);
		}, BOOKING_ORIGIN);
		await expect(page.frameLocator('iframe[title="Another frame"]').locator('body')).toBeAttached();
		await page.clock.fastForward(10_100);
		await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
		expect(mock.sent).toEqual([]);
	});

	test('each send of an unanswered request has a check of its own and a fresh token, under one key', async ({
		page
	}) => {
		const mock = checking(true, { submit: ['drop', accepted()] });
		const form = await pressed(page, mock);
		await expect.poll(() => mock.sent.length).toBe(1);
		await page.clock.fastForward(1_000);
		await expect(sentHeading(form)).toBeVisible();
		expect(mock.checks).toHaveLength(2);
		expect(mock.sent.map((body) => body.check_token)).toEqual([checkTokenOf(1), checkTokenOf(2)]);
		expect(mock.sent[1].idempotency_key).toBe(mock.sent[0].idempotency_key);
	});

	test.describe('a form in a frame of the page', () => {
		async function framed(page: Page, mock: BookingMock, sandbox: string) {
			mocks.push(mock);
			await page.setViewportSize({ width: 1280, height: 1000 });
			await serveBooking(
				page,
				`<iframe class="outer" src="/inner" title="Booking" sandbox="${sandbox}" style="width:100%;height:900px;border:0"></iframe>`,
				mock,
				{ pages: { '/inner': bookingTag() } }
			);
			const form = page.frameLocator('iframe.outer').locator('showfm-booking');
			await toDetails(form);
			await fill(form);
			await send(form);
			return form;
		}

		const UNANSWERED =
			'We could not confirm that your request arrived. Check your connection and try again. Your request will not be sent twice.';
		for (const [shape, origin] of [
			['of the page’s own origin', ''],
			['of another origin', 'https://frames.elsewhere.test']
		]) {
			test(`in a frame ${shape}, the focus stays in a field of the page above when "Check again" appears, and what is typed lands there`, async ({
				page
			}) => {
				const mock = bookingMock({ submit: ['drop', 'drop', 'drop', 'drop', accepted()] });
				mocks.push(mock);
				await page.setViewportSize({ width: 1280, height: 1000 });
				await serveBooking(
					page,
					`<input aria-label="Search the site"><iframe class="outer" src="${origin}/inner" title="Booking" style="width:100%;height:900px;border:0"></iframe>`,
					mock,
					{ pages: { '/inner': bookingTag() }, origins: origin ? [origin] : [] }
				);
				const form = page.frameLocator('iframe.outer').locator('showfm-booking');
				await toDetails(form);
				await fill(form);
				await form.getByRole('button', { name: 'Schedule Interview' }).focus();
				await page.keyboard.press('Enter');
				await expect(form.getByRole('button', { name: 'Scheduling...' })).toBeDisabled();
				// The visitor goes on to a field of the page above the frame.
				const field = page.getByRole('textbox', { name: 'Search the site' });
				await field.click();
				await page.keyboard.type('pod');
				const again = form.getByRole('button', { name: 'Check again' });
				await expect(async () => {
					await page.clock.fastForward(6_000);
					await expect(again).toBeEnabled({ timeout: 500 });
				}).toPass({ timeout: 15_000 });
				await expect(form.getByRole('status').filter({ hasText: UNANSWERED })).toHaveCount(1);
				await page.keyboard.type('cast');
				await expect(field).toHaveValue('podcast');
				await expect(field).toBeFocused();
				// The button is still there when they come back to the form.
				await again.click();
				await expect(sentHeading(form)).toBeVisible();
				expect(mock.sent).toHaveLength(5);
			});
		}

		const HELD = [{ say: 'ready' }, { press: 'Go on' }, { say: 'token' }] as const;
		const TAKEN = 'Sorry, that time has just been taken. Please choose another slot.';
		/** The form in a frame under a field of the page, in a window too short to show the whole form. */
		async function under(page: Page, mock: BookingMock, origin = '') {
			mocks.push(mock);
			await page.setViewportSize({ width: 1280, height: 420 });
			await serveBooking(
				page,
				`<input aria-label="Search the site"><iframe class="outer" src="${origin}/inner" title="Booking" style="display:block;width:100%;height:1100px;border:0"></iframe>`,
				mock,
				{ pages: { '/inner': bookingTag() }, origins: origin ? [origin] : [] }
			);
			return page.frameLocator('iframe.outer').locator('showfm-booking');
		}
		/** Sends a request whose answer waits for `goOn`, with the visitor gone to the field above or still in the form. */
		async function sentFrom(page: Page, form: Locator, above: boolean) {
			await toDetails(form);
			await fill(form);
			await send(form);
			await expect(inCheck(form).getByRole('button', { name: 'Go on' })).toBeAttached();
			if (above) await page.getByRole('textbox', { name: 'Search the site' }).click();
			await goOn(form, 'Go on');
		}
		/** One press of the mouse on `control`, with how far the page scrolled between the press and its release. */
		async function pressOn(page: Page, control: Locator) {
			await control.scrollIntoViewIfNeeded();
			const box = (await control.boundingBox())!;
			const at = () => page.evaluate(() => Math.round(scrollY));
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			const before = await at();
			await page.mouse.down();
			const held = await at();
			await page.mouse.up();
			return held - before;
		}
		interface Seen {
			took: string[];
			pressed: string[];
			back: boolean;
		}
		/**
		 * Notes, from now on: each thing of the form that takes the focus, each
		 * press of a link (which it keeps on the page), and whether the form's
		 * window has had a focus event.
		 */
		const watch = (form: Locator) =>
			form.evaluate((node) => {
				const seen = window as unknown as Seen;
				seen.took = [];
				seen.pressed = [];
				seen.back = false;
				addEventListener('focus', () => (seen.back = true));
				node.shadowRoot!.addEventListener('focusin', (event) =>
					seen.took.push((event.target as Element).className.split(' ')[0])
				);
				node.shadowRoot!.addEventListener('click', (event) => {
					const link = (event.target as Element).closest('a');
					if (!link) return;
					event.preventDefault();
					seen.pressed.push(link.textContent!.trim());
				});
			});
		const seen = (form: Locator) =>
			form.evaluate(() => {
				const { took, pressed, back } = window as unknown as Seen;
				return { took, pressed, back };
			});

		for (const [shape, origin] of [
			['of the page’s own origin', ''],
			['of another origin', 'https://frames.elsewhere.test']
		]) {
			for (const above of [true, false]) {
				const where = above ? 'was in the page above' : 'stayed in the form';
				test(`in a frame ${shape}, one press on "Go back" goes back after a refusal that came while the visitor ${where}`, async ({
					page
				}) => {
					const mock = checking(true, { check: [...HELD], submit: [refusal(409, 'session_full')] });
					const form = await under(page, mock, origin);
					await sentFrom(page, form, above);
					await expect(form.locator('.fd-error')).toHaveText(TAKEN);
					const back = form.locator('button[aria-label^="Go back"]:visible').first();
					expect(await pressOn(page, back)).toBe(0);
					await expect(form.getByRole('heading', { name: 'Enter your details' })).toBeHidden();
					await expect(slot(form, '9:00 AM')).toBeVisible();
				});
			}

			test(`in a frame ${shape}, one press on "Book Another Time" presses it after an acceptance that came while the visitor was in the page above`, async ({
				page
			}) => {
				const mock = checking(true, { check: [...HELD] });
				const form = await under(page, mock, origin);
				await sentFrom(page, form, true);
				await expect(sentHeading(form)).toBeVisible();
				await watch(form);
				await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
				const link = form.getByRole('link', { name: 'Book Another Time' });
				expect(await pressOn(page, link)).toBe(0);
				await expect.poll(async () => (await seen(form)).pressed).toEqual(['Book Another Time']);
			});

			test(`in a frame ${shape}, a press on plain text of the form brings the waiting move, and the page does not scroll under the press`, async ({
				page,
				browserName
			}) => {
				const mock = checking(true, { check: [...HELD] });
				const form = await under(page, mock, origin);
				await sentFrom(page, form, true);
				await expect(sentHeading(form)).toBeVisible();
				await expect(sentHeading(form)).not.toBeFocused();
				await watch(form);
				await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
				const text = form.locator('.af-list');
				await text.scrollIntoViewIfNeeded();
				const box = (await text.boundingBox())!;
				const at = () => page.evaluate(() => Math.round(scrollY));
				await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
				const before = await at();
				await page.mouse.down();
				// The window has the focus a moment after the press, and the move follows it.
				const moved = await expect
					.poll(async () => (await seen(form)).took, { timeout: 3000 })
					.toEqual(['af-title'])
					.then(
						() => true,
						() => false
					);
				test.skip(
					!moved && browserName === 'firefox' && !(await seen(form)).back,
					'in this test browser a press in the frame brings no focus event at the frame’s window'
				);
				expect(moved).toBe(true);
				await seen(form);
				expect(await at()).toBe(before);
				await page.mouse.up();
				await expect(sentHeading(form)).toBeFocused();
				expect(await at()).toBe(before);
			});

			test(`in a frame ${shape}, a visitor who comes back by Tab is on what the key reached, and the waiting move is not made`, async ({
				page,
				browserName
			}) => {
				const mock = checking(true, { check: [...HELD], submit: [refusal(409, 'session_full')] });
				const form = await under(page, mock, origin);
				await sentFrom(page, form, true);
				await expect(form.locator('.fd-error')).toHaveText(TAKEN);
				await watch(form);
				await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
				const reached = await expect
					.poll(async () => (await seen(form)).took.length, { timeout: 3000 })
					.toBeGreaterThan(0)
					.then(
						() => true,
						() => false
					);
				test.skip(
					!reached && browserName === 'firefox',
					'in this test browser a key in the page above does not bring the keyboard into the frame'
				);
				expect(reached).toBe(true);
				// Two more turns of the page, for a move that would come after the key's own.
				await seen(form);
				await seen(form);
				const { took } = await seen(form);
				expect(took).not.toContain('fd-submit');
				expect(took).toHaveLength(1);
			});
		}

		test('with an origin of its own, the check runs as on any page', async ({ page }) => {
			const mock = checking(true);
			const form = await framed(page, mock, 'allow-scripts allow-same-origin allow-forms');
			await expect(sentHeading(form)).toBeVisible();
			expect(new URL(mock.checks[0]).searchParams.get('origin')).toBe(PAGE_ORIGIN);
			expect(mock.sent[0].check_token).toBe(checkTokenOf(1));
		});

		test('with no origin of its own, a link that requires the check shows the message, the link and the address', async ({
			page
		}) => {
			const mock = checking(true);
			const form = await framed(page, mock, 'allow-scripts allow-forms');
			await expect(checkFrame(form)).toHaveCount(1);
			await expect.poll(() => mock.checks.length).toBe(1);
			expect(new URL(mock.checks[0]).searchParams.get('origin')).toBe('null');
			await page.clock.fastForward(10_100);
			await expect(form.getByRole('alert')).toHaveText(COULD_NOT);
			await expect(form.getByRole('link', { name: 'Open the booking page' })).toHaveAttribute(
				'href',
				PAGE_URL
			);
			await expect(form.getByText(PAGE_URL, { exact: true })).toBeVisible();
			expect(mock.sent).toEqual([]);
		});

		test('with no origin of its own, a link that only asks for the check takes the request without a token', async ({
			page
		}) => {
			const mock = checking(false);
			const form = await framed(page, mock, 'allow-scripts allow-forms');
			await expect.poll(() => mock.checks.length).toBe(1);
			await page.clock.fastForward(10_100);
			await expect(sentHeading(form)).toBeVisible();
			expect(mock.sent).toHaveLength(1);
			expect('check_token' in mock.sent[0]).toBe(false);
		});
	});
});

test.describe('level AA', () => {
	/** The contrast of two `rgb()` colours, from 1 to 21. */
	const contrast = (one: string, other: string) => {
		const light = (colour: string) => {
			const [r, g, b] = colour
				.match(/[\d.]+/g)!
				.slice(0, 3)
				.map((part) => {
					const value = Number(part) / 255;
					return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
				});
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		};
		const [high, low] = [light(one), light(other)].sort((a, b) => b - a);
		return (high + 0.05) / (low + 0.05);
	};
	const colourOf = (target: Locator, property = 'color') =>
		target.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

	for (const [name, viewport] of [
		['beside the link’s details', 1280],
		['over the times of a narrow form', 390]
	] as const) {
		test(`the time zone button ${name} is named by the words it shows`, async ({ page }) => {
			const form = await open(page, { viewport });
			if (viewport < 960) await dayButton(form).click();
			const button = form.getByRole('button', { name: 'Change time zone' }).last();
			await expect(button).toBeVisible();
			const words = button.locator('span').first();
			const shown = (await words.innerText()).replace(/\s+/g, ' ').trim();
			expect(shown).toContain('UK, Ireland Time');
			// The name begins with the words a visitor reads, then says what the button does.
			await expect(button).toHaveAccessibleName(`${shown} Change time zone`);
			// None of the words is cut: the name is drawn in full.
			expect(
				await words.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)
			).toBe(true);
			expect(await colourOf(words, 'text-overflow')).toBe('clip');
		});
	}

	test('the time zone chooser says how many zones a search finds, and that it finds none', async ({
		page
	}) => {
		const form = await open(page, { viewport: 1280 });
		await form.getByRole('button', { name: 'Change time zone' }).click();
		const chooser = form.getByRole('dialog');
		const search = chooser.getByRole('textbox', { name: 'Search time zones' });
		await expect(search).toBeFocused();
		const status = chooser.getByRole('status');
		await expect(status).toHaveCount(1);
		// Nothing is said for the whole list.
		await expect(status).toHaveText('');
		await search.fill('lon');
		const found = await chooser.locator('.tz-zone').count();
		expect(found).toBeGreaterThan(0);
		await expect(status).toHaveText(found === 1 ? '1 time zone' : `${found} time zones`);
		await search.fill('zzzzq');
		await expect(chooser.locator('.tz-zone')).toHaveCount(0);
		await expect(status).toHaveText('No timezones found for "zzzzq"');
		// Said once: the sentence is on the page one time, and it can be seen.
		await expect(chooser.getByText('No timezones found for "zzzzq"')).toHaveCount(1);
		await expect(chooser.getByText('No timezones found for "zzzzq"')).toBeVisible();
		await search.fill('');
		await expect(status).toHaveText('');
		await expectNoAxeViolations(page);
	});

	for (const [width, height] of [
		[640, 450],
		[320, 568]
	] as const) {
		test(`a focused time is never under the Confirm bar in a ${width} by ${height} window`, async ({
			page
		}) => {
			const form = await open(page, { viewport: width });
			await page.setViewportSize({ width, height });
			await dayButton(form).click();
			await slot(form, '9:00 AM').click();
			await expect(form.getByRole('button', { name: 'Confirm 9:00 AM' })).toBeVisible();
			await slot(form, '9:00 AM').focus();
			const hidden: string[] = [];
			for (let stop = 0; stop < 14; stop++) {
				const state = await form.evaluate((host) => {
					const root = host.shadowRoot!;
					const focused = root.activeElement as HTMLElement | null;
					if (!focused?.classList.contains('ts-slot')) return null;
					const box = focused.getBoundingClientRect();
					// The share of the button that is on top, at a grid of points.
					let seen = 0;
					let asked = 0;
					for (let x = 1; x <= 5; x++) {
						for (let y = 1; y <= 5; y++) {
							asked += 1;
							const top = root.elementFromPoint(
								box.left + (box.width * x) / 6,
								box.top + (box.height * y) / 6
							);
							if (top && focused.contains(top)) seen += 1;
						}
					}
					return { name: focused.textContent!.trim(), share: seen / asked };
				});
				if (!state) break;
				if (state.share < 1) hidden.push(`${state.name}: ${Math.round(state.share * 100)}%`);
				await page.keyboard.press('Tab');
			}
			expect(hidden).toEqual([]);
		});
	}

	// Tab from the head of the step meets times that are inside the window
	// and behind the bar, which stays at the window's foot. The browser
	// scrolls such a time clear by the time's scroll margin (Chromium from
	// 148, Firefox, WebKit; Chromium 143 scrolled for a focus only when the
	// control was outside the window).
	/** The focused control of the times step, and the share of it that is on top; null when the focus is elsewhere. */
	const focusedInStep = (form: Locator) =>
		form.evaluate((host) => {
			const root = host.shadowRoot!;
			const focused = root.activeElement as HTMLElement | null;
			if (!focused?.closest('.ts') || focused.closest('.ts-confirm')) return null;
			const box = focused.getBoundingClientRect();
			let seen = 0;
			let asked = 0;
			for (let x = 1; x <= 5; x++) {
				for (let y = 1; y <= 5; y++) {
					asked += 1;
					const top = root.elementFromPoint(
						box.left + (box.width * x) / 6,
						box.top + (box.height * y) / 6
					);
					if (top && (focused.contains(top) || top.contains(focused))) seen += 1;
				}
			}
			return {
				name: focused.textContent!.trim() || focused.getAttribute('value') || focused.localName,
				time: focused.classList.contains('ts-slot'),
				share: seen / asked,
				top: Math.round(box.top)
			};
		});
	/** A day with eight times. */
	const eightTimes = () => {
		const mock = bookingMock();
		mock.day = {
			status: 200,
			body: {
				data: {
					date: DAY,
					timezone: 'Europe/London',
					link_timezone: mock.data.link.timezone,
					slots: slotsFor(DAY).slice(0, 8)
				}
			}
		};
		return mock;
	};
	for (const [width, height] of [
		[640, 450],
		[320, 640]
	] as const) {
		for (const where of ['on a page', 'in a frame'] as const) {
			test(`Tab through a day’s eight times ${where}, ${width} by ${height}: each focused control of the step is clear of the bar`, async ({
				page
			}) => {
				const mock = eightTimes();
				let form: Locator;
				if (where === 'on a page') {
					form = await open(page, { mock, viewport: width });
					await page.setViewportSize({ width, height });
				} else {
					mocks.push(mock);
					await page.setViewportSize({ width: width + 80, height: height + 200 });
					await serveBooking(
						page,
						`<iframe src="/inner" title="Booking" width="${width}" height="${height}" frameborder="0"></iframe>`,
						mock,
						{ pages: { '/inner': bookingTag() } }
					);
					form = page.frameLocator('iframe').locator('showfm-booking');
				}
				// By the keyboard from the start: the day, then Tab by Tab.
				await dayButton(form).focus();
				await page.keyboard.press('Enter');
				await expect(slot(form, '9:00 AM')).toBeVisible();
				// From the top of the page, as a visitor who Tabs into the step.
				await form.evaluate((host) => {
					(host.shadowRoot!.activeElement as HTMLElement | null)?.blur();
					scrollTo(0, 0);
				});
				const times: string[] = [];
				const hidden: string[] = [];
				for (let press = 0; press < 20 && times.length < 8; press++) {
					await page.keyboard.press('Tab');
					const state = await focusedInStep(form);
					if (!state) continue;
					if (state.time) times.push(state.name);
					if (state.share < 1 || state.top < 0)
						hidden.push(`${state.name}: ${Math.round(state.share * 100)}% at ${state.top}`);
				}
				expect(times).toHaveLength(8);
				expect(hidden).toEqual([]);
				// The page above a frame is left where it is.
				if (where === 'in a frame') expect(await page.evaluate(() => scrollY)).toBe(0);
			});
		}
	}

	for (const [page_, background, text] of [
		['a white page', '#ffffff', '#1a1a1a'],
		['a WordPress theme’s page', '#fcfcfc', '#111111'],
		['a dark page', '#17151f', '#ecebf0']
	] as const) {
		for (const theme of ['light', 'dark'] as const) {
			for (const [show, accent] of [
				['show.fm’s purple', '#7E22CE'],
				['a show’s own terracotta', '#d37764']
			] as const) {
				test(`the link under a ${theme} form reads at 4.5 to 1 on ${page_}, for ${show}`, async ({
					page
				}) => {
					const mock = bookingMock();
					mock.data.show.accent_color = accent;
					const form = await open(page, {
						mock,
						attributes: `theme="${theme}"`,
						head: `<style>body{background:${background};color:${text}}</style>${LISTEN}`
					});
					const link = form.getByRole('link', { name: 'Open the booking page' });
					await expect(link).toBeVisible();
					// What is drawn behind the words: the first colour that is not clear,
					// from the link up through the form to the page.
					const behind = await link.evaluate((element) => {
						for (let at: Element | null = element; at;) {
							const colour = getComputedStyle(at).backgroundColor;
							if (!/rgba\(.*, 0\)|transparent/.test(colour)) return colour;
							at = at.parentElement ?? ((at.parentNode as ShadowRoot | null)?.host || null);
						}
						return 'rgb(255, 255, 255)';
					});
					expect(contrast(await colourOf(link), behind)).toBeGreaterThanOrEqual(4.5);
					// The ring of the keyboard is drawn on the same colour, not on the page's.
					await link.focus();
					expect(parseFloat(await colourOf(link, 'outline-offset'))).toBeLessThan(0);
					expect(contrast(await colourOf(link, 'outline-color'), behind)).toBeGreaterThanOrEqual(3);
					// The line is where it was: the patch adds no height.
					const line = await link.evaluate((element) => {
						const box = element.parentElement!.getBoundingClientRect();
						return Math.round(box.height * 10) / 10;
					});
					expect(line).toBeLessThan(22);
					// Still a link to the eye.
					expect(await colourOf(link, 'text-decoration-line')).toBe('underline');
				});
			}
		}
	}

	for (const [name, attributes, head] of [
		['a light form', 'theme="light"', ''],
		['a dark form', 'theme="dark"', '<style>body{background:#0e0d13;color:#ecebf0}</style>'],
		['a pale border hook', 'theme="light"', '<style>:root{--showfm-border:#f3f3f3}</style>'],
		[
			'a dark surface with a dark border hook',
			'theme="light"',
			'<style>body{background:#0b0b0c;color:#f2f2f2}:root{--showfm-surface:#111113;--showfm-border:#1c1c1f}</style>'
		]
	] as const) {
		test(`the edge of every field stands 3 to 1 on its form: ${name}`, async ({ page }) => {
			const form = await open(page, {
				mock: bookingMock({ data: SECTIONS() }),
				attributes,
				head: LISTEN + head
			});
			await toDetails(form);
			const edges = await form
				.locator('.fd-input')
				.evaluateAll((fields) =>
					fields.map((field) => [
						getComputedStyle(field).borderTopColor,
						getComputedStyle(field).backgroundColor
					])
				);
			expect(edges.length).toBeGreaterThan(5);
			for (const [edge, fill] of edges) {
				expect(contrast(edge, fill)).toBeGreaterThanOrEqual(3);
				// The least that does: the form keeps its light edges.
				expect(contrast(edge, fill)).toBeLessThan(3.2);
			}
			// The search field of the time zone chooser is a field too.
			await form.getByRole('button', { name: 'Go back' }).click();
			await form.getByRole('button', { name: 'Change time zone' }).last().click();
			const search = form.getByRole('textbox', { name: 'Search time zones' });
			expect(
				contrast(
					await colourOf(search, 'border-top-color'),
					await colourOf(search, 'background-color')
				)
			).toBeGreaterThanOrEqual(3);
			await expectNoAxeViolations(page);
		});
	}

	test.describe('a pressed button that goes hands its focus to a neighbour', () => {
		test('the month button at the end of the range, to the other month button', async ({
			page
		}) => {
			const until = '2027-01-31';
			const form = await open(page, {
				mock: bookingMock({
					data: linkData({
						max_advance_days: 60,
						bookable: { from: null, until, state: 'open', opening_month: null }
					}),
					dates: (year, month) => openDays(year, month).filter((day) => day <= until)
				})
			});
			const next = form.getByRole('button', { name: 'Next' });
			const previous = form.getByRole('button', { name: 'Previous' });
			await next.focus();
			for (let turns = 0; turns < 4 && (await next.isEnabled()); turns++) {
				await expect(next).toBeFocused();
				await page.keyboard.press('Enter');
			}
			await expect(next).toBeDisabled();
			await expect(previous).toBeFocused();
			// And back to the first month: Previous goes, Next takes the focus.
			for (let turns = 0; turns < 4 && (await previous.isEnabled()); turns++) {
				await page.keyboard.press('Enter');
			}
			await expect(previous).toBeDisabled();
			await expect(next).toBeFocused();
		});

		test('Retry availability, to the name of the month', async ({ page }) => {
			const mock = bookingMock({ month: 'drop' });
			const form = await open(page, { mock });
			const retry = form.getByRole('button', { name: 'Retry availability' });
			await retry.focus();
			mock.month = undefined;
			await page.keyboard.press('Enter');
			await expect(form.getByRole('heading', { name: 'December 2026' })).toBeFocused();
			await expect(form.getByText('Choose an available date.')).toBeVisible();
			await expect(retry).toHaveCount(0);
			// The keyboard goes on from there, into the form.
			await page.keyboard.press('Tab');
			await expect(form.getByRole('button', { name: 'Next' })).toBeFocused();
		});

		for (const viewport of [1280, 390]) {
			test(`Retry times, to the heading over the times, ${viewport}px`, async ({ page }) => {
				const mock = bookingMock({ day: 'drop' });
				const form = await open(page, { mock, viewport });
				await dayButton(form).click();
				const retry = form.getByRole('button', { name: 'Retry times' });
				await retry.focus();
				mock.day = undefined;
				await page.keyboard.press('Enter');
				await expect(form.locator('[data-focus="times"]').filter({ visible: true })).toBeFocused();
				await expect(slot(form, '9:00 AM')).toBeVisible();
				await expect(retry).toHaveCount(0);
			});
		}

		test('Remove link, to "Add another link"', async ({ page }) => {
			const form = await open(page, { mock: bookingMock({ data: SECTIONS() }) });
			await toDetails(form);
			const add = form.getByRole('button', { name: 'Add another link' });
			await add.click();
			const remove = form.getByRole('button', { name: 'Remove link 2' });
			await remove.focus();
			await page.keyboard.press('Enter');
			await expect(remove).toHaveCount(0);
			await expect(add).toBeFocused();
		});
	});

	test('each guest’s fields are in a group named for the guest', async ({ page }) => {
		const form = await open(page, { mock: bookingMock({ data: SECTIONS() }) });
		await toDetails(form);
		const add = form.getByRole('button', { name: 'Add another guest' });
		await add.click();
		await add.click();
		for (const guest of ['Guest 1', 'Guest 2']) {
			const group = form.getByRole('group', { name: guest, exact: true });
			await expect(group.getByRole('textbox', { name: 'Name' })).toHaveCount(1);
			await expect(group.getByRole('textbox', { name: 'Email' })).toHaveCount(1);
		}
		// Still a list of two.
		await expect(form.locator('.fd-guests > li')).toHaveCount(2);
		await expectNoAxeViolations(page);
	});

	test('forced colours: the chosen day is filled and the filled buttons keep an edge', async ({
		page,
		browserName
	}) => {
		test.skip(browserName === 'webkit', 'WebKit has no forced colours');
		await page.emulateMedia({ forcedColors: 'active' });
		const form = await open(page);
		const other = await colourOf(dayButton(form, '2026-12-28'), 'background-color');
		await dayButton(form).click();
		await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'true');
		const chosen = await colourOf(dayButton(form), 'background-color');
		expect(chosen).not.toBe(other);
		expect(contrast(chosen, await colourOf(dayButton(form), 'color'))).toBeGreaterThanOrEqual(4.5);
		await slot(form, '9:00 AM').click();
		const confirm = form.getByRole('button', { name: 'Confirm 9:00 AM' });
		expect(await colourOf(confirm, 'border-top-style')).toBe('solid');
		expect(parseFloat(await colourOf(confirm, 'border-top-width'))).toBeGreaterThanOrEqual(1);
		const height = (await confirm.boundingBox())!.height;
		await page.emulateMedia({ forcedColors: 'none' });
		// The edge takes no room: the button is the height it is without it.
		expect((await confirm.boundingBox())!.height).toBe(height);
		await page.emulateMedia({ forcedColors: 'active' });
		await confirm.click();
		const submit = form.getByRole('button', { name: 'Schedule Interview' });
		expect(await colourOf(submit, 'border-top-style')).toBe('solid');
	});

	test('the 12h and 24h switch shows the keyboard’s ring as the arrows move it', async ({
		page
	}) => {
		const form = await open(page);
		await dayButton(form).click();
		const twelve = form.getByRole('radio', { name: '12h' }).filter({ visible: true });
		const twentyFour = form.getByRole('radio', { name: '24h' }).filter({ visible: true });
		// Reached by Tab, as a visitor reaches it.
		await dayButton(form).focus();
		for (let presses = 0; presses < 12; presses++) {
			if (await twelve.evaluate((radio) => radio.matches(':focus'))) break;
			await page.keyboard.press('Tab');
		}
		await expect(twelve).toBeFocused();
		const ring = (radio: Locator) =>
			radio.evaluate((input) => {
				const style = getComputedStyle(input.closest('.tf-option')!);
				return `${style.outlineStyle} ${parseFloat(style.outlineWidth)}`;
			});
		expect(await ring(twelve)).toBe('solid 2');
		await page.keyboard.press('ArrowRight');
		await expect(twentyFour).toBeChecked();
		await expect(twentyFour).toBeFocused();
		expect(await ring(twentyFour)).toBe('solid 2');
		expect(await ring(twelve)).not.toBe('solid 2');
	});
});

test.describe('the chosen day, said to a screen reader', () => {
	const SAID = 'Selected date: Saturday, December 26, 2026';
	const said = (form: Scope) => form.getByRole('status').filter({ hasText: 'Selected date' });

	/** From here on, notes each change of a line the form speaks through, in the order the browser made them. */
	const listen = (form: Locator) =>
		form.evaluate((host) => {
			const root = host.shadowRoot!;
			const LINES = '[role="status"], [role="alert"]';
			const spoken: string[] = ((window as unknown as { spoken: string[] }).spoken = []);
			const last = new Map<Element, string>();
			const read = (line: Element) => {
				// A line that is not shown (the other layout's) is not spoken.
				if (!line.getClientRects().length) return;
				const text = line.textContent!.trim();
				if (text !== (last.get(line) ?? '')) spoken.push(text);
				last.set(line, text);
			};
			root.querySelectorAll(LINES).forEach(read);
			spoken.length = 0;
			new MutationObserver((records) => {
				for (const record of records) {
					for (const node of [record.target, ...record.addedNodes]) {
						const element = node instanceof Element ? node : node.parentElement;
						const own = element?.closest(LINES);
						if (own) read(own);
						if (node instanceof Element) node.querySelectorAll(LINES).forEach(read);
					}
				}
			}).observe(root, { childList: true, characterData: true, subtree: true });
		});
	const spoken = (page: Page) =>
		page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.filter(Boolean));

	for (const [name, viewport] of [
		['wide', 1280],
		['narrow', 390]
	] as const) {
		test(`on a ${name} form: the day at the press, then the count of its times, each once`, async ({
			page
		}) => {
			const form = await open(page, { viewport });
			await expect(dayButton(form)).toBeEnabled();
			await expect(said(form)).toHaveCount(0);
			await listen(form);
			await dayButton(form).click();
			await expect(slot(form, '9:00 AM')).toBeVisible();
			await expect(said(form)).toHaveCount(1);
			await expect(said(form)).toHaveText(SAID);
			// The day first; the count of its times after it, in the times' own line.
			const heard = await spoken(page);
			expect(heard.filter((text) => text.includes('Selected date'))).toEqual([SAID]);
			expect(heard.filter((text) => /times available/.test(text))).toEqual(['11 times available']);
			expect(heard.indexOf(SAID)).toBeLessThan(heard.indexOf('11 times available'));
			expect(heard[0]).toBe(SAID);
			// A polite line of the form's own, read whole, and not drawn.
			await expect(said(form)).not.toHaveAttribute('aria-live', 'assertive');
			const box = (await said(form).boundingBox())!;
			expect(box.width).toBeLessThanOrEqual(1);
			expect(box.height).toBeLessThanOrEqual(1);
			await expectNoAxeViolations(page);
		});
	}

	test('by the keyboard: the day is said, and the focus goes where it went before', async ({
		page
	}) => {
		const form = await open(page, { viewport: 1280 });
		await expect(dayButton(form)).toBeEnabled();
		await dayButton(form).focus();
		await listen(form);
		await page.keyboard.press('Enter');
		await expect(said(form)).toHaveText(SAID);
		await expect(dayButton(form)).toBeFocused();
		await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'true');
		await expect(slot(form, '9:00 AM')).toBeVisible();
		expect((await spoken(page)).filter((text) => text.includes('Selected date'))).toEqual([SAID]);
	});

	for (const key of ['the pointer', 'Enter', 'Space'] as const) {
		test(`the chosen day pressed a second time by ${key} keeps its times, and nothing is said again`, async ({
			page
		}) => {
			const mock = bookingMock();
			const form = await open(page, { viewport: 1280, mock });
			const dayReads = () => mock.requests.filter((request) => request.includes('/day?')).length;
			const press = async () => {
				if (key === 'the pointer') await dayButton(form).click();
				else {
					await dayButton(form).focus();
					await page.keyboard.press(key);
				}
			};
			await expect(dayButton(form)).toBeEnabled();
			await press();
			await expect(slot(form, '9:00 AM')).toBeVisible();
			await slot(form, '9:30 AM').click();
			await expect(slot(form, '9:30 AM')).toHaveAttribute('aria-pressed', 'true');
			expect(dayReads()).toBe(1);
			await listen(form);
			await press();
			// Nothing loads: the times, the count and the chosen time stay.
			await page.waitForTimeout(500);
			await expect(slot(form, '9:00 AM')).toBeVisible();
			await expect(
				form.getByRole('status').filter({ hasText: '11 times available' })
			).toBeVisible();
			await expect(form.getByText('Finding times…')).toHaveCount(0);
			await expect(slot(form, '9:30 AM')).toHaveAttribute('aria-pressed', 'true');
			await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'true');
			await expect(said(form)).toHaveText(SAID);
			expect(await spoken(page)).toEqual([]);
			expect(dayReads()).toBe(1);
		});
	}

	test('on a narrow form, the same day chosen again after the way back loads its times and is said once', async ({
		page
	}) => {
		const mock = bookingMock();
		const form = await open(page, { viewport: 390, mock });
		await dayButton(form).click();
		await expect(slot(form, '9:00 AM')).toBeVisible();
		// The calendar has given way to the times: the day cannot be pressed there.
		await expect(dayButton(form)).toBeHidden();
		await form.getByRole('button', { name: 'Go back' }).click();
		await expect(dayButton(form)).toBeVisible();
		await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'false');
		await listen(form);
		await dayButton(form).focus();
		await page.keyboard.press('Enter');
		await expect(slot(form, '9:00 AM')).toBeVisible();
		const heard = await spoken(page);
		expect(heard.filter((text) => text.includes('Selected date'))).toEqual([SAID]);
		expect(heard.filter((text) => /times available/.test(text))).toEqual(['11 times available']);
		expect(mock.requests.filter((request) => request.includes('/day?'))).toHaveLength(2);
	});

	test('another day is said once; a turn of the month says no day', async ({ page }) => {
		const form = await open(page, { viewport: 1280 });
		await dayButton(form).click();
		await expect(slot(form, '9:00 AM')).toBeVisible();
		await listen(form);
		await dayButton(form, '2026-12-28').click();
		await expect(said(form)).toHaveText('Selected date: Monday, December 28, 2026');
		await expect(slot(form, '9:00 AM')).toBeVisible();
		expect((await spoken(page)).filter((text) => text.includes('Selected date'))).toEqual([
			'Selected date: Monday, December 28, 2026'
		]);
		await listen(form);
		await form.getByRole('button', { name: 'Next' }).click();
		await expect(dayButton(form, '2027-01-04')).toBeEnabled();
		await expect(said(form)).toHaveCount(0);
		expect((await spoken(page)).filter((text) => text.includes('Selected date'))).toEqual([]);
	});

	test('in German', async ({ page }) => {
		const form = await open(page, { attributes: 'lang="de"' });
		await expect(dayButton(form)).toBeEnabled();
		await dayButton(form).click();
		await expect(form.getByRole('status').filter({ hasText: 'Ausgewähltes Datum' })).toHaveText(
			'Ausgewähltes Datum: Samstag, 26. Dezember 2026'
		);
	});

	test('a change of language empties the line: the sentence is not left in the old language, nor said in the new', async ({
		page
	}) => {
		const form = await open(page, { viewport: 1280 });
		await dayButton(form).click();
		await expect(slot(form, '9:00 AM')).toBeVisible();
		await expect(said(form)).toHaveText(SAID);
		await listen(form);
		await form.evaluate((host) => host.setAttribute('lang', 'de'));
		// The form is in German now, with the day and its times kept.
		await expect(slot(form, '9:00')).toBeVisible();
		await expect(dayButton(form)).toHaveAttribute('aria-pressed', 'true');
		await expect(said(form)).toHaveCount(0);
		await expect(form.getByRole('status').filter({ hasText: 'Ausgewähltes Datum' })).toHaveCount(0);
		expect(
			(await spoken(page)).filter((text) => /Selected date|Ausgewähltes Datum/.test(text))
		).toEqual([]);
		// The next choice is said in German, once.
		await dayButton(form, '2026-12-28').click();
		await expect(form.getByRole('status').filter({ hasText: 'Ausgewähltes Datum' })).toHaveText(
			'Ausgewähltes Datum: Montag, 28. Dezember 2026'
		);
	});
});

test.describe('a cover that does not load', () => {
	const COVER = 'https://media.example.test/cover.png';
	const image = (form: Scope) => form.locator('img.bk-cover');
	const initial = (form: Scope) => form.locator('.bk-initial');
	/** Notes what the page's policy refuses. */
	const REFUSALS = `<script>window.refused=[];document.addEventListener('securitypolicyviolation',(event)=>window.refused.push(event.effectiveDirective));</script>`;
	const missing = (asked: string[]) => (route: Route) => {
		asked.push(route.request().url());
		return route.fulfill({ status: 404, body: '' });
	};

	/** The initial stands where the cover would: the same box, the show's first letter, unnamed. */
	async function drawsTheInitial(form: Scope) {
		await expect(initial(form)).toBeVisible();
		await expect(initial(form)).toHaveText('T');
		await expect(initial(form)).toHaveAttribute('aria-hidden', 'true');
		await expect(image(form)).toHaveCount(0);
		const box = (await initial(form).boundingBox())!;
		expect(Math.round(box.width)).toBe(Math.round(box.height));
		expect(box.width).toBeGreaterThan(40);
	}

	test('one the page’s policy refuses gives way to the show’s initial, and is asked for once', async ({
		page
	}) => {
		const asked: string[] = [];
		const form = await open(page, {
			head: `<meta http-equiv="Content-Security-Policy" content="img-src 'self'">${REFUSALS}${LISTEN}`,
			cover: missing(asked)
		});
		await drawsTheInitial(form);
		// Refused by the policy: no request left the page, and nothing asked a second time.
		expect(asked).toEqual([]);
		await page.clock.runFor(1_000);
		expect(await page.evaluate(() => (window as unknown as { refused: string[] }).refused)).toEqual(
			['img-src']
		);
		await expectNoAxeViolations(page);
	});

	test('one that is not there (404) gives way to the show’s initial, and is asked for once', async ({
		page
	}) => {
		const asked: string[] = [];
		const form = await open(page, { cover: missing(asked) });
		await drawsTheInitial(form);
		await page.clock.runFor(1_000);
		expect(asked).toEqual([COVER]);
		// The form is otherwise as it was: a day can be chosen.
		await dayButton(form).click();
		await expect(slot(form, '9:00 AM')).toBeVisible();
		await drawsTheInitial(form);
	});

	test('a cover that loads is drawn, and the initial never is while it loads', async ({ page }) => {
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		const form = await open(page, {
			cover: async (route) => {
				await held;
				return route.fulfill({ body: PNG, contentType: 'image/png' });
			}
		});
		await expect(image(form)).toBeVisible();
		await expect(initial(form)).toHaveCount(0);
		// From here on, an initial drawn at any moment is seen.
		await form.evaluate((host) => {
			const seen = window as unknown as { initials: number };
			seen.initials = 0;
			new MutationObserver(() => {
				if (host.shadowRoot!.querySelector('.bk-initial')) seen.initials += 1;
			}).observe(host.shadowRoot!, { childList: true, subtree: true });
		});
		await page.clock.runFor(1_000);
		await expect(initial(form)).toHaveCount(0);
		release();
		await expect
			.poll(() => image(form).evaluate((element: HTMLImageElement) => element.naturalWidth))
			.toBeGreaterThan(0);
		await page.clock.runFor(1_000);
		await expect(image(form)).toBeVisible();
		expect(await page.evaluate(() => (window as unknown as { initials: number }).initials)).toBe(0);
	});

	test('the Svelte form: the initial for a cover that is not there, and the cover again at a new address', async ({
		page
	}) => {
		const asked: string[] = [];
		const data = linkData();
		const props = { link: 'test-signal/guest-interview', host: BOOKING_ORIGIN, initial: data };
		await open(page, {
			body: bookingFormPage(props),
			cover: (route) =>
				route.request().url() === COVER
					? missing(asked)(route)
					: route.fulfill({ body: PNG, contentType: 'image/png' })
		});
		const form = page.locator('#app');
		await drawsTheInitial(form);
		expect(asked).toEqual([COVER]);
		const other = 'https://media.example.test/other.png';
		await page.evaluate(
			(initial) =>
				(
					window as unknown as { showfmBookingSet: (next: { initial: unknown }) => void }
				).showfmBookingSet({ initial }),
			{ ...data, show: { ...data.show, cover_image_url: other } }
		);
		await expect(image(form)).toHaveAttribute('src', other);
		await expect
			.poll(() => image(form).evaluate((element: HTMLImageElement) => element.naturalWidth))
			.toBeGreaterThan(0);
		await expect(initial(form)).toHaveCount(0);
	});
});

test.describe('a cover in server HTML that the Svelte form takes over', () => {
	const COVER = 'https://media.example.test/cover.png';
	const props = { link: 'test-signal/guest-interview', host: BOOKING_ORIGIN, initial: linkData() };
	let html: string | undefined;
	/** The server's HTML for the form, drawn once for the tests of this group. */
	const serverHtml = () => (html ??= bookingFormServerHtml(props));
	const image = (page: Page) => page.locator('#app img.bk-cover');
	const takeOver = (page: Page) =>
		page.evaluate(() =>
			(window as unknown as { showfmBookingTakeOver: () => void }).showfmBookingTakeOver()
		);
	/** The server's image has failed: complete, with nothing to draw. */
	const hasFailed = (page: Page) =>
		expect
			.poll(() =>
				image(page).evaluate(
					(element: HTMLImageElement) => element.complete && !element.naturalWidth
				)
			)
			.toBe(true);

	test('one that had failed and answers at the second ask is drawn', async ({ page }) => {
		const asked: string[] = [];
		await open(page, {
			body: bookingFormServerPage(props, serverHtml()),
			// Not there at first; there from the second ask on.
			cover: (route) => {
				asked.push(route.request().url());
				return asked.length === 1
					? route.fulfill({ status: 404, body: '' })
					: route.fulfill({ body: PNG, contentType: 'image/png' });
			}
		});
		await expect(image(page)).toHaveAttribute('src', COVER);
		await hasFailed(page);
		expect(asked).toEqual([COVER]);
		await takeOver(page);
		// The form has taken the markup over: the calendar works.
		await expect(page.locator(`#app [data-day="${DAY}"]`)).toBeEnabled();
		await expect
			.poll(() => image(page).evaluate((element: HTMLImageElement) => element.naturalWidth))
			.toBeGreaterThan(0);
		await expect(page.locator('#app .bk-initial')).toHaveCount(0);
		await expect(image(page)).toHaveCount(1);
		await expect(image(page)).toHaveAttribute('alt', 'Test Signal');
		// Asked a second time off the page, then by the image itself (which a
		// browser may answer from what it has just loaded).
		expect(asked.length).toBeGreaterThanOrEqual(2);
		expect(asked.length).toBeLessThanOrEqual(3);
		expect(new Set(asked)).toEqual(new Set([COVER]));
	});

	test('one that had failed and fails again gives way to the initial', async ({ page }) => {
		const asked: string[] = [];
		await open(page, {
			body: bookingFormServerPage(props, serverHtml()),
			cover: (route) => {
				asked.push(route.request().url());
				return route.fulfill({ status: 404, body: '' });
			}
		});
		await hasFailed(page);
		await takeOver(page);
		await expect(page.locator('#app .bk-initial')).toHaveText('T');
		await expect(image(page)).toHaveCount(0);
		expect(asked).toEqual([COVER, COVER]);
	});
});

test.describe('sends no referrer', () => {
	// A page that asks for its whole address to be sent with every request.
	const WHOLE = '<meta name="referrer" content="unsafe-url">';

	test('the form: to the booking host on any request, and for the cover', async ({ page }) => {
		const cover = page.waitForRequest('https://media.example.test/**');
		const mock = bookingMock();
		const form = await open(page, { mock, head: WHOLE, path: '/guests/book?from=mail' });
		expect(await (await cover).headerValue('referer')).toBeNull();
		await expect(form.getByRole('img', { name: 'Test Signal' })).toHaveAttribute(
			'referrerpolicy',
			'no-referrer'
		);
		await toDetails(form);
		await fill(form);
		for (const link of await form.getByRole('link').all()) {
			await expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
		}
		await send(form);
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		expect(mock.requests.map((request) => request.split(' ')[0])).toEqual(
			expect.arrayContaining(['GET', 'POST'])
		);
		expect(mock.requests.length).toBeGreaterThanOrEqual(4);
		expect(mock.referrers).toEqual([]);
		for (const link of await form.getByRole('link').all()) {
			await expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
		}
	});

	test('a request made on a page of the booking host still names the page’s origin', async ({
		page
	}) => {
		const mock = bookingMock();
		const posted = page.waitForRequest((request) => request.method() === 'POST');
		const form = await open(page, {
			mock,
			head: WHOLE,
			body: `<showfm-booking link="test-signal/guest-interview" host="${PAGE_ORIGIN}"></showfm-booking>`
		});
		await toDetails(form);
		await fill(form);
		await send(form);
		const request = await posted;
		expect(request.url()).toBe(`${PAGE_ORIGIN}/api/embed/v1/requests`);
		expect(await request.headerValue('origin')).toBe(PAGE_ORIGIN);
		expect(await request.headerValue('referer')).toBeNull();
		await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
		expect(mock.referrers).toEqual([]);
	});

	test('the thank-you message: to the booking host', async ({ page }) => {
		const mock = bookingMock({ receipt: { status: 200, body: { data: RECEIPT } } });
		mocks.push(mock);
		await serveBooking(
			page,
			`<showfm-booking-receipt host="${BOOKING_ORIGIN}"><p>Thanks.</p></showfm-booking-receipt>`,
			mock,
			{ head: WHOLE, path: '/thanks?showfm_receipt=rcpt_abc' }
		);
		await expect(page.locator('showfm-booking-receipt').getByText('Thanks, Ada.')).toBeVisible();
		expect(mock.requests).toEqual(['GET /api/embed/v1/receipts/rcpt_abc?contract=1']);
		expect(mock.referrers).toEqual([]);
	});
});

test.describe('<showfm-booking-receipt>', () => {
	const tag = `<showfm-booking-receipt host="${BOOKING_ORIGIN}"><p>Thanks. Your request has been sent.</p></showfm-booking-receipt>`;

	for (const [look, { attributes, head }] of Object.entries(LOOKS)) {
		test(`thanks the guest by name, ${look}`, async ({ page, browserName }) => {
			test.skip(browserName !== 'chromium' && (look === 'cream' || look === 'night'));
			const mock = bookingMock({ receipt: { status: 200, body: { data: RECEIPT } } });
			mocks.push(mock);
			await page.setViewportSize({ width: 390, height: 700 });
			await serveBooking(
				page,
				tag.replace('<showfm-booking-receipt', `<showfm-booking-receipt ${attributes}`),
				mock,
				{
					head: LISTEN + head,
					path: '/thanks?utm=mail&showfm_receipt=rcpt_abc#top'
				}
			);
			const message = page.locator('showfm-booking-receipt');
			await expect(message.getByText('Thanks, Ada.')).toBeVisible();
			await expect(message.getByRole('status')).toContainText('Your request has been sent.');
			// The fallback text is the page's until the element draws.
			await expect(page.getByText('Thanks. Your request has been sent.')).toBeHidden();
			expect(page.url()).toBe(`${PAGE_ORIGIN}/thanks?utm=mail#top`);
			expect(mock.requests).toEqual(['GET /api/embed/v1/receipts/rcpt_abc?contract=1']);
			// Going back does not bring the reference back: it was replaced, not pushed.
			expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(2);
			await expectNoAxeViolations(page);
			await expectPalette(page);
			await expectNoSidewaysScroll(page);
		});
	}

	test('shows the general thank-you without a reference, and for one it cannot read', async ({
		page
	}) => {
		const mock = bookingMock();
		mocks.push(mock);
		await serveBooking(page, tag, mock, { head: LISTEN, path: '/thanks' });
		const message = page.locator('showfm-booking-receipt');
		await expect(message.getByRole('status')).toHaveText('Thanks. Your request has been sent.');
		expect(mock.requests).toEqual([]);
		expect(await page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([
			{
				name: 'showfm:booking-receipt',
				detail: { state: 'generic' },
				target: 'showfm-booking-receipt'
			}
		]);
		await expectNoAxeViolations(page);

		await page.goto(`${PAGE_ORIGIN}/thanks?showfm_receipt=rcpt_old`);
		await expect(message.getByRole('status')).toHaveText('Thanks. Your request has been sent.');
		expect(page.url()).toBe(`${PAGE_ORIGIN}/thanks`);
		expect(mock.requests).toEqual(['GET /api/embed/v1/receipts/rcpt_old?contract=1']);
	});
});

// ── The page around it ────────────────────────────────────────────────
test('the page’s styles do not reach in, and a page with no booking element loads none of its code', async ({
	page
}) => {
	const loaded: string[] = [];
	page.on('request', (request) => loaded.push(new URL(request.url()).pathname));
	const mock = bookingMock();
	mocks.push(mock);
	await serveBooking(page, '<p>No booking here.</p>', mock);
	await page.waitForLoadState('networkidle');
	expect(loaded.filter((path) => path.includes('booking'))).toEqual([]);
	expect(mock.requests).toEqual([]);

	const form = await open(page, {
		head: `${LISTEN}<style>*{color:red !important;letter-spacing:3px}button{display:none !important}h2,h3{font-size:90px}</style>`
	});
	await expect(form.getByText('Choose an available date.')).toBeVisible();
	await expect(dayButton(form)).toBeVisible();
	expect(
		await form.getByRole('heading', { name: 'Guest interview' }).evaluate((heading) => {
			const style = getComputedStyle(heading);
			return [style.color === 'rgb(255, 0, 0)', parseFloat(style.fontSize) > 40];
		})
	).toEqual([false, false]);
	// The fallback link inside the element is hidden once the form draws.
	await expect(page.getByRole('link', { name: 'Book a time' })).toHaveCount(0);
});

test('shows its fallback link until the form draws, and when the script never loads', async ({
	page
}) => {
	const mock = bookingMock();
	mocks.push(mock);
	const body = `<showfm-booking link="test-signal/guest-interview" host="${BOOKING_ORIGIN}"><a href="${PAGE_URL}">Book a time</a></showfm-booking>`;
	await page.route(`${PAGE_ORIGIN}/player/v1.js`, (route) => route.abort());
	await serveBooking(page, body, mock);
	await page.unroute(`${PAGE_ORIGIN}/player/v1.js`);
	// serveBooking's own route answers v1.js; without it the fallback is all there is.
	await page.route(`${PAGE_ORIGIN}/player/v1.js`, (route) => route.abort());
	await page.reload();
	await expect(page.getByRole('link', { name: 'Book a time' })).toBeVisible();
	await page.unroute(`${PAGE_ORIGIN}/player/v1.js`);
	await page.reload();
	await expect(page.locator('showfm-booking').getByText('Choose an available date.')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Book a time' })).toBeHidden();
});

// ── Load on click ─────────────────────────────────────────────────────
for (const [loader, script] of Object.entries(CLICK_LOADERS)) {
	test.describe(`load="click" with ${loader}`, () => {
		const FORM = `<showfm-booking link="test-signal/guest-interview" host="${BOOKING_ORIGIN}" load="click"><a href="${PAGE_URL}">Book a time</a></showfm-booking>`;
		const THANKS = `<showfm-booking-receipt host="${BOOKING_ORIGIN}" load="click"><p>Thanks. Your request has been sent.</p></showfm-booking-receipt>`;
		const API_ORIGIN = 'https://api.example.test';
		const PLAYER = `<showfm-player episode="11111111-2222-4333-8444-555555555555" api="${API_ORIGIN}" load="click" style="display:block;min-height:291px"><a href="https://show.fm/test-signal/e/episode-one">Episode One</a></showfm-player>`;
		const LINK_READS = [
			'GET /api/embed/v1/links/test-signal/guest-interview?contract=1',
			'GET /api/embed/v1/links/test-signal/guest-interview/availability/month?year=2026&month=12&timezone=Europe%2FLondon&contract=1'
		];
		const load = (page: Page) =>
			page.evaluate(() => (window as unknown as { showfm: { load: () => void } }).showfm.load());

		/** The files asked of the page's own `/player/`, in order. Start it before the page opens. */
		function playerFiles(page: Page): string[] {
			const files: string[] = [];
			page.on('request', (request) => {
				const url = new URL(request.url());
				if (url.origin === PAGE_ORIGIN && url.pathname.startsWith('/player/'))
					files.push(url.pathname.slice('/player/'.length).replace(/-[\w-]{8}\.js$/, '-*.js'));
			});
			return files;
		}

		/** Holds v1.js back until the returned function is called. */
		async function holdV1(page: Page): Promise<() => void> {
			let release = () => {};
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(`${PAGE_ORIGIN}/player/v1.js`, async (route) => {
				await held;
				await route.fallback();
			});
			return release;
		}

		test('a form alone shows its fallback and asks for nothing until showfm.load(), which loads it once', async ({
			page
		}) => {
			const mock = bookingMock();
			mocks.push(mock);
			const files = playerFiles(page);
			await serveBooking(page, FORM, mock, { head: LISTEN, script });
			const form = page.locator('showfm-booking').first();
			const fallback = page.getByRole('link', { name: 'Book a time' });
			await page.waitForLoadState('networkidle');
			await expect(fallback).toBeVisible();
			// No facade, no code, and nothing asked of the booking host or its check.
			await expect(page.locator('[data-showfm-facade], [data-showfm-facade-ui]')).toHaveCount(0);
			expect(await form.evaluate((element) => element.shadowRoot === null)).toBe(true);
			expect(files).toEqual([]);
			expect(mock.requests).toEqual([]);
			expect(mock.checks).toEqual([]);

			// Twice before v1.js has arrived: one v1.js, and the fallback stays for now.
			const release = await holdV1(page);
			await load(page);
			await load(page);
			await expect.poll(() => files).toEqual(['v1.js']);
			await expect(fallback).toBeVisible();
			expect(mock.requests).toEqual([]);
			release();
			await expect(form.getByText('Choose an available date.')).toBeVisible();
			await expect(fallback).toBeHidden();
			await page.waitForLoadState('networkidle');
			expect(files).toEqual(['v1.js', 'chunks/booking-*.js']);
			expect(mock.requests).toEqual(LINK_READS);

			// Again, now that v1.js is here: nothing more is loaded or asked.
			await load(page);
			await page.waitForLoadState('networkidle');
			await expect(form.getByText('Choose an available date.')).toBeVisible();
			expect(
				await form.evaluate((element) => element.shadowRoot!.querySelectorAll('.bk').length)
			).toBe(1);
			expect(files).toEqual(['v1.js', 'chunks/booking-*.js']);
			expect(mock.requests).toEqual(LINK_READS);

			// One added afterwards waits for the next showfm.load().
			await page.evaluate((markup) => document.body.insertAdjacentHTML('beforeend', markup), FORM);
			const late = page.locator('showfm-booking').nth(1);
			await page.waitForLoadState('networkidle');
			await expect(late.getByRole('link', { name: 'Book a time' })).toBeVisible();
			expect(mock.requests).toEqual(LINK_READS);
			await load(page);
			await expect(late.getByText('Choose an available date.')).toBeVisible();
			await page.waitForLoadState('networkidle');
			expect(files).toEqual(['v1.js', 'chunks/booking-*.js']);
			expect(mock.requests).toEqual([...LINK_READS, ...LINK_READS]);
			expect(mock.checks).toEqual([]);
		});

		test('a thank-you message alone leaves the address alone until showfm.load(), then reads it once', async ({
			page
		}) => {
			const mock = bookingMock({ receipt: { status: 200, body: { data: RECEIPT } } });
			mocks.push(mock);
			const files = playerFiles(page);
			const path = '/thanks?utm=mail&showfm_receipt=rcpt_abc#top';
			await serveBooking(page, THANKS, mock, { head: LISTEN, path, script });
			const message = page.locator('showfm-booking-receipt');
			await page.waitForLoadState('networkidle');
			await expect(page.getByText('Thanks. Your request has been sent.')).toBeVisible();
			expect(page.url()).toBe(`${PAGE_ORIGIN}${path}`);
			expect(files).toEqual([]);
			expect(mock.requests).toEqual([]);
			expect(await page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual(
				[]
			);

			await load(page);
			await expect(message.getByText('Thanks, Ada.')).toBeVisible();
			await expect(page.getByText('Thanks. Your request has been sent.')).toBeHidden();
			expect(page.url()).toBe(`${PAGE_ORIGIN}/thanks?utm=mail#top`);

			await load(page);
			await page.waitForLoadState('networkidle');
			await expect(message.getByText('Thanks, Ada.')).toBeVisible();
			expect(files).toEqual(['v1.js', 'chunks/booking-*.js']);
			expect(mock.requests).toEqual(['GET /api/embed/v1/receipts/rcpt_abc?contract=1']);
			expect(await page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([
				{
					name: 'showfm:booking-receipt',
					detail: { state: 'shown' },
					target: 'showfm-booking-receipt'
				}
			]);
		});

		test('with a player on the page, one showfm.load() loads the player, the form and the message', async ({
			page
		}) => {
			const mock = bookingMock();
			mocks.push(mock);
			const files = playerFiles(page);
			const episodes: string[] = [];
			await serveBooking(page, PLAYER + FORM + THANKS, mock, { head: LISTEN, script });
			await page.route(`${API_ORIGIN}/**`, (route) => {
				episodes.push(new URL(route.request().url()).pathname);
				return route.fulfill({
					contentType: 'application/json',
					headers: { 'access-control-allow-origin': '*' },
					body: JSON.stringify({ data: episodePayload() })
				});
			});
			// The cover and the audio are the player's own; this file's rules for
			// the booking host's requests do not cover them.
			await page.route('https://media.example.test/**', (route) => route.fulfill({ status: 204 }));
			const player = page.locator('showfm-player');
			const form = page.locator('showfm-booking');
			const message = page.locator('showfm-booking-receipt');
			await page.waitForLoadState('networkidle');
			// The player has its facade; the booking elements have none.
			await expect(player.getByRole('button', { name: 'Play podcast episode' })).toBeVisible();
			await expect(page.locator('[data-showfm-facade]')).toHaveCount(1);
			await expect(page.getByRole('link', { name: 'Book a time' })).toBeVisible();
			await expect(page.getByText('Thanks. Your request has been sent.')).toBeVisible();
			expect(files).toEqual([]);
			expect(episodes).toEqual([]);
			expect(mock.requests).toEqual([]);

			await load(page);
			await expect(form.getByText('Choose an available date.')).toBeVisible();
			await expect(message.getByRole('status')).toHaveText('Thanks. Your request has been sent.');
			await expect(player.locator('[part="play"]')).toHaveAccessibleName('Play');
			await expect(page.locator('[data-showfm-facade-ui]')).toHaveCount(0);
			await page.waitForLoadState('networkidle');
			expect(files.filter((file) => file === 'v1.js')).toEqual(['v1.js']);
			expect(files.filter((file) => file.startsWith('chunks/booking-'))).toHaveLength(1);
			expect(episodes).toHaveLength(1);
			expect(mock.requests).toEqual(LINK_READS);
		});

		test('with v1.js on the page already, showfm.load() loads the form and adds no second copy', async ({
			page
		}) => {
			const mock = bookingMock();
			mocks.push(mock);
			const files = playerFiles(page);
			await serveBooking(page, FORM, mock, {
				head: LISTEN,
				script: `<script src="${PAGE_ORIGIN}/player/v1.js"></script>${script}`
			});
			const form = page.locator('showfm-booking');
			await page.waitForLoadState('networkidle');
			await expect(page.getByRole('link', { name: 'Book a time' })).toBeVisible();
			expect(files).toEqual(['v1.js']);
			expect(mock.requests).toEqual([]);

			await load(page);
			await load(page);
			await expect(form.getByText('Choose an available date.')).toBeVisible();
			await page.waitForLoadState('networkidle');
			expect(files).toEqual(['v1.js', 'chunks/booking-*.js']);
			expect(mock.requests).toEqual(LINK_READS);
		});
	});
}

// ── A page's Content Security Policy on styles (policy.ts) ────────────
/** The page's options for a visit served as `served` says. */
const servedAs = (served: Served) => ({
	csp: served.csp,
	script: `<script src="${PAGE_ORIGIN}/player/v1.js"${nonceAttribute(served)}></script>`
});

underPolicies('the booking form at its calendar', async (page, served) => {
	const form = await open(page, servedAs(served));
	await expect(dayButton(form)).toBeVisible();
});

underPolicies(
	'the booking form with a time chosen and the time zone chooser open',
	async (page, served) => {
		const form = await open(page, servedAs(served));
		await dayButton(form).click();
		await slot(form, '9:00 AM').click();
		await form.getByRole('button', { name: 'Change time zone' }).click();
		await expect(form.getByRole('dialog', { name: 'Choose your time zone' })).toBeVisible();
	}
);

underPolicies('the narrow booking form at its times', async (page, served) => {
	const form = await open(page, { viewport: 390, ...servedAs(served) });
	await dayButton(form).click();
	await expect(slot(form, '9:00 AM')).toBeVisible();
});

underPolicies('the booking form at its details', async (page, served) => {
	const form = await open(page, servedAs(served));
	await toDetails(form);
});

underPolicies('the booking form after a request', async (page, served) => {
	const form = await open(page, servedAs(served));
	await toDetails(form);
	await fill(form);
	await send(form);
	await expect(form.getByRole('heading', { name: 'Booking Request Sent!' })).toBeVisible();
});

underPolicies('the thank-you message', async (page, served) => {
	const mock = bookingMock({ receipt: { status: 200, body: { data: RECEIPT } } });
	mocks.push(mock);
	await page.setViewportSize({ width: 390, height: 700 });
	await serveBooking(
		page,
		`<showfm-booking-receipt host="${BOOKING_ORIGIN}"><p>Thanks. Your request has been sent.</p></showfm-booking-receipt>`,
		mock,
		{ head: LISTEN, path: '/thanks?showfm_receipt=rcpt_abc', ...servedAs(served) }
	);
	await expect(page.locator('showfm-booking-receipt').getByText('Thanks, Ada.')).toBeVisible();
});
