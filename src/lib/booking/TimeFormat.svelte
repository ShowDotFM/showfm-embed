<!--
	The 12 or 24 hour switch: two native radios in a fieldset, so Tab enters
	the group once and the arrow keys switch. Pressing it is the only thing
	the booking form stores on the visitor's device.

	`size="touch"` is always 2.75rem square (the narrow form); the default is
	smaller with a mouse and grows to the same under a coarse pointer.
-->
<script lang="ts">
	import type { BookingStrings } from './strings.js';
	import { TIME_FORMATS } from './time.js';
	import type { BookingTimeFormat } from './types.js';

	let {
		format,
		strings,
		size = 'compact',
		disabled = false,
		onchange
	}: {
		format: BookingTimeFormat;
		strings: BookingStrings;
		size?: 'compact' | 'touch';
		disabled?: boolean;
		onchange: (format: BookingTimeFormat) => void;
	} = $props();

	// The form draws the switch twice (narrow and wide), so each group has
	// its own name.
	const id = $props.id();
	const name = `showfm-time-format-${id}`;

	// The option that took the focus after a key was pressed in the group
	// has the ring: one engine does not call the radio an arrow key moved to
	// "focus-visible". A pointer in the group ends it.
	let keys = false;
	let ringed = $state<BookingTimeFormat | null>(null);
</script>

<!-- The group only notes that a key or a pointer was used in it: the radios do the work. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<fieldset
	class="tf"
	data-size={size}
	{disabled}
	onkeydown={() => (keys = true)}
	onpointerdown={() => (keys = false)}
	onfocusin={(event) =>
		(ringed = keys ? ((event.target as HTMLInputElement).value as BookingTimeFormat) : null)}
	onfocusout={() => (ringed = null)}
>
	<legend class="tf-legend">{strings.timeFormat}</legend>
	{#each TIME_FORMATS as option (option)}
		<label class="tf-option" class:tf-ring={ringed === option}>
			{option === '12h' ? strings.clock12 : strings.clock24}
			<input
				class="tf-input"
				type="radio"
				{name}
				value={option}
				checked={format === option}
				onchange={() => onchange(option)}
			/>
		</label>
	{/each}
</fieldset>

<style>
	.tf {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 2px;
		margin: 0;
		padding: 2px;
		min-inline-size: 0;
		border: 1px solid var(--pp-border);
		border-radius: 0.5rem;
		background: var(--pp-bg);
	}
	.tf-legend {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	.tf-option {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 2.25rem;
		min-height: 1.5rem;
		padding: 0 0.25rem;
		border: 1px solid transparent;
		border-radius: 0.375rem;
		color: var(--pp-muted);
		font-size: 0.857em;
		font-weight: 700;
		line-height: 1;
		cursor: pointer;
		user-select: none;
	}
	.tf[data-size='touch'] .tf-option {
		min-width: 2.75rem;
		min-height: 2.75rem;
		font-size: 0.929em;
	}
	@media (pointer: coarse) {
		.tf-option {
			min-width: 2.75rem;
			min-height: 2.75rem;
			font-size: 0.929em;
		}
	}
	.tf-input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.tf-option:hover {
		background: var(--pp-ctrl-bg);
		color: var(--pp-fg-strong);
	}
	.tf-option:has(.tf-input:checked) {
		background: var(--pp-ctrl-bg);
		border-color: var(--pp-fg-strong);
		color: var(--pp-fg-strong);
	}
	.tf-option:has(.tf-input:focus-visible),
	.tf-ring {
		outline: 2px solid var(--pp-focus);
		outline-offset: 2px;
	}
	@media (forced-colors: active) {
		.tf-option:has(.tf-input:checked) {
			border-color: Highlight;
			color: Highlight;
		}
	}
</style>
