/**
 * WCAG 2.2 level AA for the players, the list, the play button, the
 * transcript, the mini-player and the click-to-load facade, in Chromium,
 * Firefox and WebKit against the built files. (The booking form's own are in
 * booking.spec.ts, which runs in the three engines too.)
 *
 * Each test holds one thing a visitor must be able to see, reach or hear:
 * what is in a narrow window stays inside its card, a focused control is
 * never under something else, a message that appears is said, the focus
 * never falls to the page, and what marks a control stands 3 to 1 against
 * what is around it.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readPng } from './png';
import { renderEpisodeHTML, renderTranscriptHTML } from '../../src/lib/fallback';
import { sampleEpisodes } from '../fixtures/episodes';
import { TRANSCRIPT_EPISODE_ID, conversationVtt } from '../fixtures/transcript';
import { expectNoAxeViolations } from './axe';
import { API_ORIGIN, CLICK_LOADER, PAGE_ORIGIN, serveList } from './episodes-harness';
import { serveTranscript, transcriptReady } from './transcript-harness';
import { VIDEO_FIXTURE } from './video-fixture';

const EPISODE = sampleEpisodes()[0];
const PODCAST = '99999999-8888-4777-8666-555555555555';

const player = (attributes = '', inner = '') =>
	`<showfm-player episode="${EPISODE.id}" api="${API_ORIGIN}" ${attributes}>${inner}</showfm-player>`;
const list = (attributes = '') =>
	`<showfm-episodes podcast="${PODCAST}" count="3" api="${API_ORIGIN}" ${attributes}></showfm-episodes>`;
const play = (attributes = '') =>
	`<showfm-play episode="${EPISODE.id}" api="${API_ORIGIN}" ${attributes}></showfm-play>`;
const transcript = (attributes = '', inner = '') =>
	`<showfm-transcript episode="${TRANSCRIPT_EPISODE_ID}" api="${API_ORIGIN}" ${attributes}>${inner}</showfm-transcript>`;
const LOADER = `<script data-src="${PAGE_ORIGIN}/player/v1.js">${CLICK_LOADER}</script>`;

/** From now on the audio is one every engine plays (the playback spec's own). */
const playableAudio = (page: Page) =>
	page.route(/^https:\/\/(m\.cdn\.media|media\.example\.test)\/.*\.mp3/, (route) =>
		route.fulfill({
			contentType: 'audio/mpeg',
			headers: { 'access-control-allow-origin': '*', 'accept-ranges': 'none' },
			body: readFileSync(resolve(VIDEO_FIXTURE, 'audio.mp3'))
		})
	);

/** The contrast of two `rgb()` colours, from 1 to 21. */
function contrast(one: string, other: string) {
	const light = (colour: string) => {
		const [r, g, b] = colour
			.match(/[\d.]+/g)!
			.slice(0, 3)
			.map((part) => {
				const value = Number(part) / 255;
				return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
			});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const [high, low] = [light(one), light(other)].sort((a, b) => b - a);
	return (high + 0.05) / (low + 0.05);
}

/** The share of `target` that is on top of everything else, at a grid of points. */
const shareOnTop = (target: Locator) =>
	target.evaluate((element) => {
		const box = element.getBoundingClientRect();
		const topAt = (x: number, y: number) => {
			let top: Element | null = document.elementFromPoint(x, y);
			// Into the shadow trees, down to what is really drawn there.
			for (;;) {
				const inner: Element | null = top?.shadowRoot?.elementFromPoint(x, y) ?? null;
				if (!inner || inner === top) break;
				top = inner;
			}
			return top;
		};
		let seen = 0;
		let asked = 0;
		for (let x = 1; x <= 5; x++) {
			for (let y = 1; y <= 5; y++) {
				asked += 1;
				const top = topAt(box.left + (box.width * x) / 6, box.top + (box.height * y) / 6);
				if (top && (element === top || element.contains(top))) seen += 1;
			}
		}
		return seen / asked;
	});

/** What the page has said: each status line's words, in the order they changed. */
async function listen(page: Page) {
	await page.evaluate(() => {
		const said: string[] = ((window as unknown as { said: string[] }).said = []);
		const watch = (root: Document | ShadowRoot) => {
			new MutationObserver((records) => {
				for (const record of records) {
					for (const node of record.addedNodes) {
						if (node instanceof Element) {
							if (node.shadowRoot) watch(node.shadowRoot);
							for (const inner of node.querySelectorAll('*')) {
								if (inner.shadowRoot) watch(inner.shadowRoot);
							}
						}
					}
					const at = record.target instanceof Element ? record.target : record.target.parentElement;
					const line = at?.closest('[role="status"], [role="alert"], [aria-live]');
					const words = line?.textContent?.trim();
					if (words && said[said.length - 1] !== words) said.push(words);
				}
			}).observe(root, { subtree: true, childList: true, characterData: true });
			for (const element of root.querySelectorAll('*')) {
				if (element.shadowRoot) watch(element.shadowRoot);
			}
		};
		watch(document);
	});
	return () => page.evaluate(() => (window as unknown as { said: string[] }).said);
}

/** The element that holds the keyboard, through the shadow trees: its tag, class and name. */
const focused = (page: Page) =>
	page.evaluate(() => {
		let at: Element | null = document.activeElement;
		while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
		if (!at || at === document.body) return 'the page';
		return (
			at.getAttribute('aria-label') ||
			at.textContent?.trim().replace(/\s+/g, ' ').slice(0, 60) ||
			at.localName
		);
	});

// ── The transcript ────────────────────────────────────────────────────
test('the transcript’s search field keeps its room in a 320 window when a search has matches', async ({
	page
}) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await serveTranscript(page, transcript(), { width: 288 });
	await transcriptReady(page);
	const host = page.locator('showfm-transcript');
	const field = host.getByRole('searchbox', { name: 'Search transcript' });
	await field.fill('ovens');
	await expect(host.getByRole('button', { name: 'Next match' })).toBeVisible();
	await expect(host.getByText(/^1 of \d+$/)).toBeVisible();
	const room = await field.evaluate((input: HTMLInputElement) => ({
		shown: input.clientWidth,
		needed: input.scrollWidth
	}));
	// The typed word is seen whole, with room to edit it.
	expect(room.needed).toBeLessThanOrEqual(room.shown);
	expect(room.shown).toBeGreaterThanOrEqual(100);
	// The count and the three buttons are still inside the card.
	const card = (await host.boundingBox())!;
	for (const name of ['Previous match', 'Next match', 'Clear search']) {
		const box = (await host.getByRole('button', { name }).boundingBox())!;
		expect(box.x).toBeGreaterThanOrEqual(card.x);
		expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
		expect(box.width).toBeGreaterThanOrEqual(24);
		expect(box.height).toBeGreaterThanOrEqual(24);
	}
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= document.documentElement.clientWidth
		)
	).toBe(true);
	await expectNoAxeViolations(page);
});

// ── The player in a narrow window ─────────────────────────────────────
for (const size of ['standard', 'compact'] as const) {
	test(`every control of the ${size} player is inside its card in a 320 window`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await serveList(page, player(`size="${size}"`), {}, { width: 288 });
		const host = page.locator('showfm-player');
		await expect(host.getByRole('button', { name: 'Mute' })).toBeVisible();
		const out = await host.evaluate((element) => {
			const card = element.shadowRoot!.querySelector('[part="container"]')!.getBoundingClientRect();
			const found: string[] = [];
			for (const control of element.shadowRoot!.querySelectorAll<HTMLElement>(
				'button, a, input, summary'
			)) {
				const box = control.getBoundingClientRect();
				if (!box.width) continue;
				if (box.left < card.left - 0.5 || box.right > card.right + 0.5) {
					found.push(
						`${control.getAttribute('aria-label') ?? control.textContent?.trim()}: ${Math.round(box.left)} to ${Math.round(box.right)}, card ${Math.round(card.left)} to ${Math.round(card.right)}`
					);
				}
			}
			return found;
		});
		expect(out).toEqual([]);
		// Each one can be pressed: none is under another.
		for (const name of ['Back 15 seconds', 'Play', 'Forward 30 seconds', 'Mute']) {
			expect(await shareOnTop(host.getByRole('button', { name, exact: true }))).toBe(1);
		}
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= document.documentElement.clientWidth
			)
		).toBe(true);
		await expectNoAxeViolations(page);
	});
}

test('the standard player keeps Mute inside its card in a 320 window at every speed', async ({
	page
}) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await serveList(page, player('size="standard"'), {}, { width: 288 });
	const host = page.locator('showfm-player');
	const speed = host.getByRole('button', { name: /^Playback speed/ });
	const card = (await host.locator('[part="container"]').boundingBox())!;
	const seen: string[] = [];
	// Every speed in turn, round to the first: a wider number widens its button.
	do {
		seen.push((await speed.textContent())!.trim());
		const mute = (await host.getByRole('button', { name: 'Mute' }).boundingBox())!;
		expect(mute.x + mute.width, seen.at(-1)).toBeLessThanOrEqual(card.x + card.width + 0.5);
		await speed.click();
	} while ((await speed.textContent())!.trim() !== seen[0]);
	expect(seen).toContain('1.25×');
	expect(await noSidewaysScroll(page)).toBe(true);
});

test('the standard player with a Transcript button keeps its whole row inside its card in a 320 window at every speed', async ({
	page
}) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await serveTranscript(
		page,
		`<showfm-player episode="${TRANSCRIPT_EPISODE_ID}" api="${API_ORIGIN}" transcript="on"></showfm-player>`,
		{ width: 288 }
	);
	const host = page.locator('showfm-player');
	await expect(host.getByRole('button', { name: 'Transcript' })).toBeVisible();
	const speed = host.getByRole('button', { name: /^Playback speed/ });
	const seen: string[] = [];
	do {
		seen.push((await speed.textContent())!.trim());
		// Where the row's controls are, against the row's own room in the card.
		const row = await host.evaluate((element) => {
			const row = element.shadowRoot!.querySelector('[part="controls"]')!;
			const controls = [...row.querySelectorAll('button')].map((button) =>
				button.getBoundingClientRect()
			);
			return {
				controls: controls.length,
				narrowest: Math.min(...controls.map((box) => box.width)),
				right: Math.max(...controls.map((box) => box.right)),
				room: row.getBoundingClientRect().right
			};
		});
		// Back, Play, Forward, Transcript, the speed and Mute.
		expect(row.controls, seen.at(-1)).toBe(6);
		expect(row.right, seen.at(-1)).toBeLessThanOrEqual(row.room + 0.5);
		expect(row.narrowest, seen.at(-1)).toBeGreaterThanOrEqual(24);
		for (const name of ['Forward 30 seconds', 'Transcript', 'Mute']) {
			expect(await shareOnTop(host.getByRole('button', { name, exact: true }))).toBe(1);
		}
		await speed.click();
	} while ((await speed.textContent())!.trim() !== seen[0]);
	expect(seen).toContain('1.25×');
	expect(await noSidewaysScroll(page)).toBe(true);
});

// ── The player that could not load, with the page's own link ──────────
/**
 * How the sentence of a player that could not load is set: how wide its
 * words are on one line in the font the page draws with, how tall a line
 * is, and how many lines it takes.
 */
const sentence = (message: Locator) =>
	message.evaluate((element) => {
		const style = getComputedStyle(element);
		const pen = document.createElement('canvas').getContext('2d')!;
		pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		const line = parseFloat(style.lineHeight);
		return {
			wide: pen.measureText(element.textContent!.trim()).width,
			line,
			lines: Math.round(element.getBoundingClientRect().height / line)
		};
	});
/**
 * The compact card that could not load, 288 pixels wide, has 258 for its
 * sentence. In a font as narrow as Noto Sans (the sans-serif of the machine
 * this suite is written on) the sentence takes one line, and the card is no
 * taller than the 101 pixels a page keeps for a compact player. In a wider
 * font, such as DejaVu Sans (the sans-serif of GitHub's runners), it takes
 * a second line and the card is taller by that line: no height holds the
 * sentence in every font, and the text is not made smaller for it.
 */
const COMPACT_ROOM = 258;
const COMPACT_HEIGHT = 101;

for (const size of ['standard', 'compact'] as const) {
	test(`the ${size} player that could not load: its link and its credit are 24 pixels tall`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 700 });
		const link = `<a href="${EPISODE.links.listen}">Listen on show.fm</a>`;
		await serveList(page, player(`size="${size}"`, link), { status: 'fail' }, { width: 288 });
		const host = page.locator('showfm-player');
		await expect(host.getByText('This episode can’t be played right now.')).toBeVisible();
		const boxes = [
			(await page.getByRole('link', { name: 'Listen on show.fm' }).boundingBox())!,
			(await host.getByRole('link', { name: /Powered by/ }).boundingBox())!
		];
		// (Firefox gives a box of 24 as 23.999996 in some fonts.)
		for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(24 - 0.01);
		// One under the other, not over it.
		expect(boxes[1].y).toBeGreaterThanOrEqual(boxes[0].y + boxes[0].height - 0.5);
		// The card is no taller than the height a page keeps for it, and by
		// the sentence's second line where the font needs one.
		const card = (await host.boundingBox())!;
		const { line, lines } = await sentence(
			host.getByText('This episode can’t be played right now.')
		);
		expect(card.height).toBeLessThanOrEqual(
			size === 'compact' ? COMPACT_HEIGHT + (lines - 1) * line : 291
		);
		expect(await noSidewaysScroll(page)).toBe(true);
		await expectNoAxeViolations(page);
	});
}

for (const size of ['standard', 'compact'] as const) {
	test(`the credit of a ${size} player that could not load keeps the space before "show.fm"`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 700 });
		const link = `<a href="${EPISODE.links.listen}">Listen on show.fm</a>`;
		await serveList(page, player(`size="${size}"`, link), { status: 'fail' }, { width: 288 });
		const credit = page.locator('showfm-player').getByRole('link', { name: /Powered by/ });
		await expect(credit).toBeVisible();
		// From the last letter of "Powered by" to the first of "show.fm".
		const gap = await credit.evaluate((link) => {
			const words = document.createRange();
			const text = link.firstChild as Text;
			words.setStart(text, 0);
			words.setEnd(text, text.data.trimEnd().length);
			return (
				link.querySelector('b')!.getBoundingClientRect().left - words.getBoundingClientRect().right
			);
		});
		// A space of 11 pixel type: about 3 pixels in every font the suite runs.
		expect(gap).toBeGreaterThanOrEqual(2);
		expect(gap).toBeLessThanOrEqual(5);
		expect((await credit.boundingBox())!.height).toBeGreaterThanOrEqual(24 - 0.01);
	});
}

/**
 * Whether all of an element's words are shown: nothing is cut at its edge.
 * (A pixel is allowed: a browser rounds a line 20.8 pixels tall both ways.)
 */
const uncut = (target: Locator) =>
	target.evaluate(
		(element) =>
			element.scrollWidth <= element.clientWidth + 1 &&
			element.scrollHeight <= element.clientHeight + 1
	);
const noSidewaysScroll = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const size of ['standard', 'compact'] as const) {
	test(`the ${size} player that could not load shows its whole sentence in a 320 window, with wider text spacing too`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 700 });
		const link = `<a href="${EPISODE.links.listen}">Listen on show.fm</a>`;
		await serveList(page, player(`size="${size}"`, link), { status: 'fail' }, { width: 288 });
		const host = page.locator('showfm-player');
		const message = host.getByText('This episode can’t be played right now.');
		await expect(message).toBeVisible();
		expect(await uncut(message)).toBe(true);
		// The card keeps the height a page keeps for it: the standard one has
		// room for the second line; the compact one shows the sentence on one
		// line in a font in which it fits there, and is taller by a second
		// line in a wider font.
		const { wide, line, lines } = await sentence(message);
		if (size === 'compact' && wide <= COMPACT_ROOM) expect(lines).toBe(1);
		expect(lines).toBeLessThanOrEqual(2);
		expect((await host.boundingBox())!.height).toBeLessThanOrEqual(
			size === 'compact' ? COMPACT_HEIGHT + (lines - 1) * line : 252
		);
		expect(await noSidewaysScroll(page)).toBe(true);
		// The spacing of WCAG 1.4.12: the visitor's own text wins over the height.
		await host.evaluate((element) => {
			const sheet = new CSSStyleSheet();
			sheet.replaceSync(
				'*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}'
			);
			element.shadowRoot!.adoptedStyleSheets = [...element.shadowRoot!.adoptedStyleSheets, sheet];
		});
		expect(await uncut(message)).toBe(true);
		expect(await noSidewaysScroll(page)).toBe(true);
		const card = (await host.boundingBox())!;
		const box = (await message.boundingBox())!;
		expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
		expect(box.y + box.height).toBeLessThanOrEqual(card.y + card.height);
	});

	test(`the ${size} player that could not load keeps the fall back’s audio control inside its card in a 320 window`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 700 });
		// The markup a page's server prints for the element: the link, then the audio.
		await serveList(
			page,
			player(`size="${size}"`, renderEpisodeHTML(EPISODE)),
			{ status: 'fail' },
			{ width: 288 }
		);
		const host = page.locator('showfm-player');
		await expect(host.getByText('This episode can’t be played right now.')).toBeVisible();
		const control = page.locator('showfm-player audio');
		await expect(control).toBeVisible();
		const card = (await host.boundingBox())!;
		const box = (await control.boundingBox())!;
		expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
		expect(await noSidewaysScroll(page)).toBe(true);
	});
}

// ── What can take the focus when an element could not load ────────────
const COULD_NOT_LOAD: Record<string, { markup: (theme: string) => string; stops: RegExp[] }> = {
	'the standard player': {
		markup: (theme) =>
			player(`theme="${theme}"`, `<a href="${EPISODE.links.listen}">Listen on show.fm</a>`),
		stops: [/^Listen on show\.fm$/, /^Powered by/]
	},
	'the compact player': {
		markup: (theme) =>
			player(
				`size="compact" theme="${theme}"`,
				`<a href="${EPISODE.links.listen}">Listen on show.fm</a>`
			),
		stops: [/^Listen on show\.fm$/, /^Powered by/]
	},
	'the list': {
		markup: (theme) => list(`theme="${theme}"`),
		stops: [/^Try again$/, /^Powered by/]
	},
	'the transcript': {
		markup: (theme) => transcript(`theme="${theme}"`),
		stops: [/^Search transcript$/, /^Try again$/]
	}
};

for (const [name, { markup, stops }] of Object.entries(COULD_NOT_LOAD)) {
	for (const theme of ['light', 'dark'] as const) {
		test(`${name} that could not load, ${theme}: each link and button shows the elements’ own focus ring`, async ({
			page
		}) => {
			await serveList(page, markup(theme), { status: 'fail' });
			await expect(page.getByText(/can’t be (played|loaded) right now/).first()).toBeVisible();
			await page.evaluate(() => {
				for (const [text, where] of [
					['Before', 'prepend'],
					['After', 'append']
				] as const) {
					const link = document.createElement('a');
					link.href = '#';
					link.textContent = text;
					document.body[where](link);
				}
				(document.body.firstElementChild as HTMLElement).focus();
			});
			const seen: { name: string; style: string; width: number; colour: string; behind: string }[] =
				[];
			for (let press = 0; press < 12; press++) {
				await page.keyboard.press('Tab');
				const stop = await page.evaluate(() => {
					let element = document.activeElement as HTMLElement | null;
					while (element?.shadowRoot?.activeElement)
						element = element.shadowRoot.activeElement as HTMLElement;
					if (!element || element.textContent === 'After') return null;
					// The ring is on the control, or on the box drawn around a field.
					const ringed =
						getComputedStyle(element).outlineStyle === 'none' && element.parentElement
							? element.parentElement
							: element;
					const style = getComputedStyle(ringed);
					// What is drawn around the ring: the card, through the slot and
					// the shadow root's edge, or the page.
					let behind = 'rgb(255, 255, 255)';
					const up = (at: Element): Element | null =>
						at.assignedSlot ?? at.parentElement ?? (at.getRootNode() as ShadowRoot).host ?? null;
					for (let at = up(ringed); at; at = up(at)) {
						const colour = getComputedStyle(at).backgroundColor;
						if (!/rgba\(.*, 0\)|transparent/.test(colour)) {
							behind = colour;
							break;
						}
					}
					return {
						name: (element.getAttribute('aria-label') ?? element.textContent ?? '').trim(),
						style: style.outlineStyle,
						width: parseFloat(style.outlineWidth),
						colour: style.outlineColor,
						behind
					};
				});
				if (!stop) break;
				seen.push(stop);
			}
			expect(seen.map((stop) => stop.name)).toEqual(
				stops.map((stop) => expect.stringMatching(stop))
			);
			for (const stop of seen) {
				expect(stop, stop.name).toMatchObject({ style: 'solid' });
				expect(stop.width, stop.name).toBeGreaterThanOrEqual(2);
				// The ring stands 3 to 1 against the card it is on.
				expect(contrast(stop.colour, stop.behind), stop.name).toBeGreaterThanOrEqual(3);
			}
		});
	}
}

for (const size of ['standard', 'compact'] as const) {
	test(`the ${size} player of a show that is not available stays inside a 320 window with wider text spacing`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await serveList(page, player(`size="${size}"`), { status: 'suspended' }, { width: 288 });
		const host = page.locator('showfm-player');
		const message = host.getByText('This show isn’t available right now.');
		await expect(message).toBeVisible();
		// The spacing of WCAG 1.4.12, inside the element, where a page's rule does not reach
		// (in a sheet the root adopts, which no policy of the page refuses).
		await host.evaluate((element) => {
			const sheet = new CSSStyleSheet();
			sheet.replaceSync(
				'*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}'
			);
			element.shadowRoot!.adoptedStyleSheets = [...element.shadowRoot!.adoptedStyleSheets, sheet];
		});
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= document.documentElement.clientWidth
			)
		).toBe(true);
		// The message stays in its card, and none of it is cut.
		const card = (await host.boundingBox())!;
		const box = (await message.boundingBox())!;
		expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
		expect(await uncut(message)).toBe(true);
	});
}

// ── A player whose audio fails after Play ─────────────────────────────
test('a player whose audio fails after Play says so, and gives the keyboard "Try again"', async ({
	page
}) => {
	await serveList(page, player());
	const host = page.locator('showfm-player');
	const button = host.getByRole('button', { name: 'Play', exact: true });
	await expect(button).toBeVisible();
	// The audio fails from now on.
	await page.route('https://m.cdn.media/**', (route) => route.fulfill({ status: 404, body: '' }));
	await page.route('https://media.example.test/**/*.mp3', (route) =>
		route.fulfill({ status: 404, body: '' })
	);
	const said = await listen(page);
	await button.focus();
	await page.keyboard.press('Enter');
	await expect(host.getByText('This episode can’t be played right now.')).toBeVisible();
	await expect(host.getByRole('button', { name: 'Try again' })).toBeFocused();
	// The reason is said: the last thing said is not "Playing".
	await expect
		.poll(async () => (await said()).at(-1))
		.toBe('This episode can’t be played right now');
	// The line that says it is a polite status.
	const line = host.getByRole('status').filter({ hasText: 'This episode can’t be played' });
	await expect(line).toHaveCount(1);
});

// ── The scrubber at rest ──────────────────────────────────────────────
for (const theme of ['light', 'dark'] as const) {
	for (const size of ['standard', 'compact'] as const) {
		test(`the ${size} player’s scrubber can be seen before anything has played, ${theme}`, async ({
			page
		}) => {
			await serveList(
				page,
				player(`size="${size}" theme="${theme}"`),
				{},
				{ head: theme === 'dark' ? '<style>body{background:#0e0d13;color:#ecebf0}</style>' : '' }
			);
			const host = page.locator('showfm-player');
			await expect(host.getByRole('slider', { name: 'Seek' })).toBeVisible();
			const seen = await host.evaluate((element) => {
				const root = element.shadowRoot!;
				const canvas = root.querySelector('canvas')!;
				const card = getComputedStyle(root.querySelector('[part="container"]')!).backgroundColor;
				const [r0, g0, b0] = card.match(/[\d.]+/g)!.map(Number);
				const light = (r: number, g: number, b: number) => {
					const [x, y, z] = [r, g, b].map((part) => {
						const value = part / 255;
						return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
					});
					return 0.2126 * x + 0.7152 * y + 0.0722 * z;
				};
				const under = light(r0, g0, b0);
				const { width, height } = canvas;
				const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
				// The columns in which something drawn stands 3 to 1 against the card.
				let columns = 0;
				let first = -1;
				let last = -1;
				for (let x = 0; x < width; x++) {
					for (let y = 0; y < height; y++) {
						const at = (y * width + x) * 4;
						const alpha = pixels[at + 3] / 255;
						if (!alpha) continue;
						const over = [0, 1, 2].map(
							(part) => pixels[at + part] * alpha + [r0, g0, b0][part] * (1 - alpha)
						);
						const drawn = light(over[0], over[1], over[2]);
						const ratio = (Math.max(drawn, under) + 0.05) / (Math.min(drawn, under) + 0.05);
						if (ratio >= 3) {
							columns += 1;
							if (first < 0) first = x;
							last = x;
							break;
						}
					}
				}
				return { share: columns / width, first: first / width, last: last / width };
			});
			// From one end of the control to the other, with no part of it unmarked.
			expect(seen.first).toBeLessThan(0.02);
			expect(seen.last).toBeGreaterThan(0.98);
			expect(seen.share).toBeGreaterThan(0.95);
		});
	}
}

// A display that draws a CSS pixel on a part of a device pixel (125% is the
// scaling of many laptops): the line is still one whole row that stands 3 to
// 1 against the card, from end to end.
for (const ratio of [1.1, 1.25, 1.5, 1.75]) {
	for (const theme of ['light', 'dark'] as const) {
		test(`the standard player’s track line is a whole row at 3 to 1 at ${ratio} device pixels a pixel, ${theme}`, async ({
			browser
		}) => {
			const context = await browser.newContext({ deviceScaleFactor: ratio });
			const page = await context.newPage();
			await serveList(
				page,
				player(`theme="${theme}"`),
				{},
				{ head: theme === 'dark' ? '<style>body{background:#0e0d13;color:#ecebf0}</style>' : '' }
			);
			const host = page.locator('showfm-player');
			await expect(host.getByRole('slider', { name: 'Seek' })).toBeVisible();
			expect(await page.evaluate(() => devicePixelRatio)).toBeCloseTo(ratio, 5);
			const best = await host.evaluate((element) => {
				const root = element.shadowRoot!;
				const canvas = root.querySelector('canvas')!;
				const card = getComputedStyle(root.querySelector('[part="container"]')!).backgroundColor;
				const [r0, g0, b0] = card.match(/[\d.]+/g)!.map(Number);
				const light = (r: number, g: number, b: number) => {
					const [x, y, z] = [r, g, b].map((part) => {
						const value = part / 255;
						return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
					});
					return 0.2126 * x + 0.7152 * y + 0.0722 * z;
				};
				const under = light(r0, g0, b0);
				const { width, height } = canvas;
				const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
				// The row of device pixels with the most of its length at 3 to 1.
				let best = 0;
				for (let y = 0; y < height; y++) {
					let columns = 0;
					for (let x = 0; x < width; x++) {
						const at = (y * width + x) * 4;
						const alpha = pixels[at + 3] / 255;
						const over = [0, 1, 2].map(
							(part) => pixels[at + part] * alpha + [r0, g0, b0][part] * (1 - alpha)
						);
						const drawn = light(over[0], over[1], over[2]);
						if ((Math.max(drawn, under) + 0.05) / (Math.min(drawn, under) + 0.05) >= 3)
							columns += 1;
					}
					best = Math.max(best, columns / width);
				}
				return best;
			});
			expect(best).toBeGreaterThan(0.98);
			await context.close();
		});
	}
}

// ── The track line as the screen shows it ─────────────────────────────
// Where a CSS pixel is not a whole number of device pixels the browser fits
// the canvas to its box again, so what the canvas holds is not what is seen.
// Read from a picture of the page, wherever the player stands on it: one
// whole row of the screen at 3 to 1 against the card, from end to end.
for (const ratio of [1, 1.1, 1.25]) {
	for (const size of ['standard', 'compact'] as const) {
		for (const theme of ['light', 'dark'] as const) {
			test(`the ${size} player’s track line is a whole row at 3 to 1 on the screen at ${ratio} device pixels a pixel, wherever the player stands, ${theme}`, async ({
				browser
			}) => {
				const context = await browser.newContext({ deviceScaleFactor: ratio });
				const page = await context.newPage();
				await serveList(
					page,
					`<div id="push"></div>${player(`size="${size}" theme="${theme}"`)}`,
					{},
					{ head: theme === 'dark' ? '<style>body{background:#0e0d13;color:#ecebf0}</style>' : '' }
				);
				const host = page.locator('showfm-player');
				await expect(host.getByRole('slider', { name: 'Seek' })).toBeVisible();
				const light = (r: number, g: number, b: number) => {
					const [x, y, z] = [r, g, b].map((part) => {
						const value = part / 255;
						return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
					});
					return 0.2126 * x + 0.7152 * y + 0.0722 * z;
				};
				// The player pushed down the page by whole and by part pixels.
				for (const push of [0, 1, 2, 3, 0.5, 7.3]) {
					await page.locator('#push').evaluate(
						(spacer, tall) =>
							new Promise<void>((done) => {
								spacer.style.height = `${tall}px`;
								requestAnimationFrame(() => requestAnimationFrame(() => done()));
							}),
						push
					);
					const at = await host.evaluate((element) => {
						const root = element.shadowRoot!;
						const box = root.querySelector('canvas')!.getBoundingClientRect();
						const card = getComputedStyle(root.querySelector('[part="container"]')!);
						return {
							left: box.left,
							right: box.right,
							top: box.top,
							bottom: box.bottom,
							card: card.backgroundColor.match(/[\d.]+/g)!.map(Number),
							window: innerWidth
						};
					});
					const picture = readPng(await page.screenshot());
					const scale = picture.width / at.window;
					expect(scale).toBeCloseTo(ratio, 1);
					const under = light(at.card[0], at.card[1], at.card[2]);
					const from = Math.ceil(at.left * scale) + 1;
					const to = Math.floor(at.right * scale) - 1;
					// The row of the screen with the most of its length at 3 to 1.
					let best = 0;
					for (let y = Math.floor(at.top * scale); y < Math.ceil(at.bottom * scale); y++) {
						let columns = 0;
						for (let x = from; x < to; x++) {
							const drawn = light(...picture.at(x, y));
							if ((Math.max(drawn, under) + 0.05) / (Math.min(drawn, under) + 0.05) >= 3)
								columns += 1;
						}
						best = Math.max(best, columns / (to - from));
					}
					expect(best, `pushed down ${push} pixels`).toBeGreaterThan(0.98);
				}
				await context.close();
			});
		}
	}
}

// ── The mini-player bar and the page under it ─────────────────────────
for (const [name, width, height] of [
	['a desktop window', 1100, 700],
	['a phone', 340, 700]
] as const) {
	test(`the mini-player never covers the page’s focused link, in ${name}`, async ({
		page,
		browserName
	}) => {
		await page.setViewportSize({ width, height });
		// Headless Firefox on a machine with no sound server reports any unmuted
		// stream as undecodable (muted, it plays), and a play button has no
		// Mute to press: there the page's media starts muted.
		if (browserName === 'firefox') {
			await page.addInitScript(() => {
				const play = HTMLMediaElement.prototype.play;
				HTMLMediaElement.prototype.play = function () {
					this.muted = true;
					return play.call(this);
				};
			});
		}
		const filler = '<p>Words of the page.</p>'.repeat(40);
		await serveList(
			page,
			`<p>${play()}</p>${filler}<p><a id="last" href="#last">The last link of the page</a></p>`,
			{},
			{ width: width - 32 }
		);
		await page.waitForFunction(
			() => !!document.querySelector('showfm-play')?.shadowRoot?.querySelector('[data-play]')
		);
		await playableAudio(page);
		await page.locator('showfm-play [data-play]').click();
		const bar = page.locator('showfm-mini-player section');
		await expect(bar).toBeVisible();
		// To the end of the page by the keyboard: the link before the bar's own controls.
		const last = page.locator('#last');
		await page.locator('showfm-play [data-play]').focus();
		await page.keyboard.press('Tab');
		await expect(last).toBeFocused();
		const link = (await last.boundingBox())!;
		const barBox = (await bar.boundingBox())!;
		expect(link.y + link.height).toBeLessThanOrEqual(barBox.y);
		expect(await shareOnTop(last)).toBe(1);
		// Closed, the page is as long as it was.
		const open = await page.evaluate(() => document.documentElement.scrollHeight);
		const mini = page.locator('showfm-mini-player');
		if (width < 600) await mini.getByRole('button', { name: 'Expand player' }).click();
		await mini.getByRole('button', { name: 'Close player and stop playback' }).click();
		await expect(bar).toHaveCount(0);
		expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(open);
		expect(await page.evaluate(() => document.documentElement.style.scrollPaddingBottom)).toBe('');
	});
}

// ── What the mini-player's scroll leaves alone ────────────────────────
// The bar scrolls a short element clear when the keyboard brings the focus
// under it (the test above). Everything here it must not move.

/**
 * A page with a play button first, then `body`; the bar opened by a press.
 * `head` goes in the page's head. Returns the bar's box.
 */
async function withBar(page: Page, browserName: string, body: string, head = '') {
	await page.setViewportSize({ width: 1100, height: 700 });
	// Headless Firefox plays only a muted stream (see the test above).
	if (browserName === 'firefox') {
		await page.addInitScript(() => {
			const play = HTMLMediaElement.prototype.play;
			HTMLMediaElement.prototype.play = function () {
				this.muted = true;
				return play.call(this);
			};
		});
	}
	const filler = '<p>Words of the page.</p>'.repeat(40);
	await serveList(page, `<p>${play()}</p>${body}${filler}`, {}, { width: 1068, head });
	await page.waitForFunction(
		() => !!document.querySelector('showfm-play')?.shadowRoot?.querySelector('[data-play]')
	);
	await playableAudio(page);
	await page.locator('showfm-play [data-play]').click();
	const bar = page.locator('showfm-mini-player section');
	await expect(bar).toBeVisible();
	return (await bar.boundingBox())!;
}
const scrolledTo = (page: Page) => page.evaluate(() => scrollY);
/** The page has had time to move, had anything asked it to. */
const settled = (page: Page) => page.waitForTimeout(250);

const TALL_MAIN =
	'<p><a id="skip" href="#main">Skip to the content</a></p><main id="main" tabindex="-1" style="height:4894px;outline:0">The content.</main>';
const topOfMain = (page: Page) =>
	page.locator('#main').evaluate((main) => main.getBoundingClientRect().top);

test('a skip link to a tall main lands at its top with the mini-player open', async ({
	page,
	browserName
}) => {
	await withBar(page, browserName, TALL_MAIN);
	// By the keyboard: the browser's own jump to the fragment.
	await page.locator('#skip').focus();
	await page.keyboard.press('Enter');
	await expect.poll(() => page.evaluate(() => location.hash)).toBe('#main');
	await settled(page);
	expect(Math.abs(await topOfMain(page))).toBeLessThanOrEqual(1);
});

test('a script that gives a tall main the focus leaves the page where it is with the mini-player open', async ({
	page,
	browserName
}) => {
	// What a theme's skip link does: main takes the focus, the page stays.
	await withBar(page, browserName, TALL_MAIN);
	const before = await topOfMain(page);
	await page.locator('#main').evaluate((main: HTMLElement) => main.focus());
	await expect(page.locator('#main')).toBeFocused();
	await settled(page);
	// A browser may bring the top of what it focuses to the top of the window: no further.
	const after = await topOfMain(page);
	expect(after).toBeGreaterThanOrEqual(-1);
	expect(after).toBeLessThanOrEqual(before);
});

test('a pointer press in a tall field leaves the page where it is with the mini-player open', async ({
	page,
	browserName
}) => {
	await withBar(
		page,
		browserName,
		'<p><textarea id="tall" aria-label="Your message" style="display:block;width:400px;height:900px"></textarea></p>'
	);
	const field = (await page.locator('#tall').boundingBox())!;
	expect(field.y + field.height).toBeGreaterThan(700);
	await page.mouse.click(field.x + 50, 300);
	await expect(page.locator('#tall')).toBeFocused();
	await settled(page);
	expect(await scrolledTo(page)).toBe(0);
});

for (const under of [8, 20, 30]) {
	test(`a pointer press on a page button that runs ${under} pixels under the mini-player lands`, async ({
		page,
		browserName
	}) => {
		const bar = await withBar(page, browserName, '');
		// A button of the page across the bar's head, pressed 3 pixels above the bar.
		await page.evaluate(
			([top, left]) => {
				const button = document.createElement('button');
				button.id = 'low';
				button.textContent = 'Send';
				button.style.cssText = `position:absolute;top:${top}px;left:${left}px;width:120px;height:40px`;
				button.addEventListener('click', () => (button.dataset.pressed = 'yes'));
				document.body.append(button);
			},
			[bar.y + under - 40, bar.x + bar.width / 2 - 60]
		);
		await page.mouse.move(bar.x + bar.width / 2, bar.y - 3);
		await page.mouse.down();
		await settled(page);
		await page.mouse.up();
		await expect(page.locator('#low')).toHaveAttribute('data-pressed', 'yes');
		expect(await scrolledTo(page)).toBe(0);
	});
}

test('a fixed foot of the page’s own is not scrolled for as Tab goes through it with the mini-player open', async ({
	page,
	browserName
}) => {
	await withBar(
		page,
		browserName,
		'<div style="position:fixed;left:0;right:0;bottom:0;padding:8px"><button id="one">One</button> <button id="two">Two</button> <button id="three">Three</button></div>'
	);
	await page.locator('showfm-play [data-play]').focus();
	for (const id of ['one', 'two', 'three']) {
		await page.keyboard.press('Tab');
		await expect(page.locator(`#${id}`)).toBeFocused();
		await settled(page);
		expect(await scrolledTo(page), id).toBe(0);
	}
});

test('a focusable region taller than the window keeps its top in view when Tab reaches it with the mini-player open', async ({
	page,
	browserName
}) => {
	await withBar(
		page,
		browserName,
		'<div id="region" tabindex="0" role="region" aria-label="A long table" style="height:1500px">A long table.</div>'
	);
	await page.locator('showfm-play [data-play]').focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('#region')).toBeFocused();
	await settled(page);
	const top = await page
		.locator('#region')
		.evaluate((region) => region.getBoundingClientRect().top);
	expect(top).toBeGreaterThanOrEqual(0);
	expect(top).toBeLessThan(700);
});

// ── Buttons of the page slotted into a component's shadow root ────────
/**
 * A component after the play button, so Tab reaches its three buttons next:
 * they are the page's, slotted into the component's shadow root, where an
 * element styled `wrapper` is round the slot (after one styled `before`).
 * With `deep` 2 the slot they are given is itself slotted into that
 * component. With `closed` the root is a closed one, which tells the page
 * nothing of what is in it. The styles are set by script, which no policy
 * refuses.
 */
async function slotted(
	page: Page,
	{
		wrapper,
		before = '',
		deep = 1,
		closed = false
	}: { wrapper: string; before?: string; deep?: number; closed?: boolean }
) {
	await page.evaluate(
		([wrapper, before, deep, closed]) => {
			const panel = document.createElement('div');
			const root = panel.attachShadow({ mode: closed ? 'closed' : 'open' });
			const round = document.createElement('div');
			round.style.cssText = wrapper;
			round.append(document.createElement('slot'));
			root.append(round);
			if (before) {
				const space = document.createElement('div');
				space.style.cssText = before;
				round.before(space);
			}
			let host = panel;
			if (deep === 2) {
				host = document.createElement('div');
				host.attachShadow({ mode: 'open' }).append(panel);
				panel.append(document.createElement('slot'));
			}
			host.id = 'component';
			host.style.display = 'block';
			host.innerHTML =
				'<button id="one">One</button> <button id="two">Two</button> <button id="three">Three</button>';
			document.querySelector('showfm-play')!.closest('p')!.after(host);
		},
		[wrapper, before, deep, closed] as const
	);
}
const foot = (target: Locator) =>
	target.evaluate((element) => element.getBoundingClientRect().bottom);

for (const [name, component] of [
	[
		'a fixed element of a shadow root',
		{ wrapper: 'position:fixed;left:0;right:0;bottom:0;padding:8px' }
	],
	[
		'a fixed element of a shadow root, two slots up',
		{ wrapper: 'position:fixed;left:0;right:0;bottom:0;padding:8px', deep: 2 }
	],
	[
		'a sticky element of a shadow root that is stuck to the window’s foot',
		{
			wrapper: 'position:sticky;bottom:0;padding:8px',
			before: 'height:2000px'
		}
	],
	[
		'a fixed element of a closed shadow root',
		{ wrapper: 'position:fixed;left:0;right:0;bottom:0;padding:8px', closed: true }
	],
	[
		'a sticky element of a closed shadow root that is stuck to the window’s foot',
		{
			wrapper: 'position:sticky;bottom:0;padding:8px',
			before: 'height:2000px',
			closed: true
		}
	]
] as const) {
	test(`buttons slotted into ${name} are not scrolled for as Tab goes through them with the mini-player open`, async ({
		page,
		browserName
	}) => {
		const bar = await withBar(page, browserName, '');
		await slotted(page, component);
		await page.locator('showfm-play [data-play]').focus();
		for (const id of ['one', 'two', 'three']) {
			await page.keyboard.press('Tab');
			await expect(page.locator(`#${id}`)).toBeFocused();
			await settled(page);
			// Under the bar, where a scroll does not move them.
			expect(await foot(page.locator(`#${id}`)), id).toBeGreaterThan(bar.y);
			expect(await scrolledTo(page), id).toBe(0);
		}
	});
}

for (const closed of [false, true]) {
	test(`buttons slotted into an element of ${closed ? 'a closed' : 'a'} shadow root that is in the flow are scrolled clear of the mini-player`, async ({
		page,
		browserName
	}) => {
		const bar = await withBar(page, browserName, '');
		await slotted(page, { wrapper: 'padding:8px', closed });
		// Down the page until their foot is 20 pixels under the bar's head.
		await page.locator('#component').evaluate((component, head) => {
			const low = component.querySelector('button')!.getBoundingClientRect().bottom;
			component.style.paddingTop = `${head + 20 - low}px`;
		}, bar.y);
		expect(await foot(page.locator('#one'))).toBeCloseTo(bar.y + 20, 0);
		await page.locator('showfm-play [data-play]').focus();
		await page.keyboard.press('Tab');
		await expect(page.locator('#one')).toBeFocused();
		await settled(page);
		expect(await scrolledTo(page)).toBe(28);
		// The other two are clear with it.
		for (const id of ['two', 'three']) {
			await page.keyboard.press('Tab');
			await expect(page.locator(`#${id}`)).toBeFocused();
			await settled(page);
			expect(await foot(page.locator(`#${id}`)), id).toBeLessThanOrEqual(bar.y);
			expect(await scrolledTo(page), id).toBe(28);
		}
	});
}

// ── A page that scrolls smoothly ──────────────────────────────────────
// The page is moved to see whether the element goes up the window with it,
// and put back if something holds it. Both at once: never a glide there
// and back, and the element clear of the bar as soon as it has the focus.
const SMOOTH = '<style>html{scroll-behavior:smooth}</style>';
/** Records where the page is at every frame and at every `scroll` it hears, from now on. */
const watched = (page: Page) =>
	page.evaluate(() => {
		const seen = { frames: [] as number[], scrolls: [] as number[] };
		(window as unknown as { seen: typeof seen }).seen = seen;
		addEventListener('scroll', () => seen.scrolls.push(scrollY));
		const frame = () => {
			seen.frames.push(scrollY);
			requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	});
const seen = (page: Page) =>
	page.evaluate(
		() => (window as unknown as { seen: { frames: number[]; scrolls: number[] } }).seen
	);

test('on a page that scrolls smoothly, buttons that a fixed element of a closed shadow root holds are never seen to move as Tab goes through them', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '', SMOOTH);
	await slotted(page, {
		wrapper: 'position:fixed;left:0;right:0;bottom:0;padding:8px',
		closed: true
	});
	await watched(page);
	await page.locator('showfm-play [data-play]').focus();
	for (const id of ['one', 'two', 'three']) {
		await page.keyboard.press('Tab');
		await expect(page.locator(`#${id}`)).toBeFocused();
		await page.waitForTimeout(600);
		expect(await foot(page.locator(`#${id}`)), id).toBeGreaterThan(bar.y);
	}
	const { frames, scrolls } = await seen(page);
	expect(frames.length).toBeGreaterThan(10);
	// No frame was drawn with the page anywhere but where it was.
	expect(Math.max(...frames)).toBe(0);
	// The page's own listener hears one scroll for each stop, and each
	// reports the place the page was in and is in.
	expect(scrolls).toEqual([0, 0, 0]);
});

test('on a page that scrolls smoothly, a text field that runs under the mini-player is clear of it as soon as Tab brings the focus', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '', SMOOTH);
	await lowField(page, bar, 20);
	// Where the page is when the focus has come: heard after the mini-player has.
	await page.evaluate(() =>
		addEventListener('focusin', () => (document.body.dataset.at = String(scrollY)))
	);
	await page.locator('showfm-play [data-play]').focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('#field')).toBeFocused();
	expect(await page.evaluate(() => document.body.dataset.at)).toBe('28');
	await settled(page);
	expect(await scrolledTo(page)).toBe(28);
	expect(await foot(page.locator('#field'))).toBeLessThanOrEqual(bar.y);
});

test('the page’s own scroll listener hears one move, to the new place, when a text field is scrolled clear of the mini-player', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	await lowField(page, bar, 20);
	await watched(page);
	await page.locator('showfm-play [data-play]').focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('#field')).toBeFocused();
	await settled(page);
	const { scrolls } = await seen(page);
	expect(scrolls).toEqual([28]);
});

// ── A pointer's focus under the bar, and a script's ───────────────────
// A focus the browser shows a ring for is scrolled for, but never while a
// pointer's press on the page is under way: a text field shows its ring
// after a pointer's press too, and a press that moved the page would be
// let go somewhere else.

/**
 * After the play button: a text field 40 pixels tall that runs `under`
 * pixels under the bar (its words fill its height), and a button 2 pixels
 * under the field. Each records what reaches it. Returns where the field's
 * first word is.
 */
async function lowField(page: Page, bar: { x: number; y: number; width: number }, under: number) {
	const left = bar.x + bar.width / 2 - 150;
	await page.evaluate(
		([top, left]) => {
			const field = document.createElement('input');
			field.id = 'field';
			field.setAttribute('aria-label', 'Your words');
			field.value = 'Hello world again';
			field.style.cssText = `position:absolute;top:${top}px;left:${left}px;width:300px;height:40px;margin:0;box-sizing:border-box;font:24px sans-serif`;
			const send = document.createElement('button');
			send.id = 'send';
			send.textContent = 'Send';
			send.style.cssText = `position:absolute;top:${top + 42}px;left:${left}px;width:300px;height:30px;margin:0`;
			for (const element of [field, send]) {
				element.dataset.got = '';
				for (const type of ['mousedown', 'mouseup', 'click', 'dblclick'])
					element.addEventListener(type, () => (element.dataset.got += `${type} `));
			}
			addEventListener(
				'pointerdown',
				(event) => (document.body.dataset.pointer = event.pointerType),
				true
			);
			document.querySelector('showfm-play')!.closest('p')!.after(field, send);
		},
		[bar.y + under - 40, left]
	);
	return left + 20;
}
/** A key before the press, as of a visitor who uses both: it changes nothing. */
const aKey = (page: Page) => page.keyboard.press('Shift');
const got = (target: Locator) => target.evaluate((element: HTMLElement) => element.dataset.got);

for (const under of [8, 20]) {
	for (const above of [3, 7]) {
		test(`a pointer press ${above} pixels above the mini-player in a text field that runs ${under} pixels under it reaches the field, and the page stays`, async ({
			page,
			browserName
		}) => {
			const bar = await withBar(page, browserName, '');
			const x = await lowField(page, bar, under);
			await aKey(page);
			await page.mouse.move(x, bar.y - above);
			await page.mouse.down();
			await settled(page);
			await page.mouse.up();
			await expect(page.locator('#field')).toBeFocused();
			expect(await got(page.locator('#field'))).toBe('mousedown mouseup click ');
			expect(await got(page.locator('#send'))).toBe('');
			expect(await scrolledTo(page)).toBe(0);
		});

		test(`a double press ${above} pixels above the mini-player in a text field that runs ${under} pixels under it selects the word, and the button under the field is not pressed`, async ({
			page,
			browserName
		}) => {
			const bar = await withBar(page, browserName, '');
			const x = await lowField(page, bar, under);
			await aKey(page);
			await page.mouse.dblclick(x, bar.y - above, { delay: 60 });
			await settled(page);
			await expect(page.locator('#field')).toBeFocused();
			expect(await got(page.locator('#field'))).toBe(
				'mousedown mouseup click mousedown mouseup click dblclick '
			);
			expect(
				await page
					.locator('#field')
					.evaluate((field: HTMLInputElement) =>
						field.value.slice(field.selectionStart!, field.selectionEnd!).trim()
					)
			).toBe('Hello');
			expect(await got(page.locator('#send'))).toBe('');
			expect(await scrolledTo(page)).toBe(0);
		});
	}

	test(`Tab to a text field that runs ${under} pixels under the mini-player scrolls it clear`, async ({
		page,
		browserName
	}) => {
		const bar = await withBar(page, browserName, '');
		await lowField(page, bar, under);
		await page.locator('showfm-play [data-play]').focus();
		await page.keyboard.press('Tab');
		await expect(page.locator('#field')).toBeFocused();
		await settled(page);
		expect(await scrolledTo(page)).toBe(under + 8);
		expect(await foot(page.locator('#field'))).toBeLessThanOrEqual(bar.y);
	});
}

test('after a pointer press in a text field under the mini-player, Tab onward scrolls the next stop clear', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	const x = await lowField(page, bar, 20);
	await aKey(page);
	await page.mouse.click(x, bar.y - 12);
	await expect(page.locator('#field')).toBeFocused();
	await settled(page);
	expect(await scrolledTo(page)).toBe(0);
	// The button under the field is wholly under the bar.
	expect(await foot(page.locator('#send'))).toBeGreaterThan(bar.y);
	await page.keyboard.press('Tab');
	await expect(page.locator('#send')).toBeFocused();
	await settled(page);
	expect(await foot(page.locator('#send'))).toBeLessThanOrEqual(bar.y);
	expect(await scrolledTo(page)).toBeGreaterThan(0);
});

test('a finger’s tap in a text field that runs under the mini-player leaves the page where it is', async ({
	browser,
	browserName
}) => {
	const context = await browser.newContext({ hasTouch: true });
	const page = await context.newPage();
	const bar = await withBar(page, browserName, '');
	const x = await lowField(page, bar, 20);
	await aKey(page);
	await page.touchscreen.tap(x, bar.y - 3);
	await expect(page.locator('#field')).toBeFocused();
	await settled(page);
	expect(await page.evaluate(() => document.body.dataset.pointer)).toBe('touch');
	expect(await got(page.locator('#field'))).toContain('click');
	expect(await got(page.locator('#send'))).toBe('');
	expect(await scrolledTo(page)).toBe(0);
	await context.close();
});

/**
 * Two stops of a widget after the play button. The first is clear of the
 * bar; the second, a `tag` 30 pixels tall, runs 20 pixels under it. The
 * widget moves the focus from the first to the second by script: on the
 * down arrow, and when the first is pressed (Enter, Space or a pointer).
 */
async function widget(page: Page, bar: { x: number; y: number; width: number }, tag: string) {
	await page.evaluate(
		([top, left, tag]) => {
			const first = document.createElement('button');
			first.id = 'first';
			first.textContent = 'First';
			first.style.cssText = `position:absolute;top:300px;left:${left}px;width:200px;height:30px;margin:0`;
			const second = document.createElement(tag);
			second.id = 'second';
			if (tag === 'input') second.setAttribute('aria-label', 'Second');
			else second.textContent = 'Second';
			second.style.cssText = `position:absolute;top:${top}px;left:${left}px;width:200px;height:30px;margin:0;box-sizing:border-box`;
			first.addEventListener('keydown', (event) => {
				if (event.key !== 'ArrowDown') return;
				event.preventDefault();
				second.focus();
			});
			first.addEventListener('click', () => second.focus());
			document.querySelector('showfm-play')!.closest('p')!.after(first, second);
		},
		[bar.y + 20 - 30, bar.x + bar.width / 2 - 100, tag] as const
	);
}

for (const [what, tag] of [
	['a button', 'button'],
	['a text field', 'input']
] as const) {
	for (const key of ['ArrowDown', 'Enter']) {
		test(`${what} under the mini-player that a script gives the focus on ${key} is scrolled clear`, async ({
			page,
			browserName
		}) => {
			const bar = await withBar(page, browserName, '');
			await widget(page, bar, tag);
			await page.locator('showfm-play [data-play]').focus();
			await page.keyboard.press('Tab');
			await expect(page.locator('#first')).toBeFocused();
			await settled(page);
			expect(await scrolledTo(page)).toBe(0);
			await page.keyboard.press(key);
			await expect(page.locator('#second')).toBeFocused();
			await settled(page);
			expect(await scrolledTo(page)).toBe(28);
			expect(await foot(page.locator('#second'))).toBeLessThanOrEqual(bar.y);
		});
	}

	test(`${what} under the mini-player that a script gives the focus after a pointer’s press is left where it is`, async ({
		page,
		browserName
	}) => {
		const bar = await withBar(page, browserName, '');
		await widget(page, bar, tag);
		await aKey(page);
		await page.locator('#first').click();
		await expect(page.locator('#second')).toBeFocused();
		await settled(page);
		expect(await scrolledTo(page)).toBe(0);
		expect(await foot(page.locator('#second'))).toBeGreaterThan(bar.y);
	});
}

// ── A press under way, and when it is over ────────────────────────────
// The press is under way from the pointer's going down until the turn of
// its click is over, so a field that a label or a click's listener gives
// the focus is the pointer's too. After that, and when the page heard no
// press at all, a focus with its ring is scrolled clear however it came.

for (const key of ['Control', 'Shift', 'Alt']) {
	test(`a pointer press with ${key} held, 3 pixels above the mini-player in a text field that runs under it, reaches the field and the page stays`, async ({
		page,
		browserName
	}) => {
		const bar = await withBar(page, browserName, '');
		const x = await lowField(page, bar, 20);
		await page.keyboard.down(key);
		await page.mouse.move(x, bar.y - 3);
		await page.mouse.down();
		await settled(page);
		await page.mouse.up();
		await page.keyboard.up(key);
		await expect(page.locator('#field')).toBeFocused();
		expect(await got(page.locator('#field'))).toBe('mousedown mouseup click ');
		expect(await got(page.locator('#send'))).toBe('');
		expect(await scrolledTo(page)).toBe(0);
	});
}

test('a pointer press on a page that stops every pointerdown at the window is still seen at its mousedown: the field gets it and the page stays', async ({
	page,
	browserName
}) => {
	// The page's own listener, there before any element of the package is.
	await page.addInitScript(() =>
		addEventListener('pointerdown', (event) => event.stopImmediatePropagation(), true)
	);
	const bar = await withBar(page, browserName, '');
	const x = await lowField(page, bar, 20);
	await aKey(page);
	await page.mouse.move(x, bar.y - 3);
	await page.mouse.down();
	await settled(page);
	await page.mouse.up();
	await expect(page.locator('#field')).toBeFocused();
	expect(await got(page.locator('#field'))).toBe('mousedown mouseup click ');
	expect(await got(page.locator('#send'))).toBe('');
	expect(await scrolledTo(page)).toBe(0);
});

/**
 * After the play button: a label clear of the bar, for a text field 30
 * pixels tall that runs 20 pixels under it. Each records its clicks.
 */
async function labelled(page: Page, bar: { x: number; y: number; width: number }) {
	const left = bar.x + bar.width / 2 - 100;
	await page.evaluate(
		([top, left]) => {
			const label = document.createElement('label');
			label.id = 'label';
			label.htmlFor = 'named';
			label.textContent = 'Your name';
			label.style.cssText = `position:absolute;top:300px;left:${left}px;width:200px;height:30px`;
			const field = document.createElement('input');
			field.id = 'named';
			field.style.cssText = `position:absolute;top:${top}px;left:${left}px;width:200px;height:30px;margin:0;box-sizing:border-box`;
			for (const element of [label, field]) {
				element.dataset.got = '';
				element.addEventListener('click', () => (element.dataset.got += 'click '));
			}
			document.querySelector('showfm-play')!.closest('p')!.after(label, field);
		},
		[bar.y + 20 - 30, left]
	);
	return left + 20;
}

test('a pointer press on the label of a text field that runs under the mini-player gives the field the focus and the page stays', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	const x = await labelled(page, bar);
	await aKey(page);
	await page.mouse.click(x, 315);
	await expect(page.locator('#named')).toBeFocused();
	await settled(page);
	expect(await got(page.locator('#label'))).toBe('click ');
	expect(await got(page.locator('#named'))).toBe('click ');
	expect(await scrolledTo(page)).toBe(0);
});

test('the same press on the label while a held key repeats leaves the page where it is', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	const x = await labelled(page, bar);
	await page.mouse.move(x, 315);
	await page.mouse.down();
	// A held key says itself again and again between the press and its release.
	await page.keyboard.down('a');
	await page.keyboard.down('a');
	await page.keyboard.down('a');
	await page.mouse.up();
	await page.keyboard.up('a');
	await expect(page.locator('#named')).toBeFocused();
	await settled(page);
	expect(await got(page.locator('#label'))).toBe('click ');
	expect(await scrolledTo(page)).toBe(0);
});

test('a finger’s tap on the label of a text field that runs under the mini-player leaves the page where it is', async ({
	browser,
	browserName
}) => {
	const context = await browser.newContext({ hasTouch: true });
	const page = await context.newPage();
	const bar = await withBar(page, browserName, '');
	const x = await labelled(page, bar);
	await page.touchscreen.tap(x, 315);
	await expect(page.locator('#named')).toBeFocused();
	await settled(page);
	expect(await got(page.locator('#label'))).toBe('click ');
	expect(await scrolledTo(page)).toBe(0);
	await context.close();
});

test('a finger dragged up a text field that runs under the mini-player scrolls the page as a finger does, and Tab then scrolls the field clear', async ({
	browser,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'a finger’s drag can be sent to Chromium alone');
	const context = await browser.newContext({ hasTouch: true });
	const page = await context.newPage();
	const bar = await withBar(page, browserName, '');
	const x = await lowField(page, bar, 20);
	const client = await context.newCDPSession(page);
	const finger = (y: number) => [{ x, y, id: 1 }];
	await client.send('Input.dispatchTouchEvent', {
		type: 'touchStart',
		touchPoints: finger(bar.y - 3)
	});
	for (let step = 1; step <= 6; step++)
		await client.send('Input.dispatchTouchEvent', {
			type: 'touchMove',
			touchPoints: finger(bar.y - 3 - step * 10)
		});
	await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await settled(page);
	// The drag was a scroll: the field took no focus and nothing was pressed.
	expect(await page.evaluate(() => document.body.dataset.pointer)).toBe('touch');
	await expect(page.locator('#field')).not.toBeFocused();
	expect(await got(page.locator('#field'))).toBe('');
	expect(await got(page.locator('#send'))).toBe('');
	// Back to the top, and to the field by the keyboard: the press is over.
	await page.evaluate(() => scrollTo(0, 0));
	await page.locator('showfm-play [data-play]').focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('#field')).toBeFocused();
	await settled(page);
	expect(await scrolledTo(page)).toBe(28);
	await context.close();
});

test('an arrow key in a group of radio buttons scrolls the next radio clear of the mini-player', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	// Two radio buttons of one group after the play button: the first clear
	// of the bar, the second with its foot 20 pixels under the bar's head.
	await page.evaluate(
		([top, left]) => {
			const radios = ['first', 'second'].map((id, index) => {
				const radio = document.createElement('input');
				radio.type = 'radio';
				radio.name = 'choice';
				radio.id = id;
				radio.setAttribute('aria-label', id);
				radio.style.cssText = `position:absolute;top:${index ? top : 300}px;left:${left}px;width:20px;height:20px;margin:0`;
				return radio;
			});
			document
				.querySelector('showfm-play')!
				.closest('p')!
				.after(...radios);
		},
		[bar.y, bar.x + bar.width / 2]
	);
	expect(await foot(page.locator('#second'))).toBeCloseTo(bar.y + 20, 0);
	await page.locator('showfm-play [data-play]').focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('#first')).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(page.locator('#second')).toBeFocused();
	await expect(page.locator('#second')).toBeChecked();
	await settled(page);
	expect(await scrolledTo(page)).toBe(28);
	expect(await foot(page.locator('#second'))).toBeLessThanOrEqual(bar.y);
});

test('Shift+Tab back to a text field that runs under the mini-player scrolls it clear', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	await lowField(page, bar, 20);
	await page.locator('#send').evaluate((send) => {
		// A link after the two, clear of the bar, to come back from.
		const after = document.createElement('a');
		after.id = 'after';
		after.href = '#after';
		after.textContent = 'After';
		after.style.cssText = 'position:absolute;top:200px;left:20px';
		send.after(after);
		after.focus();
	});
	await page.keyboard.press('Shift+Tab');
	await expect(page.locator('#send')).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(page.locator('#field')).toBeFocused();
	await settled(page);
	expect(await foot(page.locator('#field'))).toBeLessThanOrEqual(bar.y);
});

test('Tab out of a frame the pointer went into scrolls the next stop clear of the mini-player', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	// A frame 40 pixels tall that runs 20 pixels under the bar, with a field
	// in it, and a button of the page 2 pixels under the frame.
	const left = bar.x + bar.width / 2 - 150;
	await page.evaluate(
		async ([top, left]) => {
			const frame = document.createElement('iframe');
			frame.id = 'frame';
			frame.title = 'A form in a frame';
			frame.srcdoc = '<body><input aria-label="In the frame">';
			frame.style.cssText = `position:absolute;top:${top}px;left:${left}px;width:300px;height:40px;border:0`;
			const send = document.createElement('button');
			send.id = 'send';
			send.textContent = 'Send';
			send.style.cssText = `position:absolute;top:${top + 42}px;left:${left}px;width:300px;height:30px;margin:0`;
			document.querySelector('showfm-play')!.closest('p')!.after(frame, send);
			// The frame's own styles are set as properties, which no policy
			// refuses: a frame made from `srcdoc` keeps the policy of its page.
			let field: HTMLInputElement | null | undefined;
			while (!(field = frame.contentDocument?.querySelector('input'))) {
				await new Promise(requestAnimationFrame);
			}
			frame.contentDocument!.body.style.margin = '0';
			field.style.cssText = 'width:280px;height:30px;margin:0;box-sizing:border-box';
		},
		[bar.y + 20 - 40, left]
	);
	const inside = page.frameLocator('#frame').locator('input');
	await expect(inside).toBeVisible();
	// A pointer's press on the page, then one in the frame's field: the page
	// hears nothing of the second, nor of the key that follows.
	await page.mouse.click(20, 300);
	await page.mouse.click(left + 20, bar.y - 12);
	await expect(inside).toBeFocused();
	await settled(page);
	expect(await scrolledTo(page)).toBe(0);
	await page.keyboard.press('Tab');
	await expect(page.locator('#send')).toBeFocused();
	await settled(page);
	expect(await foot(page.locator('#send'))).toBeLessThanOrEqual(bar.y);
	expect(await scrolledTo(page)).toBeGreaterThan(0);
});

/**
 * After the play button: a text field 30 pixels tall that runs 20 pixels
 * under the bar, and a button clear of the bar whose listener for `on`
 * gives the field the focus `after` milliseconds later.
 */
async function later(
	page: Page,
	bar: { x: number; y: number; width: number },
	on: string,
	after: number
) {
	const left = bar.x + bar.width / 2 - 100;
	await page.evaluate(
		([top, left, on, after]) => {
			const button = document.createElement('button');
			button.id = 'later';
			button.textContent = 'Later';
			button.style.cssText = `position:absolute;top:300px;left:${left}px;width:200px;height:30px;margin:0`;
			const field = document.createElement('input');
			field.id = 'then';
			field.setAttribute('aria-label', 'Then');
			field.style.cssText = `position:absolute;top:${top}px;left:${left}px;width:200px;height:30px;margin:0;box-sizing:border-box`;
			button.addEventListener(on, () => setTimeout(() => field.focus(), after));
			document.querySelector('showfm-play')!.closest('p')!.after(button, field);
		},
		[bar.y + 20 - 30, left, on, after] as const
	);
	return [left + 20, 315] as const;
}

test('a text field under the mini-player that a script gives the focus on a timer, when the pointer’s press is long over, is scrolled clear', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	const [x, y] = await later(page, bar, 'click', 600);
	await page.mouse.click(x, y);
	await expect(page.locator('#then')).toBeFocused();
	await settled(page);
	expect(await scrolledTo(page)).toBe(28);
	expect(await foot(page.locator('#then'))).toBeLessThanOrEqual(bar.y);
});

for (const [after, moved, what] of [
	[50, 0, 'is left where it is'],
	[600, 28, 'is scrolled clear']
] as const) {
	test(`a text field under the mini-player that takes the focus ${after} ms after the release of a press that gets no click ${what}`, async ({
		page,
		browserName
	}) => {
		const bar = await withBar(page, browserName, '');
		// The middle button: a press and a release, and no click.
		const [x, y] = await later(page, bar, 'pointerup', after);
		await page.mouse.click(x, y, { button: 'middle' });
		await expect(page.locator('#then')).toBeFocused();
		await settled(page);
		expect(await scrolledTo(page)).toBe(moved);
	});
}

test('Tab after the right button went down on the page, and before it is let go, scrolls the next stop clear of the mini-player', async ({
	page,
	browserName
}) => {
	const bar = await withBar(page, browserName, '');
	await lowField(page, bar, 20);
	// The browser's own menu comes at the press here; the page may never hear the release.
	await page.mouse.move(20, 300);
	await page.mouse.down({ button: 'right' });
	await settled(page);
	await page.locator('showfm-play [data-play]').focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('#field')).toBeFocused();
	await settled(page);
	expect(await foot(page.locator('#field'))).toBeLessThanOrEqual(bar.y);
	await page.mouse.up({ button: 'right' });
});

// ── The fall back markup, before the script loads or without it ───────
for (const [name, title] of [
	['the episode’s title', EPISODE.title],
	['a title with markup in it', `"><b>Bold</b> & 'quoted'`]
] as const) {
	test(`the fall back’s audio control is named with ${name}`, async ({ page }) => {
		const markup = renderEpisodeHTML({ ...EPISODE, title });
		// No script on the page: the fall back is all there is.
		await serveList(
			page,
			`<showfm-player episode="${EPISODE.id}">${markup}</showfm-player><showfm-play episode="${EPISODE.id}">${markup}</showfm-play>`,
			{},
			{ script: '' }
		);
		const controls = page.locator('audio');
		await expect(controls).toHaveCount(2);
		for (const control of await controls.all()) {
			await expect(control).toHaveAccessibleName(title);
			await expect(control).toHaveAttribute('preload', 'none');
		}
		// The title added nothing to the page but its words.
		await expect(page.locator('showfm-player b, showfm-play b')).toHaveCount(0);
		await expect(page.locator('showfm-player a')).toHaveText(title);
	});
}

// ── The player's own facade (v1.js on the page, no loader) ────────────
for (const [size, height] of [
	['standard', 252],
	['compact', 83]
] as const) {
	test(`the ${size} player’s own facade shows its whole sentence in a 320 window, at the height a page keeps for it`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await serveList(page, player(`load="click" size="${size}"`), {}, { width: 288 });
		const host = page.locator('showfm-player');
		await expect(host.getByRole('button', { name: 'Play podcast episode' })).toBeVisible();
		const words = [
			host.getByText('Play podcast episode', { exact: true }),
			host.getByText('Loads from show.fm when you press play')
		];
		for (const line of words) expect(await uncut(line)).toBe(true);
		expect((await host.boundingBox())!.height).toBe(height);
		expect(await noSidewaysScroll(page)).toBe(true);
		await expectNoAxeViolations(page);
		// The spacing of WCAG 1.4.12: still whole, and inside the card.
		await host.evaluate((element) => {
			const sheet = new CSSStyleSheet();
			sheet.replaceSync(
				'*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}'
			);
			element.shadowRoot!.adoptedStyleSheets = [...element.shadowRoot!.adoptedStyleSheets, sheet];
		});
		const card = (await host.boundingBox())!;
		for (const line of words) {
			expect(await uncut(line)).toBe(true);
			const box = (await line.boundingBox())!;
			expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
			expect(box.y + box.height).toBeLessThanOrEqual(card.y + card.height);
		}
		expect(await noSidewaysScroll(page)).toBe(true);
	});
}

// ── The click-to-load facade ──────────────────────────────────────────
/** A theme that outlines focus in the text's own colour, as WordPress's default theme does. */
const THEME_RING =
	'<style>:where(body :focus-visible){outline:2px dotted currentcolor;outline-offset:2px}body{background:#fcfcfc;color:#111}</style>';

const FACADES = {
	'the player': { markup: player('load="click"'), button: 'Play podcast episode' },
	'the compact player': {
		markup: player('load="click" size="compact"'),
		button: 'Play podcast episode'
	},
	'the episode list': {
		markup: list('load="click" style="--showfm-height:300px"'),
		button: 'Load episodes'
	},
	'the play button': { markup: play('load="click"'), button: 'Play podcast episode' },
	'the transcript': {
		markup: transcript(
			'load="click" style="--showfm-height:377px"',
			renderTranscriptHTML(conversationVtt().vtt)
		),
		button: 'Load transcript'
	}
} as const;

for (const [name, { markup, button }] of Object.entries(FACADES)) {
	for (const theme of ['light', 'dark'] as const) {
		test(`the facade of ${name} shows its own ring on a theme that outlines in the text’s colour, ${theme}`, async ({
			page
		}) => {
			await serveTranscript(page, markup.replace('load="click"', `load="click" theme="${theme}"`), {
				script: LOADER,
				head: THEME_RING
			});
			const target = page.getByRole('button', { name: button });
			await expect(target).toBeVisible();
			await page.locator('#after').evaluate((after) => {
				const before = document.createElement('a');
				before.href = '#';
				before.textContent = 'Before';
				document.body.prepend(before);
				before.focus();
				void after;
			});
			await page.keyboard.press('Tab');
			await expect(target).toBeFocused();
			const ring = await target.evaluate((element) => {
				const style = getComputedStyle(element);
				// What is drawn just outside the ring: the facade's card, or the page.
				let behind = 'rgb(255, 255, 255)';
				for (let at = element.parentElement; at; at = at.parentElement) {
					const colour = getComputedStyle(at).backgroundColor;
					if (!/rgba\(.*, 0\)|transparent/.test(colour)) {
						behind = colour;
						break;
					}
				}
				return {
					style: style.outlineStyle,
					width: parseFloat(style.outlineWidth),
					colour: style.outlineColor,
					fill: style.backgroundColor,
					behind
				};
			});
			expect(ring.style).toBe('solid');
			expect(ring.width).toBeGreaterThanOrEqual(2);
			// The ring stands 3 to 1 against what is around it.
			expect(contrast(ring.colour, ring.behind)).toBeGreaterThanOrEqual(3);
		});
	}

	test(`the facade of ${name} cuts none of its words in a 320 window`, async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 900 });
		// A column as narrow as a theme's content column leaves a block: 204 pixels.
		await serveTranscript(page, `<div style="width:204px">${markup}</div>`, {
			script: LOADER,
			width: 288
		});
		await expect(page.getByRole('button', { name: button })).toBeVisible();
		const cut = await page.evaluate(() =>
			[...document.querySelectorAll('[data-showfm-facade-ui] :is(b, small)')]
				.filter((words) => words.getClientRects().length && words.textContent)
				.filter(
					(words) =>
						words.scrollWidth > words.clientWidth + 1 ||
						getComputedStyle(words).textOverflow === 'ellipsis'
				)
				.map((words) => `${words.textContent}: ${words.scrollWidth} in ${words.clientWidth}`)
		);
		expect(cut).toEqual([]);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= document.documentElement.clientWidth
			)
		).toBe(true);
	});
}

for (const [name, { markup, button }, serve, loaded, first] of [
	['the episode list', FACADES['the episode list'], serveList, 'Episodes loaded', /^Play/],
	[
		'the transcript',
		FACADES['the transcript'],
		serveTranscript,
		'Transcript loaded',
		'Search transcript'
	]
] as const) {
	test(`the facade of ${name}, pressed by the keyboard: a status says it loaded and the focus goes to its first control`, async ({
		page
	}) => {
		if (serve === serveList) await serveList(page, markup, {}, { script: LOADER });
		else await serveTranscript(page, markup, { script: LOADER });
		const target = page.getByRole('button', { name: button });
		await expect(target).toBeVisible();
		await target.focus();
		await page.keyboard.press('Enter');
		// One polite status line of the element's own says it.
		const line = page.getByRole('status').filter({ hasText: loaded });
		await expect(line).toHaveCount(1, { timeout: 15_000 });
		await expect(line).toHaveText(loaded);
		await expect.poll(() => focused(page)).toMatch(first);
		// The facade has gone: nothing of it is left to hold the keyboard.
		await expect(page.locator('[data-showfm-facade-ui]')).toHaveCount(0);
	});
}

test('the facade of the transcript, pressed by a pointer: the focus goes to the transcript’s text, not into the search field', async ({
	page
}) => {
	await serveTranscript(page, FACADES['the transcript'].markup, { script: LOADER });
	const target = page.getByRole('button', { name: FACADES['the transcript'].button });
	await expect(target).toBeVisible();
	await target.click();
	const line = page.getByRole('status').filter({ hasText: 'Transcript loaded' });
	await expect(line).toHaveCount(1, { timeout: 15_000 });
	// A field with the focus raises a touch screen's keyboard over the text.
	await expect.poll(() => focused(page)).toBe('Transcript text');
	await expect(page.locator('[data-showfm-facade-ui]')).toHaveCount(0);
	// The keyboard goes on from there: one step back is the search field.
	await page.keyboard.press('Shift+Tab');
	await expect.poll(() => focused(page)).toBe('Search transcript');
});
