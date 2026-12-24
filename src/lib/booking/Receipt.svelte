<!--
	The thank-you message on a host's own page after a booking request.

	The booking host adds `showfm_receipt` to the address it sends the guest
	to. This reads it, takes it out of the address so it is not shared or
	bookmarked, and asks the booking host what it stands for. With an answer
	it thanks the guest by first name and says what was booked; without one
	(no reference, an old one, no connection) it shows a general thank-you.

	Everything the booking host sends is drawn as text.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { createLook } from '../look.svelte.js';
	import { formatString, languageFromTag } from '../strings.js';
	import Icon from './Icon.svelte';
	import { createBookingClient } from './client.js';
	import { bookingAccentVars } from './colours.js';
	import { resolveBookingStrings } from './strings.js';
	import {
		defaultTimeFormat,
		formatClock,
		formatDay,
		isValidZone,
		readTimeFormat
	} from './time.js';
	import type { BookingReceipt, BookingReceiptDetail } from './types.js';

	/** The address parameter the booking host adds. */
	const PARAMETER = 'showfm_receipt';

	let {
		host = undefined,
		lang = undefined,
		accent = undefined,
		theme = undefined,
		strings = undefined,
		fetch: fetcher = undefined,
		onreceipt = undefined
	}: {
		/** The booking host, when it is not show.fm's. */
		host?: string | null;
		/** The language: `en`, `de` or `fr`. English without it. */
		lang?: string | null;
		/** A colour for the tick, as hex. */
		accent?: string | null;
		/** `light` or `dark`. Follows the visitor's colour scheme without it. */
		theme?: string | null;
		/** Other wording for any of the strings, by key. */
		strings?: unknown;
		/** The `fetch` to read with. */
		fetch?: typeof fetch;
		/** Called once the message shows, with what the event carries. */
		onreceipt?: (detail: BookingReceiptDetail) => void;
	} = $props();

	let root = $state<HTMLElement | null>(null);
	/** Null until the address has been read and the booking host has answered. */
	let settled = $state.raw<{ receipt: BookingReceipt | null } | null>(null);

	const language = $derived(languageFromTag(lang));
	const s = $derived(resolveBookingStrings(language, strings));
	const look = createLook(
		() => root,
		() => theme,
		() => accent,
		() => null
	);

	const receipt = $derived(settled?.receipt ?? null);
	const when = $derived.by(() => {
		if (!receipt || !isValidZone(receipt.timezone)) return '';
		const start = new Date(receipt.start_time);
		if (Number.isNaN(start.getTime())) return '';
		const format = readTimeFormat() ?? defaultTimeFormat(language);
		const day = new Intl.DateTimeFormat('en-CA', {
			timeZone: receipt.timezone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		}).format(start);
		return `${formatDay(day, 'weekday', language)}, ${formatClock(start, receipt.timezone, format)}`;
	});

	/** A parameter's name as it reads once decoded. */
	function decoded(name: string): string {
		try {
			return decodeURIComponent(name.replace(/\+/g, ' '));
		} catch {
			return name;
		}
	}

	/** The reference from the address, which then no longer holds it. */
	function takeReference(): string | null {
		const reference = new URLSearchParams(location.search).get(PARAMETER);
		// The other parameters stay exactly as they are written.
		const pairs = location.search.slice(1).split('&').filter(Boolean);
		const kept = pairs.filter((pair) => decoded(pair.split('=')[0]) !== PARAMETER);
		if (kept.length !== pairs.length) {
			try {
				history.replaceState(
					history.state,
					'',
					location.pathname + (kept.length ? `?${kept.join('&')}` : '') + location.hash
				);
			} catch {
				// A page that may not change its address keeps it.
			}
		}
		return reference?.trim() || null;
	}

	// Once, when the message first shows in a browser: later changes to the
	// attributes must not read the address again.
	$effect(() =>
		untrack(() => {
			const controller = new AbortController();
			const settle = (found: BookingReceipt | null) => {
				if (controller.signal.aborted) return;
				settled = { receipt: found };
				const detail: BookingReceiptDetail = { state: found ? 'shown' : 'generic' };
				onreceipt?.(detail);
				root?.dispatchEvent(
					new CustomEvent('showfm:booking-receipt', { detail, bubbles: true, composed: true })
				);
			};
			const reference = takeReference();
			if (!reference) settle(null);
			else {
				void createBookingClient({ host, fetch: fetcher })
					.receipt(reference, controller.signal)
					.then((result) => settle(result.ok && result.data ? result.data : null));
			}
			return () => controller.abort();
		})
	);
</script>

<div
	class="rc"
	part="receipt"
	bind:this={root}
	style="{look.vars};{bookingAccentVars(look.accent, look.palette.bg)}"
	lang={lang ?? undefined}
	role="status"
>
	{#if settled}
		<div class="rc-card" part="card">
			<div class="rc-mark"><Icon name="check" /></div>
			<div>
				{#if receipt?.first_name}
					<p class="rc-title">{formatString(s.receiptThanks, { name: receipt.first_name })}</p>
					<p class="rc-text">{s.receiptSent}</p>
				{:else}
					<p class="rc-title">{s.receiptGeneric}</p>
				{/if}
				{#if receipt?.link_name && receipt.show_name}
					<p class="rc-text">
						{formatString(s.receiptDetail, { link: receipt.link_name, show: receipt.show_name })}
					</p>
				{/if}
				{#if when}<p class="rc-text">{when}</p>{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.rc {
		--f: clamp(0.85, var(--showfm-font-scale, 1), 1.3);
		--r: clamp(0px, var(--showfm-radius, 16px), 28px);
		display: block;
		box-sizing: border-box;
		font-family: var(--showfm-font, inherit);
		font-size: calc(1rem * var(--f));
		line-height: 1.5;
		text-align: left;
	}
	.rc-card {
		display: flex;
		align-items: flex-start;
		gap: 1rem;
		box-sizing: border-box;
		max-width: 36rem;
		padding: 1.25rem;
		border: 1px solid var(--pp-border);
		border-radius: var(--r);
		background: var(--pp-bg);
		color: var(--pp-fg);
	}
	.rc-mark {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: 50%;
		background: var(--pp-accent);
		color: var(--pp-accent-fg);
	}
	.rc-title {
		margin: 0;
		font-weight: 700;
		color: var(--pp-fg-strong);
		overflow-wrap: anywhere;
	}
	.rc-text {
		margin: 0.25rem 0 0;
		color: var(--pp-muted);
		overflow-wrap: anywhere;
	}
</style>
