<!--
	What a guest sees once the request is accepted: the notice before the
	host's own page, when the link has one, and the success screen.

	The notice never leaves the page on its own. It names the page's host in
	plain letters and offers Continue and Stay. In a frame, Continue opens the
	page in the whole window, and the address is written out for a browser
	that will not.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { formatString, type Language } from '../strings.js';
	import Icon from './Icon.svelte';
	import type { Booking, BookingSent } from './state.svelte.js';
	import type { BookingStrings } from './strings.js';
	import { formatClock, formatDay, zoneLabel } from './time.js';

	let {
		booking,
		confirmed,
		strings,
		language,
		headingLevel,
		bookAnotherHref,
		footer
	}: {
		booking: Booking;
		/** The request the host accepted. */
		confirmed: BookingSent;
		strings: BookingStrings;
		language: Language;
		headingLevel: number;
		bookAnotherHref?: string | null;
		footer?: Snippet;
	} = $props();

	const data = $derived(confirmed.data);
	const meeting = $derived(data.link.kind === 'meeting');
	const redirect = $derived(booking.view === 'redirect' ? booking.redirect : null);
	const clock = (moment: string) => formatClock(moment, confirmed.zone, booking.timeFormat);
	const sub = $derived(`h${headingLevel + 1}`);
	const title = $derived(redirect ? strings.redirectTitle : strings.successTitle);
	/**
	 * Where "Book Another Time" leads: the address the page gave, else the
	 * link's booking page, written from the root when this page is on the
	 * booking host itself.
	 */
	const another = $derived.by(() => {
		if (bookAnotherHref) return bookAnotherHref;
		const url = new URL(confirmed.pageUrl);
		return url.origin === location.origin ? url.pathname + url.search : url.href;
	});
</script>

<div class="af">
	{#if booking.invitationFailed}
		<p class="af-alert" role="alert">{strings.invitationFailed}</p>
	{/if}
	<div class="af-card" part="card">
		<div class="af-mark"><Icon name="check" /></div>
		{#if headingLevel < 2}
			<h1 class="af-title" data-focus="done" tabindex="-1">{title}</h1>
		{:else}
			<h2 class="af-title" data-focus="done" tabindex="-1">{title}</h2>
		{/if}

		{#if redirect}
			<p class="af-lead">{formatString(strings.redirectBody, { host: redirect.host })}</p>
			<div class="af-actions">
				<a
					class="af-go"
					href={redirect.url}
					target={redirect.framed ? '_top' : undefined}
					rel="noopener noreferrer"
					referrerpolicy="no-referrer"
				>
					{strings.redirectContinue}
				</a>
				<button type="button" class="af-other" onclick={() => booking.stay()}>
					{strings.redirectStay}
				</button>
			</div>
			{#if redirect.framed}
				<p class="af-address">{formatString(strings.redirectAddress, { url: redirect.url })}</p>
			{/if}
		{:else}
			<p class="af-lead">{meeting ? strings.successBodyMeeting : strings.successBodyEpisode}</p>

			<div class="af-box af-row">
				<Icon name="calendar" />
				<div>
					<p class="af-strong">{data.link.name}</p>
					<p class="af-quiet">{data.show.title}</p>
					<p class="af-quiet af-when">
						{formatDay(confirmed.date, 'weekday', language)}<br />
						{formatString(strings.timeRange, {
							start: clock(confirmed.slot.start),
							end: clock(confirmed.slot.end)
						})} · {zoneLabel(confirmed.zone, language)}
					</p>
				</div>
			</div>

			<div class="af-box">
				<svelte:element this={sub} class="af-strong af-sub">{strings.whatNext}</svelte:element>
				<ul class="af-list">
					<li class="af-row">
						<Icon name="mail" />
						<span>{meeting ? strings.nextEmailMeeting : strings.nextEmailEpisode}</span>
					</li>
					{#if data.link.will_send_calendar_invite}
						<li class="af-row"><Icon name="calendar" /><span>{strings.nextInvite}</span></li>
					{/if}
					<li class="af-row">
						<Icon name="clock" />
						<span>{meeting ? strings.nextReviewMeeting : strings.nextReviewEpisode}</span>
					</li>
				</ul>
			</div>

			{#if data.link.confirmation_message}
				<div class="af-box af-message">
					<svelte:element this={sub} class="af-strong af-sub">
						{meeting ? strings.hostMessageMeeting : strings.hostMessageEpisode}
					</svelte:element>
					<p class="af-quiet af-text">{data.link.confirmation_message}</p>
				</div>
			{/if}

			<a
				class="af-other"
				href={another}
				target="_blank"
				rel="noopener noreferrer"
				referrerpolicy="no-referrer"
			>
				{strings.bookAnother}
			</a>
			{@render footer?.()}
		{/if}
	</div>
</div>

<style>
	.af {
		width: 100%;
		max-width: 36rem;
		margin: 0 auto;
	}
	.af-alert {
		margin: 0 0 1rem;
		padding: 1rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.5rem;
		background: var(--pp-bg);
		color: var(--pp-fg-strong);
	}
	.af-card {
		padding: 1.5rem;
		border-radius: var(--r);
		background: var(--pp-bg);
		box-shadow: var(--pp-shadow);
		text-align: center;
		font-size: 1.143em;
	}
	.af-mark {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 4rem;
		height: 4rem;
		margin: 0 auto 1.5rem;
		border-radius: 50%;
		background: var(--pp-tint);
		color: var(--pp-accent-text);
		font-size: 1.6em;
	}
	.af-title {
		margin: 0 0 0.5rem;
		font-size: 1.5em;
		font-weight: 700;
		line-height: 1.3;
		color: var(--pp-fg-strong);
		outline-offset: 4px;
	}
	.af-lead {
		margin: 0 0 1.5rem;
		color: var(--pp-muted);
		/* A long host name breaks inside the card, so all of it is read. */
		overflow-wrap: anywhere;
	}
	.af-box {
		margin-bottom: 1.5rem;
		padding: 1rem;
		border-radius: 0.75rem;
		background: var(--pp-ctrl-bg);
		text-align: left;
	}
	.af-message {
		border: 1px solid var(--pp-border);
		background: var(--pp-tint);
	}
	.af-row {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		color: var(--pp-muted);
		overflow-wrap: anywhere;
	}
	.af-strong {
		margin: 0;
		font-size: 1em;
		font-weight: 600;
		color: var(--pp-fg-strong);
	}
	.af-sub {
		margin-bottom: 0.75rem;
	}
	.af-quiet {
		margin: 0;
		font-size: 0.875em;
		color: var(--pp-muted);
	}
	.af-when {
		margin-top: 0.5rem;
	}
	.af-text {
		overflow-wrap: anywhere;
	}
	.af-list {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 0.875em;
	}
	.af-actions {
		display: grid;
		gap: 0.75rem;
	}
	.af-go,
	.af-other {
		display: block;
		box-sizing: border-box;
		width: 100%;
		padding: 0.75rem 1.5rem;
		border: 1px solid var(--pp-border);
		border-radius: 999px;
		background: none;
		color: var(--pp-fg-strong);
		font: inherit;
		font-weight: 600;
		text-align: center;
		text-decoration: none;
	}
	.af-other:hover {
		background: var(--pp-ctrl-bg);
	}
	.af-go {
		border-color: transparent;
		background: var(--pp-accent);
		color: var(--pp-accent-fg);
	}
	.af-address {
		margin: 1rem 0 0;
		font-size: 0.875em;
		color: var(--pp-muted);
		overflow-wrap: anywhere;
		user-select: all;
	}
	@container showfm-booking (min-width: 40rem) {
		.af-card {
			padding: 2rem;
		}
		.af-title {
			font-size: 1.875em;
		}
	}
</style>
