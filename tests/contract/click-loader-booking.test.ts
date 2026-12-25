/**
 * The built loader (dist/cdn/click-loader.js) on a page whose only show.fm
 * elements are a load="click" booking form and thank-you message: nothing
 * until showfm.load(), which adds v1.js and loads both.
 */
import { bookingInConsentMode } from './click-loader-booking-flow';

bookingInConsentMode('click-loader.js', 'https://embed.cdn.media/player/v1.js');
