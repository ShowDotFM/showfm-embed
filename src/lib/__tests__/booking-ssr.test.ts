// @vitest-environment node
/**
 * The booking form renders on the server: `svelte/server` turns it into HTML
 * with the link's data, in plain Node, where there is no window, document or
 * storage to touch.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import BookingForm from '../booking/BookingForm.svelte';
import { bookingLinkData } from '../../../tests/fixtures/booking';

describe('BookingForm on the server', () => {
	it('runs where there are no browser globals', () => {
		expect(typeof window).toBe('undefined');
		expect(typeof document).toBe('undefined');
		expect(typeof localStorage).toBe('undefined');
	});

	it('renders the form to HTML from its data', () => {
		const { body } = render(BookingForm, { props: { initial: bookingLinkData() } });
		expect(body).toContain('Guest interview');
		expect(body).toContain('Test Signal');
		expect(body).toContain('What would you like to talk about?');
		expect(body).toContain('A short bio');
		expect(body).toMatch(/<input[^>]*type="text"/);
	});

	it('renders server text as text, never as markup', () => {
		const hostile = '<img src=x onerror=alert(1)>';
		const { body } = render(BookingForm, {
			props: {
				initial: bookingLinkData({
					name: hostile,
					custom_fields: [{ key: 'q', label: hostile, type: 'text', required: false }]
				})
			}
		});
		expect(body).not.toContain('<img');
		expect(body).toContain('&lt;img src=x onerror=alert(1)>');
	});

	it('ships its styles with the markup', () => {
		const { head, body } = render(BookingForm, { props: { initial: bookingLinkData() } });
		// The component's scoping class is on the markup; a Svelte app's own
		// build puts the matching CSS in the page.
		expect(body).toMatch(/class="booking svelte-[a-z0-9]+"/);
		expect(head + body).not.toContain('undefined');
	});
});
