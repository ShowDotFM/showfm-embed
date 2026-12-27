<!--
	The booking calendar: one month, Monday first, six weeks. A day with a
	time to offer is a button with a dot under its number; every other day
	cannot be pressed.

	Keyboard: Tab reaches one day (the chosen day, the day last used, or the
	first with a time). The arrow keys move between the days that have times,
	Home and End go to the first and last of them, and Page Up and Page Down
	change the month.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { Language } from '../strings.js';
	import Icon from './Icon.svelte';
	import { moveLate, type Move } from './focus.js';
	import type { BookingStrings } from './strings.js';
	import type { LoadStatus } from './state.svelte.js';
	import {
		addDays,
		dayName,
		monthGrid,
		monthOf,
		monthTitle,
		weekdays,
		type CalendarMonth
	} from './time.js';

	let {
		month,
		dates,
		status,
		selected,
		language,
		strings,
		headingLevel,
		canGoBack,
		canGoForward,
		onselect,
		onmonth,
		onretry
	}: {
		month: CalendarMonth;
		/** The days that have a time to offer. */
		dates: readonly string[];
		status: LoadStatus;
		selected: string | null;
		language: Language;
		strings: BookingStrings;
		headingLevel: number;
		canGoBack: boolean;
		canGoForward: boolean;
		onselect: (day: string) => void;
		/** One month back (-1) or forward (1). */
		onmonth: (count: number) => void;
		onretry: () => void;
	} = $props();

	let grid = $state<HTMLElement | null>(null);
	/** The day the keyboard was last on. */
	let anchor = $state<string | null>(null);
	/** A month change from the keyboard, back (-1) or forward (1): the focus follows it once the month has its days. */
	let turned = 0;

	const days = $derived(monthGrid(month));
	const weeks = $derived(
		Array.from({ length: 6 }, (_, week) => days.slice(week * 7, week * 7 + 7))
	);
	const inMonth = (day: string) => {
		const at = monthOf(day);
		return at.year === month.year && at.month === month.month;
	};
	const open = $derived(
		status === 'ready' ? days.filter((day) => inMonth(day) && dates.includes(day)) : []
	);
	/** The one day Tab reaches. */
	const entry = $derived(
		[selected, anchor].find((day) => day && open.includes(day)) ?? open[0] ?? null
	);
	const message = $derived(
		status === 'loading'
			? strings.findingDates
			: status === 'error'
				? strings.datesError
				: open.length
					? strings.chooseDate
					: strings.noDates
	);

	const focusDay = (day: string | null, options?: Parameters<Move>[0]) =>
		day && grid?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus(options);

	// Only the status starts this: the month's days are read when it settles.
	$effect(() => {
		if (status === 'loading' || !turned) return;
		const count = turned;
		turned = 0;
		const move: Move = (options) => {
			if (entry) return focusDay(entry, options);
			// No day to land on: the focus goes to the button that turns the
			// month the same way, or to the other one at the end of the range.
			const buttons = [
				...(grid?.parentElement?.querySelectorAll<HTMLButtonElement>('.cal-nav') ?? [])
			];
			if (count > 0) buttons.reverse();
			buttons.find((button) => !button.disabled)?.focus(options);
		};
		// The days come some time after the key: the focus follows only from
		// the form or from nothing.
		return untrack(() => (grid ? moveLate(grid, move) : undefined));
	});

	function turn(count: number, fromKeyboard = false, pressed?: HTMLButtonElement) {
		if (count < 0 ? !canGoBack : !canGoForward) return;
		turned = fromKeyboard ? count : 0;
		const held = pressed?.matches(':focus');
		onmonth(count);
		// A press that reaches the end of the range disables its own button:
		// the focus it held goes to the other one, never to the page.
		if (held)
			void tick().then(() => {
				if (pressed!.disabled)
					pressed!.parentElement?.querySelector<HTMLElement>('.cal-nav:not(:disabled)')?.focus();
			});
	}

	/** Retry goes when it is pressed: the focus it held goes to the month's name. */
	function retry(pressed: HTMLButtonElement) {
		const held = pressed.matches(':focus');
		const title = pressed.parentElement?.querySelector<HTMLElement>('.cal-title');
		onretry();
		if (!held || !title) return;
		title.tabIndex = -1;
		title.focus();
	}

	function onkeydown(event: KeyboardEvent) {
		const from = (event.target as HTMLElement).dataset?.day;
		if (!from) return;
		const index = open.indexOf(from);
		let to: string | null | undefined;
		switch (event.key) {
			case 'ArrowLeft':
				to = open[index - 1];
				break;
			case 'ArrowRight':
				to = open[index + 1];
				break;
			case 'ArrowUp':
			case 'ArrowDown': {
				// The same weekday a week away, or the nearest day with a time
				// beyond it.
				const step = event.key === 'ArrowUp' ? -7 : 7;
				const target = addDays(from, step);
				to =
					step < 0
						? [...open].reverse().find((day) => day <= target)
						: open.find((day) => day >= target);
				break;
			}
			case 'Home':
				to = open[0];
				break;
			case 'End':
				to = open[open.length - 1];
				break;
			case 'PageUp':
				event.preventDefault();
				turn(-1, true);
				return;
			case 'PageDown':
				event.preventDefault();
				turn(1, true);
				return;
			default:
				return;
		}
		event.preventDefault();
		if (to) {
			anchor = to;
			focusDay(to);
		}
	}
</script>

<div class="cal">
	<div class="cal-head">
		<button
			type="button"
			class="cal-nav"
			aria-label={strings.previousMonth}
			disabled={!canGoBack}
			onclick={(event) => turn(-1, false, event.currentTarget)}
		>
			<Icon name="left" />
		</button>
		<svelte:element this={`h${headingLevel}`} class="cal-title">
			{monthTitle(month, language)}
		</svelte:element>
		<button
			type="button"
			class="cal-nav"
			aria-label={strings.nextMonth}
			disabled={!canGoForward}
			onclick={(event) => turn(1, false, event.currentTarget)}
		>
			<Icon name="right" />
		</button>
	</div>
	<!-- The arrow keys move between the days: the buttons take the key presses. -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div
		class="cal-grid"
		role="group"
		aria-label={strings.calendarLabel}
		bind:this={grid}
		{onkeydown}
	>
		<div class="cal-row" aria-hidden="true">
			{#each weekdays(language) as weekday (weekday.long)}
				<span class="cal-weekday">{weekday.short}</span>
			{/each}
		</div>
		{#each weeks as week (week[0])}
			<div class="cal-row">
				{#each week as day (day)}
					<div class="cal-cell">
						{#if !inMonth(day)}
							<span class="cal-day cal-out" aria-hidden="true">{Number(day.slice(8))}</span>
						{:else}
							<button
								type="button"
								class="cal-day"
								part="day"
								data-day={day}
								aria-label={dayName(day, language)}
								aria-pressed={selected === day}
								disabled={!open.includes(day)}
								tabindex={day === entry ? 0 : -1}
								onfocus={() => (anchor = day)}
								onclick={() => {
									// A chosen day is the way in while it is chosen. Once it
									// no longer is, the first day with a time is again.
									anchor = null;
									onselect(day);
								}}
							>
								{Number(day.slice(8))}
								{#if open.includes(day)}<span class="cal-dot" aria-hidden="true"></span>{/if}
							</button>
						{/if}
					</div>
				{/each}
			</div>
		{/each}
	</div>
	<p class="cal-status" role="status">{message}</p>
	{#if status === 'error'}
		<button type="button" class="cal-retry" onclick={(event) => retry(event.currentTarget)}>
			{strings.retryDates}
		</button>
	{/if}
</div>

<style>
	/* A cell is 2.75rem square and gives way, still square, when seven of
	   them do not fit. */
	.cal {
		--cell: 2.75rem;
		width: 100%;
	}
	.cal-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: var(--cell);
	}
	.cal-title {
		flex: 1;
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
		text-align: center;
		font-size: 1em;
		font-weight: 600;
		color: var(--pp-fg-strong);
	}
	.cal-nav {
		font: inherit;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--cell);
		height: var(--cell);
		min-width: 1.5rem;
		min-height: 1.5rem;
		padding: 0;
		border: 0;
		border-radius: 0.5rem;
		background: none;
		color: var(--pp-fg-strong);
	}
	.cal-nav:hover:not(:disabled) {
		background: var(--pp-ctrl-bg);
	}
	.cal-nav:disabled {
		color: var(--pp-muted);
		opacity: 0.5;
	}
	.cal-grid {
		margin-top: 0.5rem;
	}
	.cal-row {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, var(--cell)));
		justify-content: space-between;
		margin-top: 0.5rem;
	}
	.cal-weekday {
		text-align: center;
		font-size: 0.857em;
		color: var(--pp-muted);
		user-select: none;
	}
	.cal-cell {
		aspect-ratio: 1;
	}
	.cal-day {
		font: inherit;
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--pp-fg-strong);
		font-weight: 600;
	}
	.cal-day:hover:not(:disabled) {
		background: var(--pp-ctrl-hover);
	}
	.cal-day[aria-pressed='true'],
	.cal-day[aria-pressed='true']:hover {
		background: var(--pp-accent);
		color: var(--pp-accent-fg);
	}
	/* Forced colours take the fill away: the chosen day keeps one of theirs. */
	@media (forced-colors: active) {
		.cal-day[aria-pressed='true'],
		.cal-day[aria-pressed='true']:hover {
			forced-color-adjust: none;
			background: CanvasText;
			color: Canvas;
		}
	}
	.cal-day:disabled {
		color: var(--pp-muted);
		font-weight: 400;
	}
	.cal-out {
		color: var(--pp-muted);
		font-weight: 400;
	}
	.cal-dot {
		position: absolute;
		bottom: 0.25rem;
		width: 0.25rem;
		height: 0.25rem;
		border-radius: 50%;
		background: currentColor;
		pointer-events: none;
	}
	.cal-status {
		margin: 1rem 0 0;
		color: var(--pp-muted);
	}
	.cal-retry {
		font: inherit;
		min-height: 2.75rem;
		margin-top: 0.5rem;
		padding: 0 1rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.5rem;
		background: none;
		color: var(--pp-fg-strong);
	}
	.cal-retry:hover {
		background: var(--pp-ctrl-bg);
	}
</style>
