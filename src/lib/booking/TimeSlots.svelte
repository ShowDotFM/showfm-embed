<!--
	The times of the chosen day. A narrow form shows them as their own step,
	under a heading, the day, the time zone button and the clock switch, with
	the confirm button kept in view as the list scrolls with the page. A wide
	form shows them as a column beside the calendar that scrolls on its own,
	with the confirm button fixed under it.

	A time is a toggle button; the confirm button names the chosen time.
-->
<script lang="ts">
	import { formatString, type Language } from '../strings.js';
	import Icon from './Icon.svelte';
	import TimeFormat from './TimeFormat.svelte';
	import { plural, type BookingStrings } from './strings.js';
	import type { LoadStatus } from './state.svelte.js';
	import { formatClock, formatDay, zoneLabel } from './time.js';
	import type { BookingSlot, BookingTimeFormat } from './types.js';

	let {
		date,
		slots,
		selected,
		status,
		zone,
		timeFormat,
		language,
		strings,
		headingLevel,
		minutes,
		locked,
		onselect,
		onconfirm,
		onretry,
		onzone,
		onformat
	}: {
		date: string;
		slots: BookingSlot[];
		selected: BookingSlot | null;
		status: LoadStatus;
		zone: string;
		timeFormat: BookingTimeFormat;
		language: Language;
		strings: BookingStrings;
		/** The level of the step's heading. */
		headingLevel: number;
		/** How long the booking lasts. */
		minutes: number;
		locked: boolean;
		onselect: (slot: BookingSlot) => void;
		onconfirm: () => void;
		onretry: () => void;
		/** Opens the time zone chooser. */
		onzone: (event: MouseEvent) => void;
		onformat: (format: BookingTimeFormat) => void;
	} = $props();

	const clock = (moment: string) => formatClock(moment, zone, timeFormat);
	const day = $derived(formatDay(date, 'weekday-short', language));
	const count = $derived(
		status === 'loading'
			? strings.findingTimes
			: status === 'error'
				? strings.timesError
				: formatString(strings[`timesAvailable${plural(language, slots.length)}`], {
						n: slots.length
					})
	);

	/** Retry goes when it is pressed: the focus it held goes to the heading over the times. */
	function retry(pressed: HTMLButtonElement) {
		const held = pressed.matches(':focus');
		const headings = [
			...(pressed.closest('.ts')?.querySelectorAll<HTMLElement>('[data-focus="times"]') ?? [])
		];
		onretry();
		if (held) (headings.find((heading) => heading.getClientRects().length) ?? headings[0])?.focus();
	}
</script>

<section class="ts">
	<div class="ts-narrow">
		{#if headingLevel < 3}
			<h2 class="ts-title" data-focus="times" tabindex="-1">{strings.selectTime}</h2>
		{:else}
			<h3 class="ts-title" data-focus="times" tabindex="-1">{strings.selectTime}</h3>
		{/if}
		<p class="ts-date">{formatDay(date, 'weekday', language)}</p>
		<div class="ts-tools">
			<button type="button" class="ts-zone" disabled={locked} onclick={onzone}>
				<Icon name="globe" /><span class="ts-zone-name">{zoneLabel(zone, language)}</span>
				<!-- The name starts with the words the button shows, then says what it does. -->
				<span class="ts-vh">{strings.changeTimeZone}</span><Icon name="down" />
			</button>
			<TimeFormat
				format={timeFormat}
				{strings}
				size="touch"
				disabled={locked}
				onchange={onformat}
			/>
		</div>
		<p class="ts-count" role="status">{count}</p>
	</div>

	<div class="ts-wide ts-head">
		<div class="ts-head-text">
			{#if headingLevel < 3}
				<h3 class="ts-day" data-focus="times" tabindex="-1">{day}</h3>
			{:else}
				<h4 class="ts-day" data-focus="times" tabindex="-1">{day}</h4>
			{/if}
			<p class="ts-count" role="status">{count}</p>
		</div>
		<TimeFormat format={timeFormat} {strings} disabled={locked} onchange={onformat} />
	</div>

	{#if status === 'loading'}
		<div class="ts-fill"><div class="ts-spinner"></div></div>
	{:else if status === 'error'}
		<div class="ts-fill ts-start">
			<button type="button" class="ts-retry" onclick={(event) => retry(event.currentTarget)}>
				{strings.retryTimes}
			</button>
		</div>
	{:else if slots.length === 0}
		<p class="ts-none ts-narrow">{strings.noTimesForDate}</p>
		<p class="ts-none ts-wide">{strings.noTimes}</p>
	{:else}
		<div class="ts-list">
			{#each slots as slot (slot.start)}
				<button
					type="button"
					class="ts-slot"
					part="slot"
					aria-pressed={selected === slot}
					disabled={locked}
					onclick={() => onselect(slot)}
				>
					<span>{clock(slot.start)}</span>
					{#if selected === slot}<Icon name="check" width={3} />{/if}
				</button>
			{/each}
		</div>
	{/if}

	<div class="ts-confirm">
		<button
			type="button"
			class="ts-go"
			disabled={!selected || status !== 'ready' || locked}
			onclick={onconfirm}
		>
			{selected
				? formatString(strings.confirmTime, { time: clock(selected.start) })
				: strings.selectTime}
		</button>
		<p class="ts-meta">
			{formatString(strings.durationZone, { minutes, zone: zoneLabel(zone, language) })}
		</p>
	</div>
</section>

<style>
	.ts-wide {
		display: none;
	}
	.ts-title {
		margin: 0 0 0.5rem;
		text-align: center;
		font-size: 1.286em;
		font-weight: 700;
		color: var(--pp-fg-strong);
	}
	.ts-date {
		margin: 0 0 1rem;
		text-align: center;
		color: var(--pp-muted);
	}
	.ts-tools {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 1rem;
	}
	.ts-zone {
		font: inherit;
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		min-width: 0;
		min-height: 3.125rem;
		padding: 0 0.75rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.375rem;
		background: none;
		color: var(--pp-fg-strong);
	}
	.ts-zone:hover:not(:disabled) {
		background: var(--pp-ctrl-bg);
	}
	.ts-zone-name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.ts-vh {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	.ts-count {
		margin: 0 0 1rem;
		text-align: center;
		font-size: 0.857em;
		color: var(--pp-muted);
	}
	.ts-fill {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 2rem 0;
	}
	.ts-start {
		justify-content: flex-start;
		padding: 1rem 1.5rem;
	}
	.ts-spinner {
		width: 2rem;
		height: 2rem;
		border: 2px solid var(--pp-accent);
		border-top-color: transparent;
		border-radius: 50%;
		animation: ts-spin 0.8s linear infinite;
	}
	@keyframes ts-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ts-spinner {
			animation-duration: 4s;
		}
	}
	.ts-retry {
		font: inherit;
		min-height: 2.75rem;
		padding: 0 1rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.375rem;
		background: none;
		color: var(--pp-fg-strong);
	}
	.ts-none {
		margin: 0;
		padding: 1rem 0;
		text-align: center;
		color: var(--pp-muted);
	}
	.ts-none.ts-wide {
		display: none;
	}
	.ts-list {
		display: grid;
		gap: 0.5rem;
	}
	.ts-slot {
		font: inherit;
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		min-height: 2.75rem;
		padding: 0 1rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.375rem;
		background: var(--pp-bg);
		color: var(--pp-fg);
		font-weight: 700;
	}
	.ts-slot:hover:not(:disabled) {
		border-color: var(--pp-muted);
		background: var(--pp-ctrl-bg);
	}
	.ts-slot[aria-pressed='true'] {
		border-color: var(--pp-fg-strong);
		background: var(--pp-ctrl-bg);
		color: var(--pp-fg-strong);
	}
	/* A time the keyboard reaches is scrolled clear of the bar below, which
	   stays at the foot of the window. */
	.ts-slot {
		scroll-margin-bottom: 7rem;
	}
	/* Kept in view while the list scrolls with the page. */
	.ts-confirm {
		position: sticky;
		bottom: 0;
		margin: 1rem -1.5rem 0;
		padding: 0.75rem 1.5rem 0.5rem;
		border-top: 1px solid var(--pp-border);
		background: var(--pp-bg);
	}
	.ts-go {
		font: inherit;
		width: 100%;
		min-height: 2.75rem;
		padding: 0 1rem;
		border: 0;
		border-radius: 0.5rem;
		background: var(--pp-accent);
		color: var(--pp-accent-fg);
		font-weight: 700;
		box-shadow: var(--pp-play-shadow);
	}
	/* Forced colours take the fill away: the button keeps an edge. */
	@media (forced-colors: active) {
		.ts-go {
			border: 1px solid ButtonText;
		}
	}
	.ts-go:disabled {
		background: var(--pp-ctrl-bg);
		color: var(--pp-muted);
		box-shadow: none;
	}
	.ts-meta {
		margin: 0.5rem 0 0;
		text-align: center;
		font-size: 0.786em;
		color: var(--pp-muted);
	}

	/* Wide: a column of its own beside the calendar. */
	@container showfm-booking (min-width: 60em) {
		.ts {
			display: flex;
			flex: none;
			flex-direction: column;
			width: 300px;
			max-height: 560px;
			margin: -1.5rem -1.5rem -1.5rem 1.5rem;
			border-left: 1px solid var(--pp-border);
		}
		.ts-narrow,
		.ts-none.ts-narrow {
			display: none;
		}
		.ts-wide,
		.ts-none.ts-wide {
			display: block;
		}
		.ts-head {
			display: flex;
			flex: none;
			align-items: center;
			justify-content: space-between;
			gap: 0.75rem;
			padding: 1.75rem 1.5rem 0.875rem;
			border-bottom: 1px solid var(--pp-border);
		}
		.ts-head-text {
			min-width: 0;
		}
		.ts-day {
			margin: 0;
			font-size: 1em;
			font-weight: 900;
			letter-spacing: 0.05em;
			text-transform: uppercase;
			color: var(--pp-fg-strong);
		}
		.ts-count {
			margin: 0.25rem 0 0;
			text-align: left;
		}
		.ts-fill {
			flex: 1;
		}
		.ts-none {
			flex: 1;
			padding: 1rem 1.5rem;
			text-align: left;
		}
		.ts-list {
			flex: 1;
			align-content: start;
			overflow-y: auto;
			padding: 1rem 1.5rem;
			scrollbar-width: thin;
		}
		.ts-confirm {
			position: static;
			flex: none;
			margin: 0;
			padding: 1rem 1.5rem 1.25rem;
		}
	}
</style>
