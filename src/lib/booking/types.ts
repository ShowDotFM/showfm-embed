/**
 * The booking form's contract with the booking host (`/api/embed/v1`): the
 * shapes it reads and sends, the contract number every call carries, and the
 * error codes the host answers with. Pure: no DOM work, so the server entry
 * exports these too.
 */

/** Sent on every call. A host that needs a newer form answers `upgrade_required`. */
export const BOOKING_CONTRACT = 1;

/** The booking host, unless the element's `host` attribute names another. */
export const BOOKING_DEFAULT_HOST = 'https://book.show.fm';

/**
 * Every error code the booking host answers with. Each has a sentence in
 * every language (strings.ts, `error_{code}`); a code that is not here gets
 * the general one.
 */
export const BOOKING_ERROR_CODES = [
	'validation_failed',
	'not_found',
	'idempotency_conflict',
	'upgrade_required',
	'check_required',
	'rate_limited',
	'payload_too_large',
	'not_accepting',
	'check_unavailable',
	'temporarily_unavailable',
	'internal_error',
	'legal_acceptance_required',
	'guests_not_informed',
	'duplicate_attendee_email',
	'attendee_email_already_in_session',
	'additional_guests_invalid',
	'additional_guests_must_be_array',
	'booking_link_inactive',
	'past',
	'min_notice',
	'max_advance',
	'outside_bookable_range',
	'slot_does_not_match_rules',
	'additional_guests_not_allowed',
	'too_many_additional_guests',
	'custom_field_required',
	'custom_field_invalid_value',
	'ai_field_required',
	'ai_research_not_enabled',
	'busy_period_conflict',
	'cross_link_check_failed',
	'host_day_closed',
	'closed_day_check_failed',
	'session_full',
	'month_full',
	'recording_window',
	'invitation_unavailable'
] as const;

export type BookingErrorCode = (typeof BOOKING_ERROR_CODES)[number];

/**
 * One field a `validation_failed` answer names. `key` is its path in the
 * request (`guest.email`, `answers.company`, `additional_guests.0.name`).
 */
export interface BookingFieldError {
	key: string;
	code: 'required' | 'invalid' | 'too_long';
}

/** How a clock time reads: "1:30 PM" or "13:30". */
export type BookingTimeFormat = '12h' | '24h';

/** A question the host added to the form. */
export interface BookingCustomField {
	key: string;
	label: string;
	type: 'text' | 'textarea' | 'dropdown' | 'checkbox';
	required?: boolean;
	options?: string[];
	/** A hint inside the field, or the words beside a checkbox question. */
	placeholder: string | null;
}

/** The kinds of research question a host can switch on. */
export type BookingResearchKind = 'website' | 'topic' | 'bio' | 'talking_points' | 'avoid';

/** A research question: its kind is fixed, its wording is the host's. */
export interface BookingResearchField {
	kind: BookingResearchKind;
	label: string;
	required: boolean;
}

/** A guest's research answers. `website` is a list of links (three at most). */
export interface BookingResearchAnswers {
	website?: string[];
	topic?: string;
	bio?: string;
	talking_points?: string;
	avoid?: string;
}

/** The days a link takes bookings for, as calendar dates in the link's own time zone. */
export interface BookingBookableRange {
	from: string | null;
	until: string | null;
	state: 'upcoming' | 'open' | 'ended';
	/** The month the calendar opens on, for a link whose days have not started. */
	opening_month?: { year: number; month: number } | null;
}

export interface BookingShow {
	slug: string;
	title: string;
	cover_image_url: string | null;
	accent_color: string | null;
}

export interface BookingLink {
	slug: string;
	name: string;
	description: string | null;
	/** `episode` books a recording; `meeting` books a call that makes no episode. */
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

/** The documents a guest agrees to, and the versions sent back with the request. */
export interface BookingLegal {
	terms_version: string;
	privacy_version: string;
	terms_url: string;
	privacy_url: string;
}

/** The check a request passes before it is sent, and where its page is. */
export interface BookingCheck {
	request: boolean;
	required: boolean;
	url: string;
}

/**
 * Everything the form shows for one booking link: the answer of
 * `GET /api/embed/v1/links/{show}/{link}`. Pass it as `initial` to render
 * the form on the server.
 */
export interface BookingLinkData {
	contract: number;
	show: BookingShow;
	link: BookingLink;
	legal: BookingLegal;
	check: BookingCheck;
	/** The booking page's own address: every state of the form links to it. */
	page_url: string;
}

/** A time a guest can pick. */
export interface BookingSlot {
	start: string;
	end: string;
	available?: boolean;
}

/** The days of one month that have a time to offer. */
export interface BookingMonthAvailability {
	year: number;
	month: number;
	timezone: string;
	link_timezone: string;
	bookable_from: string | null;
	bookable_until: string | null;
	available_dates: { date: string; slots: number }[];
}

/** The times of one day. */
export interface BookingDayAvailability {
	date: string;
	timezone: string;
	link_timezone: string;
	slots: BookingSlot[];
}

/** What the form sends: the body of `POST /api/embed/v1/requests`. */
export interface BookingRequestBody {
	contract: number;
	link: { podcast_slug: string; booking_slug: string };
	idempotency_key: string;
	start_time: string;
	timezone: string;
	time_format: BookingTimeFormat;
	guest: { name: string; email: string; phone?: string; notes?: string };
	answers?: Record<string, string | boolean>;
	research?: BookingResearchAnswers;
	additional_guests?: { name: string; email: string }[];
	additional_guests_informed: boolean;
	legal_acceptance: {
		terms_accepted: true;
		privacy_acknowledged: true;
		terms_version: string;
		privacy_version: string;
	};
	check_token?: string;
	embed_origin?: string;
}

/** The host's answer to a request it accepted. */
export interface BookingRequestResult {
	/** A short-lived reference a thank-you page can read the request with. */
	receipt: string | null;
	/** Where the host wants the guest to continue, when it has set a page. */
	redirect_url: string | null;
	invitation_delivery_failures: number;
}

/** What a thank-you page reads in the browser: `GET /api/embed/v1/receipts/{ref}`. */
export interface BookingReceipt {
	first_name: string;
	start_time: string;
	end_time: string;
	timezone: string;
	link_name: string;
	show_name: string;
	status: 'requested';
}

/**
 * What a server reads with an API key:
 * `GET /v1/me/booking-receipts/{ref}` (`readBookingReceipt`).
 */
export interface BookingReceiptDetails {
	status: 'requested';
	requested_at: string;
	start_time: string;
	end_time: string;
	timezone: string;
	show: { title: string; slug: string };
	link: { name: string; slug: string };
	guest: { name: string; email: string; phone: string | null; notes: string | null };
	answers: { key: string; label: string; value: string | boolean }[];
	additional_guests: { name: string; email: string }[];
}

/** `detail` of `showfm:booking-requested`. No personal data. */
export interface BookingRequestedDetail {
	/** The receipt reference, or null when the host issued none. */
	receipt: string | null;
	/** True when the form goes on to the host's own page. */
	redirecting: boolean;
}

/** `detail` of `showfm:booking-receipt`. No personal data. */
export interface BookingReceiptDetail {
	/** `shown`: the request was read and named. `generic`: the general thanks. */
	state: 'shown' | 'generic';
}
