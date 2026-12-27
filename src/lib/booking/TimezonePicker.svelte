<!--
	The time zone chooser: a modal dialog with a search field over the
	booking page's list of zones, each with its current time. The browser's
	own dialog keeps the keyboard inside it, closes on Escape and hands the
	focus back to the button that opened it.
-->
<script lang="ts">
	import { formatString, type Language } from '../strings.js';
	import Icon from './Icon.svelte';
	import { plural, type BookingStringKey, type BookingStrings } from './strings.js';
	import { ZONE_GROUPS, currentTime, zoneListLabel } from './time.js';
	import type { BookingTimeFormat } from './types.js';

	let {
		zone,
		timeFormat,
		language,
		strings,
		headingLevel,
		onselect,
		onclose
	}: {
		zone: string;
		timeFormat: BookingTimeFormat;
		language: Language;
		strings: BookingStrings;
		headingLevel: number;
		onselect: (zone: string) => void;
		onclose: () => void;
	} = $props();

	const id = $props.id();
	let dialog = $state<HTMLDialogElement | null>(null);
	let search = $state<HTMLInputElement | null>(null);
	let query = $state('');

	const groups = $derived.by(() => {
		const wanted = query.trim().toLowerCase();
		return ZONE_GROUPS.map((group) => {
			const name = strings[`zones${group.key}` as BookingStringKey];
			const zones = group.zones
				.map((value) => ({ value, label: zoneListLabel(value, language) }))
				.filter(
					(entry) =>
						!wanted ||
						entry.label.toLowerCase().includes(wanted) ||
						entry.value.toLowerCase().includes(wanted) ||
						name.toLowerCase().includes(wanted)
				);
			return { key: group.key, name, zones };
		}).filter((group) => group.zones.length);
	});

	/** What a search found, for a screen reader: nothing for the whole list. */
	const found = $derived.by(() => {
		if (!groups.length) return formatString(strings.noTimeZones, { query });
		if (!query.trim()) return '';
		const n = groups.reduce((sum, group) => sum + group.zones.length, 0);
		return formatString(strings[`timeZonesFound${plural(language, n)}`], { n });
	});

	$effect(() => {
		if (!dialog || dialog.open) return;
		// A browser without modal dialogs still shows the chooser, in place.
		if (dialog.showModal) dialog.showModal();
		else dialog.setAttribute('open', '');
		search?.focus();
	});

	function close() {
		if (dialog?.close) dialog.close();
		else onclose();
	}

	function choose(value: string) {
		onselect(value);
		close();
	}
</script>

<dialog
	class="tz"
	bind:this={dialog}
	aria-labelledby="{id}-title"
	aria-describedby="{id}-help"
	{onclose}
	onclick={(event) => {
		// A press on the backdrop lands on the dialog itself.
		if (event.target === dialog) close();
	}}
>
	<div class="tz-box">
		<button type="button" class="tz-close" aria-label={strings.closeTimeZones} onclick={close}>
			<Icon name="close" />
		</button>
		<div class="tz-head">
			{#if headingLevel < 3}
				<h2 class="tz-title" id="{id}-title">{strings.chooseTimeZone}</h2>
			{:else}
				<h3 class="tz-title" id="{id}-title">{strings.chooseTimeZone}</h3>
			{/if}
			<p class="tz-help" id="{id}-help">{strings.timeZoneHelp}</p>
		</div>
		<div class="tz-search">
			<span class="tz-search-icon"><Icon name="search" /></span>
			<input
				class="tz-input"
				type="text"
				bind:this={search}
				value={query}
				oninput={(event) => (query = event.currentTarget.value)}
				placeholder={strings.searchTimeZones}
				aria-label={strings.searchTimeZones}
				autocomplete="off"
			/>
		</div>
		<div class="tz-bar">{strings.timeZone}</div>
		<div class="tz-list">
			{#each groups as group (group.key)}
				<div role="group" aria-labelledby="{id}-{group.key}">
					<div class="tz-group" id="{id}-{group.key}">{group.name}</div>
					{#each group.zones as entry (entry.value)}
						<button
							type="button"
							class="tz-zone"
							aria-pressed={zone === entry.value}
							onclick={() => choose(entry.value)}
						>
							<span class="tz-name">
								<span class="tz-mark">
									{#if zone === entry.value}<Icon name="check" />{/if}
								</span>
								<span>{entry.label}</span>
							</span>
							<span class="tz-time">{currentTime(entry.value, timeFormat)}</span>
						</button>
					{/each}
				</div>
			{/each}
			<!-- Says what a search found. Always here, so that a change of its
			     words is announced; drawn only when the search found nothing. -->
			<p class="tz-none" class:tz-found={groups.length > 0} role="status">{found}</p>
		</div>
	</div>
</dialog>

<style>
	.tz {
		width: min(28rem, calc(100vw - 2rem));
		max-height: 80dvh;
		padding: 0;
		border: 1px solid var(--pp-border);
		border-radius: 0.75rem;
		background: var(--pp-bg);
		color: var(--pp-fg-strong);
		font: inherit;
		box-shadow: var(--pp-shadow);
		overflow: hidden;
	}
	.tz::backdrop {
		background: rgba(0, 0, 0, 0.5);
	}
	.tz-box {
		position: relative;
		display: flex;
		flex-direction: column;
		max-height: 80dvh;
	}
	.tz-close {
		font: inherit;
		position: absolute;
		top: 0.5rem;
		right: 0.5rem;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		border: 0;
		border-radius: 0.375rem;
		background: none;
		color: var(--pp-fg-strong);
	}
	.tz-close:hover {
		background: var(--pp-ctrl-bg);
	}
	.tz-head {
		padding: 1rem 3rem 1rem 1rem;
	}
	.tz-title {
		margin: 0;
		font-size: 1.286em;
		font-weight: 600;
	}
	.tz-help {
		margin: 0.375rem 0 0;
		color: var(--pp-muted);
	}
	.tz-search {
		position: relative;
		padding: 0.75rem;
		border-bottom: 1px solid var(--pp-border);
	}
	.tz-search-icon {
		position: absolute;
		top: 50%;
		left: 1.5rem;
		transform: translateY(-50%);
		color: var(--pp-muted);
		pointer-events: none;
	}
	.tz-input {
		width: 100%;
		padding: 0.5rem 1rem 0.5rem 2.5rem;
		border: 1px solid var(--pp-field);
		border-radius: 0.5rem;
		background: var(--pp-bg);
		color: var(--pp-fg-strong);
		font: inherit;
	}
	.tz-input::placeholder {
		color: var(--pp-muted);
		opacity: 1;
	}
	.tz-bar,
	.tz-group {
		padding: 0.5rem 1rem;
		background: var(--pp-ctrl-bg);
		color: var(--pp-muted);
		font-size: 0.857em;
		font-weight: 600;
		letter-spacing: 0.025em;
		text-transform: uppercase;
	}
	.tz-bar {
		border-bottom: 1px solid var(--pp-border);
	}
	.tz-list {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}
	.tz-zone {
		font: inherit;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		width: 100%;
		min-height: 2.75rem;
		padding: 0.625rem 1rem;
		border: 0;
		background: none;
		color: var(--pp-fg-strong);
		text-align: left;
	}
	.tz-zone:hover,
	.tz-zone[aria-pressed='true'] {
		background: var(--pp-ctrl-bg);
	}
	.tz-zone[aria-pressed='true'] {
		font-weight: 600;
	}
	.tz-zone:focus-visible {
		outline-offset: -2px;
	}
	.tz-name {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}
	.tz-mark {
		flex: none;
		width: 1.25em;
	}
	.tz-time {
		flex: none;
		color: var(--pp-muted);
		font-variant-numeric: tabular-nums;
	}
	.tz-none {
		margin: 0;
		padding: 2rem 1rem;
		text-align: center;
		color: var(--pp-muted);
	}
	.tz-found {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
