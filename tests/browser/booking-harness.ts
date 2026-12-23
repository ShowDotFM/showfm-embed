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
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, Route } from '@playwright/test';
import { VIDEO_FIXTURE } from './video-fixture';
import {
	BOOKING_ORIGIN,
	NOW,
	answerFor,
	bookingMock,
	type Answer,
	type BookingMock
} from '../fixtures/booking-host';

export * from '../fixtures/booking-host';

export const PAGE_ORIGIN = 'https://host.example.test';

const dist = (path: string) => fileURLToPath(new URL(`../../dist/cdn/${path}`, import.meta.url));
const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4EWoLAANDAVtkFVi4AAAAAElFTkSuQmCC',
	'base64'
);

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
}

/** Serves the page with `body` (the elements) and answers the booking host from `mock`. */
export async function serveBooking(
	page: Page,
	body: string,
	mock: BookingMock = bookingMock(),
	{ width, head = '', path = '/', lang = 'en', pages = {}, origins = [] }: BookingPage = {}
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
			return route.fulfill({ body: readFileSync(dist(name)), contentType: 'text/javascript' });
		}
		return route.fulfill({
			contentType: 'text/html',
			body: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;padding:16px;${width ? `width:${width}px;` : ''}box-sizing:border-box;font:16px/1.5 system-ui,sans-serif}</style>${head}</head><body>${pages[file] ?? body}<script src="${PAGE_ORIGIN}/player/v1.js"></script></body></html>`
		});
	};
	for (const origin of [PAGE_ORIGIN, ...origins]) await page.route(`${origin}/**`, site);
	await page.route('https://media.example.test/**', async (route) => {
		await noted(route);
		return route.fulfill({ body: PNG, contentType: 'image/png' });
	});
	await page.route(`${BOOKING_ORIGIN}/**`, async (route) => {
		const request = route.request();
		await noted(route);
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

/** The booking element's markup. */
export const bookingTag = (attributes = '') =>
	`<showfm-booking link="test-signal/guest-interview" host="${BOOKING_ORIGIN}" ${attributes}></showfm-booking>`;
