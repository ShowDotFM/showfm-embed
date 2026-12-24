import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	CHECK_ANSWER_MS,
	CHECK_READY_MS,
	CHECK_SHOWN_MS,
	checkAddress,
	watchCheck
} from '../booking/check';

const HOST = 'https://book.show.fm';
const PAGE = 'https://www.example.test';

describe('the address of the check page', () => {
	it('names the link, the page the form is on and the contract', () => {
		const address = checkAddress(`${HOST}/embed/check`, HOST, 'acme/intro-call', PAGE);
		const url = new URL(address!);
		expect(url.origin + url.pathname).toBe(`${HOST}/embed/check`);
		expect([...url.searchParams]).toEqual([
			['link', 'acme/intro-call'],
			['origin', PAGE],
			['contract', '1']
		]);
	});

	it('keeps nothing the given address carried after its path', () => {
		const address = checkAddress(`${HOST}/embed/check?link=other/one&x=1#top`, HOST, 'a/b', PAGE);
		const url = new URL(address!);
		expect(url.hash).toBe('');
		expect([...url.searchParams.keys()]).toEqual(['link', 'origin', 'contract']);
		expect(url.searchParams.get('link')).toBe('a/b');
	});

	it.each([
		['another site', 'https://check.example.test/embed/check'],
		['another port', 'https://book.show.fm:8443/embed/check'],
		['another scheme', 'http://book.show.fm/embed/check'],
		['a path alone', '/embed/check'],
		['nothing', ''],
		['a script address', 'javascript:alert(1)'],
		[
			'a blob of the booking host’s',
			'blob:https://book.show.fm/0d9f1c62-5a6b-4c3e-9f6a-2b7e8d1c4a55'
		]
	])('is none when the check page is %s', (_name, url) => {
		expect(checkAddress(url, HOST, 'a/b', PAGE)).toBeNull();
	});

	it('is a web address: a blob made on the booking host’s own origin has that origin and is still none', () => {
		const blob = 'blob:https://book.show.fm/0d9f1c62-5a6b-4c3e-9f6a-2b7e8d1c4a55';
		expect(new URL(blob).origin).toBe(HOST);
		expect(checkAddress(blob, HOST, 'a/b', PAGE)).toBeNull();
	});

	it('carries no user or password into the frame’s address', () => {
		const address = checkAddress(
			'https://someone:secret@book.show.fm/embed/check',
			HOST,
			'a/b',
			PAGE
		);
		const url = new URL(address!);
		expect(url.username).toBe('');
		expect(url.password).toBe('');
		expect(address).not.toMatch(/someone|secret|@/);
		expect(url.origin + url.pathname).toBe(`${HOST}/embed/check`);
		expect([...url.searchParams.keys()]).toEqual(['link', 'origin', 'contract']);
	});

	it('goes by the booking host the form was given', () => {
		const local = 'http://localhost:4173';
		expect(checkAddress(`${local}/embed/check`, local, 'a/b', PAGE)).toContain(
			`${local}/embed/check?link=`
		);
		expect(checkAddress(`${HOST}/embed/check`, local, 'a/b', PAGE)).toBeNull();
	});
});

describe('the messages of the check page', () => {
	let frame: HTMLIFrameElement;
	let other: HTMLIFrameElement;
	let interactive: ReturnType<typeof vi.fn<() => void>>;

	beforeEach(() => {
		vi.useFakeTimers();
		frame = document.body.appendChild(document.createElement('iframe'));
		other = document.body.appendChild(document.createElement('iframe'));
		interactive = vi.fn<() => void>();
	});
	afterEach(() => {
		vi.useRealTimers();
		frame.remove();
		other.remove();
	});

	/** A message as the page's window hears it. */
	function post(data: unknown, from: { origin?: string; source?: Window | null } = {}) {
		window.dispatchEvent(
			new MessageEvent('message', {
				data,
				origin: from.origin ?? HOST,
				source: from.source === undefined ? frame.contentWindow : from.source
			})
		);
	}
	const message = (type: string, more: object = {}) => ({
		source: 'showfm-check',
		contract: 1,
		type,
		...more
	});

	function watch(wait?: number, shown?: number) {
		const run = watchCheck({
			origin: HOST,
			frame: () => frame.contentWindow,
			onInteractive: interactive,
			wait,
			shown
		});
		let result: string | null | undefined;
		void run.token.then((token) => (result = token));
		return {
			run,
			/** What the check came to: undefined while it is still going. */
			async result() {
				await vi.advanceTimersByTimeAsync(0);
				return result;
			}
		};
	}

	it('gives the token the check page sends after it is ready', async () => {
		const check = watch();
		post(message('ready'));
		expect(await check.result()).toBeUndefined();
		post(message('token', { token: 'tok_1' }));
		expect(await check.result()).toBe('tok_1');
		expect(interactive).not.toHaveBeenCalled();
	});

	it.each([794, 837, 880, 2048, 5000])('takes a token of %i characters whole', async (length) => {
		const check = watch();
		const token = 'x'.repeat(length);
		post(message('ready'));
		post(message('token', { token }));
		expect(await check.result()).toBe(token);
	});

	it('fails when the check page is not ready in 10 seconds', async () => {
		const check = watch();
		expect(CHECK_READY_MS).toBe(10_000);
		await vi.advanceTimersByTimeAsync(9_999);
		expect(await check.result()).toBeUndefined();
		await vi.advanceTimersByTimeAsync(1);
		expect(await check.result()).toBeNull();
	});

	it('waits past 10 seconds once the check page is ready, and takes a token then', async () => {
		const check = watch();
		await vi.advanceTimersByTimeAsync(9_000);
		post(message('ready'));
		await vi.advanceTimersByTimeAsync(19_000);
		expect(await check.result()).toBeUndefined();
		post(message('token', { token: 'late' }));
		expect(await check.result()).toBe('late');
	});

	describe('once the check page is ready', () => {
		it('fails when 20 seconds pass with no answer', async () => {
			const check = watch();
			expect(CHECK_ANSWER_MS).toBe(20_000);
			await vi.advanceTimersByTimeAsync(4_000);
			post(message('ready'));
			await vi.advanceTimersByTimeAsync(19_999);
			expect(await check.result()).toBeUndefined();
			await vi.advanceTimersByTimeAsync(1);
			expect(await check.result()).toBeNull();
		});

		it('counts the 20 seconds from the first "ready", whatever is said after', async () => {
			const check = watch();
			post(message('ready'));
			await vi.advanceTimersByTimeAsync(15_000);
			post(message('ready'));
			post(message('expired'));
			post(message('something else'));
			await vi.advanceTimersByTimeAsync(4_999);
			expect(await check.result()).toBeUndefined();
			await vi.advanceTimersByTimeAsync(1);
			expect(await check.result()).toBeNull();
		});

		it('does not use the wait it was given for "ready" as the time to answer', async () => {
			const check = watch(50);
			post(message('ready'));
			await vi.advanceTimersByTimeAsync(19_999);
			expect(await check.result()).toBeUndefined();
			await vi.advanceTimersByTimeAsync(1);
			expect(await check.result()).toBeNull();
		});

		it('hears nothing more once the 20 seconds have passed', async () => {
			const check = watch();
			post(message('ready'));
			await vi.advanceTimersByTimeAsync(20_000);
			expect(await check.result()).toBeNull();
			post(message('interactive'));
			post(message('token', { token: 'too late' }));
			expect(await check.result()).toBeNull();
			expect(interactive).not.toHaveBeenCalled();
		});
	});

	describe('once the check needs the visitor', () => {
		it('has started, though it never said it was ready: the 10 seconds end', async () => {
			const check = watch();
			await vi.advanceTimersByTimeAsync(9_000);
			post(message('interactive'));
			expect(interactive).toHaveBeenCalledTimes(1);
			await vi.advanceTimersByTimeAsync(600_000);
			expect(await check.result()).toBeUndefined();
			post(message('token', { token: 'solved' }));
			expect(await check.result()).toBe('solved');
		});

		it('waits as long as it takes when it is given no time', async () => {
			const check = watch();
			post(message('ready'));
			await vi.advanceTimersByTimeAsync(5_000);
			post(message('interactive'));
			await vi.advanceTimersByTimeAsync(600_000);
			post(message('expired'));
			await vi.advanceTimersByTimeAsync(600_000);
			expect(await check.result()).toBeUndefined();
			post(message('token', { token: 'solved' }));
			expect(await check.result()).toBe('solved');
		});

		it('fails after the time it is given, counted from when the frame is shown', async () => {
			const check = watch(undefined, CHECK_SHOWN_MS);
			expect(CHECK_SHOWN_MS).toBe(30_000);
			post(message('ready'));
			await vi.advanceTimersByTimeAsync(19_000);
			post(message('interactive'));
			await vi.advanceTimersByTimeAsync(29_999);
			expect(await check.result()).toBeUndefined();
			await vi.advanceTimersByTimeAsync(1);
			expect(await check.result()).toBeNull();
		});

		it('takes a token that comes inside the time it is given', async () => {
			const check = watch(undefined, CHECK_SHOWN_MS);
			post(message('ready'));
			post(message('interactive'));
			await vi.advanceTimersByTimeAsync(29_999);
			post(message('token', { token: 'in time' }));
			expect(await check.result()).toBe('in time');
			await vi.advanceTimersByTimeAsync(60_000);
			expect(await check.result()).toBe('in time');
		});

		it('does not start the time again when the check asks for the visitor again', async () => {
			const check = watch(undefined, CHECK_SHOWN_MS);
			post(message('ready'));
			post(message('interactive'));
			await vi.advanceTimersByTimeAsync(25_000);
			post(message('expired'));
			post(message('ready'));
			post(message('interactive'));
			await vi.advanceTimersByTimeAsync(4_999);
			expect(await check.result()).toBeUndefined();
			await vi.advanceTimersByTimeAsync(1);
			expect(await check.result()).toBeNull();
		});

		it('gives the visitor the time when the check asks before it says it is ready', async () => {
			const check = watch(undefined, CHECK_SHOWN_MS);
			await vi.advanceTimersByTimeAsync(9_000);
			post(message('interactive'));
			expect(interactive).toHaveBeenCalledTimes(1);
			await vi.advanceTimersByTimeAsync(29_999);
			expect(await check.result()).toBeUndefined();
			await vi.advanceTimersByTimeAsync(1);
			expect(await check.result()).toBeNull();
		});

		it('hears nothing more once the time has passed', async () => {
			const check = watch(undefined, CHECK_SHOWN_MS);
			post(message('ready'));
			post(message('interactive'));
			await vi.advanceTimersByTimeAsync(30_000);
			expect(await check.result()).toBeNull();
			post(message('token', { token: 'too late' }));
			post(message('interactive'));
			expect(await check.result()).toBeNull();
			expect(interactive).toHaveBeenCalledTimes(1);
		});
	});

	it('says when the check needs the visitor, and then takes the token', async () => {
		const check = watch();
		post(message('ready'));
		post(message('interactive'));
		expect(interactive).toHaveBeenCalledTimes(1);
		expect(await check.result()).toBeUndefined();
		post(message('token', { token: 'solved' }));
		expect(await check.result()).toBe('solved');
	});

	it.each([
		['before it is ready', false],
		['after it is ready', true]
	])('fails when the check page reports an error %s', async (_name, ready) => {
		const check = watch();
		if (ready) post(message('ready'));
		post(message('error'));
		expect(await check.result()).toBeNull();
	});

	it('goes on waiting when a token has run out, and takes the next', async () => {
		const check = watch();
		post(message('ready'));
		post(message('expired'));
		expect(await check.result()).toBeUndefined();
		post(message('token', { token: 'second' }));
		expect(await check.result()).toBe('second');
	});

	it.each([
		['no token', {}],
		['an empty token', { token: '' }],
		['a token that is not text', { token: 12345 }]
	])('fails on a token message with %s', async (_name, more) => {
		const check = watch();
		post(message('ready'));
		post(message('token', more));
		expect(await check.result()).toBeNull();
	});

	describe('a message that is not the check page’s', () => {
		const NOT_OURS: [string, unknown, { origin?: string; source?: 'other' | 'page' | 'none' }][] = [
			['from the page’s own origin', { type: 'PassClientScriptReady' }, { origin: PAGE }],
			['our message from another origin', message('token', { token: 'x' }), { origin: PAGE }],
			[
				'our message from the booking host with a path',
				message('token', { token: 'x' }),
				{ origin: `${HOST}/` }
			],
			['our message from the opaque origin', message('token', { token: 'x' }), { origin: 'null' }],
			[
				'our message from another frame of the booking host',
				message('token', { token: 'x' }),
				{ source: 'other' }
			],
			['our message from the page itself', message('token', { token: 'x' }), { source: 'page' }],
			['our message from no window', message('token', { token: 'x' }), { source: 'none' }],
			['another source', { ...message('token', { token: 'x' }), source: 'other-check' }, {}],
			['no source', { contract: 1, type: 'token', token: 'x' }, {}],
			['another contract', { ...message('token', { token: 'x' }), contract: 2 }, {}],
			['the contract as text', { ...message('token', { token: 'x' }), contract: '1' }, {}],
			['a type the form does not know', message('reset'), {}],
			['text', 'showfm-check', {}],
			['nothing', null, {}],
			['a number', 7, {}]
		];

		const sourceOf = (which: 'other' | 'page' | 'none' | undefined) =>
			which === 'other'
				? other.contentWindow
				: which === 'page'
					? window
					: which === 'none'
						? null
						: undefined;

		it.each(NOT_OURS)('is left alone before the page is ready: %s', async (_name, data, from) => {
			const check = watch();
			const error = vi.spyOn(console, 'error').mockImplementation(() => {});
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			post(data, { origin: from.origin, source: sourceOf(from.source) });
			expect(await check.result()).toBeUndefined();
			expect(interactive).not.toHaveBeenCalled();
			// The wait for `ready` is still on, at its first length.
			await vi.advanceTimersByTimeAsync(9_999);
			expect(await check.result()).toBeUndefined();
			post(message('ready'));
			post(message('token', { token: 'real' }));
			expect(await check.result()).toBe('real');
			expect(error).not.toHaveBeenCalled();
			expect(warn).not.toHaveBeenCalled();
			error.mockRestore();
			warn.mockRestore();
		});

		it.each(NOT_OURS)(
			'is left alone between ready and the token: %s',
			async (_name, data, from) => {
				const check = watch();
				post(message('ready'));
				post(data, { origin: from.origin, source: sourceOf(from.source) });
				expect(await check.result()).toBeUndefined();
				expect(interactive).not.toHaveBeenCalled();
				post(message('token', { token: 'real' }));
				expect(await check.result()).toBe('real');
			}
		);

		it('does not count as ready: a foreign "ready" leaves the 10 seconds running', async () => {
			const check = watch();
			post(message('ready'), { origin: PAGE });
			post(message('ready'), { source: other.contentWindow });
			await vi.advanceTimersByTimeAsync(10_000);
			expect(await check.result()).toBeNull();
		});

		it('cannot show the frame or fail the check', async () => {
			const check = watch();
			post(message('ready'));
			post(message('interactive'), { origin: PAGE });
			post(message('error'), { source: other.contentWindow });
			expect(interactive).not.toHaveBeenCalled();
			expect(await check.result()).toBeUndefined();
			check.run.stop();
		});
	});

	it('hears nothing before the frame is in the page', async () => {
		let made: Window | null = null;
		const run = watchCheck({ origin: HOST, frame: () => made, onInteractive: interactive });
		let result: string | null | undefined;
		void run.token.then((token) => (result = token));
		post(message('token', { token: 'early' }), { source: null });
		await vi.advanceTimersByTimeAsync(0);
		expect(result).toBeUndefined();
		made = frame.contentWindow;
		post(message('token', { token: 'now' }));
		await vi.advanceTimersByTimeAsync(0);
		expect(result).toBe('now');
	});

	it('stops listening and leaves no timer once it has a token', async () => {
		const add = vi.spyOn(window, 'addEventListener');
		const remove = vi.spyOn(window, 'removeEventListener');
		const check = watch();
		const heard = add.mock.calls.find(([type]) => type === 'message')![1];
		post(message('ready'));
		post(message('token', { token: 'one' }));
		expect(await check.result()).toBe('one');
		expect(remove).toHaveBeenCalledWith('message', heard);
		expect(vi.getTimerCount()).toBe(0);
		// A later message changes nothing.
		post(message('interactive'));
		expect(interactive).not.toHaveBeenCalled();
		add.mockRestore();
		remove.mockRestore();
	});

	it.each([
		['fails', () => post(message('error'))],
		['runs out of time', () => vi.advanceTimersByTime(10_000)]
	])('stops listening and leaves no timer once it %s', async (_name, end) => {
		const remove = vi.spyOn(window, 'removeEventListener');
		const check = watch();
		end();
		expect(await check.result()).toBeNull();
		expect(remove.mock.calls.some(([type]) => type === 'message')).toBe(true);
		expect(vi.getTimerCount()).toBe(0);
		remove.mockRestore();
	});

	it('can be given up: the result is no token, and nothing is left behind', async () => {
		const remove = vi.spyOn(window, 'removeEventListener');
		const check = watch();
		post(message('ready'));
		check.run.stop();
		expect(await check.result()).toBeNull();
		expect(remove.mock.calls.some(([type]) => type === 'message')).toBe(true);
		expect(vi.getTimerCount()).toBe(0);
		post(message('token', { token: 'late' }));
		expect(await check.result()).toBeNull();
		remove.mockRestore();
	});

	it('waits as long as it is told to', async () => {
		const check = watch(500);
		await vi.advanceTimersByTimeAsync(499);
		expect(await check.result()).toBeUndefined();
		await vi.advanceTimersByTimeAsync(1);
		expect(await check.result()).toBeNull();
	});
});
