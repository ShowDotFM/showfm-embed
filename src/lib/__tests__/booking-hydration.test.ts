/**
 * The booking form hydrates: the browser takes over the server's HTML node
 * for node, with no hydration warning, and the form works afterwards.
 */
import { fireEvent } from '@testing-library/svelte';
import { flushSync, hydrate, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BookingForm from '../booking/BookingForm.svelte';
import { bookingLinkData } from '../../../tests/fixtures/booking';
import { renderOnServer } from './ssr-harness';

const SOURCE = '/src/lib/booking/BookingForm.svelte';

let app: Record<string, unknown> | undefined;

afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
	document.body.innerHTML = '';
	vi.restoreAllMocks();
});

/** Puts server HTML on the page and returns its root. */
function serve(body: string): HTMLElement {
	const target = document.createElement('div');
	target.innerHTML = body;
	document.body.append(target);
	return target;
}

describe('BookingForm hydration', () => {
	it('takes over the server HTML without a warning, and the bound input works', async () => {
		const initial = bookingLinkData();
		const { body, browserGlobals } = renderOnServer(SOURCE, { initial });
		expect(browserGlobals).toBe(false);
		const target = serve(body);
		const serverInput = target.querySelector('input')!;
		const serverHeading = target.querySelector('h2')!;
		const serverItems = [...target.querySelectorAll('li')];
		expect(serverItems).toHaveLength(2);

		const warn = vi.spyOn(console, 'warn');
		const error = vi.spyOn(console, 'error');
		// recover: false makes a failed hydration throw instead of drawing again.
		app = hydrate(BookingForm, { target, props: { initial }, recover: false });
		flushSync();

		// The same nodes: hydrated in place, not drawn again.
		expect(target.querySelector('input')).toBe(serverInput);
		expect(target.querySelector('h2')).toBe(serverHeading);
		expect([...target.querySelectorAll('li')]).toEqual(serverItems);
		expect(warn).not.toHaveBeenCalled();
		expect(error).not.toHaveBeenCalled();

		await fireEvent.input(serverInput, { target: { value: 'Ada' } });
		expect(target.querySelector('.greeting')).toHaveTextContent('Booking for Ada');
	});

	it('would notice HTML the browser cannot take over', () => {
		// The control for the test above: server HTML that has lost a node
		// does not match, Svelte says so and draws the form again.
		const initial = bookingLinkData();
		const { body } = renderOnServer(SOURCE, { initial });
		const target = serve(body.replace(/<p class="meta[^>]*>.*?<\/p>/, ''));
		expect(target.querySelector('.meta')).toBeNull();
		const serverInput = target.querySelector('input')!;
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		app = hydrate(BookingForm, { target, props: { initial } });
		flushSync();
		expect(warn.mock.calls.flat().join(' ')).toContain('hydration_mismatch');
		expect(target.querySelector('input')).not.toBe(serverInput);
	});
});
