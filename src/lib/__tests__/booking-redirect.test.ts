/**
 * Where the booking form may send a guest: an https address and nothing
 * else, and "the same site" ignoring one leading `www.`.
 */
import { describe, expect, it } from 'vitest';
import { redirectTarget, sameSiteHost, webAddress } from '../booking/redirect';

describe('redirectTarget', () => {
	it('accepts an https address', () => {
		expect(redirectTarget('https://example.test/thanks?showfm_receipt=abc')?.href).toBe(
			'https://example.test/thanks?showfm_receipt=abc'
		);
	});

	it.each([
		['http', 'http://example.test/thanks'],
		['javascript', 'javascript:alert(1)'],
		['data', 'data:text/html,<script>alert(1)</script>'],
		['blob', 'blob:https://example.test/1'],
		['file', 'file:///etc/hosts'],
		['a relative path', '/thanks'],
		['a protocol-relative address', '//example.test/thanks'],
		['a user name', 'https://user@example.test/'],
		['a password', 'https://user:secret@example.test/'],
		['text', 'not an address'],
		['nothing', ''],
		['null', null],
		['undefined', undefined]
	])('refuses %s', (_name, value) => {
		expect(redirectTarget(value)).toBeNull();
	});

	it('gives the host in ASCII, so a name in another script shows as it will in the address bar', () => {
		expect(redirectTarget('https://exämple.test/')?.hostname).toBe('xn--exmple-cua.test');
		expect(redirectTarget('https://EXAMPLE.test/')?.hostname).toBe('example.test');
	});
});

describe('sameSiteHost', () => {
	it('matches a host with itself, whatever the case', () => {
		expect(sameSiteHost('example.test', 'example.test')).toBe(true);
		expect(sameSiteHost('Example.TEST', 'example.test')).toBe(true);
	});

	it('ignores one leading www. on either side', () => {
		expect(sameSiteHost('www.example.test', 'example.test')).toBe(true);
		expect(sameSiteHost('example.test', 'www.example.test')).toBe(true);
		expect(sameSiteHost('www.example.test', 'www.example.test')).toBe(true);
	});

	it('does not match another host', () => {
		expect(sameSiteHost('example.test', 'other.test')).toBe(false);
		expect(sameSiteHost('blog.example.test', 'example.test')).toBe(false);
		expect(sameSiteHost('www.www.example.test', 'example.test')).toBe(false);
		expect(sameSiteHost('example.test', 'example.test.evil.test')).toBe(false);
		expect(sameSiteHost('', '')).toBe(false);
	});
});

describe('webAddress', () => {
	it('keeps an http or https address and drops anything else', () => {
		expect(webAddress('https://book.example.test/show/link')).toBe(
			'https://book.example.test/show/link'
		);
		expect(webAddress('http://book.example.test/show/link')).toBe(
			'http://book.example.test/show/link'
		);
		expect(webAddress('javascript:alert(1)')).toBeNull();
		expect(webAddress('mailto:someone@example.test')).toBeNull();
		expect(webAddress('')).toBeNull();
		expect(webAddress(undefined)).toBeNull();
	});
});
