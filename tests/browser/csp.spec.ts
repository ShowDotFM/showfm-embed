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
			await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
			await ready(page, 'showfm-episodes', '.row');
			await ready(page, 'showfm-play', '[data-play]');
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
		expect((await refused()).length).toBeGreaterThan(0);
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
		await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
		await ready(page, 'showfm-episodes', '.row');
		await ready(page, 'showfm-play', '[data-play]');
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
		expect(await refused()).toEqual(['style-src-elem inline']);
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
		expect(await refused()).toEqual(['style-src-elem inline']);
	});
});
