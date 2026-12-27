/**
 * The elements under a page's Content Security Policy, in Chromium, Firefox
 * and WebKit against the built files. Every policy here is a real response
 * header of the test page (policy.ts).
 *
 * For each element, in each state that brings CSS of its own: it is drawn
 * under a policy that allows no inline style exactly as it is with no
 * policy, and the browser refuses nothing of it; the same in a browser
 * without constructed style sheets when the script's tag carries a nonce;
 * and the CSS and its order inside each shadow root are the same both ways.
 * (The video's are in video.spec.ts and the booking form's in
 * booking.spec.ts, beside the pages those specs serve.)
 *
 * Then the cases of their own: the nonce a page declares in a <meta>, a
 * policy that is `default-src` alone, a browser with neither constructed
 * sheets nor a nonce, and the click-to-load loader's facade.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { renderTranscriptHTML } from '../../src/lib/fallback';
import { sampleEpisodes } from '../fixtures/episodes';
import { TRANSCRIPT_EPISODE_ID, conversationVtt } from '../fixtures/transcript';
import { API_ORIGIN, CLICK_LOADER, PAGE_ORIGIN, serveList } from './episodes-harness';
import {
	NONCE,
	STRICT,
	WITH_NONCE,
	drawn,
	nonceAttribute,
	strictProject,
	styleViolations,
	underPolicies,
	withoutConstructedSheets,
	type Served
} from './policy';
import { playerTranscriptReady, serveTranscript, transcriptReady } from './transcript-harness';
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
const readerPlayer = `<showfm-player episode="${TRANSCRIPT_EPISODE_ID}" api="${API_ORIGIN}" transcript="reader"></showfm-player>`;

const script = (served: Served) => `<script src="/player/v1.js"${nonceAttribute(served)}></script>`;
/** From now on the audio is one every engine plays (the playback spec's own). */
const playableAudio = (page: Page) =>
	page.route(/^https:\/\/(m\.cdn\.media|media\.example\.test)\/.*\.mp3/, (route) =>
		route.fulfill({
			contentType: 'audio/mpeg',
			headers: { 'access-control-allow-origin': '*', 'accept-ranges': 'none' },
			body: readFileSync(resolve(VIDEO_FIXTURE, 'audio.mp3'))
		})
	);
const ready = (page: Page, element: string, inside: string) =>
	page.waitForFunction(
		([element, inside]) => !!document.querySelector(element)?.shadowRoot?.querySelector(inside),
		[element, inside] as const
	);
/**
 * A page with a player, a list and a play button, each with its episodes'
 * answer. The player is asked for its own Play button: the play button is
 * named "Play" too until it knows its episode's title, and is ready only
 * then.
 */
const loaded = async (page: Page) => {
	await expect(
		page.locator('showfm-player').getByRole('button', { name: 'Play', exact: true })
	).toBeVisible();
	await ready(page, 'showfm-episodes', '.row');
	await ready(page, 'showfm-play', '[data-play]:not([aria-label="Play"])');
};

// ── Each element, in each state with CSS of its own ───────────────────
underPolicies('the standard player', async (page, served) => {
	await serveList(page, player(), {}, { csp: served.csp, script: script(served) });
	await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

underPolicies('the compact player', async (page, served) => {
	await serveList(page, player('size="compact"'), {}, { csp: served.csp, script: script(served) });
	await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

underPolicies('a player that could not load', async (page, served) => {
	await serveList(
		page,
		player('', `<a href="${EPISODE.links.listen}">Listen on show.fm</a>`),
		{ status: 'fail' },
		{ csp: served.csp, script: script(served) }
	);
	await expect(page.getByText('This episode can’t be played right now.')).toBeVisible();
});

underPolicies('the episode list', async (page, served) => {
	await serveList(page, list(), {}, { csp: served.csp, script: script(served) });
	await ready(page, 'showfm-episodes', '.row');
});

underPolicies('the minimal list', async (page, served) => {
	await serveList(page, list('variant="minimal"'), {}, { csp: served.csp, script: script(served) });
	await ready(page, 'showfm-episodes', '.row');
});

underPolicies('the list while it loads', async (page, served) => {
	await serveList(page, list(), { status: 'pending' }, { csp: served.csp, script: script(served) });
	await ready(page, 'showfm-episodes', '.sk-row');
});

underPolicies(
	'the play button and the mini-player it opens',
	async (page, served) => {
		// The audio says it plays and stays at its start, so nothing of the
		// bar moves between two pages.
		await page.addInitScript(() => {
			HTMLMediaElement.prototype.play = function () {
				this.dispatchEvent(new Event('play'));
				this.dispatchEvent(new Event('playing'));
				return Promise.resolve();
			};
		});
		await serveList(page, `<p>${play()}</p>`, {}, { csp: served.csp, script: script(served) });
		await ready(page, 'showfm-play', '[data-play]');
		await page.locator('showfm-play [data-play]').click();
		await expect(page.locator('showfm-mini-player section')).toBeVisible();
	},
	'style, .line > span'
);

underPolicies('the transcript', async (page, served) => {
	await serveTranscript(page, transcript(), { csp: served.csp, script: script(served) });
	await transcriptReady(page);
});

underPolicies('a player with its transcript panel open', async (page, served) => {
	await serveTranscript(
		page,
		`<showfm-player episode="${TRANSCRIPT_EPISODE_ID}" api="${API_ORIGIN}" transcript="open"></showfm-player>`,
		{ csp: served.csp, script: script(served) }
	);
	await playerTranscriptReady(page);
});

underPolicies('a player with its reader open', async (page, served) => {
	await serveTranscript(page, readerPlayer, { csp: served.csp, script: script(served) });
	await page.getByRole('button', { name: 'Transcript' }).click();
	await page.waitForFunction(
		() =>
			!!document
				.querySelector('showfm-player')
				?.shadowRoot?.querySelector('dialog[open] .rd-tr')
				?.shadowRoot?.querySelector('.line')
	);
});

// ── The nonce a page declares ─────────────────────────────────────────
test.describe('a browser without constructed sheets', () => {
	test.skip(() => strictProject(), 'these tests serve their own policies');

	test('takes the nonce of <meta property="csp-nonce"> when the script’s tag has none', async ({
		page,
		context
	}) => {
		const body = player() + list() + `<p>${play()}</p>`;
		const all = async (page: Page, csp?: string, head = '') => {
			await withoutConstructedSheets(page);
			await serveList(page, body, {}, { csp, head });
			await loaded(page);
		};
		await all(page);
		const strict = await context.newPage();
		const refused = await styleViolations(strict);
		await all(strict, WITH_NONCE, `<meta property="csp-nonce" nonce="${NONCE}">`);
		expect(await refused()).toEqual([]);
		// The <meta> is the one thing more on the page, and nothing is drawn of it.
		expect(await drawn(strict, 'style, meta')).toEqual(await drawn(page));
	});

	test('with no nonce under a policy that allows no inline style, loads and works without its styles', async ({
		page
	}) => {
		await withoutConstructedSheets(page);
		const refused = await styleViolations(page);
		await serveList(page, player(), {}, { csp: STRICT });
		await playableAudio(page);
		const button = page.getByRole('button', { name: 'Play', exact: true });
		await expect(button).toBeVisible();
		await expect.poll(async () => (await refused()).length).toBeGreaterThan(0);
		// The button is the browser's own, not the player's round one.
		expect(await button.evaluate((element) => getComputedStyle(element).borderRadius)).not.toBe(
			'50%'
		);
		// By the keyboard: without its styles the button is not where a pointer finds it in every engine.
		await button.press('Enter');
		await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
	});
});

// ── A policy that is `default-src` alone ──────────────────────────────
test('the elements are drawn under `default-src` with no `style-src` as they are with no policy', async ({
	page,
	context
}) => {
	test.skip(strictProject(), 'this test serves its own policy');
	const body = player() + list() + `<p>${play()}</p>`;
	const all = async (page: Page, csp?: string) => {
		await serveList(page, body, {}, { csp });
		await loaded(page);
	};
	await all(page);
	const strict = await context.newPage();
	const refused = await styleViolations(strict);
	// Styles fall to `default-src`: the page's own origin and its own inline
	// styles. The API, the audio and the artwork have directives of their own.
	await all(
		strict,
		"default-src 'self' {own}; connect-src https:; media-src https:; img-src https: data:"
	);
	expect(await refused()).toEqual([]);
	expect(await drawn(strict)).toEqual(await drawn(page));
});

// ── The click-to-load loader's facade ─────────────────────────────────
const FACADES = {
	'the player': player('load="click"'),
	'the compact player': player('load="click" size="compact"'),
	'the episode list': list('load="click" style="--showfm-height:300px"'),
	'the play button': `<p>${play('load="click"')}</p>`,
	'the transcript': transcript(
		'load="click" style="--showfm-height:377px"',
		renderTranscriptHTML(conversationVtt().vtt)
	)
} as const;
const loader = (served: Served) =>
	`<script data-src="${PAGE_ORIGIN}/player/v1.js"${nonceAttribute(served)}>${CLICK_LOADER}</script>`;
const facades = async (page: Page, served: Served) => {
	await serveList(
		page,
		Object.values(FACADES).join(''),
		{},
		{ csp: served.csp, script: loader(served) }
	);
	await expect(page.getByRole('button', { name: 'Load transcript' })).toBeVisible();
};

test.describe('the click-to-load facades, and a page’s policy on styles', () => {
	test.skip(() => strictProject(), 'these tests serve their own policies');

	test('are drawn by the loader’s nonce as they are with no policy, in the <style> element they always had', async ({
		page,
		context
	}) => {
		await facades(page, {});
		const strict = await context.newPage();
		const refused = await styleViolations(strict);
		await facades(strict, { csp: WITH_NONCE, nonce: NONCE });
		expect(await refused()).toEqual([]);
		expect(await drawn(strict)).toEqual(await drawn(page));
		for (const one of [page, strict]) {
			expect(
				await one.evaluate(() => [
					// The test page's own, and the loader's.
					document.head.querySelectorAll('style').length,
					document.adoptedStyleSheets.length
				])
			).toEqual([2, 0]);
		}
	});

	test('are drawn when the page refuses the loader’s <style>: the document adopts its rules instead', async ({
		page,
		context
	}) => {
		await facades(page, {});
		const strict = await context.newPage();
		const refused = await styleViolations(strict);
		// A loader a page allows by its hash has no nonce to give its <style>.
		await facades(strict, { csp: STRICT });
		expect(await drawn(strict)).toEqual(await drawn(page));
		// The one <style> that was tried is the one thing the browser refused.
		await expect.poll(refused).toEqual(['style-src-elem inline']);
		expect(await strict.evaluate(() => document.adoptedStyleSheets.length)).toBe(1);
		// With no policy nothing is adopted: the facade's rules stay where they were.
		expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
	});

	test('a pressed facade loads its element, drawn under the same policy as it is with none', async ({
		page,
		context
	}) => {
		const pressed = async (page: Page, served: Served) => {
			await facades(page, served);
			await page.getByRole('button', { name: 'Load episodes' }).click();
			await ready(page, 'showfm-episodes', '.row');
		};
		await pressed(page, {});
		const strict = await context.newPage();
		const refused = await styleViolations(strict);
		await pressed(strict, { csp: STRICT });
		expect(await drawn(strict)).toEqual(await drawn(page));
		await expect.poll(refused).toEqual(['style-src-elem inline']);
	});
});

// ── An element moved to another document ──────────────────────────────
// A page moves an element into a frame's document, as it would into a
// Document Picture-in-Picture window. A constructed sheet serves the
// document it was made in, so the element is given its CSS again where it
// now is.
test.describe('an element moved to another document', () => {
	test.skip(() => strictProject(), 'these tests serve their own policies');

	type Kept = { kept: Record<string, CSSStyleSheet[]> };
	/** Names the page's `tag` elements "<tag>-0", "<tag>-1" and so on, and keeps the sheets each root adopts now. */
	const named = (page: Page, tag: string) =>
		page.evaluate((tag) => {
			const kept = ((window as unknown as Kept).kept ??= {});
			document.querySelectorAll(tag).forEach((element, index) => {
				element.id = `${tag}-${index}`;
				kept[element.id] = [...element.shadowRoot!.adoptedStyleSheets];
			});
		}, tag);
	/**
	 * Where the element is; what its root adopts, each sheet by the start of
	 * its first rule, and whether they are the very sheets it had when it was
	 * named; and how its first button is drawn.
	 */
	const look = (page: Page, id: string) =>
		page.evaluate((id) => {
			const frame = document.querySelector('iframe');
			const element = (document.getElementById(id) ?? frame!.contentDocument!.getElementById(id))!;
			const view = element.ownerDocument.defaultView!;
			const root = element.shadowRoot!;
			const button = root.querySelector('button');
			const drawn = button && view.getComputedStyle(button);
			const kept = (window as unknown as Kept).kept[id];
			const adopted = [...root.adoptedStyleSheets];
			return {
				inFrame: element.ownerDocument !== document,
				sheets: adopted.map((sheet) => sheet.cssRules[0]?.cssText.slice(0, 40) ?? ''),
				asKept:
					adopted.length === kept.length && kept.every((sheet, index) => sheet === adopted[index]),
				styles: root.querySelectorAll('style').length,
				button: drawn
					? ['border-top-left-radius', 'background-color', 'width', 'height', 'cursor']
							.map((property) => drawn.getPropertyValue(property))
							.join(' ')
					: ''
			};
		}, id);
	/**
	 * Moves the element into the page's frame, which is made first if it is
	 * not there: as wide as the window, its body styled as the page's is, so
	 * that an element is as wide there and has the same font.
	 */
	const move = (page: Page, id: string) =>
		page.evaluate(async (id) => {
			let frame = document.querySelector('iframe');
			if (!frame) {
				frame = document.createElement('iframe');
				frame.style.cssText =
					'position:absolute;left:0;top:700px;width:100vw;height:600px;border:0';
				document.body.append(frame);
				// A frame's first document is settled a moment after the frame is in the page.
				await new Promise((done) => setTimeout(done, 100));
				const page = getComputedStyle(document.body);
				frame.contentDocument!.body.style.cssText = `margin:0;padding:${page.padding};width:${page.width};box-sizing:border-box;font-family:${page.fontFamily}`;
			}
			frame.contentDocument!.body.append(document.getElementById(id)!);
		}, id);
	/** Waits until the element's first button is drawn as `button` says: an element measures itself, or draws itself again, where it now is. */
	const settledAs = (page: Page, id: string, button: string) =>
		expect.poll(async () => (await look(page, id)).button, id).toBe(button);
	const errorsOf = (page: Page) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(String(error)));
		return errors;
	};
	const PLAYER = 'showfm-player-0';

	for (const [name, csp] of [
		['no policy', undefined],
		['a policy that allows no inline style', STRICT]
	] as const) {
		test(`a player moved into a frame’s document under ${name} is drawn as it was, and its reader opens there`, async ({
			page
		}) => {
			const errors = errorsOf(page);
			const refused = await styleViolations(page);
			await serveTranscript(page, readerPlayer, { csp });
			await page.getByRole('button', { name: 'Transcript' }).waitFor();
			await named(page, 'showfm-player');
			const before = await look(page, PLAYER);
			expect(before.sheets.length).toBeGreaterThan(0);
			await move(page, PLAYER);
			await settledAs(page, PLAYER, before.button);
			const after = await look(page, PLAYER);
			expect(after.inFrame).toBe(true);
			expect(after.sheets).toEqual(before.sheets);
			expect(after.styles).toBe(0);
			// They are sheets of the frame's document, not the page's.
			expect(after.asKept).toBe(false);
			const frame = page.frameLocator('iframe');
			await frame.getByRole('button', { name: 'Transcript' }).click();
			await expect(frame.locator('dialog')).toHaveJSProperty('open', true);
			// The reader brought CSS of its own, and the player's is still there.
			const open = await look(page, PLAYER);
			expect(open.sheets.length).toBeGreaterThan(before.sheets.length);
			expect(open.sheets).toEqual(expect.arrayContaining(before.sheets));
			expect(errors).toEqual([]);
			expect(await refused()).toEqual([]);
		});
	}

	test('a player moved to a frame’s document and back has the sheets it had, and its reader opens', async ({
		page
	}) => {
		const errors = errorsOf(page);
		await serveTranscript(page, readerPlayer, {});
		await page.getByRole('button', { name: 'Transcript' }).waitFor();
		await named(page, 'showfm-player');
		const before = await look(page, PLAYER);
		await move(page, PLAYER);
		expect((await look(page, PLAYER)).inFrame).toBe(true);
		await page.evaluate(
			(id) =>
				document.body.prepend(
					document.querySelector('iframe')!.contentDocument!.getElementById(id)!
				),
			PLAYER
		);
		const after = await look(page, PLAYER);
		expect(after.inFrame).toBe(false);
		expect(after.sheets).toEqual(before.sheets);
		expect(after.asKept).toBe(true);
		expect(after.button).toBe(before.button);
		await page.getByRole('button', { name: 'Transcript' }).click();
		await expect(page.locator('dialog')).toHaveJSProperty('open', true);
		expect(errors).toEqual([]);
	});

	test('of two players, the one that moves is drawn as it was and the one that stays keeps its sheets', async ({
		page
	}) => {
		const errors = errorsOf(page);
		await serveTranscript(page, readerPlayer + readerPlayer, {});
		await expect(page.getByRole('button', { name: 'Transcript' })).toHaveCount(2);
		await named(page, 'showfm-player');
		const [stays, moves] = ['showfm-player-0', 'showfm-player-1'];
		const before = { stays: await look(page, stays), moves: await look(page, moves) };
		await move(page, moves);
		await settledAs(page, moves, before.moves.button);
		const moved = await look(page, moves);
		expect(moved.inFrame).toBe(true);
		expect(moved.sheets).toEqual(before.moves.sheets);
		const stayed = await look(page, stays);
		expect(stayed.asKept).toBe(true);
		expect(stayed.button).toBe(before.stays.button);
		// Each one's reader opens where it is.
		const frame = page.frameLocator('iframe');
		await frame.getByRole('button', { name: 'Transcript' }).click();
		await expect(frame.locator('dialog')).toHaveJSProperty('open', true);
		await page.getByRole('button', { name: 'Transcript' }).click();
		await expect(page.locator('dialog')).toHaveJSProperty('open', true);
		expect(errors).toEqual([]);
	});

	test('a list and a play button moved into a frame’s document are drawn as they were', async ({
		page
	}) => {
		const errors = errorsOf(page);
		await serveList(page, list() + `<p>${play()}</p>`);
		await ready(page, 'showfm-episodes', '.row');
		await ready(page, 'showfm-play', '[data-play]');
		await named(page, 'showfm-episodes');
		await named(page, 'showfm-play');
		for (const id of ['showfm-episodes-0', 'showfm-play-0']) {
			const before = await look(page, id);
			expect(before.sheets.length, id).toBeGreaterThan(0);
			expect(before.button, id).not.toBe('');
			await move(page, id);
			await settledAs(page, id, before.button);
			const after = await look(page, id);
			expect(after.inFrame, id).toBe(true);
			expect(after.sheets, id).toEqual(before.sheets);
			expect(after.styles, id).toBe(0);
		}
		expect(errors).toEqual([]);
	});
});

// ── Sheets of the page's own on an element's root ─────────────────────
test('a root that also adopts sheets of the page’s own keeps the element’s in their order, and the page’s in theirs', async ({
	page
}) => {
	test.skip(strictProject(), 'this test reads one page of its own');
	await serveTranscript(page, readerPlayer, {});
	await page.getByRole('button', { name: 'Transcript' }).waitFor();
	/**
	 * The root's sheets, each by the start of its first rule. The page's own
	 * two are named by a rule in them ("page-before", "page-after"): a name
	 * kept on the script's object for a sheet would go with that object,
	 * which no script holds on to between two readings.
	 */
	const sheets = () =>
		page.evaluate(() =>
			[...document.querySelector('showfm-player')!.shadowRoot!.adoptedStyleSheets].map(
				(sheet) => sheet.cssRules[0]?.cssText.slice(0, 40) ?? ''
			)
		);
	const ofThePage = (sheet: string) => sheet.startsWith('page-');
	const own = await sheets();
	expect(own.length).toBeGreaterThan(1);
	// One of the page's before the element's, one after.
	await page.evaluate(() => {
		const root = document.querySelector('showfm-player')!.shadowRoot!;
		const [before, after] = ['page-before', 'page-after'].map((name) => {
			const sheet = new CSSStyleSheet();
			sheet.replaceSync(`${name}{}`);
			return sheet;
		});
		root.adoptedStyleSheets = [before, ...root.adoptedStyleSheets, after];
	});
	await page.getByRole('button', { name: 'Transcript' }).click();
	await expect(page.locator('dialog')).toHaveJSProperty('open', true);
	const open = await sheets();
	// The reader's frame stands before the player's own CSS, as its <style> element did.
	const reader = open.filter((sheet) => !own.includes(sheet) && !ofThePage(sheet));
	expect(reader.length).toBeGreaterThan(0);
	expect(open.indexOf(reader[0])).toBe(1);
	expect(open.filter((sheet) => own.includes(sheet))).toEqual(own);
	expect(open[0]).toMatch(/^page-before\b/);
	expect(open.at(-1)).toMatch(/^page-after\b/);
});
