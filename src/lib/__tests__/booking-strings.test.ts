/**
 * The booking form's strings: a sentence for every refusal the booking host
 * can send, in every language, and the rule for which sentence a guest
 * reads. (Key and placeholder parity across languages is in strings.test.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
	BOOKING_DE,
	BOOKING_EN,
	BOOKING_FR,
	BOOKING_STRING_TABLES,
	bookingErrorMessage,
	plural,
	resolveBookingStrings,
	type BookingStringKey
} from '../booking/strings';
import { BOOKING_ERROR_CODES } from '../booking/types';

const LANGUAGES = ['en', 'de', 'fr'] as const;

afterEach(() => {
	delete (window as unknown as { showfmStrings?: unknown }).showfmStrings;
});

describe('the list of refusals', () => {
	it('holds every code of the contract, each once', () => {
		expect(new Set(BOOKING_ERROR_CODES).size).toBe(BOOKING_ERROR_CODES.length);
		expect([...BOOKING_ERROR_CODES].sort()).toEqual(
			[
				'additional_guests_invalid',
				'additional_guests_must_be_array',
				'additional_guests_not_allowed',
				'ai_field_required',
				'ai_research_not_enabled',
				'attendee_email_already_in_session',
				'booking_link_inactive',
				'busy_period_conflict',
				'check_required',
				'check_unavailable',
				'closed_day_check_failed',
				'cross_link_check_failed',
				'custom_field_invalid_value',
				'custom_field_required',
				'duplicate_attendee_email',
				'guests_not_informed',
				'host_day_closed',
				'idempotency_conflict',
				'internal_error',
				'invitation_unavailable',
				'legal_acceptance_required',
				'max_advance',
				'min_notice',
				'month_full',
				'not_accepting',
				'not_found',
				'outside_bookable_range',
				'past',
				'payload_too_large',
				'rate_limited',
				'recording_window',
				'session_full',
				'slot_does_not_match_rules',
				'temporarily_unavailable',
				'too_many_additional_guests',
				'upgrade_required',
				'validation_failed'
			].sort()
		);
	});

	it.each(LANGUAGES)('has a sentence for every code in %s', (language) => {
		const table = BOOKING_STRING_TABLES[language] as Record<string, string>;
		for (const code of BOOKING_ERROR_CODES) {
			const sentence = table[`error_${code}`];
			expect(sentence, `${language}.error_${code}`).toBeTruthy();
			// A sentence a guest can read, never the code itself ("past" is
			// also a word, so only a code with an underscore is looked for).
			expect(sentence).not.toBe(code);
			if (code.includes('_')) expect(sentence).not.toContain(code);
			expect(sentence).toMatch(/\s/);
		}
	});

	it('has no sentence for a code the contract does not list', () => {
		const listed = new Set<string>(BOOKING_ERROR_CODES);
		const extra = Object.keys(BOOKING_EN)
			.filter((key) => key.startsWith('error_'))
			.map((key) => key.slice('error_'.length))
			.filter((code) => !listed.has(code));
		expect(extra).toEqual([]);
	});
});

describe('bookingErrorMessage', () => {
	const sentence = 'That time has just been taken. Please choose another.';

	it("shows the booking host's sentence in English, as the booking page does", () => {
		expect(bookingErrorMessage(BOOKING_EN, 'en', { code: 'session_full', message: sentence })).toBe(
			sentence
		);
	});

	it('shows its own sentence for the code in German and French', () => {
		expect(bookingErrorMessage(BOOKING_DE, 'de', { code: 'session_full', message: sentence })).toBe(
			BOOKING_DE.error_session_full
		);
		expect(bookingErrorMessage(BOOKING_FR, 'fr', { code: 'session_full', message: sentence })).toBe(
			BOOKING_FR.error_session_full
		);
	});

	it.each(BOOKING_ERROR_CODES)('never shows the bare code %s', (code) => {
		for (const language of LANGUAGES) {
			const strings = BOOKING_STRING_TABLES[language];
			const key = `error_${code}` as BookingStringKey;
			expect(bookingErrorMessage(strings, language, { code, message: code })).toBe(strings[key]);
			expect(bookingErrorMessage(strings, language, { code, message: '' })).toBe(strings[key]);
			expect(bookingErrorMessage(strings, language, { code })).toBe(strings[key]);
		}
	});

	it('gives the general sentence for a code it does not know and no sentence', () => {
		for (const language of LANGUAGES) {
			const strings = BOOKING_STRING_TABLES[language];
			expect(bookingErrorMessage(strings, language, { code: 'brand_new_code' })).toBe(
				strings.errorGeneric
			);
			expect(bookingErrorMessage(strings, language, { code: 'network', message: '' })).toBe(
				strings.errorGeneric
			);
			expect(bookingErrorMessage(strings, language, {})).toBe(strings.errorGeneric);
		}
	});

	it('takes one word as a code, not as a sentence', () => {
		expect(bookingErrorMessage(BOOKING_EN, 'en', { code: 'other', message: 'unavailable' })).toBe(
			BOOKING_EN.errorGeneric
		);
	});

	it('does not read a key from the prototype as a known code', () => {
		expect(bookingErrorMessage(BOOKING_EN, 'en', { code: 'constructor' })).toBe(
			BOOKING_EN.errorGeneric
		);
	});
});

describe('resolveBookingStrings', () => {
	it('starts from the language and takes the page’s and the element’s wording over it', () => {
		expect(resolveBookingStrings('de').submitting).toBe(BOOKING_DE.submitting);
		(window as unknown as { showfmStrings?: unknown }).showfmStrings = {
			bookAnother: 'Pick another slot',
			back: 'Return'
		};
		const strings = resolveBookingStrings('en', { back: 'Go back a step', unknownKey: 'x' });
		expect(strings.bookAnother).toBe('Pick another slot');
		expect(strings.back).toBe('Go back a step');
		expect('unknownKey' in strings).toBe(false);
	});

	it('ignores wording that is not text', () => {
		const strings = resolveBookingStrings('en', { back: 7, selectTime: null });
		expect(strings.back).toBe(BOOKING_EN.back);
		expect(strings.selectTime).toBe(BOOKING_EN.selectTime);
	});

	it("keeps the booking page's own words in English", () => {
		expect(BOOKING_EN.selectDateTime).toBe('Select a date & time');
		expect(BOOKING_EN.selectTime).toBe('Select a time');
		expect(BOOKING_EN.enterDetails).toBe('Enter your details');
		expect(BOOKING_EN.successTitle).toBe('Booking Request Sent!');
		expect(BOOKING_EN.submitEpisode).toBe('Schedule Interview');
		expect(BOOKING_EN.submitMeeting).toBe('Book Meeting');
		expect(BOOKING_EN.submitting).toBe('Scheduling...');
		expect(BOOKING_EN.requiredFields).toBe('Please fill in all required fields');
		expect(BOOKING_EN.legalRequired).toBe(
			'Please agree to the Terms of Service and acknowledge the Privacy Policy.'
		);
		expect(BOOKING_EN.stateTitle).toBe('Booking Unavailable');
		expect(BOOKING_EN.chooseDate).toBe('Choose an available date.');
		expect(BOOKING_EN.selectDateFirst).toBe('Select a date to see available times.');
		expect(BOOKING_EN.bookAnother).toBe('Book Another Time');
	});
});

describe('a count and its word', () => {
	it('follows the language: none is counted as one in French, and as many in English and German', () => {
		expect([0, 1, 2].map((n) => plural('en', n))).toEqual(['Other', 'One', 'Other']);
		expect([0, 1, 2].map((n) => plural('de', n))).toEqual(['Other', 'One', 'Other']);
		expect([0, 1, 2].map((n) => plural('fr', n))).toEqual(['One', 'One', 'Other']);
	});

	it('has both forms of every counted string in every language', () => {
		for (const language of LANGUAGES) {
			const table = BOOKING_STRING_TABLES[language];
			for (const key of [
				'chipCountAdded',
				'timesAvailable',
				'guestsHelpMeeting',
				'guestsHelpEpisode'
			]) {
				expect(table[`${key}One` as BookingStringKey], `${language} ${key}`).toContain('{n}');
				expect(table[`${key}Other` as BookingStringKey], `${language} ${key}`).toContain('{n}');
			}
		}
		expect(BOOKING_FR.chipCountAddedOne).toBe('{n} ajouté');
		expect(BOOKING_FR.chipCountAddedOther).toBe('{n} ajoutés');
	});
});
