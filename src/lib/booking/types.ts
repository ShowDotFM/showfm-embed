/**
 * The booking form's data, as the booking host's embed API (contract 1)
 * returns it. Field names are the API's own (snake_case).
 */

/** The contract number this build speaks. Sent on every call. */
export const BOOKING_CONTRACT = 1;

/** One host-defined question on the form. */
export interface BookingCustomField {
	key: string;
	label: string;
	type: 'text' | 'textarea' | 'dropdown' | 'checkbox';
	required: boolean;
	options?: string[];
}

/** One research question (the "help us prepare" section). */
export interface BookingResearchField {
	key: string;
	label: string;
	required: boolean;
	/** How many links the question takes; absent for a single answer. */
	max_urls?: number;
}

/** When the link takes bookings. */
export interface BookingBookableRange {
	from: string | null;
	until: string | null;
	state: 'upcoming' | 'open' | 'ended';
	opening_month: { year: number; month: number } | null;
}

/** The show the booking link belongs to. */
export interface BookingShow {
	slug: string;
	title: string;
	cover_image_url: string | null;
	accent_color: string | null;
}

/** The booking link: what the form shows and asks. */
export interface BookingLink {
	slug: string;
	name: string;
	description: string | null;
	kind: 'episode' | 'meeting';
	duration_minutes: number;
	timezone: string;
	max_advance_days: number;
	collect_phone: boolean;
	submit_label: string | null;
	confirmation_message: string | null;
	allow_additional_guests: boolean;
	max_additional_guests: number;
	custom_fields: BookingCustomField[];
	research: { enabled: boolean; fields: BookingResearchField[] };
	bookable: BookingBookableRange;
	meeting_platform: string | null;
	will_send_calendar_invite: boolean;
}

/** The policies the visitor accepts, with the versions to send back. */
export interface BookingLegal {
	terms_version: string;
	privacy_version: string;
	terms_url: string;
	privacy_url: string;
}

/** Everything the form needs to render: the link read's `data`. */
export interface BookingLinkData {
	contract: number;
	show: BookingShow;
	link: BookingLink;
	legal: BookingLegal;
	/**
	 * The check that runs when the form is sent: `request` says to ask for
	 * one, `required` that a request cannot be sent without it.
	 */
	check: { request: boolean; required: boolean; url: string };
	page_url: string;
}
