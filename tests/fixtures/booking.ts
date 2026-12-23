/** A booking link read (GET /api/embed/v1/links/{show}/{link} → data) for tests. */
import type { BookingLinkData } from '../../src/lib/booking/types';

export function bookingLinkData(overrides: Partial<BookingLinkData['link']> = {}): BookingLinkData {
	return {
		contract: 1,
		show: {
			slug: 'test-signal',
			title: 'Test Signal',
			cover_image_url: 'https://media.example.test/cover.png',
			accent_color: '#7E22CE'
		},
		link: {
			slug: 'guest-interview',
			name: 'Guest interview',
			description: 'A conversation for the show.',
			kind: 'episode',
			duration_minutes: 45,
			timezone: 'Europe/London',
			max_advance_days: 60,
			collect_phone: false,
			submit_label: null,
			confirmation_message: null,
			allow_additional_guests: false,
			max_additional_guests: 0,
			custom_fields: [
				{
					key: 'topic',
					label: 'What would you like to talk about?',
					type: 'text',
					required: true,
					placeholder: null
				},
				{
					key: 'bio',
					label: 'A short bio',
					type: 'textarea',
					required: false,
					placeholder: 'Two or three sentences'
				}
			],
			research: { enabled: false, fields: [] },
			bookable: { from: null, until: null, state: 'open', opening_month: null },
			meeting_platform: null,
			will_send_calendar_invite: false,
			...overrides
		},
		legal: {
			terms_version: '2026-01-01',
			privacy_version: '2026-01-01',
			terms_url: 'https://show.fm/terms',
			privacy_url: 'https://show.fm/privacy'
		},
		check: { request: false, required: false, url: 'https://book.show.fm/embed/check' },
		page_url: 'https://book.show.fm/test-signal/guest-interview'
	};
}
