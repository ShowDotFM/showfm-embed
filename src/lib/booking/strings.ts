/**
 * The booking form's strings, in English, German (formal) and French. All
 * three are here, in the booking chunk: the form is only loaded where a
 * booking element is, and it must not wait for a second file to speak the
 * page's language.
 *
 * The English is the booking page's own wording. The rules are the player's
 * (strings.ts): `{name}` placeholders, and `window.showfmStrings` or the
 * element's `strings` property override any key.
 *
 * Every error code of the booking host has a sentence, `error_{code}`
 * (types.ts lists the codes).
 *
 * Pure: no DOM work at import time.
 */
import { pickStrings, type Language } from '../strings.js';
import type { BookingErrorCode } from './types.js';

type ErrorStrings = Record<`error_${BookingErrorCode}`, string>;

const ERRORS_EN: ErrorStrings = {
	error_validation_failed:
		'Some of the details could not be accepted. Please check the form and try again.',
	error_not_found: 'This booking page is not accepting bookings at the moment.',
	error_idempotency_conflict:
		'This request changed while it was being sent. Please check the form and send it again.',
	error_upgrade_required: 'This booking form is out of date. Please use the booking page instead.',
	error_check_required: 'We could not confirm the security check. Please try again.',
	error_rate_limited: 'Too many requests. Please try again later.',
	error_payload_too_large: 'Your answers are too long to send. Please shorten them and try again.',
	error_not_accepting: 'This podcast is not currently accepting bookings.',
	error_check_unavailable:
		'The security check is not available right now. Please try again in a few minutes.',
	error_temporarily_unavailable:
		'Booking is not available right now. Please try again in a few minutes.',
	error_internal_error: 'Something went wrong. Please try again.',
	error_legal_acceptance_required:
		'Please agree to the Terms of Service and acknowledge the Privacy Policy. If this page has been open for a while, refresh it to see the current versions.',
	error_guests_not_informed:
		'Please confirm that you have told the additional guests about the invitation and have permission to share their email addresses.',
	error_duplicate_attendee_email:
		'Two of the people on this booking share an email address. Please give each guest their own.',
	error_attendee_email_already_in_session:
		'Someone with that email address is already booked into this slot.',
	error_additional_guests_invalid: 'This booking link does not allow that many extra guests.',
	error_additional_guests_must_be_array:
		'Something went wrong with the extra guests on this booking. Please refresh the page and try again.',
	error_booking_link_inactive: 'Booking link is not active',
	error_past: 'Cannot book a time in the past',
	error_min_notice: 'This time is too soon to book. Please choose a later time.',
	error_max_advance: 'This time is too far ahead to book. Please choose an earlier time.',
	error_outside_bookable_range:
		'This time is outside the days this link takes bookings for. Please choose another day.',
	error_slot_does_not_match_rules: 'Selected time is not a valid booking slot',
	error_additional_guests_not_allowed: 'This booking link does not allow additional guests',
	error_too_many_additional_guests: 'This booking link does not allow that many additional guests.',
	error_custom_field_required: 'Please answer every required question.',
	error_custom_field_invalid_value:
		'One of your answers could not be accepted. Please check it and try again.',
	error_ai_field_required: 'Please answer every required question.',
	error_ai_research_not_enabled: 'This booking link does not accept AI research answers',
	error_busy_period_conflict: 'Selected time conflicts with the host calendar',
	error_cross_link_check_failed:
		'Unable to verify host availability across booking links; please try again',
	error_host_day_closed:
		'The host is not taking more bookings at this time. Please choose another day.',
	error_closed_day_check_failed: 'Unable to verify host availability; please try again',
	error_session_full: 'Sorry, that time has just been taken. Please choose another slot.',
	error_month_full:
		'This month is fully booked for new recordings. Please pick a date in another month.',
	error_recording_window:
		'The selected time is outside the available booking window. Please choose another time.',
	error_invitation_unavailable:
		'We cannot send these invitations right now. Please try later or book without additional guests.'
};

export const BOOKING_EN = {
	// ── The form as a whole ──────────────────────────────────────────────
	loading: 'Loading booking form…',
	/** Every state links to the booking page with these words. */
	openBookingPage: 'Open the booking page',
	retry: 'Try again',
	/** The heading over a form that cannot take a booking. */
	stateTitle: 'Booking Unavailable',
	stateNotFound:
		"This booking link is no longer active or doesn't exist. The host may have disabled it or changed their availability settings.",
	stateNotAccepting: 'This podcast is not currently accepting bookings. Please check back later.',
	stateNetwork: 'The booking form could not be loaded. Please check your connection and try again.',
	stateUpgrade: 'This booking form is out of date. Please use the booking page instead.',
	stateRateLimited: 'Too many requests. Please try again later.',
	stateCheck:
		'The security check could not load. Please try again, or use the booking page instead.',

	// ── About the booking ────────────────────────────────────────────────
	minutes: '{n} min',
	videoCall: 'Video Call',
	inPerson: 'In person',
	/** "9:00 AM - 9:30 AM" */
	timeRange: '{start} - {end}',

	// ── Calendar ─────────────────────────────────────────────────────────
	selectDateTime: 'Select a date & time',
	calendarLabel: 'Choose a booking date',
	previousMonth: 'Previous',
	nextMonth: 'Next',
	findingDates: 'Finding available dates…',
	chooseDate: 'Choose an available date.',
	/** Said to a screen reader when a day is chosen: "Selected date: Saturday, December 26, 2026". */
	dateSelected: 'Selected date: {date}',
	noDates: 'No available dates this month. Try another month.',
	datesError: 'Unable to load available dates. Please try again.',
	retryDates: 'Retry availability',
	rangeEnded: 'This link stopped taking bookings after {until} ({zone}).',
	rangeUpcoming: 'This link takes bookings from {from} ({zone}).',
	rangeUpcomingUntil: 'This link takes bookings from {from} to {until} ({zone}).',
	rangeOpenUntil: 'This link takes bookings until {until} ({zone}).',

	// ── Times ────────────────────────────────────────────────────────────
	selectTime: 'Select a time',
	findingTimes: 'Finding times…',
	timesAvailableOne: '{n} time available',
	timesAvailableOther: '{n} times available',
	timesError: 'Unable to load times. Please try again.',
	retryTimes: 'Retry times',
	noTimes: 'No available times',
	noTimesForDate: 'No available times for this date',
	confirmTime: 'Confirm {time}',
	/** Under the confirm button: "30 min · Eastern Time". */
	durationZone: '{minutes} min · {zone}',
	selectDateFirst: 'Select a date to see available times.',
	timeFormat: 'Time format',
	clock12: '12h',
	clock24: '24h',

	// ── Time zone ────────────────────────────────────────────────────────
	changeTimeZone: 'Change time zone',
	chooseTimeZone: 'Choose your time zone',
	timeZoneHelp: 'Search by city, region or time zone.',
	searchTimeZones: 'Search time zones',
	timeZone: 'Time zone',
	closeTimeZones: 'Close time zone chooser',
	noTimeZones: 'No timezones found for "{query}"',
	/** Said to a screen reader as a search narrows the list of zones. */
	timeZonesFoundOne: '{n} time zone',
	timeZonesFoundOther: '{n} time zones',
	zonesUsCanada: 'US/Canada',
	zonesAmerica: 'America',
	zonesEurope: 'Europe',
	zonesAsia: 'Asia',
	zonesAfrica: 'Africa',
	zonesAustralia: 'Australia',
	zonesPacific: 'Pacific',
	zonesAtlantic: 'Atlantic',
	zonesUtc: 'UTC',

	// ── Details ──────────────────────────────────────────────────────────
	back: 'Back',
	goBack: 'Go back',
	goBackTimes: 'Go back to select a different time',
	enterDetails: 'Enter your details',
	/** "Sat 26 Dec at 9:00 AM GMT" */
	dateAtTime: '{date} at {time}',
	name: 'Name',
	email: 'Email',
	phone: 'Phone',
	notesEpisode: 'Please share anything that will help prepare for our interview',
	notesMeeting: 'Please share anything that will help prepare for our meeting',
	notesPlaceholder: "Topics you'd like to discuss, your background, questions you have...",
	yourDetails: 'Your details',
	additionalGuests: 'Additional guests',
	additionalQuestions: 'Additional questions',
	helpPrepareEpisode: 'Help your host prepare',
	helpPrepareMeeting: 'Help your organiser prepare',
	helpPrepareBlurbEpisode:
		'These answers help the host prepare for your conversation, with AI assistance.',
	helpPrepareBlurbMeeting:
		'These answers help the organiser prepare for your conversation, with AI assistance.',
	anythingElse: 'Anything else?',
	anythingElseLabelEpisode: 'Anything else your host should know?',
	anythingElseLabelMeeting: 'Anything else your organiser should know?',
	anythingElsePlaceholder:
		'Scheduling constraints, accessibility needs, anything not covered above...',
	chipRequired: 'Required',
	chipComplete: 'Complete',
	chipOptional: 'Optional',
	chipAdded: 'Added',
	chipCountAddedOne: '{n} added',
	chipCountAddedOther: '{n} added',
	chipAnswered: '{answered} of {total} answered',
	guestsHelpEpisodeOne:
		'Invite up to {n} other person to join this recording. Each person will receive an invitation to accept or decline. Joining details and guest portal access follow only after they accept and the host confirms.',
	guestsHelpEpisodeOther:
		'Invite up to {n} other people to join this recording. Each person will receive an invitation to accept or decline. Joining details and guest portal access follow only after they accept and the host confirms.',
	guestsHelpMeetingOne:
		'Invite up to {n} other person to join this meeting. Each person will receive an invitation to accept or decline. Joining details follow only after they accept and the organiser confirms.',
	guestsHelpMeetingOther:
		'Invite up to {n} other people to join this meeting. Each person will receive an invitation to accept or decline. Joining details follow only after they accept and the organiser confirms.',
	guestsCount: '{count} / {max}',
	guestNumber: 'Guest {n}',
	removeGuest: 'Remove guest {n}',
	addGuest: 'Add another guest',
	guestsMax: "You've added the maximum number of additional guests for this booking.",
	guestsInformed:
		'I have told these people about this invitation and have permission to share their email addresses.',
	selectOption: 'Select an option',
	yes: 'Yes',
	researchWebsitePlaceholder: 'https://example.com',
	researchTopicPlaceholder: 'The topic or story you want to talk about',
	researchBioPlaceholder: 'A few sentences about who you are and what you do',
	researchTalkingPointsPlaceholder: 'Anything you definitely want the conversation to include',
	researchAvoidPlaceholder: 'Topics that are off-limits (optional)',
	addLink: 'Add another link',
	removeLink: 'Remove link {n}',
	/** The name of a second or third link field: "Your website 2". */
	linkNumber: '{label} {n}',
	linkTitle: 'Link must start with http:// or https://',
	/** `{terms}` and `{privacy}` become links named by the next two strings. */
	legalAgree: 'I agree to the {terms} and acknowledge the {privacy}.',
	termsOfService: 'Terms of Service',
	privacyPolicy: 'Privacy Policy',
	submitEpisode: 'Schedule Interview',
	submitMeeting: 'Book Meeting',
	submitting: 'Scheduling...',
	requiredFields: 'Please fill in all required fields',
	legalRequired: 'Please agree to the Terms of Service and acknowledge the Privacy Policy.',
	/** Under a field the booking host did not accept. */
	fieldRequired: 'This field is required.',
	fieldInvalid: 'Please check this answer.',
	fieldTooLong: 'This answer is too long.',

	// ── Sending ──────────────────────────────────────────────────────────
	resolving: 'Still checking that your request arrived. Please wait…',
	unresolved:
		'We could not confirm that your request arrived. Check your connection and try again. Your request will not be sent twice.',
	checkAgain: 'Check again',
	checkTitle: 'Security check',
	checkPrompt: 'Please complete the security check to send your request.',
	errorGeneric: 'Something went wrong creating your booking. Please try again.',

	// ── After a request ──────────────────────────────────────────────────
	successTitle: 'Booking Request Sent!',
	successBodyEpisode:
		'Your booking request has been submitted. The host will review and confirm shortly.',
	successBodyMeeting:
		'Your booking request has been submitted. The organiser will review and confirm shortly.',
	whatNext: 'What happens next?',
	nextEmailEpisode: "You'll receive a confirmation email once the host accepts your booking.",
	nextEmailMeeting: "You'll receive a confirmation email once the organiser accepts your booking.",
	nextInvite: 'A calendar invite will be sent with meeting details.',
	nextReviewEpisode: 'The host will review your request and respond shortly.',
	nextReviewMeeting: 'The organiser will review your request and respond shortly.',
	hostMessageEpisode: 'Message from the host',
	hostMessageMeeting: 'Message from the organiser',
	invitationFailed:
		'Your booking request is saved, but an additional-guest invitation could not be sent. Please tell the organiser which guests need an invitation.',
	bookAnother: 'Book Another Time',
	redirectTitle: 'Your request has been sent',
	/** `{host}` is the site the guest goes on to, such as "example.com". */
	redirectBody: 'Next, continue to {host}.',
	redirectContinue: 'Continue',
	redirectStay: 'Stay here',
	redirectAddress: 'Address: {url}',

	// ── The thank-you message ────────────────────────────────────────────
	receiptThanks: 'Thanks, {name}.',
	receiptSent: 'Your request has been sent.',
	receiptGeneric: 'Thanks. Your request has been sent.',
	/** "Guest interview with Test Signal" */
	receiptDetail: '{link} with {show}',

	...ERRORS_EN
};

export type BookingStrings = typeof BOOKING_EN;
export type BookingStringKey = keyof BookingStrings;

export const BOOKING_DE: BookingStrings = {
	loading: 'Buchungsformular wird geladen…',
	openBookingPage: 'Buchungsseite öffnen',
	retry: 'Erneut versuchen',
	stateTitle: 'Buchung nicht verfügbar',
	stateNotFound:
		'Dieser Buchungslink ist nicht mehr aktiv oder existiert nicht. Möglicherweise wurde er deaktiviert oder die Verfügbarkeit wurde geändert.',
	stateNotAccepting:
		'Dieser Podcast nimmt derzeit keine Buchungen an. Bitte versuchen Sie es später noch einmal.',
	stateNetwork:
		'Das Buchungsformular konnte nicht geladen werden. Bitte prüfen Sie Ihre Verbindung und versuchen Sie es erneut.',
	stateUpgrade:
		'Dieses Buchungsformular ist veraltet. Bitte nutzen Sie stattdessen die Buchungsseite.',
	stateRateLimited: 'Zu viele Anfragen. Bitte versuchen Sie es später noch einmal.',
	stateCheck:
		'Die Sicherheitsprüfung konnte nicht geladen werden. Bitte versuchen Sie es erneut oder nutzen Sie stattdessen die Buchungsseite.',

	minutes: '{n} Min.',
	videoCall: 'Videoanruf',
	inPerson: 'Vor Ort',
	timeRange: '{start} – {end}',

	selectDateTime: 'Datum und Uhrzeit wählen',
	calendarLabel: 'Buchungsdatum wählen',
	previousMonth: 'Vorheriger Monat',
	nextMonth: 'Nächster Monat',
	findingDates: 'Verfügbare Termine werden gesucht…',
	chooseDate: 'Wählen Sie ein verfügbares Datum.',
	dateSelected: 'Ausgewähltes Datum: {date}',
	noDates: 'In diesem Monat sind keine Termine frei. Versuchen Sie einen anderen Monat.',
	datesError:
		'Die verfügbaren Termine konnten nicht geladen werden. Bitte versuchen Sie es erneut.',
	retryDates: 'Verfügbarkeit erneut laden',
	rangeEnded: 'Dieser Link nahm bis zum {until} ({zone}) Buchungen an.',
	rangeUpcoming: 'Dieser Link nimmt ab dem {from} ({zone}) Buchungen an.',
	rangeUpcomingUntil: 'Dieser Link nimmt vom {from} bis zum {until} ({zone}) Buchungen an.',
	rangeOpenUntil: 'Dieser Link nimmt bis zum {until} ({zone}) Buchungen an.',

	selectTime: 'Uhrzeit wählen',
	findingTimes: 'Zeiten werden gesucht…',
	timesAvailableOne: '{n} Zeit verfügbar',
	timesAvailableOther: '{n} Zeiten verfügbar',
	timesError: 'Die Zeiten konnten nicht geladen werden. Bitte versuchen Sie es erneut.',
	retryTimes: 'Zeiten erneut laden',
	noTimes: 'Keine freien Zeiten',
	noTimesForDate: 'Keine freien Zeiten an diesem Tag',
	confirmTime: '{time} bestätigen',
	durationZone: '{minutes} Min. · {zone}',
	selectDateFirst: 'Wählen Sie ein Datum, um die freien Zeiten zu sehen.',
	timeFormat: 'Zeitformat',
	clock12: '12h',
	clock24: '24h',

	changeTimeZone: 'Zeitzone ändern',
	chooseTimeZone: 'Wählen Sie Ihre Zeitzone',
	timeZoneHelp: 'Suchen Sie nach Stadt, Region oder Zeitzone.',
	searchTimeZones: 'Zeitzonen durchsuchen',
	timeZone: 'Zeitzone',
	closeTimeZones: 'Zeitzonenauswahl schließen',
	noTimeZones: 'Keine Zeitzonen für „{query}“ gefunden',
	timeZonesFoundOne: '{n} Zeitzone',
	timeZonesFoundOther: '{n} Zeitzonen',
	zonesUsCanada: 'USA/Kanada',
	zonesAmerica: 'Amerika',
	zonesEurope: 'Europa',
	zonesAsia: 'Asien',
	zonesAfrica: 'Afrika',
	zonesAustralia: 'Australien',
	zonesPacific: 'Pazifik',
	zonesAtlantic: 'Atlantik',
	zonesUtc: 'UTC',

	back: 'Zurück',
	goBack: 'Zurück',
	goBackTimes: 'Zurück, um eine andere Zeit zu wählen',
	enterDetails: 'Geben Sie Ihre Angaben ein',
	dateAtTime: '{date} um {time}',
	name: 'Name',
	email: 'E-Mail',
	phone: 'Telefon',
	notesEpisode: 'Bitte teilen Sie uns alles mit, was bei der Vorbereitung unseres Interviews hilft',
	notesMeeting: 'Bitte teilen Sie uns alles mit, was bei der Vorbereitung unseres Termins hilft',
	notesPlaceholder: 'Themen, über die Sie sprechen möchten, Ihr Hintergrund, Ihre Fragen …',
	yourDetails: 'Ihre Angaben',
	additionalGuests: 'Weitere Gäste',
	additionalQuestions: 'Weitere Fragen',
	helpPrepareEpisode: 'Helfen Sie Ihrem Host bei der Vorbereitung',
	helpPrepareMeeting: 'Helfen Sie bei der Vorbereitung',
	helpPrepareBlurbEpisode:
		'Diese Antworten helfen dem Host, sich mit KI-Unterstützung auf Ihr Gespräch vorzubereiten.',
	helpPrepareBlurbMeeting:
		'Diese Antworten helfen den Organisatoren, sich mit KI-Unterstützung auf Ihr Gespräch vorzubereiten.',
	anythingElse: 'Noch etwas?',
	anythingElseLabelEpisode: 'Gibt es noch etwas, das Ihr Host wissen sollte?',
	anythingElseLabelMeeting: 'Gibt es noch etwas, das die Organisatoren wissen sollten?',
	anythingElsePlaceholder:
		'Terminliche Einschränkungen, Anforderungen an die Barrierefreiheit, alles, was oben fehlt …',
	chipRequired: 'Erforderlich',
	chipComplete: 'Vollständig',
	chipOptional: 'Optional',
	chipAdded: 'Hinzugefügt',
	chipCountAddedOne: '{n} hinzugefügt',
	chipCountAddedOther: '{n} hinzugefügt',
	chipAnswered: '{answered} von {total} beantwortet',
	guestsHelpEpisodeOne:
		'Laden Sie bis zu {n} weitere Person zu dieser Aufnahme ein. Jede Person erhält eine Einladung, die sie annehmen oder ablehnen kann. Die Zugangsdaten und der Zugang zum Gästeportal folgen erst, wenn sie angenommen hat und der Host bestätigt.',
	guestsHelpEpisodeOther:
		'Laden Sie bis zu {n} weitere Personen zu dieser Aufnahme ein. Jede Person erhält eine Einladung, die sie annehmen oder ablehnen kann. Die Zugangsdaten und der Zugang zum Gästeportal folgen erst, wenn sie angenommen hat und der Host bestätigt.',
	guestsHelpMeetingOne:
		'Laden Sie bis zu {n} weitere Person zu diesem Termin ein. Jede Person erhält eine Einladung, die sie annehmen oder ablehnen kann. Die Zugangsdaten folgen erst, wenn sie angenommen hat und die Organisatoren bestätigen.',
	guestsHelpMeetingOther:
		'Laden Sie bis zu {n} weitere Personen zu diesem Termin ein. Jede Person erhält eine Einladung, die sie annehmen oder ablehnen kann. Die Zugangsdaten folgen erst, wenn sie angenommen hat und die Organisatoren bestätigen.',
	guestsCount: '{count} / {max}',
	guestNumber: 'Gast {n}',
	removeGuest: 'Gast {n} entfernen',
	addGuest: 'Weiteren Gast hinzufügen',
	guestsMax: 'Sie haben die maximale Anzahl weiterer Gäste für diese Buchung hinzugefügt.',
	guestsInformed:
		'Ich habe diese Personen über die Einladung informiert und darf ihre E-Mail-Adressen weitergeben.',
	selectOption: 'Option wählen',
	yes: 'Ja',
	researchWebsitePlaceholder: 'https://example.com',
	researchTopicPlaceholder: 'Das Thema oder die Geschichte, über die Sie sprechen möchten',
	researchBioPlaceholder: 'Ein paar Sätze dazu, wer Sie sind und was Sie tun',
	researchTalkingPointsPlaceholder: 'Alles, was im Gespräch unbedingt vorkommen soll',
	researchAvoidPlaceholder: 'Themen, über die Sie nicht sprechen möchten (optional)',
	addLink: 'Weiteren Link hinzufügen',
	removeLink: 'Link {n} entfernen',
	linkNumber: '{label} {n}',
	linkTitle: 'Der Link muss mit http:// oder https:// beginnen',
	legalAgree: 'Ich stimme den {terms} zu und nehme die {privacy} zur Kenntnis.',
	termsOfService: 'Nutzungsbedingungen',
	privacyPolicy: 'Datenschutzerklärung',
	submitEpisode: 'Interview planen',
	submitMeeting: 'Termin buchen',
	submitting: 'Wird gesendet …',
	requiredFields: 'Bitte füllen Sie alle Pflichtfelder aus',
	legalRequired:
		'Bitte stimmen Sie den Nutzungsbedingungen zu und nehmen Sie die Datenschutzerklärung zur Kenntnis.',
	fieldRequired: 'Dieses Feld ist erforderlich.',
	fieldInvalid: 'Bitte prüfen Sie diese Angabe.',
	fieldTooLong: 'Diese Angabe ist zu lang.',

	resolving: 'Wir prüfen noch, ob Ihre Anfrage angekommen ist. Bitte warten Sie …',
	unresolved:
		'Wir konnten nicht bestätigen, dass Ihre Anfrage angekommen ist. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut. Ihre Anfrage wird nicht doppelt gesendet.',
	checkAgain: 'Erneut prüfen',
	checkTitle: 'Sicherheitsprüfung',
	checkPrompt: 'Bitte schließen Sie die Sicherheitsprüfung ab, um Ihre Anfrage zu senden.',
	errorGeneric:
		'Beim Anlegen Ihrer Buchung ist etwas schiefgelaufen. Bitte versuchen Sie es erneut.',

	successTitle: 'Buchungsanfrage gesendet!',
	successBodyEpisode:
		'Ihre Buchungsanfrage wurde übermittelt. Der Host prüft sie und bestätigt in Kürze.',
	successBodyMeeting:
		'Ihre Buchungsanfrage wurde übermittelt. Die Organisatoren prüfen sie und bestätigen in Kürze.',
	whatNext: 'Wie geht es weiter?',
	nextEmailEpisode:
		'Sie erhalten eine Bestätigung per E-Mail, sobald der Host Ihre Buchung annimmt.',
	nextEmailMeeting:
		'Sie erhalten eine Bestätigung per E-Mail, sobald die Organisatoren Ihre Buchung annehmen.',
	nextInvite: 'Sie erhalten eine Kalendereinladung mit den Angaben zum Termin.',
	nextReviewEpisode: 'Der Host prüft Ihre Anfrage und meldet sich in Kürze.',
	nextReviewMeeting: 'Die Organisatoren prüfen Ihre Anfrage und melden sich in Kürze.',
	hostMessageEpisode: 'Nachricht vom Host',
	hostMessageMeeting: 'Nachricht der Organisatoren',
	invitationFailed:
		'Ihre Buchungsanfrage ist gespeichert, aber eine Einladung an einen weiteren Gast konnte nicht gesendet werden. Bitte teilen Sie den Organisatoren mit, welche Gäste eine Einladung benötigen.',
	bookAnother: 'Weiteren Termin buchen',
	redirectTitle: 'Ihre Anfrage wurde gesendet',
	redirectBody: 'Als Nächstes geht es weiter zu {host}.',
	redirectContinue: 'Weiter',
	redirectStay: 'Hier bleiben',
	redirectAddress: 'Adresse: {url}',

	receiptThanks: 'Danke, {name}.',
	receiptSent: 'Ihre Anfrage wurde gesendet.',
	receiptGeneric: 'Danke. Ihre Anfrage wurde gesendet.',
	receiptDetail: '{link} mit {show}',

	error_validation_failed:
		'Einige Angaben konnten nicht angenommen werden. Bitte prüfen Sie das Formular und versuchen Sie es erneut.',
	error_not_found: 'Diese Buchungsseite nimmt derzeit keine Buchungen an.',
	error_idempotency_conflict:
		'Diese Anfrage hat sich während des Sendens geändert. Bitte prüfen Sie das Formular und senden Sie es erneut.',
	error_upgrade_required:
		'Dieses Buchungsformular ist veraltet. Bitte nutzen Sie stattdessen die Buchungsseite.',
	error_check_required:
		'Wir konnten die Sicherheitsprüfung nicht bestätigen. Bitte versuchen Sie es erneut.',
	error_rate_limited: 'Zu viele Anfragen. Bitte versuchen Sie es später noch einmal.',
	error_payload_too_large:
		'Ihre Antworten sind zu lang zum Senden. Bitte kürzen Sie sie und versuchen Sie es erneut.',
	error_not_accepting: 'Dieser Podcast nimmt derzeit keine Buchungen an.',
	error_check_unavailable:
		'Die Sicherheitsprüfung ist gerade nicht verfügbar. Bitte versuchen Sie es in ein paar Minuten erneut.',
	error_temporarily_unavailable:
		'Buchungen sind gerade nicht möglich. Bitte versuchen Sie es in ein paar Minuten erneut.',
	error_internal_error: 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.',
	error_legal_acceptance_required:
		'Bitte stimmen Sie den Nutzungsbedingungen zu und nehmen Sie die Datenschutzerklärung zur Kenntnis. Wenn diese Seite schon länger geöffnet ist, laden Sie sie neu, um die aktuellen Fassungen zu sehen.',
	error_guests_not_informed:
		'Bitte bestätigen Sie, dass Sie die weiteren Gäste über die Einladung informiert haben und ihre E-Mail-Adressen weitergeben dürfen.',
	error_duplicate_attendee_email:
		'Zwei Personen dieser Buchung haben dieselbe E-Mail-Adresse. Bitte geben Sie für jeden Gast eine eigene an.',
	error_attendee_email_already_in_session:
		'Eine Person mit dieser E-Mail-Adresse ist für diesen Termin bereits gebucht.',
	error_additional_guests_invalid: 'Dieser Buchungslink erlaubt nicht so viele weitere Gäste.',
	error_additional_guests_must_be_array:
		'Bei den weiteren Gästen dieser Buchung ist etwas schiefgelaufen. Bitte laden Sie die Seite neu und versuchen Sie es erneut.',
	error_booking_link_inactive: 'Dieser Buchungslink ist nicht aktiv.',
	error_past: 'Eine Zeit in der Vergangenheit kann nicht gebucht werden.',
	error_min_notice: 'Diese Zeit ist zu kurzfristig. Bitte wählen Sie eine spätere Zeit.',
	error_max_advance: 'Diese Zeit liegt zu weit in der Zukunft. Bitte wählen Sie eine frühere Zeit.',
	error_outside_bookable_range:
		'Diese Zeit liegt außerhalb der Tage, für die dieser Link Buchungen annimmt. Bitte wählen Sie einen anderen Tag.',
	error_slot_does_not_match_rules: 'Die gewählte Zeit ist kein gültiger Buchungstermin.',
	error_additional_guests_not_allowed: 'Dieser Buchungslink erlaubt keine weiteren Gäste.',
	error_too_many_additional_guests: 'Dieser Buchungslink erlaubt nicht so viele weitere Gäste.',
	error_custom_field_required: 'Bitte beantworten Sie alle Pflichtfragen.',
	error_custom_field_invalid_value:
		'Eine Ihrer Antworten konnte nicht angenommen werden. Bitte prüfen Sie sie und versuchen Sie es erneut.',
	error_ai_field_required: 'Bitte beantworten Sie alle Pflichtfragen.',
	error_ai_research_not_enabled: 'Dieser Buchungslink nimmt keine Antworten zur KI-Recherche an.',
	error_busy_period_conflict: 'Die gewählte Zeit überschneidet sich mit dem Kalender des Hosts.',
	error_cross_link_check_failed:
		'Die Verfügbarkeit des Hosts konnte nicht geprüft werden. Bitte versuchen Sie es erneut.',
	error_host_day_closed:
		'Der Host nimmt für diesen Zeitraum keine weiteren Buchungen an. Bitte wählen Sie einen anderen Tag.',
	error_closed_day_check_failed:
		'Die Verfügbarkeit des Hosts konnte nicht geprüft werden. Bitte versuchen Sie es erneut.',
	error_session_full:
		'Diese Zeit wurde leider gerade vergeben. Bitte wählen Sie einen anderen Termin.',
	error_month_full:
		'Dieser Monat ist für neue Aufnahmen ausgebucht. Bitte wählen Sie ein Datum in einem anderen Monat.',
	error_recording_window:
		'Die gewählte Zeit liegt außerhalb des verfügbaren Buchungszeitraums. Bitte wählen Sie eine andere Zeit.',
	error_invitation_unavailable:
		'Wir können diese Einladungen gerade nicht senden. Bitte versuchen Sie es später oder buchen Sie ohne weitere Gäste.'
};

export const BOOKING_FR: BookingStrings = {
	loading: 'Chargement du formulaire de réservation…',
	openBookingPage: 'Ouvrir la page de réservation',
	retry: 'Réessayer',
	stateTitle: 'Réservation indisponible',
	stateNotFound:
		'Ce lien de réservation n’est plus actif ou n’existe pas. Il a peut-être été désactivé ou ses disponibilités ont changé.',
	stateNotAccepting:
		'Ce podcast n’accepte pas de réservations pour le moment. Veuillez réessayer plus tard.',
	stateNetwork:
		'Le formulaire de réservation n’a pas pu être chargé. Veuillez vérifier votre connexion et réessayer.',
	stateUpgrade:
		'Ce formulaire de réservation n’est plus à jour. Veuillez utiliser la page de réservation.',
	stateRateLimited: 'Trop de demandes. Veuillez réessayer plus tard.',
	stateCheck:
		'Le contrôle de sécurité n’a pas pu être chargé. Veuillez réessayer ou utiliser la page de réservation.',

	minutes: '{n} min',
	videoCall: 'Appel vidéo',
	inPerson: 'En personne',
	timeRange: '{start} – {end}',

	selectDateTime: 'Choisissez une date et une heure',
	calendarLabel: 'Choisissez une date de réservation',
	previousMonth: 'Mois précédent',
	nextMonth: 'Mois suivant',
	findingDates: 'Recherche des dates disponibles…',
	chooseDate: 'Choisissez une date disponible.',
	dateSelected: 'Date sélectionnée : {date}',
	noDates: 'Aucune date disponible ce mois-ci. Essayez un autre mois.',
	datesError: 'Impossible de charger les dates disponibles. Veuillez réessayer.',
	retryDates: 'Recharger les disponibilités',
	rangeEnded: 'Ce lien a cessé de prendre des réservations après le {until} ({zone}).',
	rangeUpcoming: 'Ce lien prend des réservations à partir du {from} ({zone}).',
	rangeUpcomingUntil: 'Ce lien prend des réservations du {from} au {until} ({zone}).',
	rangeOpenUntil: 'Ce lien prend des réservations jusqu’au {until} ({zone}).',

	selectTime: 'Choisissez une heure',
	findingTimes: 'Recherche des horaires…',
	timesAvailableOne: '{n} horaire disponible',
	timesAvailableOther: '{n} horaires disponibles',
	timesError: 'Impossible de charger les horaires. Veuillez réessayer.',
	retryTimes: 'Recharger les horaires',
	noTimes: 'Aucun horaire disponible',
	noTimesForDate: 'Aucun horaire disponible à cette date',
	confirmTime: 'Confirmer {time}',
	durationZone: '{minutes} min · {zone}',
	selectDateFirst: 'Choisissez une date pour voir les horaires disponibles.',
	timeFormat: 'Format de l’heure',
	clock12: '12h',
	clock24: '24h',

	changeTimeZone: 'Changer de fuseau horaire',
	chooseTimeZone: 'Choisissez votre fuseau horaire',
	timeZoneHelp: 'Recherchez par ville, région ou fuseau horaire.',
	searchTimeZones: 'Rechercher un fuseau horaire',
	timeZone: 'Fuseau horaire',
	closeTimeZones: 'Fermer le choix du fuseau horaire',
	noTimeZones: 'Aucun fuseau horaire trouvé pour « {query} »',
	timeZonesFoundOne: '{n} fuseau horaire',
	timeZonesFoundOther: '{n} fuseaux horaires',
	zonesUsCanada: 'États-Unis/Canada',
	zonesAmerica: 'Amérique',
	zonesEurope: 'Europe',
	zonesAsia: 'Asie',
	zonesAfrica: 'Afrique',
	zonesAustralia: 'Australie',
	zonesPacific: 'Pacifique',
	zonesAtlantic: 'Atlantique',
	zonesUtc: 'UTC',

	back: 'Retour',
	goBack: 'Retour',
	goBackTimes: 'Retour pour choisir une autre heure',
	enterDetails: 'Saisissez vos coordonnées',
	dateAtTime: '{date} à {time}',
	name: 'Nom',
	email: 'E-mail',
	phone: 'Téléphone',
	notesEpisode: 'Indiquez tout ce qui peut nous aider à préparer notre entretien',
	notesMeeting: 'Indiquez tout ce qui peut nous aider à préparer notre rendez-vous',
	notesPlaceholder: 'Les sujets que vous aimeriez aborder, votre parcours, vos questions…',
	yourDetails: 'Vos coordonnées',
	additionalGuests: 'Autres invités',
	additionalQuestions: 'Questions complémentaires',
	helpPrepareEpisode: 'Aidez votre hôte à se préparer',
	helpPrepareMeeting: 'Aidez l’organisateur à se préparer',
	helpPrepareBlurbEpisode:
		'Ces réponses aident l’hôte à préparer votre conversation, avec l’aide de l’IA.',
	helpPrepareBlurbMeeting:
		'Ces réponses aident l’organisateur à préparer votre conversation, avec l’aide de l’IA.',
	anythingElse: 'Autre chose ?',
	anythingElseLabelEpisode: 'Autre chose que votre hôte devrait savoir ?',
	anythingElseLabelMeeting: 'Autre chose que l’organisateur devrait savoir ?',
	anythingElsePlaceholder:
		'Contraintes d’horaire, besoins d’accessibilité, tout ce qui n’est pas couvert ci-dessus…',
	chipRequired: 'Obligatoire',
	chipComplete: 'Complet',
	chipOptional: 'Facultatif',
	chipAdded: 'Ajouté',
	chipCountAddedOne: '{n} ajouté',
	chipCountAddedOther: '{n} ajoutés',
	chipAnswered: '{answered} sur {total} répondues',
	guestsHelpEpisodeOne:
		'Invitez jusqu’à {n} autre personne à cet enregistrement. Chaque personne reçoit une invitation qu’elle peut accepter ou refuser. Les informations de connexion et l’accès au portail des invités ne suivent qu’après son acceptation et la confirmation de l’hôte.',
	guestsHelpEpisodeOther:
		'Invitez jusqu’à {n} autres personnes à cet enregistrement. Chaque personne reçoit une invitation qu’elle peut accepter ou refuser. Les informations de connexion et l’accès au portail des invités ne suivent qu’après son acceptation et la confirmation de l’hôte.',
	guestsHelpMeetingOne:
		'Invitez jusqu’à {n} autre personne à ce rendez-vous. Chaque personne reçoit une invitation qu’elle peut accepter ou refuser. Les informations de connexion ne suivent qu’après son acceptation et la confirmation de l’organisateur.',
	guestsHelpMeetingOther:
		'Invitez jusqu’à {n} autres personnes à ce rendez-vous. Chaque personne reçoit une invitation qu’elle peut accepter ou refuser. Les informations de connexion ne suivent qu’après son acceptation et la confirmation de l’organisateur.',
	guestsCount: '{count} / {max}',
	guestNumber: 'Invité {n}',
	removeGuest: 'Retirer l’invité {n}',
	addGuest: 'Ajouter un autre invité',
	guestsMax: 'Vous avez ajouté le nombre maximal d’autres invités pour cette réservation.',
	guestsInformed:
		'J’ai informé ces personnes de cette invitation et j’ai l’autorisation de communiquer leur adresse e-mail.',
	selectOption: 'Choisissez une option',
	yes: 'Oui',
	researchWebsitePlaceholder: 'https://example.com',
	researchTopicPlaceholder: 'Le sujet ou l’histoire dont vous souhaitez parler',
	researchBioPlaceholder: 'Quelques phrases sur vous et sur ce que vous faites',
	researchTalkingPointsPlaceholder: 'Tout ce que la conversation doit absolument aborder',
	researchAvoidPlaceholder: 'Les sujets à éviter (facultatif)',
	addLink: 'Ajouter un autre lien',
	removeLink: 'Retirer le lien {n}',
	linkNumber: '{label} {n}',
	linkTitle: 'Le lien doit commencer par http:// ou https://',
	legalAgree: 'J’accepte les {terms} et je prends connaissance de la {privacy}.',
	termsOfService: 'Conditions d’utilisation',
	privacyPolicy: 'Politique de confidentialité',
	submitEpisode: 'Planifier l’entretien',
	submitMeeting: 'Réserver le rendez-vous',
	submitting: 'Envoi en cours…',
	requiredFields: 'Veuillez remplir tous les champs obligatoires',
	legalRequired:
		'Veuillez accepter les Conditions d’utilisation et prendre connaissance de la Politique de confidentialité.',
	fieldRequired: 'Ce champ est obligatoire.',
	fieldInvalid: 'Veuillez vérifier cette réponse.',
	fieldTooLong: 'Cette réponse est trop longue.',

	resolving: 'Nous vérifions encore que votre demande est bien arrivée. Veuillez patienter…',
	unresolved:
		'Nous n’avons pas pu confirmer que votre demande est arrivée. Vérifiez votre connexion et réessayez. Votre demande ne sera pas envoyée deux fois.',
	checkAgain: 'Vérifier à nouveau',
	checkTitle: 'Contrôle de sécurité',
	checkPrompt: 'Veuillez terminer le contrôle de sécurité pour envoyer votre demande.',
	errorGeneric:
		'Une erreur s’est produite lors de la création de votre réservation. Veuillez réessayer.',

	successTitle: 'Demande de réservation envoyée !',
	successBodyEpisode:
		'Votre demande de réservation a été transmise. L’hôte l’examinera et la confirmera sous peu.',
	successBodyMeeting:
		'Votre demande de réservation a été transmise. L’organisateur l’examinera et la confirmera sous peu.',
	whatNext: 'Et ensuite ?',
	nextEmailEpisode:
		'Vous recevrez un e-mail de confirmation dès que l’hôte aura accepté votre réservation.',
	nextEmailMeeting:
		'Vous recevrez un e-mail de confirmation dès que l’organisateur aura accepté votre réservation.',
	nextInvite: 'Une invitation de calendrier vous sera envoyée avec les détails du rendez-vous.',
	nextReviewEpisode: 'L’hôte examinera votre demande et vous répondra sous peu.',
	nextReviewMeeting: 'L’organisateur examinera votre demande et vous répondra sous peu.',
	hostMessageEpisode: 'Message de l’hôte',
	hostMessageMeeting: 'Message de l’organisateur',
	invitationFailed:
		'Votre demande de réservation est enregistrée, mais une invitation à un autre invité n’a pas pu être envoyée. Veuillez indiquer à l’organisateur quels invités ont besoin d’une invitation.',
	bookAnother: 'Réserver un autre créneau',
	redirectTitle: 'Votre demande a été envoyée',
	redirectBody: 'Pour la suite, continuez vers {host}.',
	redirectContinue: 'Continuer',
	redirectStay: 'Rester ici',
	redirectAddress: 'Adresse : {url}',

	receiptThanks: 'Merci, {name}.',
	receiptSent: 'Votre demande a été envoyée.',
	receiptGeneric: 'Merci. Votre demande a été envoyée.',
	receiptDetail: '{link} avec {show}',

	error_validation_failed:
		'Certaines informations n’ont pas pu être acceptées. Veuillez vérifier le formulaire et réessayer.',
	error_not_found: 'Cette page de réservation n’accepte pas de réservations pour le moment.',
	error_idempotency_conflict:
		'Cette demande a changé pendant son envoi. Veuillez vérifier le formulaire et l’envoyer à nouveau.',
	error_upgrade_required:
		'Ce formulaire de réservation n’est plus à jour. Veuillez utiliser la page de réservation.',
	error_check_required:
		'Nous n’avons pas pu confirmer le contrôle de sécurité. Veuillez réessayer.',
	error_rate_limited: 'Trop de demandes. Veuillez réessayer plus tard.',
	error_payload_too_large:
		'Vos réponses sont trop longues pour être envoyées. Veuillez les raccourcir et réessayer.',
	error_not_accepting: 'Ce podcast n’accepte pas de réservations pour le moment.',
	error_check_unavailable:
		'Le contrôle de sécurité n’est pas disponible pour le moment. Veuillez réessayer dans quelques minutes.',
	error_temporarily_unavailable:
		'La réservation n’est pas disponible pour le moment. Veuillez réessayer dans quelques minutes.',
	error_internal_error: 'Une erreur s’est produite. Veuillez réessayer.',
	error_legal_acceptance_required:
		'Veuillez accepter les Conditions d’utilisation et prendre connaissance de la Politique de confidentialité. Si cette page est ouverte depuis un moment, actualisez-la pour voir les versions en vigueur.',
	error_guests_not_informed:
		'Veuillez confirmer que vous avez informé les autres invités de l’invitation et que vous avez l’autorisation de communiquer leur adresse e-mail.',
	error_duplicate_attendee_email:
		'Deux personnes de cette réservation ont la même adresse e-mail. Veuillez en indiquer une différente pour chaque invité.',
	error_attendee_email_already_in_session:
		'Une personne avec cette adresse e-mail est déjà inscrite sur ce créneau.',
	error_additional_guests_invalid: 'Ce lien de réservation n’autorise pas autant d’autres invités.',
	error_additional_guests_must_be_array:
		'Une erreur s’est produite avec les autres invités de cette réservation. Veuillez actualiser la page et réessayer.',
	error_booking_link_inactive: 'Ce lien de réservation n’est pas actif.',
	error_past: 'Impossible de réserver une heure déjà passée.',
	error_min_notice: 'Cette heure est trop proche. Veuillez en choisir une plus tardive.',
	error_max_advance: 'Cette heure est trop lointaine. Veuillez en choisir une plus proche.',
	error_outside_bookable_range:
		'Cette heure est en dehors des jours pour lesquels ce lien prend des réservations. Veuillez choisir un autre jour.',
	error_slot_does_not_match_rules: 'L’heure choisie n’est pas un créneau de réservation valide.',
	error_additional_guests_not_allowed: 'Ce lien de réservation n’autorise pas d’autres invités.',
	error_too_many_additional_guests:
		'Ce lien de réservation n’autorise pas autant d’autres invités.',
	error_custom_field_required: 'Veuillez répondre à toutes les questions obligatoires.',
	error_custom_field_invalid_value:
		'L’une de vos réponses n’a pas pu être acceptée. Veuillez la vérifier et réessayer.',
	error_ai_field_required: 'Veuillez répondre à toutes les questions obligatoires.',
	error_ai_research_not_enabled:
		'Ce lien de réservation n’accepte pas de réponses pour la recherche par IA.',
	error_busy_period_conflict: 'L’heure choisie est en conflit avec le calendrier de l’hôte.',
	error_cross_link_check_failed:
		'Impossible de vérifier les disponibilités de l’hôte. Veuillez réessayer.',
	error_host_day_closed:
		'L’hôte ne prend pas d’autres réservations pour le moment. Veuillez choisir un autre jour.',
	error_closed_day_check_failed:
		'Impossible de vérifier les disponibilités de l’hôte. Veuillez réessayer.',
	error_session_full: 'Désolé, cette heure vient d’être prise. Veuillez choisir un autre créneau.',
	error_month_full:
		'Ce mois est complet pour les nouveaux enregistrements. Veuillez choisir une date dans un autre mois.',
	error_recording_window:
		'L’heure choisie est en dehors de la période de réservation disponible. Veuillez choisir une autre heure.',
	error_invitation_unavailable:
		'Nous ne pouvons pas envoyer ces invitations pour le moment. Veuillez réessayer plus tard ou réserver sans autres invités.'
};

/** Every table, for tests and for tools that collect the package's strings. */
export const BOOKING_STRING_TABLES: Readonly<Record<Language, BookingStrings>> = {
	en: BOOKING_EN,
	de: BOOKING_DE,
	fr: BOOKING_FR
};

/**
 * The form's strings: the language's table, then `window.showfmStrings`,
 * then the element's own overrides.
 */
export function resolveBookingStrings(
	language: Language = 'en',
	overrides?: unknown
): BookingStrings {
	const page =
		typeof window !== 'undefined'
			? (window as unknown as { showfmStrings?: unknown }).showfmStrings
			: undefined;
	return {
		...BOOKING_STRING_TABLES[language],
		...pickStrings(page, BOOKING_EN),
		...pickStrings(overrides, BOOKING_EN)
	};
}

/**
 * Which of a string's two forms a number takes, by the language's own rule:
 * French counts none as one.
 */
export function plural(language: Language, n: number): 'One' | 'Other' {
	return new Intl.PluralRules(language).select(n) === 'one' ? 'One' : 'Other';
}

/**
 * The sentence for a refusal. English shows the booking host's own sentence
 * when it sent one, as the booking page does; a bare code, or no sentence,
 * gets the code's string. German and French always use the code's string.
 * A code with no string gets the general sentence.
 */
export function bookingErrorMessage(
	strings: BookingStrings,
	language: Language,
	error: { code?: string | null; message?: string | null }
): string {
	const code = error.code ?? '';
	const known = Object.prototype.hasOwnProperty.call(BOOKING_EN, `error_${code}`)
		? strings[`error_${code}` as BookingStringKey]
		: null;
	const sentence = (error.message ?? '').trim();
	const written = sentence && sentence !== code && /\s/.test(sentence) ? sentence : null;
	if (language === 'en' && written) return written;
	return known ?? strings.errorGeneric;
}
