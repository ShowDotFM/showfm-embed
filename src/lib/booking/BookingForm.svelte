<!--
	The booking form. A Svelte app renders it on the server with the link's
	data in `initial` and hydrates it in the browser.
-->
<script lang="ts">
	import type { BookingLinkData } from './types.js';

	let { initial }: { initial: BookingLinkData } = $props();

	let name = $state('');
	const fields = $derived(initial.link.custom_fields);
	const greeting = $derived(name.trim() ? `Booking for ${name.trim()}` : '');
</script>

<section class="booking" aria-labelledby="showfm-booking-title">
	<h2 class="title" id="showfm-booking-title">{initial.link.name}</h2>
	<p class="meta">{initial.show.title} · {initial.link.duration_minutes} min</p>

	<label class="field">
		<span class="label">Your name</span>
		<input
			class="input"
			type="text"
			autocomplete="name"
			value={name}
			oninput={(event) => (name = event.currentTarget.value)}
		/>
	</label>
	<p class="greeting" aria-live="polite">{greeting}</p>

	{#if fields.length}
		<ul class="questions">
			{#each fields as field (field.key)}
				<li class="question" data-type={field.type}>
					{field.label}{field.required ? ' *' : ''}
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.booking {
		display: grid;
		gap: 0.75em;
		font: inherit;
	}
	.title {
		margin: 0;
		font-size: 1.25em;
		line-height: 1.3;
	}
	.meta,
	.greeting {
		margin: 0;
	}
	.field {
		display: grid;
		gap: 0.25em;
	}
	.input {
		font: inherit;
		padding: 0.5em 0.625em;
		border: 1px solid currentColor;
		border-radius: 0.5em;
		background: transparent;
		color: inherit;
	}
	.questions {
		margin: 0;
		padding-left: 1.25em;
	}
</style>
