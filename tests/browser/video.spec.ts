/**
 * Video and audio playback in real browsers: Chromium, Firefox and WebKit
 * (playwright.config.ts runs this spec in all three). The built v1.js plays
 * a tiny HLS package made by ffmpeg in the global setup (video-fixture.ts),
 * served with the MP3 and a mock API through request routing.
 *
 * All three play with hls.js, which the player loads from its lazy chunk
 * on the first play. Chromium plays HLS itself, but without the subtitles
 * or the renditions, so the player gives it hls.js too; only Apple's player
 * (Safari, iOS) plays natively, which the engine tests stand in for.
 *
 * Covered: an audio episode exactly as before; the poster and nothing
 * fetched before play; the height contract; keyboard-only use; captions on
 * and off, remembered; quality switching; full screen; the fall back to the
 * MP3 when the playlist 404s; reduced motion; a phone width; the fluid
 * layout of the Svelte entry; one press of a `load="click"` facade playing
 * the video; the reader opened from the video's controls; Report in the
 * compact player, at its contract heights; another episode in the same
 * Svelte-entry player after a fall back; axe throughout.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { episodePayload } from '../fixtures/episode';
import { expectNoAxeViolations } from './axe';
import {
	NONCE,
	STRICT,
	WITH_NONCE,
	drawn,
	nonceAttribute,
	pageHeaders,
	styleViolations,
	underPolicies,
	withoutConstructedSheets
} from './policy';
import { VIDEO_FIXTURE } from './video-fixture';

const PAGE_ORIGIN = 'https://host.example.test';
const API_ORIGIN = 'https://api.example.test';
const VIDEO_ORIGIN = 'https://v.cdn.media';
const AUDIO_URL = 'https://m.cdn.media/fixture/audio.mp3';
const TRANSCRIPT_URL = 'https://m.cdn.media/fixture/transcript.vtt';
const TRANSCRIPT_VTT = 'WEBVTT\n\n00:00.000 --> 00:03.000\n<v Maya>Hello there.</v>\n';
const REPORT_URL =
	'https://test-signal.show.fm/content-reports/11111111-2222-4333-8444-555555555555';
const DIST = fileURLToPath(new URL('../../dist/cdn/', import.meta.url));

const AUDIO_ID = '11111111-2222-4333-8444-555555555555';
const VIDEO_ID = '22222222-3333-4444-8555-666666666666';
const BROKEN_ID = '33333333-4444-4555-8666-777777777777';
const UNBRANDED_ID = '44444444-5555-4666-8777-888888888888';

const TYPES: Record<string, string> = {
	m3u8: 'application/vnd.apple.mpegurl',
	ts: 'video/mp2t',
	vtt: 'text/vtt',
	mp3: 'audio/mpeg',
	jpg: 'image/jpeg',
	js: 'text/javascript'
};
const typeOf = (path: string) => TYPES[path.split('.').pop() ?? ''] ?? 'application/octet-stream';

function payload(id: string) {
	const base = episodePayload({ branded: id !== UNBRANDED_ID });
	const video =
		id === AUDIO_ID
			? undefined
			: {
					url:
						id === BROKEN_ID
							? `${VIDEO_ORIGIN}/missing/master.m3u8`
							: `${VIDEO_ORIGIN}/fixture/master.m3u8`,
					poster_url: `${VIDEO_ORIGIN}/fixture/poster.jpg`,
					width: 640,
					height: 360,
					captions: true
				};
	return {
		...base,
		id,
		audio: { ...base.audio, url: AUDIO_URL, duration_seconds: 6 },
		video,
		links: { ...base.links, report: REPORT_URL },
		// Offered only where the element asks for it (transcript="reader").
		transcript: { url: TRANSCRIPT_URL, type: 'text/vtt' }
	};
}

interface Served {
	requests: string[];
}

/**
 * Serves the host page with v1.js and its chunks, the API, the HLS package
 * and the MP3. `apple` makes the page look like Apple's player: native HLS
 * and AirPlay's event.
 */
async function serve(
	page: Page,
	body: string,
	{ width = 640, apple = false, csp }: { width?: number; apple?: boolean; csp?: string } = {}
): Promise<Served> {
	const served: Served = { requests: [] };
	if (apple) {
		await page.addInitScript(() => {
			const canPlayType = HTMLMediaElement.prototype.canPlayType;
			HTMLMediaElement.prototype.canPlayType = function (type: string) {
				return /mpegurl/i.test(type) ? 'maybe' : canPlayType.call(this, type);
			};
			Object.assign(window, { WebKitPlaybackTargetAvailabilityEvent: class {} });
		});
	}
	await page.route(`${PAGE_ORIGIN}/**`, (route) => {
		const path = new URL(route.request().url()).pathname;
		const player = /^\/player\/(v1\.js|chunks\/[\w-]+\.js|locales\/\w+\.js)$/.exec(path);
		if (player) {
			served.requests.push(path);
			return route.fulfill({
				body: readFileSync(resolve(DIST, player[1])),
				contentType: 'text/javascript'
			});
		}
		const harness = /^\/(harness|styles-harness)\/([\w.-]+\.(js|css))$/.exec(path);
		if (harness) {
			return route.fulfill({
				body: readFileSync(resolve(VIDEO_FIXTURE, harness[1], harness[2])),
				contentType: harness[3] === 'css' ? 'text/css' : 'text/javascript'
			});
		}
		const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;padding:16px;width:${width}px;box-sizing:border-box;font-family:sans-serif}</style></head><body>${body}</body></html>`;
		return route.fulfill({ contentType: 'text/html', headers: pageHeaders(html, csp), body: html });
	});
	await page.route(`${API_ORIGIN}/**`, (route) => {
		const id = new URL(route.request().url()).pathname.split('/').pop()!;
		return route.fulfill({
			contentType: 'application/json',
			headers: { 'access-control-allow-origin': '*' },
			body: JSON.stringify({ data: payload(id) })
		});
	});
	await page.route(`${VIDEO_ORIGIN}/**`, (route) => {
		const url = new URL(route.request().url());
		served.requests.push(url.href);
		const headers = { 'access-control-allow-origin': '*' };
		if (!url.pathname.startsWith('/fixture/')) {
			return route.fulfill({ status: 404, headers, body: 'Not found' });
		}
		const file = resolve(VIDEO_FIXTURE, url.pathname.slice('/fixture/'.length));
		return route.fulfill({ headers, contentType: typeOf(file), body: readFileSync(file) });
	});
	await page.route('https://m.cdn.media/**', (route) => {
		const url = new URL(route.request().url());
		served.requests.push(url.href);
		if (url.href === TRANSCRIPT_URL) {
			return route.fulfill({
				headers: { 'access-control-allow-origin': '*' },
				contentType: 'text/vtt',
				body: TRANSCRIPT_VTT
			});
		}
		return route.fulfill({
			headers: { 'access-control-allow-origin': '*', 'accept-ranges': 'none' },
			contentType: 'audio/mpeg',
			body: readFileSync(resolve(VIDEO_FIXTURE, 'audio.mp3'))
		});
	});
	await page.route('https://media.example.test/**', (route) =>
		route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
	);
	await page.goto(`${PAGE_ORIGIN}/`);
	return served;
}

const element = (id: string, extra = '') =>
	`<showfm-player episode="${id}" api="${API_ORIGIN}" style="display:block;min-height:291px" ${extra}></showfm-player><script src="/player/v1.js"></script>`;

/** The name of the focused element, inside shadow roots. */
async function focusedName(page: Page): Promise<string> {
	return page.evaluate(() => {
		let active = document.activeElement;
		while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
		return active?.getAttribute('aria-label') ?? active?.textContent?.trim() ?? '';
	});
}

/**
 * Tab, as a keyboard user does, until the control named `name` has focus:
 * forwards first, then backwards (Firefox does not wrap round the page).
 */
async function tabTo(page: Page, name: string | RegExp) {
	const matches = (current: string) =>
		typeof name === 'string' ? current === name : name.test(current);
	for (const key of ['Tab', 'Shift+Tab']) {
		for (let presses = 0; presses < 30; presses++) {
			if (matches(await focusedName(page))) return;
			await page.keyboard.press(key);
		}
	}
	throw new Error(`Tab never reached ${name}`);
}

/**
 * Headless Firefox on a machine with no sound server reports any unmuted
 * stream as undecodable (muted, it plays). There the test first presses the
 * player's own Mute, which carries to the MP3 when the player falls back.
 */
async function quietForFirefox(page: Page, browserName: string) {
	if (browserName !== 'firefox') return;
	const player = page.locator('showfm-player');
	await player.getByRole('button', { name: 'Mute', exact: true }).click();
	await expect(player.getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
}

/** The player's media element, whichever it is. */
function media(page: Page, tag: 'video' | 'audio') {
	// In the element, or on the Svelte entry's page (#app).
	return page.locator(`showfm-player ${tag}, #app ${tag}`);
}

async function mediaState(page: Page, tag: 'video' | 'audio') {
	return media(page, tag).evaluate((node) => {
		const element = node as HTMLMediaElement;
		let reached = 0;
		for (let range = 0; range < element.played.length; range++) {
			reached = Math.max(reached, element.played.end(range));
		}
		return {
			paused: element.paused,
			time: element.currentTime,
			reached,
			error: element.error?.code
		};
	});
}

/**
 * Waits for the player's media to play past `seconds`. On a timeout the
 * failure carries the media's and the player's state, to tell a stall from
 * a refused play() or a fall back.
 */
async function played(page: Page, tag: 'video' | 'audio', seconds = 0.2) {
	try {
		await expect
			// How far it has played, not where it is: headless WebKit, with no
			// sound to keep time by, can run a six-second clip to its end
			// between two looks, and the player then rewinds to the start.
			.poll(async () => (await mediaState(page, tag)).reached, { timeout: 15_000 })
			.toBeGreaterThan(seconds);
	} catch (error) {
		// A page whose media pipeline has hung answers nothing: say so within
		// the test's budget, rather than wait for its timeout and lose this.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const silent = new Promise<string>((resolve) => {
			timer = setTimeout(() => resolve('the page stopped answering'), 5_000);
		});
		const evaluated = page.evaluate((tag) => {
			const host = document.querySelector('showfm-player');
			const root: ParentNode = host?.shadowRoot ?? document;
			const node = root.querySelector(tag) as HTMLMediaElement | null;
			return {
				paused: node?.paused,
				readyState: node?.readyState,
				networkState: node?.networkState,
				error: node?.error?.message,
				src: node?.currentSrc,
				buffered: node && node.buffered.length ? node.buffered.end(0) : 0,
				play: root.querySelector('[part="play"]')?.getAttribute('aria-label'),
				status: [...root.querySelectorAll('[role="status"]')].map((el) => el.textContent),
				card: root.querySelector('[part="error"]')?.textContent?.trim()
			};
		}, tag);
		const state = await Promise.race([evaluated, silent]).finally(() => clearTimeout(timer));
		throw new Error(`${tag} never played: ${JSON.stringify(state)}\n${String(error)}`);
	}
}

test.describe('an audio episode', () => {
	test('is the audio player as before, played by keyboard alone, with the play tagged', async ({
		page,
		browserName
	}) => {
		const served = await serve(page, element(AUDIO_ID));
		const player = page.locator('showfm-player');
		await expect(player.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
		await quietForFirefox(page, browserName);
		await expect(page.locator('showfm-player video')).toHaveCount(0);
		expect(served.requests.some((path) => path.includes('/chunks/video-'))).toBe(false);
		expect(await player.evaluate((host) => host.getBoundingClientRect().height)).toBe(291);
		await tabTo(page, 'Play');
		await page.keyboard.press('Enter');
		await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeFocused();
		await played(page, 'audio', 0.3);
		expect(served.requests).toContain(`${AUDIO_URL}?src=embed`);
		await page.keyboard.press('Enter');
		await expect.poll(async () => (await mediaState(page, 'audio')).paused).toBe(true);
	});

	test('offers Report in its More menu, by keyboard', async ({ page }) => {
		await serve(page, element(AUDIO_ID));
		const player = page.locator('showfm-player');
		await tabTo(page, 'More options');
		await page.keyboard.press('Enter');
		const report = player.getByRole('link', { name: 'Report this episode', exact: true });
		await expect(report).toBeVisible();
		await expect(report).toHaveAttribute('href', REPORT_URL);
		await expectNoAxeViolations(page);
	});
});

test.describe('a video episode', () => {
	test('shows the poster at the contract height and fetches no video before play', async ({
		page
	}) => {
		const served = await serve(page, element(VIDEO_ID));
		const video = media(page, 'video');
		await expect(video).toHaveAttribute('poster', `${VIDEO_ORIGIN}/fixture/poster.jpg`);
		const player = page.locator('showfm-player');
		expect(await player.evaluate((host) => host.getBoundingClientRect().height)).toBe(291);
		await page.waitForTimeout(300);
		expect(
			served.requests.filter((url) => url.startsWith(VIDEO_ORIGIN) && !url.endsWith('.jpg'))
		).toEqual([]);
		expect(served.requests.some((path) => path.includes('/chunks/hls-'))).toBe(false);
		expect(await video.evaluate((node) => (node as HTMLVideoElement).paused)).toBe(true);
		await expectNoAxeViolations(page);
	});

	test('keeps the unbranded height too', async ({ page }) => {
		await serve(
			page,
			`<showfm-player episode="${UNBRANDED_ID}" api="${API_ORIGIN}" credit="off" style="display:block;min-height:252px"></showfm-player><script src="/player/v1.js"></script>`
		);
		await expect(media(page, 'video')).toHaveCount(1);
		const player = page.locator('showfm-player');
		expect(await player.evaluate((host) => host.getBoundingClientRect().height)).toBe(252);
	});

	test('plays and pauses by keyboard alone', async ({ page }) => {
		await serve(page, element(VIDEO_ID));
		const player = page.locator('showfm-player');
		await expect(media(page, 'video')).toHaveCount(1);
		await tabTo(page, 'Play');
		await page.keyboard.press('Enter');
		await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeFocused();
		await played(page, 'video', 0.5);
		await expect(player.getByRole('status').first()).toHaveText('Playing');
		await page.keyboard.press('Enter');
		await expect.poll(async () => (await mediaState(page, 'video')).paused).toBe(true);
		// Skip forward and back, by keyboard, as on the audio player.
		const before = (await mediaState(page, 'video')).time;
		await tabTo(page, 'Forward 30 seconds');
		await page.keyboard.press('Enter');
		await expect.poll(async () => (await mediaState(page, 'video')).time).toBeGreaterThan(before);
	});

	test('turns captions on and off by keyboard, and remembers the choice', async ({ page }) => {
		await serve(page, element(VIDEO_ID));
		const player = page.locator('showfm-player');
		await expect(media(page, 'video')).toHaveCount(1);
		const captions = player.getByRole('button', { name: 'Captions', exact: true });
		await expect(captions).toHaveAttribute('aria-pressed', 'false');
		await tabTo(page, 'Play');
		await page.keyboard.press('Enter');
		await played(page, 'video');
		await tabTo(page, 'Captions');
		await page.keyboard.press('Enter');
		await expect(captions).toHaveAttribute('aria-pressed', 'true');
		const showing = () =>
			media(page, 'video').evaluate((node) =>
				Array.from((node as HTMLVideoElement).textTracks).some(
					(track) => track.mode === 'showing' && (track.activeCues?.length ?? 0) > 0
				)
			);
		await expect.poll(showing, { timeout: 15_000 }).toBe(true);
		await page.keyboard.press('Enter');
		await expect(captions).toHaveAttribute('aria-pressed', 'false');
		await expect.poll(showing).toBe(false);
		await page.keyboard.press('Enter');
		await page.reload();
		await expect(
			page.locator('showfm-player').getByRole('button', { name: 'Captions', exact: true })
		).toHaveAttribute('aria-pressed', 'true');
	});

	test('falls back to the MP3, tagged, with a notice, when the playlist 404s', async ({
		page,
		browserName
	}) => {
		const served = await serve(page, element(BROKEN_ID));
		const player = page.locator('showfm-player');
		await expect(media(page, 'video')).toHaveCount(1);
		await quietForFirefox(page, browserName);
		await tabTo(page, 'Play');
		await page.keyboard.press('Enter');
		await expect(player.locator('[part="subtitle"]')).toHaveText(
			'The video can’t play right now. Here’s the audio.'
		);
		await expect(media(page, 'video')).toHaveCount(0);
		await played(page, 'audio');
		expect(served.requests).toContain(`${AUDIO_URL}?src=embed`);
		expect(served.requests).toContain(`${VIDEO_ORIGIN}/missing/master.m3u8`);
		await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
		await expectNoAxeViolations(page);
	});

	test('respects reduced motion: nothing plays by itself, and the stage does not animate', async ({
		page
	}) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await serve(page, element(VIDEO_ID));
		await expect(media(page, 'video')).toHaveCount(1);
		await page.waitForTimeout(500);
		const state = await media(page, 'video').evaluate((node) => {
			const video = node as HTMLVideoElement;
			return { paused: video.paused, autoplay: video.autoplay, time: video.currentTime };
		});
		expect(state).toEqual({ paused: true, autoplay: false, time: 0 });
		// The chips on the stage, in the player's tree and the controls' own.
		const moving = await page.locator('showfm-player').evaluate((host) => {
			const stage = host.shadowRoot!.querySelector('.video-stage')!;
			const controls = [
				...stage.querySelectorAll('button, summary'),
				...[...stage.querySelectorAll('.video-bar > div')].flatMap((div) => [
					...(div.shadowRoot?.querySelectorAll('button') ?? [])
				])
			];
			return controls
				.filter((control) => {
					const style = getComputedStyle(control);
					return (
						style.animationName !== 'none' ||
						style.transitionDuration.split(',').some((duration) => parseFloat(duration) > 0)
					);
				})
				.map((control) => control.getAttribute('aria-label'));
		});
		expect(moving).toEqual([]);
	});

	test('fits a phone: every control on the player, nothing wider than it', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await serve(page, element(VIDEO_ID), { width: 320 });
		await expect(media(page, 'video')).toHaveCount(1);
		// Every chip the stage can carry: Quality appears once the playlist is in.
		await page.locator('showfm-player').getByRole('button', { name: 'Play', exact: true }).click();
		await expect(
			page.locator('showfm-player').getByRole('button', { name: /^Quality/ })
		).toBeVisible();
		const overflow = await page.locator('showfm-player').evaluate((host) => {
			const root = host.shadowRoot!;
			const box = root.querySelector('.player')!.getBoundingClientRect();
			const controls = [
				...root.querySelectorAll('button, a, summary'),
				...[...root.querySelectorAll('.video-bar > div')].flatMap((div) => [
					...(div.shadowRoot?.querySelectorAll('button') ?? [])
				])
			];
			return controls
				.filter((control) => {
					const rect = control.getBoundingClientRect();
					return rect.width && (rect.left < box.left - 0.5 || rect.right > box.right + 0.5);
				})
				.map((control) => control.getAttribute('aria-label') ?? control.textContent?.trim());
		});
		expect(overflow).toEqual([]);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			320
		);
	});
});

test.describe('a load="click" facade', () => {
	test('plays a video episode with one press, by keyboard', async ({ page, browserName }) => {
		const served = await serve(page, element(VIDEO_ID, 'load="click"'));
		const player = page.locator('showfm-player');
		await tabTo(page, 'Play podcast episode');
		await page.keyboard.press('Enter');
		await expect(media(page, 'video')).toHaveCount(1);
		// The press reaches the video once its chunk is here: hls.js loads the
		// playlist, which it does only on a play.
		await expect
			.poll(() => served.requests.includes(`${VIDEO_ORIGIN}/fixture/master.m3u8`))
			.toBe(true);
		// Headless Firefox cannot play it unmuted (quietForFirefox), and the
		// facade has no Mute: there the playlist request is the proof.
		if (browserName === 'firefox') return;
		await played(page, 'video', 0.3);
		await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
	});
});

test.describe('the reader with a video', () => {
	test('opens from a Transcript button in the video controls, focus back on close', async ({
		page
	}) => {
		await serve(page, element(VIDEO_ID, 'transcript="reader"'));
		const player = page.locator('showfm-player');
		await expect(media(page, 'video')).toHaveCount(1);
		await tabTo(page, 'Transcript');
		await page.keyboard.press('Enter');
		const dialog = page.locator('showfm-player dialog');
		await expect(dialog).toHaveJSProperty('open', true);
		await expect(dialog.locator('.rd-tr')).toBeAttached();
		await expect
			.poll(() =>
				dialog
					.locator('.rd-tr')
					.evaluate((host) => host.shadowRoot?.textContent?.includes('Hello there.') ?? false)
			)
			.toBe(true);
		// The video stays on the stage, outside the reader.
		await expect(dialog.locator('video')).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		expect(await focusedName(page)).toBe('Transcript');
		await expect(player.getByRole('button', { name: 'Transcript', exact: true })).toBeVisible();
	});
});

test.describe('the compact player', () => {
	for (const [what, id] of [
		['an audio episode', AUDIO_ID],
		['a video episode', VIDEO_ID]
	] as const) {
		test(`offers Report for ${what}, by keyboard, at the contract heights`, async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 640 });
			// "Powered by" shows once per page, so each player is alone on its page.
			const compact = (episode: string, style = '') =>
				`<showfm-player episode="${episode}" api="${API_ORIGIN}" size="compact"${style}></showfm-player><script src="/player/v1.js"></script>`;
			const height = async (html: string) => {
				await serve(page, html, { width: 320 });
				await expect(page.locator('showfm-player [part="play"]')).toBeVisible();
				await expect(page.locator('showfm-player summary')).toBeVisible();
				return page
					.locator('showfm-player')
					.evaluate((host) => host.getBoundingClientRect().height);
			};
			// Fractional (unitless line heights): the contract is the height
			// rounded up, and exactly what the snippet reserves.
			expect(Math.ceil(await height(compact(UNBRANDED_ID)))).toBe(83);
			expect(await height(compact(id, ' style="display:block;min-height:101px"'))).toBe(101);
			expect(Math.ceil(await height(compact(id)))).toBe(101);
			const player = page.locator('showfm-player');
			await expect(page.locator('showfm-player video')).toHaveCount(0);
			// More sits inside the player at a phone's width.
			const inside = await player.evaluate((host) => {
				const root = host.shadowRoot!;
				const box = root.querySelector('.player')!.getBoundingClientRect();
				const more = root.querySelector('summary')!.getBoundingClientRect();
				return more.left >= box.left && more.right <= box.right;
			});
			expect(inside).toBe(true);
			await tabTo(page, 'More options');
			await page.keyboard.press('Enter');
			const report = player.getByRole('link', { name: 'Report this episode', exact: true });
			await expect(report).toBeVisible();
			await expect(report).toHaveAttribute('href', REPORT_URL);
			// The menu opens inside the player, so a 110px frame does not clip it.
			const clipped = await player.evaluate((host) => {
				const root = host.shadowRoot!;
				const box = root.querySelector('.player')!.getBoundingClientRect();
				const menu = root.querySelector('.menu')!.getBoundingClientRect();
				return menu.bottom > box.bottom || menu.left < box.left;
			});
			expect(clipped).toBe(false);
			await expectNoAxeViolations(page);
		});
	}
});

test.describe('the engine', () => {
	test('is hls.js here, loaded on the first play, whatever the browser says of HLS', async ({
		page
	}) => {
		const served = await serve(page, element(VIDEO_ID));
		const video = media(page, 'video');
		await expect(video).toHaveCount(1);
		const nativeAnswer = await video.evaluate((node) =>
			(node as HTMLVideoElement).canPlayType('application/vnd.apple.mpegurl')
		);
		// Chromium answers "maybe"; it still gets hls.js, for captions and quality.
		test.info().annotations.push({ type: 'canPlayType', description: nativeAnswer || '""' });
		expect(await video.getAttribute('src')).toBeNull();
		await page.locator('showfm-player').getByRole('button', { name: 'Play', exact: true }).click();
		await expect
			.poll(() => served.requests.some((path) => path.includes('/chunks/hls-')))
			.toBe(true);
		// hls.js feeds the video through a MediaSource.
		await expect
			.poll(() => video.evaluate((node) => (node as HTMLVideoElement).currentSrc))
			.toMatch(/^blob:/);
	});

	test('is native in Apple’s player: the playlist set on the video, no hls.js', async ({
		page
	}) => {
		const served = await serve(page, element(VIDEO_ID), { apple: true });
		const video = media(page, 'video');
		await expect(video).toHaveAttribute('src', `${VIDEO_ORIGIN}/fixture/master.m3u8`);
		await page.waitForTimeout(300);
		expect(served.requests.some((path) => path.includes('/chunks/hls-'))).toBe(false);
	});
});

test.describe('hls.js', () => {
	test('switches quality from Auto to one rendition, by keyboard', async ({ page }) => {
		const served = await serve(page, element(VIDEO_ID));
		const player = page.locator('showfm-player');
		await expect(media(page, 'video')).toHaveCount(1);
		await tabTo(page, 'Play');
		await page.keyboard.press('Enter');
		await expect
			.poll(() => served.requests.some((path) => path.includes('/chunks/hls-')))
			.toBe(true);
		await played(page, 'video');
		const quality = player.getByRole('button', { name: /^Quality, currently Auto/ });
		await expect(quality).toBeVisible();
		await tabTo(page, /^Quality, currently Auto/);
		await page.keyboard.press('Enter');
		await expect(quality).toHaveAttribute('aria-expanded', 'true');
		await expectNoAxeViolations(page);
		await tabTo(page, '180p');
		await page.keyboard.press('Enter');
		await expect(
			player.getByRole('button', { name: 'Quality, currently 180p', exact: true })
		).toBeFocused();
		await expect
			.poll(() => served.requests.some((url) => url.includes('/fixture/180/')), {
				timeout: 15_000
			})
			.toBe(true);
		// Escape closes the menu, focus back on its button.
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		await page.keyboard.press('Escape');
		await expect(
			player.getByRole('button', { name: 'Quality, currently 180p', exact: true })
		).toBeFocused();
	});

	test('falls back to the MP3 when the playlist 404s', async ({ page, browserName }) => {
		const served = await serve(page, element(BROKEN_ID));
		const player = page.locator('showfm-player');
		await expect(media(page, 'video')).toHaveCount(1);
		await quietForFirefox(page, browserName);
		await player.getByRole('button', { name: 'Play', exact: true }).click();
		await expect(player.locator('[part="subtitle"]')).toHaveText(
			'The video can’t play right now. Here’s the audio.'
		);
		await played(page, 'audio');
		expect(served.requests).toContain(`${AUDIO_URL}?src=embed`);
	});
});

test.describe('full screen', () => {
	test('takes the whole player full screen and back', async ({ page, browserName }) => {
		test.skip(browserName === 'webkit', 'WebKit on Linux offers no element full screen here');
		await serve(page, element(VIDEO_ID));
		const player = page.locator('showfm-player');
		await expect(media(page, 'video')).toHaveCount(1);
		await tabTo(page, 'Full screen');
		await page.keyboard.press('Enter');
		await expect(
			player.getByRole('button', { name: 'Exit full screen', exact: true })
		).toBeVisible();
		expect(
			await player.evaluate((host) =>
				host.shadowRoot!.querySelector('.player')!.hasAttribute('data-showfm-fullscreen')
			)
		).toBe(true);
		await page.keyboard.press('Enter');
		await expect(player.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
	});
});

test.describe('the Svelte entry, fluid', () => {
	test('spans the width at the video aspect ratio, with the controls below', async ({ page }) => {
		const props = { episode: payload(VIDEO_ID), videoLayout: 'fluid', sourceTag: 'listen' };
		await serve(
			page,
			`<div id="app"></div><script>window.showfmHarness=${JSON.stringify(props)}</script><script type="module" src="/harness/harness.js"></script>`,
			{ width: 800 }
		);
		const stage = page.locator('.video-stage');
		await expect(page.locator('.video-stage video')).toHaveCount(1);
		const { width, height, controlsTop, stageBottom } = await stage.evaluate((node) => {
			const box = node.getBoundingClientRect();
			const controls = document.querySelector('.body-compact')!.getBoundingClientRect();
			return {
				width: box.width,
				height: box.height,
				controlsTop: controls.top,
				stageBottom: box.bottom
			};
		});
		expect(Math.abs(width / height - 16 / 9)).toBeLessThan(0.01);
		expect(width).toBeGreaterThan(700);
		expect(controlsTop).toBeGreaterThanOrEqual(stageBottom - 0.5);
		await page.getByRole('button', { name: 'Play', exact: true }).click();
		await played(page, 'video');
		await expectNoAxeViolations(page);
	});

	test('gives another episode its own video after one fell back to the MP3', async ({ page }) => {
		const props = { episode: payload(BROKEN_ID), sourceTag: 'listen' };
		const served = await serve(
			page,
			`<div id="app"></div><script>window.showfmHarness=${JSON.stringify(props)}</script><script type="module" src="/harness/harness.js"></script>`
		);
		await expect(media(page, 'video')).toHaveCount(1);
		// Muted, so headless Firefox plays it (quietForFirefox); it carries over.
		await page.getByRole('button', { name: 'Mute', exact: true }).click();
		await page.getByRole('button', { name: 'Play', exact: true }).click();
		const notice = page.locator('[part="subtitle"]', {
			hasText: 'The video can’t play right now. Here’s the audio.'
		});
		await expect(notice).toBeVisible();
		await played(page, 'audio');
		// The same player, another episode: the app's media tab does this.
		await page.evaluate(
			(episode) =>
				(
					window as unknown as { showfmHarnessSet: (next: { episode: unknown }) => void }
				).showfmHarnessSet({ episode }),
			payload(VIDEO_ID)
		);
		await expect(media(page, 'video')).toHaveCount(1);
		await expect(media(page, 'audio')).toHaveCount(0);
		await expect(notice).toHaveCount(0);
		const play = page.getByRole('button', { name: 'Play', exact: true });
		await expect(play).toBeVisible();
		await play.click();
		await played(page, 'video', 0.3);
		expect(served.requests).toContain(`${VIDEO_ORIGIN}/fixture/master.m3u8`);
		await expectNoAxeViolations(page);
	});
});

// ── A page's Content Security Policy on styles (policy.ts) ────────────
underPolicies('a player with a video', async (page, served) => {
	await serve(
		page,
		element(VIDEO_ID).replace('<script src', `<script${nonceAttribute(served)} src`),
		{ csp: served.csp }
	);
	await expect(media(page, 'video')).toHaveAttribute(
		'poster',
		`${VIDEO_ORIGIN}/fixture/poster.jpg`
	);
	await expect(page.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
});

// ── A player with a video moved to another document ───────────────────
// A page moves the player into a frame's document, as it would into a
// Document Picture-in-Picture window. The video's controls are in a shadow
// root of their own inside the player's, and are given their CSS again
// where they now are, as the player is.
for (const [name, csp] of [
	['no policy', undefined],
	['a policy that allows no inline style', STRICT]
] as const) {
	test(`a player with a video moved into a frame’s document under ${name}: the video’s controls are drawn as they were`, async ({
		page
	}) => {
		const errors: string[] = [];
		// WebKit's notice of an observer that watches another window's
		// document is not a throw of the player's.
		page.on('pageerror', (error) => {
			if (!/ResizeObserver loop/.test(String(error))) errors.push(String(error));
		});
		const refused = await styleViolations(page);
		await serve(page, element(VIDEO_ID), { csp });
		await expect(page.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
		/** Where the player is; what the controls' root adopts, each sheet by the start of its first rule; and how the bar and its first button are drawn. */
		const controls = () =>
			page.evaluate(() => {
				const player = (document.querySelector('showfm-player') ??
					document.querySelector('iframe')!.contentDocument!.querySelector('showfm-player'))!;
				const view = player.ownerDocument.defaultView!;
				const root = [...player.shadowRoot!.querySelectorAll('*')].find(
					(node) => node.shadowRoot
				)!.shadowRoot!;
				const drawn = (selector: string, properties: string[]) => {
					const style = view.getComputedStyle(root.querySelector(selector)!);
					return properties.map((property) => style.getPropertyValue(property)).join(' ');
				};
				return {
					inFrame: player.ownerDocument !== document,
					sheets: root.adoptedStyleSheets.map(
						(sheet) => sheet.cssRules[0]?.cssText.slice(0, 40) ?? ''
					),
					styles: root.querySelectorAll('style').length,
					bar: drawn('.bar', ['display', 'column-gap']),
					button: drawn('.btn', ['width', 'height', 'border-top-left-radius', 'cursor'])
				};
			});
		const before = await controls();
		expect(before).toMatchObject({ inFrame: false, styles: 0, bar: 'flex 6px' });
		expect(before.sheets).toHaveLength(1);
		expect(before.button).toMatch(/^36px 36px \d+px pointer$/);
		await page.evaluate(async () => {
			const frame = document.createElement('iframe');
			frame.style.cssText = 'position:absolute;left:0;top:700px;width:100vw;height:600px;border:0';
			document.body.append(frame);
			// A frame's first document is settled a moment after the frame is in the page.
			await new Promise((done) => setTimeout(done, 100));
			frame.contentDocument!.body.append(document.querySelector('showfm-player')!);
		});
		expect(await controls()).toEqual({ ...before, inFrame: true });
		await expect(
			page.frameLocator('iframe').getByRole('button', { name: 'Play', exact: true }).first()
		).toBeVisible();
		expect(errors).toEqual([]);
		expect(await refused()).toEqual([]);
	});
}

// ── The Svelte entry, and a page's policy on styles ───────────────────
// An app's own build of the Svelte source: the player stands in the app's
// tree (the page, or a shadow root the app made), and the video's stage and
// the reader's frame each put one <style> element there. The app's build
// has the components' own CSS in a file (styles-harness.svelte.ts).
test.describe('the Svelte entry, and a page’s policy on styles', () => {
	const STAGE = '.video-stage > video';
	const READER = '.rd[open]';

	/** A page of the app with `players` players, each in the page or in a shadow root the app makes. */
	async function app(
		page: Page,
		{
			players = 1,
			csp,
			head = '',
			shadow = false,
			where
		}: {
			players?: number;
			csp?: string;
			head?: string;
			shadow?: boolean;
			/** Built in no document ('loose'), or drawn in the document of a frame of the page. */
			where?: 'loose' | 'frame';
		} = {}
	) {
		const list = Array.from({ length: players }, () => ({
			episode: payload(VIDEO_ID),
			transcript: 'reader',
			sourceTag: 'listen'
		}));
		await serve(
			page,
			`${head}<link rel="stylesheet" href="/styles-harness/harness.css">${list
				.map((_, index) => `<div id="app-${index}"></div>`)
				.join(
					''
				)}${where === 'frame' ? '<iframe></iframe>' : ''}<script>window.showfmHarness=${JSON.stringify(list)};window.showfmHarnessShadow=${shadow};window.showfmHarnessWhere=${JSON.stringify(where ?? null)}</script><script type="module" src="/styles-harness/harness.js"></script>`,
			{ csp }
		);
		if (where) return;
		await expect(page.locator('.video-stage video')).toHaveCount(players);
		await expect(page.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
	}

	async function openReader(page: Page) {
		await page.getByRole('button', { name: 'Transcript', exact: true }).click();
		await expect(page.locator('dialog')).toHaveJSProperty('open', true);
		await expect
			.poll(() =>
				page
					.locator('dialog .rd-tr')
					.evaluate((host) => host.shadowRoot?.textContent?.includes('Hello there.') ?? false)
			)
			.toBe(true);
	}

	/**
	 * In the tree the first player stands in (the page, or the app's shadow
	 * root): the <style> elements the package put there, whether each has
	 * its sheet and its nonce; and what that root and the document adopt,
	 * each sheet by its first selector.
	 */
	const styles = (page: Page) =>
		page.evaluate(() => {
			const root = document.getElementById('app-0')!.shadowRoot ?? document;
			const first = (sheet: CSSStyleSheet) =>
				(sheet.cssRules[0] as CSSStyleRule | undefined)?.selectorText ?? '';
			return {
				elements: [...root.querySelectorAll<HTMLStyleElement>('style')]
					.filter((style) => !style.closest('head'))
					.map((style) => ({ applies: !!style.sheet, nonce: style.nonce })),
				adopted: [...root.adoptedStyleSheets].map(first),
				document: [...document.adoptedStyleSheets].map(first)
			};
		});

	const remove = (page: Page, index: number) =>
		page.evaluate(
			(index) =>
				(
					window as unknown as { showfmHarnessRemove: (index: number) => Promise<void> }
				).showfmHarnessRemove(index),
			index
		);

	/** How the first video on the page is laid out by the stage's CSS. */
	const picture = (page: Page) =>
		page
			.locator('.video-stage video')
			.first()
			.evaluate((video) => {
				const box = video.getBoundingClientRect();
				const style = getComputedStyle(video);
				return `${style.display} ${style.objectFit} ${Math.round(box.width)}x${Math.round(box.height)}`;
			});

	test('with no policy the stage’s and the reader’s CSS are <style> elements, and nothing is adopted', async ({
		page
	}) => {
		await app(page);
		await openReader(page);
		expect(await styles(page)).toEqual({
			elements: [
				{ applies: true, nonce: '' },
				{ applies: true, nonce: '' }
			],
			adopted: [],
			document: []
		});
	});

	test('under a policy that allows no inline style and gives no nonce, the document adopts what was refused and the player is drawn as with no policy', async ({
		page,
		context
	}) => {
		await app(page);
		await openReader(page);
		const strict = await context.newPage();
		await strict.setViewportSize(page.viewportSize()!);
		const refused = await styleViolations(strict);
		await app(strict, { csp: STRICT });
		await openReader(strict);
		const state = await styles(strict);
		expect(state.elements.map((style) => style.applies)).toEqual([false, false]);
		// The stage's before the reader's, as their <style> elements stand in the tree.
		expect(state.document).toEqual([STAGE, READER]);
		expect(await drawn(strict)).toEqual(await drawn(page));
		// The browser reports the two elements it refused, and nothing else.
		await expect.poll(refused).toEqual(['style-src-elem inline', 'style-src-elem inline']);
		// Closed, the reader's CSS goes; the stage's stays for the player.
		await strict.keyboard.press('Escape');
		await expect(strict.locator('dialog')).toHaveCount(0);
		expect((await styles(strict)).document).toEqual([STAGE]);
	});

	test('with a nonce in the policy and on <meta property="csp-nonce">, the <style> elements carry it and nothing is refused or adopted', async ({
		page,
		context
	}) => {
		await app(page);
		await openReader(page);
		const strict = await context.newPage();
		await strict.setViewportSize(page.viewportSize()!);
		const refused = await styleViolations(strict);
		await app(strict, {
			csp: WITH_NONCE,
			head: `<meta property="csp-nonce" nonce="${NONCE}">`
		});
		await openReader(strict);
		expect(await styles(strict)).toEqual({
			elements: [
				{ applies: true, nonce: NONCE },
				{ applies: true, nonce: NONCE }
			],
			adopted: [],
			document: []
		});
		expect(await refused()).toEqual([]);
		expect(await drawn(strict)).toEqual(await drawn(page));
	});

	test('two players on a page that refuses inline styles: the document adopts the stage’s CSS once and keeps it until the last player has gone', async ({
		page,
		context
	}) => {
		const plain = await context.newPage();
		await plain.setViewportSize(page.viewportSize()!);
		await app(plain, { players: 2 });
		await app(page, { players: 2, csp: STRICT });
		expect((await styles(page)).document).toEqual([STAGE]);
		expect(await drawn(page)).toEqual(await drawn(plain));
		const laidOut = await picture(page);
		expect(laidOut).toContain('block contain');
		// The first player goes: the second is drawn as it was.
		await remove(page, 0);
		await expect(page.locator('.video-stage video')).toHaveCount(1);
		expect((await styles(page)).document).toEqual([STAGE]);
		expect(await picture(page)).toBe(laidOut);
		// The last one goes, and the document is as the app left it.
		await remove(page, 1);
		await expect(page.locator('.video-stage video')).toHaveCount(0);
		expect((await styles(page)).document).toEqual([]);
	});

	test('in a shadow root the app made: a <style> element with no policy, and under a policy that refuses it that root adopts the CSS, not the document', async ({
		page,
		context
	}) => {
		await app(page, { shadow: true });
		expect(await styles(page)).toEqual({
			elements: [{ applies: true, nonce: '' }],
			adopted: [],
			document: []
		});
		const strict = await context.newPage();
		await strict.setViewportSize(page.viewportSize()!);
		await app(strict, { csp: STRICT, shadow: true });
		expect(await styles(strict)).toEqual({
			elements: [{ applies: false, nonce: '' }],
			adopted: [STAGE],
			document: []
		});
		expect(await drawn(strict)).toEqual(await drawn(page));
		await remove(strict, 0);
		expect(
			await strict.evaluate(
				() => document.getElementById('app-0')!.shadowRoot!.adoptedStyleSheets.length
			)
		).toBe(0);
	});

	test('a player built outside the page and then put into one that refuses inline styles: the document adopts the stage’s CSS once the player is there', async ({
		page,
		context
	}) => {
		const plain = await context.newPage();
		await plain.setViewportSize(page.viewportSize()!);
		await app(plain);
		await app(page, { csp: STRICT, where: 'loose' });
		await page.waitForFunction(() => 'showfmHarnessPlace' in window);
		// Not in the page yet: nothing is refused, and nothing adopted.
		await expect(page.locator('.video-stage video')).toHaveCount(0);
		expect((await styles(page)).document).toEqual([]);
		await page.evaluate(() =>
			(window as unknown as { showfmHarnessPlace: () => void }).showfmHarnessPlace()
		);
		await expect(page.locator('.video-stage video')).toHaveCount(1);
		await expect.poll(async () => (await styles(page)).document).toEqual([STAGE]);
		expect(await picture(page)).toBe(await picture(plain));
		expect(await picture(page)).toContain('block contain');
		await remove(page, 0);
		expect((await styles(page)).document).toEqual([]);
	});

	test('a player drawn in a frame’s document that refuses inline styles: that document adopts the stage’s CSS in a sheet of its own, and nothing throws', async ({
		page
	}) => {
		const errors: string[] = [];
		// WebKit says "ResizeObserver loop completed with undelivered
		// notifications" when an observer of one window watches an element in
		// another's document. It is a notice, not a throw of the player's.
		page.on('pageerror', (error) => {
			if (!/ResizeObserver loop/.test(String(error))) errors.push(String(error));
		});
		await app(page, { csp: STRICT, where: 'frame' });
		await expect(page.frameLocator('iframe').locator('.video-stage video')).toHaveCount(1);
		const adopted = () =>
			page.evaluate(() => {
				const other = document.querySelector('iframe')!.contentDocument!;
				return {
					frame: [...other.adoptedStyleSheets].map(
						(sheet) => (sheet.cssRules[0] as CSSStyleRule | undefined)?.selectorText ?? ''
					),
					page: document.adoptedStyleSheets.length,
					refused: [...other.querySelectorAll<HTMLStyleElement>('.video-stage > style')].map(
						(style) => !style.sheet
					)
				};
			});
		expect(await adopted()).toEqual({ frame: [STAGE], page: 0, refused: [true] });
		expect(errors).toEqual([]);
		await remove(page, 0);
		expect((await adopted()).frame).toEqual([]);
	});

	test('in a browser without constructed sheets and with no nonce, a page that refuses inline styles leaves the stage’s CSS out', async ({
		page
	}) => {
		await withoutConstructedSheets(page);
		await app(page, { csp: STRICT });
		// The player is there and can be pressed; the stage's rules are not.
		expect(await picture(page)).not.toContain('block contain');
		expect(
			await page.evaluate(() => [...document.querySelectorAll('.video-stage > style')].length)
		).toBe(1);
	});
});
