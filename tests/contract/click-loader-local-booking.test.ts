/**
 * The built self-hosting loader (dist/cdn/click-loader-local.js) on a page
 * whose only show.fm elements are a load="click" booking form and thank-you
 * message: nothing until showfm.load(), which adds the site's own v1.js and
 * loads both.
 */
import { bookingInConsentMode } from './click-loader-booking-flow';

bookingInConsentMode(
	'click-loader-local.js',
	'https://site.example/wp-content/plugins/showfm/assets/showfm-embed/v1.js',
	true
);
