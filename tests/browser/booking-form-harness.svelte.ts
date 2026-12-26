/**
 * The Svelte entry's BookingForm on a test page (tests/browser/booking.spec.ts),
 * bundled by the global setup beside the video harness. It mounts the form
 * with the props the page puts on `window.showfmBooking`, as a Svelte app
 * such as show.fm's booking page does with `@showfm/embed/svelte`. The props
 * are live: `window.showfmBookingSet({ initial })` hands the same form the
 * link's data again, as a page does when it reads it afresh.
 *
 * A page that carries the form's server HTML in `#app` sets
 * `window.showfmBookingTakeOver`: the form then takes that HTML over, and
 * only when the page calls it, so a test decides what has happened to the
 * server's markup before.
 */
import { hydrate, mount, type ComponentProps } from 'svelte';
import { BookingForm } from '../../src/lib/index';

type Props = ComponentProps<typeof BookingForm>;
const page = window as unknown as {
	showfmBooking: Props;
	showfmBookingSet: (next: Partial<Props>) => void;
	showfmBookingTakeOver?: true | (() => void);
};
const props = $state(page.showfmBooking);
page.showfmBookingSet = (next) => Object.assign(props, next);
const target = document.getElementById('app')!;
if (page.showfmBookingTakeOver) {
	// `recover: false`: server HTML the form cannot take over is an error, not drawn again.
	page.showfmBookingTakeOver = () => void hydrate(BookingForm, { target, props, recover: false });
} else mount(BookingForm, { target, props });
