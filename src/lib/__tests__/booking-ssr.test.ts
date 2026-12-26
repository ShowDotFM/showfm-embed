// @vitest-environment node
/**
 * The booking form and the thank-you message render on the server:
 * `svelte/server` turns each into HTML in plain Node, where there is no
 * window, document, storage or address to touch, and nothing is asked of
 * the booking host.
 */
import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BookingForm from '../booking/BookingForm.svelte';
import Receipt from '../booking/Receipt.svelte';
import { BookingForm as ExportedForm, BookingReceipt as ExportedReceipt } from '../index';
import { bookingLinkData } from '../../../tests/fixtures/booking';

const fetcher = vi.fn(() => Promise.reject(new Error('asked on the server')));

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T10:00:00Z') });
	fetcher.mockClear();
	vi.stubGlobal('fetch', fetcher);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('BookingForm on the server', () => {
	it('runs where there are no browser globals', () => {
		expect(typeof window).toBe('undefined');
		expect(typeof document).toBe('undefined');
		expect(typeof localStorage).toBe('undefined');
		expect(typeof location).toBe('undefined');
	});

	it('is the component the package exports', () => {
		expect(ExportedForm).toBe(BookingForm);
		expect(ExportedReceipt).toBe(Receipt);
	});

	it('renders the calendar step from the link’s data, and asks nothing', () => {
		const { body } = render(BookingForm, { props: { initial: bookingLinkData() } });
		expect(body).toContain('data-phase="ready"');
		expect(body).toContain('data-step="calendar"');
		expect(body).toContain('Guest interview');
		expect(body).toContain('Test Signal');
		expect(body).toContain('45 min');
		expect(body).toContain('A conversation for the show.');
		expect(body).toContain('Select a date &amp; time');
		// The month the link's own zone is in, until the browser knows the visitor's.
		expect(body).toContain('December 2026');
		expect(body.match(/data-day="/g)).toHaveLength(31);
		expect(body).toContain('aria-label="Saturday, December 26, 2026"');
		expect(body).toContain('Finding available dates…');
		expect(body).toContain('href="https://book.show.fm/test-signal/guest-interview"');
		expect(body).toContain('Open the booking page');
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('renders the loading state, with the link to the booking page, when it has no data', () => {
		const { body } = render(BookingForm, {
			props: { link: 'test-signal/guest-interview', host: 'https://book.example.test' }
		});
		expect(body).toContain('data-phase="loading"');
		expect(body).toContain('Loading booking form…');
		expect(body).toContain('href="https://book.example.test/test-signal/guest-interview"');
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('renders in German and French', () => {
		const german = render(BookingForm, { props: { initial: bookingLinkData(), lang: 'de' } });
		expect(german.body).toContain('Dezember 2026');
		expect(german.body).toContain('lang="de"');
		const french = render(BookingForm, { props: { initial: bookingLinkData(), lang: 'fr' } });
		expect(french.body).toContain('décembre 2026');
	});

	it('starts its headings where it is told', () => {
		const first = render(BookingForm, { props: { initial: bookingLinkData() } }).body;
		expect(first).toMatch(/<h1[^>]*>Guest interview(<!---->)?<\/h1>/);
		expect(first).toMatch(/<h2[^>]*>Select a date &amp; time(<!---->)?<\/h2>/);
		const second = render(BookingForm, {
			props: { initial: bookingLinkData(), headingLevel: 2 }
		}).body;
		expect(second).toMatch(/<h2[^>]*>Guest interview(<!---->)?<\/h2>/);
		expect(second).toMatch(/<h3[^>]*>Select a date &amp; time(<!---->)?<\/h3>/);
		expect(second).toMatch(/<h4[^>]*>December 2026(<!---->)?<\/h4>/);
	});

	it('renders server text as text, never as markup', () => {
		const markup = '<img src=x onerror=alert(1)>';
		const data = bookingLinkData({ name: markup, description: markup });
		const { body } = render(BookingForm, {
			props: { initial: { ...data, show: { ...data.show, title: markup } } }
		});
		expect(body).not.toContain('<img src=x');
		expect(body.match(/&lt;img src=x onerror=alert\(1\)>/g)!.length).toBeGreaterThanOrEqual(3);
	});

	it('keeps an address that is not a web address out of its links and its cover', () => {
		const data = bookingLinkData();
		const { body } = render(BookingForm, {
			props: {
				initial: {
					...data,
					page_url: 'javascript:alert(1)',
					show: { ...data.show, cover_image_url: 'javascript:alert(2)' }
				}
			}
		});
		expect(body).not.toContain('javascript:');
		// With no cover it can show, the form shows the show's initial.
		expect(body).not.toContain('<img');
		expect(body).toContain('bk-initial');
	});

	it('draws the cover with no handler written into its markup', () => {
		const { body } = render(BookingForm, { props: { initial: bookingLinkData() } });
		const cover = body.match(/<img[^>]*class="bk-cover[^>]*>/)![0];
		expect(cover).toContain('src="https://media.example.test/cover.png"');
		expect(cover).toContain('referrerpolicy="no-referrer"');
		expect(body).not.toMatch(/\son[a-z]+=/);
		expect(body).not.toContain('bk-initial');
	});

	it('ships its markup with the scoping class a Svelte build styles', () => {
		const { head, body } = render(BookingForm, { props: { initial: bookingLinkData() } });
		expect(body).toMatch(/class="bk svelte-[a-z0-9]+"/);
		expect(head + body).not.toContain('undefined');
		expect(head + body).not.toContain('[object Object]');
	});
});

describe('BookingReceipt on the server', () => {
	it('renders an empty live region: the address is read in the browser', () => {
		const { body } = render(Receipt, { props: { lang: 'de' } });
		expect(body).toMatch(/<div class="rc svelte-[a-z0-9]+"[^>]*role="status"[^>]*>/);
		expect(body).toContain('lang="de"');
		expect(body).not.toContain('Danke');
		expect(fetcher).not.toHaveBeenCalled();
	});
});
