/**
 * A host page for <showfm-booking> and <showfm-booking-receipt>: v1.js and
 * its lazy chunks from dist/, and a mock of the booking host's embed API.
 * Run `pnpm build` first.
 *
 * The clock is fixed, so the calendar always opens on December 2026, and
 * every request to a host the test did not mock is refused and recorded:
 * `unexpected` must stay empty. So must `referrers`: the requests to the
 * booking host and for an image that carried a referrer.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, Route } from '@playwright/test';
import { pageHeaders } from './policy';
import { VIDEO_FIXTURE } from './video-fixture';
import {
	BOOKING_ORIGIN,
	NOW,
	answerFor,
	bookingMock,
	checkTokenOf,
	type Answer,
	type BookingMock,
	type CheckStep
} from '../fixtures/booking-host';

export * from '../fixtures/booking-host';

export const PAGE_ORIGIN = 'https://host.example.test';

const dist = (path: string) => fileURLToPath(new URL(`../../dist/cdn/${path}`, import.meta.url));
export const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4EWoLAANDAVtkFVi4AAAAAElFTkSuQmCC',
	'base64'
);

/**
 * A stand-in for the booking host's check page. It keeps the real page's
 * rules: it posts only to the origin it was given, only when that is a real
 * origin, and only to the page that framed it. What it posts is the test's
 * to say (`mock.check`). The real page is never loaded.
 */
function checkPage(steps: CheckStep[], token: string) {
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Security check</title><style>html,body{margin:0;padding:0;background:transparent;font:14px/1.4 system-ui,sans-serif;color:#1f2937}.check{display:flex;flex-direction:column;gap:6px;padding:2px}#widget{min-width:300px;min-height:65px;box-sizing:border-box;border:1px solid #6b7280;background:#fff}#widget button{font:inherit;margin:16px;padding:4px 12px;color:#111827;background:#fff;border:1px solid #111827}#status{margin:0}#status:empty{display:none}</style></head><body><main class="check"><div id="widget"></div><p id="status"></p></main><script>(async () => {
	const steps = ${JSON.stringify(steps)};
	const given = new URLSearchParams(location.search).get('origin');
	let origin = null;
	try {
		const url = new URL(given);
		if (url.origin === given && (url.protocol === 'https:' || url.hostname === 'localhost')) origin = given;
	} catch {}
	if (!origin || window.parent === window) {
		document.getElementById('status').textContent = 'This page cannot run the check here.';
		return;
	}
	for (const step of steps) {
		if (step.after) await new Promise((resolve) => setTimeout(resolve, step.after));
		if (step.press) {
			await new Promise((resolve) => {
				const button = document.createElement('button');
				button.type = 'button';
				button.textContent = step.press;
				button.addEventListener('click', () => {
					button.remove();
					resolve();
				});
				document.getElementById('widget').append(button);
			});
		} else if ('post' in step) {
			window.parent.postMessage(step.post, step.to ?? origin);
		} else {
			if (step.say === 'interactive') document.getElementById('status').textContent = 'Please complete the security check.';
			const message = { source: 'showfm-check', contract: 1, type: step.say };
			if (step.say === 'token') message.token = step.token ?? ${JSON.stringify(token)};
			window.parent.postMessage(message, origin);
		}
	}
})();</script></body></html>`;
}

/** Another page of the booking host's that says what the check page says, to whoever framed it. */
const OTHER_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Another page</title></head><body><script>for (const type of ['ready', 'interactive', 'token', 'error']) window.parent.postMessage({ source: 'showfm-check', contract: 1, type, token: 'from-another-frame' }, '*');</script></body></html>`;

async function answer(route: Route, reply: Answer) {
	if (reply === 'pending') return;
	if (reply === 'drop') return route.abort('connectionfailed');
	return route.fulfill({
		status: reply.status,
		contentType: 'application/json',
		headers: { 'access-control-allow-origin': '*', ...reply.headers },
		body: JSON.stringify(reply.body)
	});
}

export interface BookingPage {
	/** The host page's content width. */
	width?: number;
	/** Extra markup for the head. */
	head?: string;
	/** The page's path and query. */
	path?: string;
	/** `<html lang>`. */
	lang?: string;
	/** Other pages of the host site, by path: each a body of its own. */
	pages?: Record<string, string>;
	/** Other origins that serve the same pages (a `www.` twin, say). */
	origins?: string[];
	/** The script tag(s) after the body; v1.js by default. */
	script?: string;
	/** Answers a request for the show's cover; a small PNG by default. */
	cover?: (route: Route) => Promise<unknown>;
	/** A Content-Security-Policy header for the page (`{own}`: see policy.ts). */
	csp?: string;
}

/** Serves the page with `body` (the elements) and answers the booking host from `mock`. */
export async function serveBooking(
	page: Page,
	body: string,
	mock: BookingMock = bookingMock(),
	{
		width,
		head = '',
		path = '/',
		lang = 'en',
		pages = {},
		origins = [],
		script = `<script src="${PAGE_ORIGIN}/player/v1.js"></script>`,
		cover = (route) => route.fulfill({ body: PNG, contentType: 'image/png' }),
		csp
	}: BookingPage = {}
): Promise<BookingMock> {
	await page.clock.install({ time: NOW });
	// Anything not mocked below is refused, and the test hears of it.
	await page.route('**/*', (route) => {
		mock.unexpected.push(route.request().url());
		return route.abort('blockedbyclient');
	});
	const noted = async (route: Route) => {
		const request = route.request();
		const referrer = await request.headerValue('referer');
		if (referrer) mock.referrers.push(`${request.method()} ${request.url()} from ${referrer}`);
	};
	const site = async (route: Route) => {
		const request = route.request();
		const file = new URL(request.url()).pathname;
		// A page of the booking host's own: its API is on the page's origin.
		if (file.startsWith('/api/embed/')) {
			await noted(route);
			return answer(
				route,
				answerFor(mock, request.method(), request.url(), request.postData() ?? undefined)
			);
		}
		// The Svelte entry's form, bundled by the global setup.
		if (file === '/harness/booking.js') {
			return route.fulfill({
				body: readFileSync(resolve(VIDEO_FIXTURE, 'booking-harness/harness.js')),
				contentType: 'text/javascript'
			});
		}
		if (file.startsWith('/player/')) {
			const name = file.slice('/player/'.length);
			const known = ['v1.js', ...readdirSync(dist('chunks')).map((chunk) => `chunks/${chunk}`)];
			if (!known.includes(name)) return route.fulfill({ status: 404, body: '' });
			return route.fulfill({
				body: readFileSync(dist(name)),
				contentType: 'text/javascript',
				// A page in a frame with no origin of its own loads the chunks too.
				headers: { 'access-control-allow-origin': '*' }
			});
		}
		const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;padding:16px;${width ? `width:${width}px;` : ''}box-sizing:border-box;font:16px/1.5 system-ui,sans-serif}</style>${head}</head><body>${pages[file] ?? body}${script}</body></html>`;
		return route.fulfill({ contentType: 'text/html', headers: pageHeaders(html, csp), body: html });
	};
	for (const origin of [PAGE_ORIGIN, ...origins]) await page.route(`${origin}/**`, site);
	await page.route('https://media.example.test/**', async (route) => {
		await noted(route);
		return cover(route);
	});
	await page.route(`${BOOKING_ORIGIN}/**`, async (route) => {
		const request = route.request();
		await noted(route);
		const file = new URL(request.url()).pathname;
		if (file === '/embed/check') {
			mock.checks.push(request.url());
			return route.fulfill({
				contentType: 'text/html',
				headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
				body: checkPage(
					mock.check ?? [{ say: 'ready' }, { say: 'token', after: 50 }],
					checkTokenOf(mock.checks.length)
				)
			});
		}
		if (file === '/embed/other')
			return route.fulfill({ contentType: 'text/html', body: OTHER_PAGE });
		if (request.method() === 'OPTIONS') {
			return route.fulfill({
				status: 204,
				headers: {
					'access-control-allow-origin': '*',
					'access-control-allow-headers': 'content-type',
					'access-control-allow-methods': 'GET, POST'
				}
			});
		}
		return answer(
			route,
			answerFor(mock, request.method(), request.url(), request.postData() ?? undefined)
		);
	});
	await page.goto(`${PAGE_ORIGIN}${path}`);
	return mock;
}

/** A page of a Svelte app: the Svelte entry's form with `props`, changed by `window.showfmBookingSet`. */
export const bookingFormPage = (props: Record<string, unknown>) =>
	`<div id="app"></div><script>window.showfmBooking=${JSON.stringify(props).replace(/</g, '\\u003c')}</script><script type="module" src="/harness/booking.js"></script>`;

const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

/**
 * The Svelte form's server HTML for `props`, as a Svelte app's server draws
 * it: rendered in a Node process of its own, where there is no DOM.
 */
export function bookingFormServerHtml(props: Record<string, unknown>): string {
	const root = fileURLToPath(new URL('../../', import.meta.url));
	const output = execFileSync(
		process.execPath,
		[
			resolve(root, 'src/lib/__tests__/ssr-render.mjs'),
			'/src/lib/booking/BookingForm.svelte',
			JSON.stringify(props)
		],
		{ cwd: root, encoding: 'utf-8' }
	);
	return JSON.parse(output).body;
}

/**
 * A page whose server drew the Svelte form (`html`, for the same `props`).
 * The form takes the markup over when the page calls
 * `window.showfmBookingTakeOver()`.
 */
export const bookingFormServerPage = (props: Record<string, unknown>, html: string) =>
	`<div id="app">${html}</div><script>window.showfmBooking=${scriptJson(props)};window.showfmBookingTakeOver=true</script><script type="module" src="/harness/booking.js"></script>`;

/** The built loaders, as a page pastes them inline, each taking v1.js from the page's own site. */
export const CLICK_LOADERS: Record<string, string> = {
	'click-loader.js': `<script data-src="${PAGE_ORIGIN}/player/v1.js">${readFileSync(dist('click-loader.js'), 'utf-8')}</script>`,
	'click-loader-local.js': `<script>window.showfmEmbedSrc = '/player/v1.js';</script><script>${readFileSync(dist('click-loader-local.js'), 'utf-8')}</script>`
};

/** The booking element's markup. */
export const bookingTag = (attributes = '') =>
	`<showfm-booking link="test-signal/guest-interview" host="${BOOKING_ORIGIN}" ${attributes}></showfm-booking>`;
