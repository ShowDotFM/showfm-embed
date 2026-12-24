/**
 * The booking form's client: what it asks the booking host, how it reads
 * every answer, and the rules for sending a request (one key per attempt,
 * the same key until an unanswered request is settled, a new key after any
 * change, a fresh token for every send).
 */
import { describe, expect, it, vi } from 'vitest';
import {
	bookingOrigin,
	bookingPageUrl,
	createBookingClient,
	createSubmitter,
	newIdempotencyKey,
	parseBookingLink,
	type BookingRequestDraft,
	type BookingResult
} from '../booking/client';
import { readBookingReceipt } from '../booking/keyed';
import {
	BOOKING_CONTRACT,
	BOOKING_DEFAULT_HOST,
	BOOKING_ERROR_CODES,
	type BookingRequestBody,
	type BookingRequestResult
} from '../booking/types';

const HOST = 'https://book.example.test';
const SLUGS = { show: 'test-signal', link: 'guest-interview' };

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json', ...headers }
	});

/** A fetch that answers with `responses` in turn and records every call. */
function fakeFetch(...responses: (Response | Error)[]) {
	const calls: { url: string; init: RequestInit }[] = [];
	const fetcher = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
		calls.push({ url: String(input), init });
		const next = responses[Math.min(calls.length, responses.length) - 1];
		if (next instanceof Error) throw next;
		return next.clone();
	}) as unknown as typeof fetch;
	return { fetcher, calls };
}

const draft = (name = 'Ada Lovelace'): BookingRequestDraft => ({
	contract: BOOKING_CONTRACT,
	link: { podcast_slug: SLUGS.show, booking_slug: SLUGS.link },
	start_time: '2026-12-26T09:00:00.000Z',
	timezone: 'Europe/London',
	time_format: '12h',
	guest: { name, email: 'ada@example.test' },
	additional_guests_informed: false,
	legal_acceptance: {
		terms_accepted: true,
		privacy_acknowledged: true,
		terms_version: '2026-01-01',
		privacy_version: '2026-01-01'
	}
});

describe('parseBookingLink', () => {
	it('reads the two slugs from `show/link` and from the booking page address', () => {
		expect(parseBookingLink('test-signal/guest-interview')).toEqual(SLUGS);
		expect(parseBookingLink('/test-signal/guest-interview/')).toEqual(SLUGS);
		expect(parseBookingLink('https://book.show.fm/test-signal/guest-interview')).toEqual(SLUGS);
		expect(parseBookingLink('https://book.show.fm/test-signal/guest-interview?ref=1#top')).toEqual(
			SLUGS
		);
		expect(parseBookingLink('  test-signal/guest-interview  ')).toEqual(SLUGS);
	});

	it('gives null for anything that is not two slugs', () => {
		for (const value of ['', 'test-signal', 'a/b/c', 'https://book.show.fm/', null, undefined]) {
			expect(parseBookingLink(value)).toBeNull();
		}
	});
});

describe('the booking host', () => {
	it('is book.show.fm unless another http(s) origin is given', () => {
		expect(BOOKING_DEFAULT_HOST).toBe('https://book.show.fm');
		expect(bookingOrigin()).toBe('https://book.show.fm');
		expect(bookingOrigin(null)).toBe('https://book.show.fm');
		expect(bookingOrigin('https://book.example.test/some/path')).toBe(HOST);
		expect(bookingOrigin('javascript:alert(1)')).toBe('https://book.show.fm');
		expect(bookingOrigin('not an address')).toBe('https://book.show.fm');
	});

	it("gives the booking page's address for a link", () => {
		expect(bookingPageUrl(HOST, SLUGS)).toBe(`${HOST}/test-signal/guest-interview`);
		expect(bookingPageUrl(null, SLUGS)).toBe('https://book.show.fm/test-signal/guest-interview');
		expect(bookingPageUrl(HOST, null)).toBe(HOST);
		expect(bookingPageUrl(HOST, { show: 'a b', link: 'c/d' })).toBe(`${HOST}/a%20b/c%2Fd`);
	});
});

describe('reads', () => {
	it('sends the contract number on every read, and no cookies or referrer', async () => {
		const { fetcher, calls } = fakeFetch(json(200, { data: { ok: true } }));
		const client = createBookingClient({ host: HOST, fetch: fetcher });
		await client.link(SLUGS);
		await client.month(SLUGS, { year: 2026, month: 12, timezone: 'Europe/London' });
		await client.day(SLUGS, { date: '2026-12-26', timezone: 'Europe/London' });
		await client.receipt('rcpt_reference');
		expect(calls.map((call) => call.url)).toEqual([
			`${HOST}/api/embed/v1/links/test-signal/guest-interview?contract=1`,
			`${HOST}/api/embed/v1/links/test-signal/guest-interview/availability/month?year=2026&month=12&timezone=Europe%2FLondon&contract=1`,
			`${HOST}/api/embed/v1/links/test-signal/guest-interview/availability/day?date=2026-12-26&timezone=Europe%2FLondon&contract=1`,
			`${HOST}/api/embed/v1/receipts/rcpt_reference?contract=1`
		]);
		expect(calls).toHaveLength(4);
		for (const call of calls) {
			expect(call.init.credentials).toBe('omit');
			expect(call.init.referrerPolicy).toBe('no-referrer');
			expect(new URL(call.url).searchParams.get('contract')).toBe(String(BOOKING_CONTRACT));
		}
	});

	it('encodes what it puts in a path', async () => {
		const { fetcher, calls } = fakeFetch(json(200, { data: {} }));
		const client = createBookingClient({ host: HOST, fetch: fetcher });
		await client.link({ show: 'a/b', link: '../c' });
		await client.receipt('../../admin');
		expect(calls[0].url).toBe(`${HOST}/api/embed/v1/links/a%2Fb/..%2Fc?contract=1`);
		expect(calls[1].url).toBe(`${HOST}/api/embed/v1/receipts/..%2F..%2Fadmin?contract=1`);
	});

	it('returns the data of a good answer', async () => {
		const { fetcher } = fakeFetch(json(200, { data: { contract: 1 } }));
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).link(SLUGS);
		expect(result).toEqual({ ok: true, data: { contract: 1 } });
	});

	it('stops a read the form no longer wants', async () => {
		const fetcher = vi.fn(
			(_input: RequestInfo | URL, init: RequestInit = {}) =>
				new Promise<Response>((_resolve, reject) => {
					init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
				})
		) as unknown as typeof fetch;
		const controller = new AbortController();
		const pending = createBookingClient({ host: HOST, fetch: fetcher }).link(
			SLUGS,
			controller.signal
		);
		controller.abort();
		const result = await pending;
		expect(result.ok).toBe(false);
	});
});

describe('a read that can be called off', () => {
	it.each([
		['an answer', json(200, { data: { ok: true } })],
		['a refusal', json(404, { error: { code: 'not_found', message: 'Not found' } })],
		['no answer', new TypeError('Failed to fetch')]
	])('leaves no listener on the signal it was given after %s', async (_name, response) => {
		const { fetcher } = fakeFetch(response);
		const controller = new AbortController();
		const added = vi.spyOn(controller.signal, 'addEventListener');
		const removed = vi.spyOn(controller.signal, 'removeEventListener');
		await createBookingClient({ host: HOST, fetch: fetcher }).link(SLUGS, controller.signal);
		expect(added).toHaveBeenCalledTimes(1);
		expect(removed).toHaveBeenCalledTimes(1);
		expect(removed.mock.calls[0]).toEqual(added.mock.calls[0]);
	});

	it('leaves no timer behind', async () => {
		vi.useFakeTimers();
		try {
			const { fetcher } = fakeFetch(json(200, { data: { ok: true } }), new TypeError('Failed'));
			const client = createBookingClient({ host: HOST, fetch: fetcher });
			await client.link(SLUGS);
			await client.submit(draft() as BookingRequestBody);
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('refusals', () => {
	const REFUSALS = BOOKING_ERROR_CODES.filter((code) => code !== 'internal_error');

	it.each(REFUSALS)('reads the code %s from a refusal', async (code) => {
		const { fetcher } = fakeFetch(
			json(422, { error: { code, message: 'The host says no to this.' } })
		);
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).submit(
			draft() as BookingRequestBody
		);
		expect(result).toEqual({
			ok: false,
			error: {
				code,
				message: 'The host says no to this.',
				status: 422,
				retryAfter: null,
				fields: [],
				uncertain: false
			}
		});
	});

	it.each([
		[404, 'not_found'],
		[413, 'payload_too_large'],
		[426, 'upgrade_required'],
		[429, 'rate_limited']
	])('names a %i with no body as %s', async (status, code) => {
		const { fetcher } = fakeFetch(new Response('', { status }));
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).link(SLUGS);
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error.code).toBe(code);
			expect(result.error.uncertain).toBe(false);
		}
	});

	it('reads Retry-After as seconds, from a number or a date', async () => {
		const client = (response: Response) =>
			createBookingClient({ host: HOST, fetch: fakeFetch(response).fetcher }).link(SLUGS);
		const number = await client(
			json(429, { error: { code: 'rate_limited' } }, { 'Retry-After': '30' })
		);
		expect(!number.ok && number.error.retryAfter).toBe(30);
		const date = await client(
			json(
				429,
				{ error: { code: 'rate_limited' } },
				{ 'Retry-After': new Date(Date.now() + 60_000).toUTCString() }
			)
		);
		expect(!date.ok && date.error.retryAfter).toBeGreaterThan(50);
		const none = await client(json(429, { error: { code: 'rate_limited' } }));
		expect(!none.ok && none.error.retryAfter).toBeNull();
	});

	it('keeps the fields a refusal names, and drops entries of any other shape', async () => {
		const { fetcher } = fakeFetch(
			json(400, {
				error: {
					code: 'validation_failed',
					message: 'Some answers need another look.',
					fields: [
						{ key: 'guest.email', code: 'invalid' },
						{ key: 'answers.company', code: 'required' },
						{ key: 'guest.notes', code: 'too_long' },
						{ key: 'guest.name', code: 'exploded' },
						{ key: 7, code: 'required' },
						'guest.phone',
						null
					]
				}
			})
		);
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).submit(
			draft() as BookingRequestBody
		);
		expect(!result.ok && result.error.fields).toEqual([
			{ key: 'guest.email', code: 'invalid' },
			{ key: 'answers.company', code: 'required' },
			{ key: 'guest.notes', code: 'too_long' }
		]);
	});

	it('reads `fields` that is not a list as no fields', async () => {
		const { fetcher } = fakeFetch(
			json(400, { error: { code: 'validation_failed', fields: { 'guest.email': 'invalid' } } })
		);
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).submit(
			draft() as BookingRequestBody
		);
		expect(!result.ok && result.error.fields).toEqual([]);
	});

	it('calls a 4xx with nothing readable `unknown`, and says it was answered', async () => {
		const { fetcher } = fakeFetch(new Response('<html>Bad request</html>', { status: 400 }));
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).link(SLUGS);
		expect(result).toMatchObject({ ok: false, error: { code: 'unknown', uncertain: false } });
	});
});

describe('answers that settle nothing', () => {
	it.each([
		['the connection failing', new TypeError('Failed to fetch')],
		['a 500 with no code', new Response('Internal error', { status: 500 })],
		['a 502 page', new Response('<html>Bad gateway</html>', { status: 502 })],
		['a 200 that is not JSON', new Response('<html>ok</html>', { status: 200 })],
		['a 200 with no data', json(200, {})],
		['a 201 with null data', json(201, { data: null })]
	])('counts %s as unanswered', async (_name, response) => {
		const { fetcher } = fakeFetch(response);
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).submit(
			draft() as BookingRequestBody
		);
		expect(result).toMatchObject({ ok: false, error: { code: 'network', uncertain: true } });
	});

	it('counts a 500 `internal_error` as unanswered too, and keeps its code', async () => {
		const { fetcher } = fakeFetch(
			json(500, { error: { code: 'internal_error', message: 'Something went wrong.' } })
		);
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).submit(
			draft() as BookingRequestBody
		);
		expect(result).toMatchObject({
			ok: false,
			error: { code: 'internal_error', status: 500, uncertain: true }
		});
	});

	it('takes a 503 that names its code as an answer', async () => {
		const { fetcher } = fakeFetch(
			json(503, { error: { code: 'temporarily_unavailable', message: '' } })
		);
		const result = await createBookingClient({ host: HOST, fetch: fetcher }).submit(
			draft() as BookingRequestBody
		);
		expect(result).toMatchObject({
			ok: false,
			error: { code: 'temporarily_unavailable', uncertain: false }
		});
	});
});

describe('sending a request', () => {
	it('posts JSON with the contract number in the body, and no cookies', async () => {
		const { fetcher, calls } = fakeFetch(json(201, { data: { receipt: 'r', redirect_url: null } }));
		const body = { ...draft(), idempotency_key: 'k'.repeat(43) } as BookingRequestBody;
		await createBookingClient({ host: HOST, fetch: fetcher }).submit(body);
		expect(calls[0].url).toBe(`${HOST}/api/embed/v1/requests`);
		expect(calls[0].init.method).toBe('POST');
		expect(calls[0].init.credentials).toBe('omit');
		expect(calls[0].init.referrerPolicy).toBe('no-referrer');
		expect((calls[0].init.headers as Record<string, string>)['Content-Type']).toBe(
			'application/json'
		);
		expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
			contract: 1,
			idempotency_key: 'k'.repeat(43)
		});
	});

	it('makes a key from 32 random bytes, as 43 base64url characters, never the same twice', () => {
		const random = vi.spyOn(crypto, 'getRandomValues');
		const keys = Array.from({ length: 200 }, () => newIdempotencyKey());
		for (const key of keys) expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(new Set(keys).size).toBe(200);
		expect((random.mock.calls[0][0] as Uint8Array).length).toBe(32);
		random.mockRestore();
	});
});

describe('createSubmitter', () => {
	const ok: BookingResult<BookingRequestResult> = {
		ok: true,
		data: { receipt: 'rcpt', redirect_url: null, invitation_delivery_failures: 0 }
	};
	const unanswered: BookingResult<BookingRequestResult> = {
		ok: false,
		error: {
			code: 'network',
			message: '',
			status: 0,
			retryAfter: null,
			fields: [],
			uncertain: true
		}
	};
	const refused = (code: string): BookingResult<BookingRequestResult> => ({
		ok: false,
		error: { code, message: '', status: 422, retryAfter: null, fields: [], uncertain: false }
	});

	/** A submitter whose sends answer with `answers` in turn, with no real waiting. */
	function submitterWith(answers: BookingResult<BookingRequestResult>[], delays = [1, 2, 3]) {
		const bodies: BookingRequestBody[] = [];
		const waits: number[] = [];
		const resends = vi.fn();
		let tokens = 0;
		const submitter = createSubmitter({
			send: async (body) => {
				bodies.push(body);
				return answers[Math.min(bodies.length, answers.length) - 1];
			},
			token: async () => `token-${++tokens}`,
			delays,
			onResend: resends,
			wait: async (milliseconds) => {
				waits.push(milliseconds);
			}
		});
		return { submitter, bodies, waits, resends };
	}

	it('gives each attempt a key of its own', async () => {
		const { submitter, bodies } = submitterWith([ok]);
		await submitter.submit(draft());
		await submitter.submit(draft());
		expect(bodies).toHaveLength(2);
		expect(bodies[0].idempotency_key).toMatch(/^[A-Za-z0-9_-]{43}$/);
		// The first attempt was answered, so the second is a new attempt.
		expect(bodies[1].idempotency_key).not.toBe(bodies[0].idempotency_key);
	});

	it('sends an unanswered request again with the same key, until it is answered', async () => {
		const { submitter, bodies, waits, resends } = submitterWith([unanswered, unanswered, ok]);
		const result = await submitter.submit(draft());
		expect(result).toBe(ok);
		expect(bodies).toHaveLength(3);
		expect(new Set(bodies.map((body) => body.idempotency_key)).size).toBe(1);
		expect(waits).toEqual([1, 2]);
		expect(resends).toHaveBeenCalledTimes(2);
		expect(submitter.unresolved).toBe(false);
	});

	it('asks for a fresh token before every send', async () => {
		const { submitter, bodies } = submitterWith([unanswered, unanswered, ok]);
		await submitter.submit(draft());
		expect(bodies.map((body) => body.check_token)).toEqual(['token-1', 'token-2', 'token-3']);
	});

	it('sends no token when there is none to send', async () => {
		const bodies: BookingRequestBody[] = [];
		const submitter = createSubmitter({
			send: async (body) => {
				bodies.push(body);
				return ok;
			},
			token: async () => null
		});
		await submitter.submit(draft());
		expect('check_token' in bodies[0]).toBe(false);
	});

	describe('when no token can be had', () => {
		/** A submitter whose token fails on the sends numbered in `failing` (from 1). */
		function failingOn(failing: number[], answers: BookingResult<BookingRequestResult>[]) {
			const bodies: BookingRequestBody[] = [];
			let asked = 0;
			const submitter = createSubmitter({
				send: async (body) => {
					bodies.push(body);
					return answers[Math.min(bodies.length, answers.length) - 1];
				},
				token: async () => {
					asked += 1;
					if (failing.includes(asked)) throw new Error('no token');
					return `token-${asked}`;
				},
				delays: [1, 2],
				wait: async () => {}
			});
			return { submitter, bodies };
		}

		it('does not send a request that has not gone yet, and says so', async () => {
			const { submitter, bodies } = failingOn([1], [ok]);
			await expect(submitter.submit(draft())).rejects.toThrow('no token');
			expect(bodies).toEqual([]);
			expect(submitter.unresolved).toBe(false);
			// The next press is a new attempt.
			await expect(submitter.submit(draft())).resolves.toBe(ok);
			expect(bodies).toHaveLength(1);
			expect(bodies[0].check_token).toBe('token-2');
		});

		it('sends a request that has gone already again without a token, under the same key', async () => {
			const { submitter, bodies } = failingOn([2], [unanswered, unanswered, ok]);
			await expect(submitter.submit(draft())).resolves.toBe(ok);
			expect(bodies.map((body) => body.check_token)).toEqual(['token-1', undefined, 'token-3']);
			expect('check_token' in bodies[1]).toBe(false);
			expect(new Set(bodies.map((body) => body.idempotency_key)).size).toBe(1);
		});

		it('carries on with an unanswered request without a token, under the same key', async () => {
			const { submitter, bodies } = failingOn([4], [unanswered, unanswered, unanswered, ok]);
			await expect(submitter.submit(draft())).resolves.toBe(unanswered);
			expect(submitter.unresolved).toBe(true);
			await expect(submitter.submit(draft())).resolves.toBe(ok);
			expect(bodies).toHaveLength(4);
			expect('check_token' in bodies[3]).toBe(false);
			expect(bodies[3].idempotency_key).toBe(bodies[0].idempotency_key);
		});

		it('still does not send a request that has not gone when the next try has no token either', async () => {
			const { submitter, bodies } = failingOn([1, 2], [ok]);
			await expect(submitter.submit(draft())).rejects.toThrow('no token');
			await expect(submitter.submit(draft())).rejects.toThrow('no token');
			expect(bodies).toEqual([]);
			expect(submitter.unresolved).toBe(false);
			await expect(submitter.submit(draft())).resolves.toBe(ok);
			expect(bodies.map((body) => body.check_token)).toEqual(['token-3']);
		});

		describe('a request that went without a token and was refused for want of the check', () => {
			const wanted = refused('check_required');

			it('goes again under the same key once there is a token', async () => {
				const { submitter, bodies } = failingOn([2], [unanswered, wanted, ok]);
				await expect(submitter.submit(draft())).resolves.toBe(wanted);
				expect(bodies.map((body) => body.check_token)).toEqual(['token-1', undefined]);
				expect(submitter.unresolved).toBe(false);
				await expect(submitter.submit(draft())).resolves.toBe(ok);
				expect(bodies).toHaveLength(3);
				expect(bodies[2].check_token).toBe('token-3');
				expect(new Set(bodies.map((body) => body.idempotency_key)).size).toBe(1);
			});

			it('does not go again without a token', async () => {
				const { submitter, bodies } = failingOn([2, 3], [unanswered, wanted, ok]);
				await submitter.submit(draft());
				await expect(submitter.submit(draft())).rejects.toThrow('no token');
				expect(bodies).toHaveLength(2);
				await expect(submitter.submit(draft())).resolves.toBe(ok);
				expect(bodies[2].idempotency_key).toBe(bodies[0].idempotency_key);
			});

			it('takes a new key once it is changed', async () => {
				const { submitter, bodies } = failingOn([2], [unanswered, wanted, ok]);
				await submitter.submit(draft('Ada Lovelace'));
				await expect(submitter.submit(draft('Ada King'))).resolves.toBe(ok);
				expect(bodies[2].idempotency_key).not.toBe(bodies[0].idempotency_key);
			});

			it('takes a new key after the answer to it', async () => {
				const { submitter, bodies } = failingOn([2], [unanswered, wanted, ok, ok]);
				await submitter.submit(draft());
				await submitter.submit(draft());
				await submitter.submit(draft());
				expect(bodies).toHaveLength(4);
				expect(bodies[3].idempotency_key).not.toBe(bodies[0].idempotency_key);
			});
		});

		it('takes a new key after a request whose token the booking host refused', async () => {
			const { submitter, bodies } = failingOn([], [refused('check_required'), ok]);
			await submitter.submit(draft());
			await expect(submitter.submit(draft())).resolves.toBe(ok);
			expect(bodies.map((body) => body.check_token)).toEqual(['token-1', 'token-2']);
			expect(bodies[1].idempotency_key).not.toBe(bodies[0].idempotency_key);
		});

		it('does not send a changed request in place of an unanswered one', async () => {
			const { submitter, bodies } = failingOn([4], [unanswered]);
			await submitter.submit(draft('Ada Lovelace'));
			await expect(submitter.submit(draft('Ada King'))).rejects.toThrow('no token');
			expect(bodies).toHaveLength(3);
			expect(submitter.unresolved).toBe(false);
		});
	});

	it('stays unresolved when every send goes unanswered, and carries on with the same key', async () => {
		const { submitter, bodies } = submitterWith([unanswered], [1, 2]);
		const first = await submitter.submit(draft());
		expect(first).toBe(unanswered);
		// One send, then one after each delay.
		expect(bodies).toHaveLength(3);
		expect(submitter.unresolved).toBe(true);

		await submitter.submit(draft());
		expect(bodies).toHaveLength(6);
		expect(new Set(bodies.map((body) => body.idempotency_key)).size).toBe(1);
	});

	it('uses a new key once the request has changed', async () => {
		const { submitter, bodies } = submitterWith([unanswered], []);
		await submitter.submit(draft('Ada Lovelace'));
		await submitter.submit(draft('Ada Lovelace'));
		await submitter.submit(draft('Ada King'));
		expect(bodies[1].idempotency_key).toBe(bodies[0].idempotency_key);
		expect(bodies[2].idempotency_key).not.toBe(bodies[0].idempotency_key);
	});

	it('does not send a refused request again', async () => {
		const { submitter, bodies, resends } = submitterWith([refused('session_full'), ok]);
		const result = await submitter.submit(draft());
		expect(result).toMatchObject({ ok: false, error: { code: 'session_full' } });
		expect(bodies).toHaveLength(1);
		expect(resends).not.toHaveBeenCalled();
		expect(submitter.unresolved).toBe(false);
		// The guest corrects nothing and presses again: a new attempt, a new key.
		await submitter.submit(draft());
		expect(bodies[1].idempotency_key).not.toBe(bodies[0].idempotency_key);
	});

	it('waits 1, 3 and 6 seconds between sends unless told otherwise', async () => {
		const waits: number[] = [];
		const submitter = createSubmitter({
			send: async () => unanswered,
			wait: async (milliseconds) => {
				waits.push(milliseconds);
			}
		});
		await submitter.submit(draft());
		expect(waits).toEqual([1000, 3000, 6000]);
	});
});

describe('readBookingReceipt', () => {
	const read = (response: Response | Error, options: { api?: string } = {}) => {
		const { fetcher, calls } = fakeFetch(response);
		return {
			calls,
			result: readBookingReceipt({
				ref: 'rcpt/ref',
				apiKey: 'key_test',
				fetch: fetcher,
				...options
			})
		};
	};

	it('asks the public API with the key as a bearer token', async () => {
		const { calls, result } = read(json(200, { data: { guest_name: 'Ada Lovelace' } }));
		expect(await result).toEqual({ status: 'ok', data: { guest_name: 'Ada Lovelace' } });
		expect(calls[0].url).toBe('https://api.show.fm/v1/me/booking-receipts/rcpt%2Fref');
		expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer key_test');
	});

	it('can be pointed at another API origin', async () => {
		const { calls, result } = read(json(200, { data: {} }), { api: 'https://api.example.test/' });
		await result;
		expect(calls[0].url).toBe('https://api.example.test/v1/me/booking-receipts/rcpt%2Fref');
	});

	it.each([
		[404, { status: 'not-found' }],
		[401, { status: 'unauthorized', httpStatus: 401 }],
		[403, { status: 'unauthorized', httpStatus: 403 }],
		[500, { status: 'error', httpStatus: 500 }]
	])('reads a %i', async (status, expected) => {
		expect(await read(new Response('', { status })).result).toEqual(expected);
	});

	it('reads a 429 with its wait', async () => {
		const { result } = read(new Response('', { status: 429, headers: { 'Retry-After': '12' } }));
		expect(await result).toEqual({ status: 'rate-limited', retryAfter: 12 });
	});

	it('never throws: no connection and a body that is not JSON are errors', async () => {
		expect(await read(new TypeError('Failed to fetch')).result).toEqual({
			status: 'error',
			httpStatus: 0
		});
		expect(await read(new Response('<html></html>', { status: 200 })).result).toEqual({
			status: 'error',
			httpStatus: 200
		});
	});
});
