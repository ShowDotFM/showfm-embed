/**
 * Solid JSX typings for the show.fm elements. Load them once, for example
 * with `import type {} from '@showfm/embed/jsx-solid';` in a .d.ts file.
 */
import type { JSX } from 'solid-js';
import type {
	ShowfmBookingAttributes,
	ShowfmBookingReceiptAttributes,
	ShowfmEpisodesAttributes,
	ShowfmPlayAttributes,
	ShowfmPlayerAttributes,
	ShowfmTranscriptAttributes
} from '../lib/element-types.js';

type ShowfmPlayerProps = JSX.HTMLAttributes<HTMLElement> & ShowfmPlayerAttributes;
type ShowfmEpisodesProps = JSX.HTMLAttributes<HTMLElement> & ShowfmEpisodesAttributes;
type ShowfmPlayProps = JSX.HTMLAttributes<HTMLElement> & ShowfmPlayAttributes;
type ShowfmTranscriptProps = JSX.HTMLAttributes<HTMLElement> & ShowfmTranscriptAttributes;
type ShowfmBookingProps = JSX.HTMLAttributes<HTMLElement> & ShowfmBookingAttributes;
type ShowfmBookingReceiptProps = JSX.HTMLAttributes<HTMLElement> & ShowfmBookingReceiptAttributes;

declare module 'solid-js' {
	namespace JSX {
		interface IntrinsicElements {
			'showfm-player': ShowfmPlayerProps;
			'podcasterplus-player': ShowfmPlayerProps;
			'showfm-episodes': ShowfmEpisodesProps;
			'showfm-play': ShowfmPlayProps;
			'showfm-transcript': ShowfmTranscriptProps;
			'showfm-booking': ShowfmBookingProps;
			'showfm-booking-receipt': ShowfmBookingReceiptProps;
		}
	}
}
