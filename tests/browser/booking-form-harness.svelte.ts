/**
 * The Svelte entry's BookingForm on a test page (tests/browser/booking.spec.ts),
 * bundled by the global setup beside the video harness. It mounts the form
 * with the props the page puts on `window.showfmBooking`, as a Svelte app
 * such as show.fm's booking page does with `@showfm/embed/svelte`. The props
 * are live: `window.showfmBookingSet({ initial })` hands the same form the
 * link's data again, as a page does when it reads it afresh.
 */
import { mount, type ComponentProps } from 'svelte';
import { BookingForm } from '../../src/lib/index';

type Props = ComponentProps<typeof BookingForm>;
const page = window as unknown as {
	showfmBooking: Props;
	showfmBookingSet: (next: Partial<Props>) => void;
};
const props = $state(page.showfmBooking);
page.showfmBookingSet = (next) => Object.assign(props, next);
mount(BookingForm, { target: document.getElementById('app')!, props });
