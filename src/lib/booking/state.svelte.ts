/**
 * The booking form's state: one machine for every width.
 *
 * A booking goes through three steps, `calendar`, `times` and `form`. A
 * narrow form shows one step at a time; a wide one shows the calendar and
 * the times side by side and the form in their place. Which of those is
 * drawn is the stylesheet's business: the step is the same.
 *
 * Around the steps sit the form's other states: loading the link, the
 * states that cannot take a booking (link not found, not accepting, an
 * out-of-date form, too many requests, no connection), sending, waiting for
 * an answer that did not come, and what follows an accepted request (the
 * success screen, or the notice before the host's own page).
 *
 * Call `createBooking` while a component initialises: it sets up effects.
 */
import { flushSync, untrack } from 'svelte';
import { formatString, type Language } from '../strings.js';
import { CHECK_SHOWN_MS, checkAddress, watchCheck } from './check.js';
import {
	bookingOrigin,
	bookingPageUrl,
	createBookingClient,
	createSubmitter,
	parseBookingLink,
	type BookingFailure,
	type BookingRequestDraft,
	type BookingSlugs
} from './client.js';
import { redirectTarget, sameSiteHost, webAddress } from './redirect.js';
import { bookingErrorMessage, type BookingStrings } from './strings.js';
import {
	addDays,
	addMonths,
	compareMonths,
	dayName,
	defaultTimeFormat,
	detectZone,
	formatDay,
	isValidZone,
	monthOf,
	readTimeFormat,
	todayIn,
	writeTimeFormat,
	type CalendarMonth
} from './time.js';
import {
	BOOKING_CONTRACT,
	type BookingFieldError,
	type BookingLinkData,
	type BookingRequestedDetail,
	type BookingResearchAnswers,
	type BookingResearchKind,
	type BookingSlot,
	type BookingTimeFormat
} from './types.js';

export type BookingStep = 'calendar' | 'times' | 'form';

/** `ready` is the form itself; the others are whole-form states. */
export type BookingPhase =
	| 'loading'
	| 'ready'
	| 'not_found'
	| 'not_accepting'
	| 'upgrade'
	| 'rate_limited'
	| 'network'
	| 'check';

/** Where a request is: not sent, sent, being sent again, or still unanswered. */
export type BookingSending = 'idle' | 'sending' | 'resolving' | 'unresolved';

/** What the form shows once a request is accepted. */
export type BookingView = 'flow' | 'redirect' | 'success';

/** Where the keyboard focus goes after a move between steps. */
export type BookingFocus =
	| 'times'
	| 'details'
	| 'day'
	| 'done'
	| 'invalid'
	| 'guest'
	| 'add-guest'
	| 'submit'
	| 'state'
	| 'check'
	| 'refused';

export type LoadStatus = 'loading' | 'ready' | 'error';

export interface BookingGuest {
	name: string;
	email: string;
}

/** A request as it was sent, and what its confirmation shows. */
export interface BookingSent {
	request: BookingRequestDraft;
	data: BookingLinkData;
	date: string;
	slot: BookingSlot;
	zone: string;
	/** The booking page of the link the request was made for. */
	pageUrl: string;
}

/** The most links a guest can give for research. */
export const MAX_RESEARCH_LINKS = 3;

export interface BookingOptions {
	/** The link's data when the page already has it (a server render). */
	initial: () => BookingLinkData | null | undefined;
	/** The booking page's address or `show/link`, read when there is no `initial`. */
	link: () => string | null | undefined;
	/** The booking host's origin. */
	host: () => string | null | undefined;
	language: () => Language;
	strings: () => BookingStrings;
	/** The form is inside a frame on purpose. A frame is also noticed without this. */
	framed: () => boolean;
	/** Whether the wide layout is showing, asked at the moment of a move. */
	wide: () => boolean;
	fetch?: typeof fetch;
	onRequested?: (detail: BookingRequestedDetail) => void;
	/** Leaves the page for the host's own. Replaced in tests. */
	navigate?: (url: string) => void;
	/**
	 * A token for each send of a request, in place of the form's own check.
	 * Null sends it without one.
	 */
	token?: () => Promise<string | null>;
	/** How long the check page has to say it has started, for tests. */
	checkWait?: number;
	/** The waits before an unanswered request is sent again, for tests. */
	resendDelays?: readonly number[];
}

const TERMINAL: Record<string, BookingPhase> = {
	upgrade_required: 'upgrade',
	not_found: 'not_found',
	not_accepting: 'not_accepting'
};

export function createBooking(options: BookingOptions) {
	// ── What the page asks for ────────────────────────────────────────────
	// From the press of submit until the host has answered, the form keeps
	// the link and the host the request was made for: a change the page
	// makes meanwhile waits, and applies once the request is settled.
	let sending = $state<BookingSending>('idle');
	const locked = $derived(sending !== 'idle');
	function steady<T>(read: () => T): () => T {
		let kept: { value: T } | undefined;
		const value = $derived.by(() => {
			const next = read();
			if (locked && kept) return kept.value;
			kept = { value: next };
			return next;
		});
		return () => value;
	}
	const hostOf = steady(options.host);
	const linkOf = steady(options.link);
	const initialOf = steady(options.initial);

	const client = $derived(createBookingClient({ host: hostOf(), fetch: options.fetch }));

	// ── The link ──────────────────────────────────────────────────────────
	let loaded = $state.raw<BookingLinkData | null>(null);
	let failure = $state<BookingPhase | null>(null);
	let reload = $state(0);
	const asked = $derived(parseBookingLink(linkOf()));
	const data = $derived(initialOf() ?? loaded);
	// A renamed show answers under its old address with its current slugs:
	// those are used from then on. Fresher data for the same link names the
	// same two, and no read is made again for it.
	const ready = $derived(!!data);
	const showSlug = $derived(data ? data.show.slug : asked?.show);
	const linkSlug = $derived(data ? data.link.slug : asked?.link);
	const slugs = $derived<BookingSlugs | null>(
		showSlug && linkSlug ? { show: showSlug, link: linkSlug } : null
	);
	const phase = $derived<BookingPhase>(
		failure ?? (data ? 'ready' : asked ? 'loading' : 'not_found')
	);
	const pageUrl = $derived(webAddress(data?.page_url) ?? bookingPageUrl(hostOf(), slugs ?? asked));

	/** A refusal that ends the form: the whole form shows it. */
	function ends(error: BookingFailure): boolean {
		const next = TERMINAL[error.code];
		if (next) failure = next;
		return !!next;
	}

	$effect(() => {
		if (initialOf()) return;
		const wanted = asked;
		const api = client;
		void reload;
		loaded = null;
		failure = null;
		if (!wanted) return;
		const controller = new AbortController();
		void api.link(wanted, controller.signal).then((result) => {
			if (controller.signal.aborted) return;
			if (result.ok) loaded = result.data;
			else if (!ends(result.error)) {
				failure = result.error.code === 'rate_limited' ? 'rate_limited' : 'network';
			}
		});
		return () => controller.abort();
	});

	// ── The visitor's zone and clock ──────────────────────────────────────
	// Read once the form is in a browser, so a server render and the first
	// client render agree: both show the link's own zone until then.
	let mounted = $state(false);
	let pickedZone = $state<string | null>(null);
	let chosenFormat = $state<BookingTimeFormat | null>(null);
	const linkZone = $derived(isValidZone(data?.link.timezone) ? data.link.timezone : 'UTC');
	const zone = $derived(pickedZone ?? linkZone);
	const timeFormat = $derived(chosenFormat ?? defaultTimeFormat(options.language()));
	$effect(() => {
		pickedZone = detectZone();
		chosenFormat = readTimeFormat();
		mounted = true;
	});

	// ── The calendar ──────────────────────────────────────────────────────
	const today = $derived(todayIn(linkZone));
	const ended = $derived(data?.link.bookable.state === 'ended');
	// Counted in months, so fresher data that names the same month changes nothing.
	const opening = $derived.by(() => {
		const first = data?.link.bookable.opening_month;
		return first && first.month >= 1 && first.month <= 12 ? first.year * 12 + first.month : 0;
	});
	const openingMonth = $derived<CalendarMonth | null>(
		opening ? { year: Math.floor((opening - 1) / 12), month: ((opening - 1) % 12) + 1 } : null
	);
	const firstMonth = $derived(monthOf(today));
	const lastMonth = $derived.by(() => {
		// The link's last day does not shorten this: its later days are in
		// the calendar, with no time to offer.
		const last = monthOf(addDays(today, data?.link.max_advance_days ?? 60));
		const least = openingMonth ?? firstMonth;
		return compareMonths(last, least) < 0 ? least : last;
	});
	let shownMonth = $state.raw<CalendarMonth | null>(null);
	const month = $derived(shownMonth ?? openingMonth ?? firstMonth);

	let dates = $state.raw<readonly string[]>([]);
	let datesStatus = $state<LoadStatus>('loading');
	let datesRetry = $state(0);

	let step = $state<BookingStep>('calendar');
	let selectedDate = $state<string | null>(null);
	let slots = $state.raw<BookingSlot[]>([]);
	let slotsStatus = $state<LoadStatus>('ready');
	let slotsRetry = $state(0);
	let selectedSlot = $state.raw<BookingSlot | null>(null);
	let hasOpenedTimes = $state(false);

	// Each read belongs to one view of the calendar: a late answer for a
	// month or a day the visitor has left is dropped.
	$effect(() => {
		const who = slugs;
		if (!mounted || !who || !ready || ended || failure) return;
		const query = { year: month.year, month: month.month, timezone: zone };
		const api = client;
		void datesRetry;
		const controller = new AbortController();
		datesStatus = 'loading';
		dates = [];
		void api.month(who, query, controller.signal).then((result) => {
			if (controller.signal.aborted) return;
			if (result.ok) {
				dates = (result.data.available_dates ?? []).map((day) => day.date);
				datesStatus = 'ready';
			} else if (!ends(result.error)) datesStatus = 'error';
		});
		return () => controller.abort();
	});

	$effect(() => {
		const who = slugs;
		const date = selectedDate;
		const timezone = zone;
		const api = client;
		void slotsRetry;
		selectedSlot = null;
		slots = [];
		slotsStatus = date ? 'loading' : 'ready';
		if (!date || !who) return;
		const controller = new AbortController();
		void api.day(who, { date, timezone }, controller.signal).then((result) => {
			if (controller.signal.aborted) return;
			if (result.ok) {
				slots = (result.data.slots ?? []).filter((slot) => slot.available !== false);
				slotsStatus = 'ready';
			} else if (!ends(result.error)) slotsStatus = 'error';
		});
		return () => controller.abort();
	});

	// ── Focus and announcements ───────────────────────────────────────────
	let focus = $state.raw<{ target: BookingFocus } | null>(null);
	let announcement = $state('');
	const moveFocus = (target: BookingFocus) => (focus = { target });

	// ── The details ───────────────────────────────────────────────────────
	const fields = $state({
		name: '',
		email: '',
		phone: '',
		notes: '',
		answers: {} as Record<string, string | boolean>,
		research: {} as Partial<Record<Exclude<BookingResearchKind, 'website'>, string>>,
		links: [''] as string[],
		guests: [] as BookingGuest[],
		guestsInformed: false,
		legal: false
	});
	let error = $state('');
	// The fields the booking host did not accept, by their path in the request.
	let fieldErrors = $state.raw<Record<string, BookingFieldError['code']>>({});

	// ── After a request ───────────────────────────────────────────────────
	let view = $state<BookingView>('flow');
	let invitationFailed = $state(false);
	let redirect = $state.raw<{ url: string; host: string; framed: boolean } | null>(null);
	// A request as it was sent, with what the confirmation says about it.
	// It is sent again exactly so until the host has answered, whatever
	// changes on the page meanwhile.
	let sent: BookingSent | null = null;
	let confirmed = $state.raw<BookingSent | null>(null);

	// ── Fresher data for the same link ────────────────────────────────────
	// The visitor's work stays, but a tick or an answer stands only for what
	// was on the screen when it was given. An answer goes when its question
	// has gone, has changed its kind or no longer offers it; a tick goes when
	// its words have changed, and the legal one when either text has; the
	// time goes when the link's length or zone has changed. The step the
	// visitor is on then says so.
	// What the changes of one turn have said so far. Each adds its sentence
	// to the line, once: none replaces another's.
	let said = '';
	function say(sentence: string) {
		if (!said) queueMicrotask(() => (said = ''));
		if (!said.includes(sentence)) error = said += (said && ' ') + sentence;
	}
	/** No words, however that is written, are the same words. */
	const same = (one?: string | null, other?: string | null) => (one || '') === (other || '');

	function adopt(before: BookingLinkData, fresh: BookingLinkData) {
		if (view !== 'flow') return;
		const strings = options.strings();
		const link = fresh.link;
		const question = (from: BookingLinkData, key: string) =>
			from.link.custom_fields.find((field) => field.key === key);
		for (const [key, value] of Object.entries(fields.answers)) {
			const field = question(fresh, key);
			const was = question(before, key);
			if (
				field &&
				field.type === was?.type &&
				(field.type === 'checkbox'
					? same(field.label, was.label) && same(field.placeholder, was.placeholder)
					: field.type !== 'dropdown' || !value || field.options?.includes(value as string))
			) {
				continue;
			}
			delete fields.answers[key];
			if (field && value) say(strings.error_custom_field_invalid_value);
		}
		if (
			before.link.duration_minutes !== link.duration_minutes ||
			before.link.timezone !== link.timezone
		) {
			if (selectedSlot) say(strings.error_session_full);
			datesRetry += 1;
			slotsRetry += 1;
		}
		if (
			fields.legal &&
			(['terms_version', 'privacy_version', 'terms_url', 'privacy_url'] as const).some(
				(part) => !same(before.legal[part], fresh.legal[part])
			)
		) {
			fields.legal = false;
			say(strings.legalRequired);
		}
	}

	// ── The words beside the two consents ─────────────────────────────────
	// A tick stands for the sentence it was given beside. When that sentence
	// reads differently (another language, other wording from the page), the
	// tick is asked for again; the same words given again change nothing.
	const words = steady(() => {
		const strings = options.strings();
		return [
			formatString(strings.legalAgree, {
				terms: strings.termsOfService,
				privacy: strings.privacyPolicy
			}),
			strings.guestsInformed
		];
	});
	let read = words();
	$effect(() => {
		const now = words();
		const before = read;
		read = now;
		untrack(() => {
			const strings = options.strings();
			const flow = view === 'flow';
			if (fields.legal && before[0] !== now[0]) {
				fields.legal = false;
				if (flow) say(strings.legalRequired);
			}
			if (fields.guestsInformed && before[1] !== now[1]) {
				fields.guestsInformed = false;
				if (flow) say(strings.error_guests_not_informed);
			}
		});
	});

	// ── Another link ──────────────────────────────────────────────────────
	// The visitor's choices belong to one link on one host. When the page
	// names another, the form starts again; a confirmation stays when the
	// change had waited for its request.
	const linkKey = $derived.by(() => {
		const given = initialOf();
		const who = given ? { show: given.show.slug, link: given.link.slug } : asked;
		return `${hostOf() ?? ''} ${linkOf() ?? ''} ${who ? `${who.show}/${who.link}` : ''}`;
	});
	// A sentence said in one language is not left in the status line in
	// another: the line is emptied, which says nothing.
	let spokenIn: string | undefined;
	$effect(() => {
		const now = options.language();
		if (spokenIn !== undefined && spokenIn !== now) untrack(() => (announcement = ''));
		spokenIn = now;
	});

	let shown: string | undefined;
	let known: BookingLinkData | null = null;
	let confirmedOn: string | undefined;
	$effect(() => {
		const next = linkKey;
		const fresh = data;
		const before = known;
		const changed = shown !== undefined && shown !== next;
		shown = next;
		if (fresh || changed) known = fresh;
		if (!changed) {
			if (fresh && before && fresh !== before) untrack(() => adopt(before, fresh));
			return;
		}
		untrack(() => {
			step = 'calendar';
			shownMonth = null;
			selectedDate = null;
			selectedSlot = null;
			slots = [];
			announcement = '';
			hasOpenedTimes = false;
			hostAsks = false;
			error = '';
			fieldErrors = {};
			Object.assign(fields, {
				answers: {},
				research: {},
				links: [''],
				guests: [],
				guestsInformed: false,
				legal: false
			});
			if (next !== confirmedOn) view = 'flow';
		});
	});

	// ── The check ─────────────────────────────────────────────────────────
	// A link can ask for a check before each send. The check is a page of
	// the booking host's in a frame the form draws while `check` is set; it
	// stays out of sight unless it needs the visitor. A link that requires
	// the check sends nothing without its token; one that only asks for it
	// sends the request all the same. The host's word counts over the
	// link's: once it has refused a request for want of the check, the
	// check is required.
	let check = $state<{ src: string; shown: boolean } | null>(null);
	let checkFrame: HTMLIFrameElement | null = null;
	let stopCheck = () => {};
	let hostAsks = false;
	/** The check's frame seemed to hold the keyboard focus when its check ended. */
	let frameHeld = false;
	/** The last send went without a token. */
	let bare = true;
	async function checkToken(): Promise<string | null> {
		const { check: about, show, link } = sent!.data;
		const required = about.required || hostAsks;
		if (!about.request && !required) return null;
		const origin = bookingOrigin(hostOf());
		const src = checkAddress(about.url, origin, `${show.slug}/${link.slug}`, window.origin);
		let token: string | null = null;
		if (src) {
			const run = watchCheck({
				origin,
				frame: () => checkFrame?.contentWindow,
				onInteractive: () => {
					// The keyboard goes to the check when it is first shown.
					if (!check || check.shown) return;
					check.shown = true;
					moveFocus('check');
				},
				wait: options.checkWait,
				shown: required ? undefined : CHECK_SHOWN_MS
			});
			stopCheck = run.stop;
			check = { src, shown: false };
			token = await run.token;
			// Noted before the frame goes, for when it has gone (`checkFrame`
			// below): did the frame seem to hold the keyboard focus?
			const frame = checkFrame;
			frameHeld =
				!!frame &&
				document.hasFocus() &&
				(frame.getRootNode() as Document | ShadowRoot).activeElement === frame;
			check = null;
		}
		if (!token && required) throw new Error('check');
		return token;
	}
	async function tokenFor(): Promise<string | null> {
		bare = true;
		const token = await (options.token ?? checkToken)();
		bare = !token;
		return token;
	}

	const submitter = createSubmitter({
		send: (body) => client.submit(body),
		token: tokenFor,
		delays: options.resendDelays,
		onResend: () => {
			sending = 'resolving';
			announcement = '';
		}
	});

	function research(): BookingResearchAnswers | null {
		const out: BookingResearchAnswers = {};
		const kinds = (data?.link.research.fields ?? []).map((field) => field.kind);
		const links = fields.links
			.map((link) => link.trim())
			.filter((link) => /^https?:\/\//i.test(link));
		if (kinds.includes('website') && links.length) out.website = links.slice(0, MAX_RESEARCH_LINKS);
		for (const kind of ['topic', 'bio', 'talking_points', 'avoid'] as const) {
			const value = fields.research[kind]?.trim();
			if (kinds.includes(kind) && value) out[kind] = value;
		}
		return Object.keys(out).length ? out : null;
	}

	/** The request as it stands, or null when there is no link or no time. */
	function draft(): BookingRequestDraft | null {
		if (!data || !selectedSlot) return null;
		const link = data.link;
		const guests =
			link.allow_additional_guests && link.max_additional_guests > 0
				? fields.guests
						.map((guest) => ({ name: guest.name.trim(), email: guest.email.trim() }))
						.filter((guest) => guest.name && guest.email)
				: [];
		const answers = research();
		const origin = typeof location !== 'undefined' ? location.origin : '';
		return {
			contract: BOOKING_CONTRACT,
			link: { podcast_slug: data.show.slug, booking_slug: link.slug },
			start_time: selectedSlot.start,
			timezone: zone,
			time_format: timeFormat,
			guest: {
				name: fields.name.trim(),
				email: fields.email.trim(),
				...(link.collect_phone && fields.phone.trim() ? { phone: fields.phone.trim() } : {}),
				...(fields.notes.trim() ? { notes: fields.notes } : {})
			},
			...(Object.keys(fields.answers).length ? { answers: { ...fields.answers } } : {}),
			...(link.research.enabled && answers ? { research: answers } : {}),
			...(guests.length ? { additional_guests: guests } : {}),
			additional_guests_informed: guests.length > 0 && fields.guestsInformed,
			legal_acceptance: {
				terms_accepted: true,
				privacy_acknowledged: true,
				terms_version: data.legal.terms_version,
				privacy_version: data.legal.privacy_version
			},
			...(origin && origin !== 'null' ? { embed_origin: origin.slice(0, 255) } : {})
		};
	}

	async function submit(): Promise<void> {
		if (sending === 'sending' || sending === 'resolving') return;
		const strings = options.strings();
		if (!sent) {
			const request = draft();
			if (!request || !request.guest.name || !request.guest.email) {
				// At the details with no time: the time has gone since it was chosen.
				error = request ? strings.requiredFields : strings.error_session_full;
				return;
			}
			if (!fields.legal) {
				error = strings.legalRequired;
				return;
			}
			sent = { request, data: data!, date: selectedDate!, slot: selectedSlot!, zone, pageUrl };
		}
		const attempt = sent;
		error = '';
		fieldErrors = {};
		sending = 'sending';
		announcement = strings.submitting;
		const result = await submitter.submit(attempt.request).catch(() => null);
		announcement = '';
		if (!result) {
			// The check this link requires gave no token: nothing was sent. The
			// form keeps what was typed for "Try again".
			sent = null;
			sending = 'idle';
			failure = 'check';
			moveFocus('state');
			return;
		}
		if (!result.ok && result.error.uncertain) {
			// Still unanswered: the form stays as it is until this request is
			// settled, and the next press sends the same request again.
			sending = 'unresolved';
			moveFocus('submit');
			return;
		}
		sent = null;
		if (result.ok) {
			invitationFailed = (result.data.invitation_delivery_failures ?? 0) > 0;
			const target = redirectTarget(result.data.redirect_url);
			const framed =
				options.framed() || (typeof window !== 'undefined' && window.self !== window.top);
			redirect = target ? { url: target.href, host: target.hostname, framed } : null;
			confirmed = attempt;
			view = redirect ? 'redirect' : 'success';
			// From here a change the page made meanwhile applies, under the
			// confirmation.
			sending = 'idle';
			confirmedOn = linkKey;
			moveFocus('done');
			options.onRequested?.({ receipt: result.data.receipt ?? null, redirecting: !!redirect });
			// The host's page is on the site the form is on: no notice is needed.
			if (redirect && !framed && sameSiteHost(location.hostname, target!.hostname)) {
				(options.navigate ?? ((url: string) => location.assign(url)))(redirect.url);
			}
			return;
		}
		sending = 'idle';
		if (result.error.code === 'upgrade_required') {
			failure = 'upgrade';
			moveFocus('state');
			return;
		}
		if (result.error.code === 'check_required') {
			hostAsks = true;
			if (bare) {
				failure = 'check';
				moveFocus('state');
				return;
			}
		}
		error = bookingErrorMessage(options.strings(), options.language(), result.error);
		fieldErrors = Object.fromEntries(result.error.fields.map((field) => [field.key, field.code]));
		// The focus goes to the field the host names, or, when it is on
		// nothing, to the button under the sentence.
		moveFocus(result.error.fields.length ? 'invalid' : 'refused');
	}

	return {
		get phase() {
			return phase;
		},
		get data() {
			return data;
		},
		/** The booking page's address: every state links to it. */
		get pageUrl() {
			return (view !== 'flow' && confirmed?.pageUrl) || pageUrl;
		},
		get mounted() {
			return mounted;
		},
		get zone() {
			return zone;
		},
		get linkZone() {
			return linkZone;
		},
		get timeFormat() {
			return timeFormat;
		},
		get ended() {
			return ended;
		},
		get month() {
			return month;
		},
		get canGoBack() {
			return compareMonths(month, firstMonth) > 0;
		},
		get canGoForward() {
			return compareMonths(month, lastMonth) < 0;
		},
		get dates() {
			return dates;
		},
		get datesStatus() {
			return datesStatus;
		},
		get step() {
			return step;
		},
		get selectedDate() {
			return selectedDate;
		},
		get slots() {
			return slots;
		},
		get slotsStatus() {
			return slotsStatus;
		},
		get selectedSlot() {
			return selectedSlot;
		},
		get hasOpenedTimes() {
			return hasOpenedTimes;
		},
		get fields() {
			return fields;
		},
		get sending() {
			return sending;
		},
		/** True from the press of submit until the host has answered. */
		get locked() {
			return locked;
		},
		get error() {
			return error;
		},
		get fieldErrors() {
			return fieldErrors;
		},
		get view() {
			return view;
		},
		get redirect() {
			return redirect;
		},
		/** The request the host accepted: what the confirmation shows. */
		get confirmed() {
			return view === 'flow' ? null : confirmed;
		},
		get invitationFailed() {
			return invitationFailed;
		},
		get focus() {
			return focus;
		},
		get announcement() {
			return announcement;
		},

		/** What the form tells a guest about the days a link takes bookings for. */
		get rangeNotice(): string | null {
			const range = data?.link.bookable;
			if (!range) return null;
			const strings = options.strings();
			const day = (value: string) => formatDay(value, 'long', options.language());
			const zoneId = data!.link.timezone;
			if (range.state === 'ended' && range.until) {
				return formatString(strings.rangeEnded, { until: day(range.until), zone: zoneId });
			}
			if (range.state === 'upcoming' && range.from) {
				return range.until
					? formatString(strings.rangeUpcomingUntil, {
							from: day(range.from),
							until: day(range.until),
							zone: zoneId
						})
					: formatString(strings.rangeUpcoming, { from: day(range.from), zone: zoneId });
			}
			if (range.state === 'open' && range.until) {
				return formatString(strings.rangeOpenUntil, { until: day(range.until), zone: zoneId });
			}
			return null;
		},

		/**
		 * "Try again" in a state. After a check that gave no token the same
		 * request goes again, with everything the visitor gave; after any
		 * other state the link is read again.
		 */
		retry() {
			const again = failure === 'check';
			failure = null;
			if (!again) reload += 1;
			else if (step === 'form') {
				moveFocus('details');
				void submit();
			}
		},
		retryDates() {
			datesStatus = 'loading';
			datesRetry += 1;
		},
		retryTimes() {
			slotsRetry += 1;
		},
		/** The check page's address and whether it is shown, while a check is running. */
		get check() {
			return check;
		},
		/** Takes the frame the check page is in; its check ends when the frame goes. */
		checkFrame(frame: HTMLIFrameElement) {
			checkFrame = frame;
			const stop = stopCheck;
			return () => {
				if (checkFrame === frame) checkFrame = null;
				stop();
				// The frame has gone. One taken out while it held the focus leaves
				// the page's window without it, and the form could not then tell
				// a visitor who is here from one who has left: the window takes
				// it back. A visitor who went from the check into another frame
				// of the page still has the focus under this document, and is
				// left alone.
				if (frameHeld && !document.hasFocus()) window.focus();
				frameHeld = false;
			};
		},

		selectDate(day: string) {
			if (locked || !dates.includes(day)) return;
			// The chosen day pressed again: its times, and a time chosen among
			// them, stay as they are. Nothing asks for them a second time.
			if (day === selectedDate) return;
			// The form's status line says which day, and says it first: it is
			// written to the page before the times open, whose own line then
			// counts them when they arrive.
			announcement = formatString(options.strings().dateSelected, {
				date: dayName(day, options.language())
			});
			flushSync();
			error = '';
			selectedDate = day;
			selectedSlot = null;
			slots = [];
			slotsStatus = 'loading';
			step = 'times';
			hasOpenedTimes = true;
			// A narrow form has just replaced the calendar with the times, so
			// the focus follows. A wide one opens them beside the calendar and
			// the focus stays on the day; the count of times is its news.
			if (!options.wide()) moveFocus('times');
		},
		changeMonth(count: number) {
			const next = addMonths(month, count);
			if (locked || compareMonths(next, firstMonth) < 0 || compareMonths(next, lastMonth) > 0) {
				return;
			}
			shownMonth = next;
			// At once, so no one sees the new month with the last month's days.
			datesStatus = 'loading';
			dates = [];
			selectedDate = null;
			selectedSlot = null;
			slots = [];
			step = 'calendar';
			announcement = '';
		},
		changeZone(next: string) {
			if (locked || next === zone || !isValidZone(next)) return;
			pickedZone = next;
			datesStatus = 'loading';
			selectedSlot = null;
			slots = [];
			if (selectedDate) slotsStatus = 'loading';
			step = selectedDate ? 'times' : 'calendar';
		},
		/** The visitor pressed the 12 or 24 hour toggle: the one thing the form stores. */
		setTimeFormat(format: BookingTimeFormat) {
			if (locked) return;
			chosenFormat = format;
			writeTimeFormat(format);
		},
		selectSlot(slot: BookingSlot) {
			if (locked) return;
			error = '';
			selectedSlot = slot;
		},
		confirmSlot() {
			if (locked || !selectedSlot || slotsStatus !== 'ready') return;
			error = '';
			step = 'form';
			moveFocus('details');
		},
		back() {
			if (locked) return;
			error = '';
			if (step === 'form') {
				step = 'times';
				moveFocus('times');
			} else if (step === 'times') {
				step = 'calendar';
				selectedDate = null;
				selectedSlot = null;
				slots = [];
				announcement = '';
				moveFocus('day');
			}
		},

		setField(name: 'name' | 'email' | 'phone' | 'notes', value: string) {
			if (!locked) fields[name] = value;
		},
		setAnswer(key: string, value: string | boolean) {
			if (!locked) fields.answers[key] = value;
		},
		setResearch(kind: Exclude<BookingResearchKind, 'website'>, value: string) {
			if (!locked) fields.research[kind] = value;
		},
		setLinks(links: string[]) {
			if (!locked) fields.links = links.length ? links.slice(0, MAX_RESEARCH_LINKS) : [''];
		},
		/** Any change to the extra guests asks for their consent again. */
		setGuests(guests: BookingGuest[]) {
			if (locked) return;
			const before = fields.guests.length;
			fields.guestsInformed = false;
			fields.guests = guests.slice(0, Math.max(0, data?.link.max_additional_guests ?? 0));
			// A new guest's name takes the focus; with a guest gone it goes to
			// the button that adds one, so the keyboard is never left nowhere.
			if (fields.guests.length > before) moveFocus('guest');
			else if (fields.guests.length < before) moveFocus('add-guest');
		},
		setGuestsInformed(value: boolean) {
			if (!locked) fields.guestsInformed = value;
		},
		setLegal(value: boolean) {
			if (!locked) fields.legal = value;
		},
		/** Shows a sentence above the submit button, such as a field the browser refused. */
		fail(message: string) {
			error = message;
		},
		submit,
		/** The guest chose to stay on the page they are on. */
		stay() {
			view = 'success';
			moveFocus('done');
		}
	};
}

export type Booking = ReturnType<typeof createBooking>;
