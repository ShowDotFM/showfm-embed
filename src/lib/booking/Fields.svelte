<!--
	The details step: who is booking, anything the link asks, extra guests
	and the legal acceptance.

	A link with only the standard fields shows them as one flat form. A link
	with questions of its own, or with research questions, shows folding
	sections, each with a chip that says where it stands. A folded section
	stays in the page, so its required fields still count.

	The browser checks the fields, in its own words. Fields the booking host
	refuses are marked afterwards, each with a sentence under it.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { formatString, type Language } from '../strings.js';
	import Icon from './Icon.svelte';
	import { moveLate } from './focus.js';
	import { webAddress } from './redirect.js';
	import { MAX_RESEARCH_LINKS, type Booking } from './state.svelte.js';
	import { plural, type BookingStringKey, type BookingStrings } from './strings.js';
	import { formatDay, formatTime } from './time.js';
	import type { BookingCustomField, BookingResearchField, BookingResearchKind } from './types.js';

	let {
		booking,
		strings,
		language,
		headingLevel
	}: {
		booking: Booking;
		strings: BookingStrings;
		language: Language;
		/** The level of the step's heading. */
		headingLevel: number;
	} = $props();

	type SectionKey = 'details' | 'guests' | 'questions' | 'research' | 'other';
	type Tone = 'neutral' | 'done' | 'accent';
	type TextKind = Exclude<BookingResearchKind, 'website'>;

	const id = $props.id();
	const data = $derived(booking.data!);
	const link = $derived(data.link);
	const fields = $derived(booking.fields);
	const locked = $derived(booking.locked);
	const meeting = $derived(link.kind === 'meeting');
	const questions = $derived(link.custom_fields ?? []);
	const researchFields = $derived(link.research.enabled ? (link.research.fields ?? []) : []);
	const hasResearch = $derived(researchFields.length > 0);
	const sectioned = $derived(questions.length > 0 || hasResearch);
	const maxGuests = $derived(link.allow_additional_guests ? link.max_additional_guests : 0);
	const canAddGuest = $derived(fields.guests.length < maxGuests);

	const RESEARCH_PLACEHOLDERS: Record<BookingResearchKind, BookingStringKey> = {
		website: 'researchWebsitePlaceholder',
		topic: 'researchTopicPlaceholder',
		bio: 'researchBioPlaceholder',
		talking_points: 'researchTalkingPointsPlaceholder',
		avoid: 'researchAvoidPlaceholder'
	};

	// A section with a required research question starts open; one without
	// starts folded. The visitor's own folding wins from then on.
	let open = $state<Record<SectionKey, boolean>>({
		details: true,
		guests: true,
		questions: true,
		research: untrack(() => researchFields.some((field) => field.required)),
		other: true
	});
	const openAll = () =>
		(open = { details: true, guests: true, questions: true, research: true, other: true });

	const filled = (value: unknown) =>
		value === true || (typeof value === 'string' && value.trim().length > 0);
	const researchFilled = (field: BookingResearchField) =>
		field.kind === 'website' ? fields.links.some(filled) : filled(fields.research[field.kind]);

	const detailsDone = $derived(filled(fields.name) && filled(fields.email));
	const answered = $derived(
		(!hasResearch && filled(fields.notes) ? 1 : 0) +
			questions.filter((field) => filled(fields.answers[field.key])).length
	);
	const researchCount = $derived(researchFields.filter(researchFilled).length);
	const researchOwed = $derived(
		researchFields.some((field) => field.required && !researchFilled(field))
	);

	const count = (n: number) => formatString(strings[`chipCountAdded${plural(language, n)}`], { n });
	const guestsHelp = $derived(
		formatString(
			strings[`guestsHelp${meeting ? 'Meeting' : 'Episode'}${plural(language, maxGuests)}`],
			{ n: maxGuests }
		)
	);
	const when = $derived(
		booking.selectedDate && booking.selectedSlot
			? formatString(strings.dateAtTime, {
					date: formatDay(booking.selectedDate, 'weekday-short', language),
					time: formatTime(booking.selectedSlot.start, booking.zone, booking.timeFormat)
				})
			: ''
	);
	/** The check needs the visitor: its frame is shown and the form says so. */
	const asked = $derived(!!booking.check?.shown);
	// The frame of the check page, given to the form's state while it is drawn.
	let checkFrame = $state<HTMLIFrameElement | null>(null);
	$effect(() => (checkFrame ? booking.checkFrame(checkFrame) : undefined));
	const submitLabel = $derived(
		booking.sending === 'unresolved'
			? strings.checkAgain
			: locked
				? strings.submitting
				: link.submit_label || (meeting ? strings.submitMeeting : strings.submitEpisode)
	);
	/**
	 * The legal sentence in parts: text, and the two legal texts' names, each
	 * a link when the booking host gave a web address for it.
	 */
	const legalParts = $derived(
		strings.legalAgree.split(/(\{terms\}|\{privacy\})/).map((part) => {
			if (part !== '{terms}' && part !== '{privacy}') return { text: part, href: null };
			const terms = part === '{terms}';
			return {
				text: terms ? strings.termsOfService : strings.privacyPolicy,
				href: webAddress(terms ? data.legal.terms_url : data.legal.privacy_url)
			};
		})
	);

	// ── What the booking host refused ─────────────────────────────────────
	const MESSAGES = {
		required: 'fieldRequired',
		invalid: 'fieldInvalid',
		too_long: 'fieldTooLong'
	} as const;
	const refused = (path: string) => {
		const code = booking.fieldErrors[path];
		return code ? strings[MESSAGES[code]] : '';
	};
	/** A research answer is named by its kind or by its place in the link's list. */
	const researchPath = (kind: BookingResearchKind) =>
		[
			`research.${kind}`,
			`research.${researchFields.findIndex((field) => field.kind === kind)}`
		].find((path) => booking.fieldErrors[path]) ?? `research.${kind}`;

	// ── Showing the browser's messages and the host's ─────────────────────
	// Both need every section open first, so they wait for the page to
	// catch up.
	let form = $state<HTMLFormElement | null>(null);
	let reveal = $state.raw<{ refusal: boolean } | null>(null);
	$effect(() => {
		if (booking.focus?.target === 'invalid') {
			openAll();
			reveal = { refusal: true };
		}
	});
	$effect(() => {
		const details = form;
		if (!reveal || !details) return;
		// The host's answer comes some time after the press: the field it names
		// takes the focus only from the form or from nothing.
		if (!reveal.refusal) details.reportValidity();
		else
			return moveLate(details, (options) =>
				details.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(options)
			);
	});

	function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		if (form && !form.checkValidity()) {
			openAll();
			reveal = { refusal: false };
			return;
		}
		void booking.submit();
	}

	const text = (event: Event) =>
		(event.currentTarget as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
	const ticked = (event: Event) => (event.currentTarget as HTMLInputElement).checked;

	function setGuest(index: number, patch: { name?: string; email?: string }) {
		booking.setGuests(
			fields.guests.map((guest, i) => (i === index ? { ...guest, ...patch } : guest))
		);
	}
	function setLink(index: number, value: string) {
		booking.setLinks(fields.links.map((link, i) => (i === index ? value : link)));
	}
</script>

{#snippet label(forId: string, name: string, required: boolean)}
	<label class="fd-label" for={forId}>
		{name}{#if required}&nbsp;<span class="fd-star" aria-hidden="true">*</span>{/if}
	</label>
{/snippet}

{#snippet problem(forId: string, message: string)}
	{#if message}<p class="fd-problem" id="{forId}-error">{message}</p>{/if}
{/snippet}

{#snippet textField(
	key: 'name' | 'email' | 'phone',
	type: string,
	autocomplete: 'name' | 'email' | 'tel',
	required: boolean
)}
	{@const message = refused(`guest.${key}`)}
	<div>
		{@render label(`${id}-${key}`, strings[key], required)}
		<input
			class="fd-input"
			id="{id}-{key}"
			{type}
			{autocomplete}
			{required}
			maxlength={key === 'phone' ? 50 : key === 'name' ? 100 : 254}
			disabled={locked}
			value={fields[key]}
			aria-invalid={message ? 'true' : undefined}
			aria-describedby={message ? `${id}-${key}-error` : undefined}
			oninput={(event) => booking.setField(key, text(event))}
		/>
		{@render problem(`${id}-${key}`, message)}
	</div>
{/snippet}

{#snippet detailsFields()}
	{@render textField('name', 'text', 'name', true)}
	{@render textField('email', 'email', 'email', true)}
	{#if link.collect_phone}{@render textField('phone', 'tel', 'tel', false)}{/if}
{/snippet}

{#snippet notes(name: string, placeholder: string, visible: boolean)}
	{@const message = refused('guest.notes')}
	<div>
		{#if visible}{@render label(`${id}-notes`, name, false)}{/if}
		<textarea
			class="fd-input fd-area"
			id="{id}-notes"
			rows="3"
			maxlength="2000"
			{placeholder}
			disabled={locked}
			value={fields.notes}
			aria-label={visible ? undefined : name}
			aria-invalid={message ? 'true' : undefined}
			aria-describedby={message ? `${id}-notes-error` : undefined}
			oninput={(event) => booking.setField('notes', text(event))}
		></textarea>
		{@render problem(`${id}-notes`, message)}
	</div>
{/snippet}

{#snippet notesField()}
	{@render notes(
		meeting ? strings.notesMeeting : strings.notesEpisode,
		strings.notesPlaceholder,
		true
	)}
{/snippet}

{#snippet anythingElse()}
	{@render notes(
		meeting ? strings.anythingElseLabelMeeting : strings.anythingElseLabelEpisode,
		strings.anythingElsePlaceholder,
		false
	)}
{/snippet}

{#snippet question(field: BookingCustomField, index: number)}
	{@const fieldId = `${id}-q${index}`}
	{@const message = refused(`answers.${field.key}`)}
	{@const invalid = message ? 'true' : undefined}
	{@const describedby = message ? `${fieldId}-error` : undefined}
	{@const answer = fields.answers[field.key]}
	<div>
		{@render label(fieldId, field.label, !!field.required)}
		{#if field.type === 'textarea'}
			<textarea
				class="fd-input fd-area"
				id={fieldId}
				rows="3"
				maxlength="5000"
				placeholder={field.placeholder ?? undefined}
				required={field.required}
				disabled={locked}
				value={typeof answer === 'string' ? answer : ''}
				aria-invalid={invalid}
				aria-describedby={describedby}
				oninput={(event) => booking.setAnswer(field.key, text(event))}
			></textarea>
		{:else if field.type === 'dropdown'}
			<div class="fd-select">
				<select
					class="fd-input"
					id={fieldId}
					required={field.required}
					disabled={locked}
					aria-invalid={invalid}
					aria-describedby={describedby}
					onchange={(event) => booking.setAnswer(field.key, text(event))}
				>
					<option value="" selected={!answer}>{strings.selectOption}</option>
					{#each field.options ?? [] as option, at (at)}
						<option value={option} selected={answer === option}>{option}</option>
					{/each}
				</select>
				<Icon name="down" />
			</div>
		{:else if field.type === 'checkbox'}
			<div class="fd-tick">
				<input
					class="fd-box"
					type="checkbox"
					id={fieldId}
					required={field.required}
					disabled={locked}
					checked={answer === true}
					aria-invalid={invalid}
					aria-describedby={describedby}
					onchange={(event) => booking.setAnswer(field.key, ticked(event))}
				/>
				<label for={fieldId}>{field.placeholder || strings.yes}</label>
			</div>
		{:else}
			<input
				class="fd-input"
				type="text"
				id={fieldId}
				maxlength="5000"
				placeholder={field.placeholder ?? undefined}
				required={field.required}
				disabled={locked}
				value={typeof answer === 'string' ? answer : ''}
				aria-invalid={invalid}
				aria-describedby={describedby}
				oninput={(event) => booking.setAnswer(field.key, text(event))}
			/>
		{/if}
		{@render problem(fieldId, message)}
	</div>
{/snippet}

{#snippet questionFields()}
	{#if !hasResearch}{@render notesField()}{/if}
	{#each questions as field, index (field.key)}
		{@render question(field, index)}
	{/each}
{/snippet}

{#snippet research()}
	{#each researchFields as field (field.kind)}
		{@const fieldId = `${id}-r-${field.kind}`}
		{@const message = refused(researchPath(field.kind))}
		{@const invalid = message ? 'true' : undefined}
		{@const describedby = message ? `${fieldId}-error` : undefined}
		{@const placeholder = strings[RESEARCH_PLACEHOLDERS[field.kind]]}
		<div>
			{#if field.kind === 'website'}
				<fieldset class="fd-set">
					<legend class="fd-label">
						{field.label}{#if field.required}&nbsp;<span class="fd-star" aria-hidden="true">*</span
							>{/if}
					</legend>
					<div class="fd-links">
						{#each fields.links as url, at (at)}
							<div class="fd-link">
								<Icon name="link" />
								<input
									class="fd-input"
									type="url"
									id={at ? `${fieldId}-${at}` : fieldId}
									aria-label={at
										? formatString(strings.linkNumber, { label: field.label, n: at + 1 })
										: field.label}
									{placeholder}
									maxlength="500"
									pattern="https?://.*"
									title={strings.linkTitle}
									required={field.required && at === 0}
									disabled={locked}
									value={url}
									aria-invalid={at === 0 ? invalid : undefined}
									aria-describedby={at === 0 ? describedby : undefined}
									oninput={(event) => setLink(at, text(event))}
								/>
								{#if fields.links.length > 1}
									<button
										type="button"
										class="fd-icon-button"
										aria-label={formatString(strings.removeLink, { n: at + 1 })}
										disabled={locked}
										onclick={(event) => {
											// The button goes with its link: the focus it held goes to
											// the button that adds one, never to the page.
											const set = event.currentTarget.closest('fieldset');
											const held = event.currentTarget.matches(':focus');
											booking.setLinks(fields.links.filter((_, i) => i !== at));
											if (held)
												void tick().then(() =>
													set?.querySelector<HTMLElement>('.fd-more')?.focus()
												);
										}}
									>
										<Icon name="close" />
									</button>
								{/if}
							</div>
						{/each}
					</div>
					{#if fields.links.length < MAX_RESEARCH_LINKS}
						<button
							type="button"
							class="fd-more"
							disabled={locked}
							onclick={() => booking.setLinks([...fields.links, ''])}
						>
							<Icon name="plus" />{strings.addLink}
						</button>
					{/if}
				</fieldset>
			{:else}
				{@const kind = field.kind as TextKind}
				{@render label(fieldId, field.label, field.required)}
				{#if kind === 'topic'}
					<input
						class="fd-input"
						type="text"
						id={fieldId}
						{placeholder}
						maxlength="2000"
						required={field.required}
						disabled={locked}
						value={fields.research[kind] ?? ''}
						aria-invalid={invalid}
						aria-describedby={describedby}
						oninput={(event) => booking.setResearch(kind, text(event))}
					/>
				{:else}
					<textarea
						class="fd-input fd-area"
						id={fieldId}
						rows="3"
						{placeholder}
						maxlength="2000"
						required={field.required}
						disabled={locked}
						value={fields.research[kind] ?? ''}
						aria-invalid={invalid}
						aria-describedby={describedby}
						oninput={(event) => booking.setResearch(kind, text(event))}
					></textarea>
				{/if}
			{/if}
			{@render problem(fieldId, message)}
		</div>
	{/each}
{/snippet}

{#snippet guestRows()}
	{#if fields.guests.length}
		<ul class="fd-guests">
			{#each fields.guests as guest, index (index)}
				<li class="fd-guest">
					<!-- A group named "Guest 1": its Name and Email are told from the booker's own. -->
					<div role="group" aria-labelledby="{id}-g{index}">
						<div class="fd-guest-head">
							<p class="fd-guest-name" id="{id}-g{index}">
								{formatString(strings.guestNumber, { n: index + 1 })}
							</p>
							<button
								type="button"
								class="fd-icon-button fd-plain"
								aria-label={formatString(strings.removeGuest, { n: index + 1 })}
								disabled={locked}
								onclick={() => booking.setGuests(fields.guests.filter((_, i) => i !== index))}
							>
								<Icon name="close" />
							</button>
						</div>
						{#each ['name', 'email'] as const as part (part)}
							{@const fieldId = `${id}-g${index}-${part}`}
							{@const message = refused(`additional_guests.${index}.${part}`)}
							<div class="fd-guest-field">
								{@render label(fieldId, strings[part], true)}
								<input
									class="fd-input"
									type={part === 'email' ? 'email' : 'text'}
									id={fieldId}
									data-focus={part === 'name' && index === fields.guests.length - 1
										? 'guest'
										: undefined}
									required
									maxlength={part === 'email' ? 254 : 100}
									disabled={locked}
									value={guest[part]}
									aria-invalid={message ? 'true' : undefined}
									aria-describedby={message ? `${fieldId}-error` : undefined}
									oninput={(event) => setGuest(index, { [part]: text(event) })}
								/>
								{@render problem(fieldId, message)}
							</div>
						{/each}
					</div>
				</li>
			{/each}
		</ul>
		<label class="fd-consent">
			<input
				class="fd-box"
				type="checkbox"
				name="additional_guests_informed"
				required
				disabled={locked}
				checked={fields.guestsInformed}
				onchange={(event) => booking.setGuestsInformed(ticked(event))}
			/>
			<span>{strings.guestsInformed}</span>
		</label>
	{/if}
	<button
		type="button"
		class="fd-add"
		data-focus="add-guest"
		disabled={!canAddGuest || locked}
		onclick={() => booking.setGuests([...fields.guests, { name: '', email: '' }])}
	>
		<Icon name="plus" />{strings.addGuest}
	</button>
	{#if !canAddGuest}<p class="fd-note">{strings.guestsMax}</p>{/if}
{/snippet}

{#snippet section(
	key: SectionKey,
	title: string,
	chip: string,
	tone: Tone,
	body: import('svelte').Snippet,
	blurb = ''
)}
	<section class="fd-card">
		<svelte:element this={`h${Math.min(6, headingLevel + 1)}`} class="fd-card-title">
			<button
				type="button"
				class="fd-toggle"
				id="{id}-{key}-header"
				aria-expanded={open[key]}
				aria-controls="{id}-{key}"
				onclick={() => (open[key] = !open[key])}
			>
				<span class="fd-toggle-name">
					{#if key === 'research'}<span class="fd-accent"><Icon name="spark" /></span>{/if}
					<span>{title}</span>
				</span>
				<span class="fd-toggle-side">
					<span class="fd-chip" data-tone={tone}>{chip}</span>
					<span class="fd-chevron" data-open={open[key]}><Icon name="down" /></span>
				</span>
			</button>
		</svelte:element>
		<div
			class="fd-panel"
			id="{id}-{key}"
			role="region"
			aria-labelledby="{id}-{key}-header"
			hidden={!open[key]}
		>
			{#if blurb}<p class="fd-blurb">{blurb}</p>{/if}
			<div class="fd-stack">{@render body()}</div>
		</div>
	</section>
{/snippet}

<form class="fd" novalidate bind:this={form} {onsubmit}>
	<div class="fd-head">
		<button
			type="button"
			class="fd-back"
			aria-label={strings.goBackTimes}
			disabled={locked}
			onclick={() => booking.back()}
		>
			<Icon name="left" /><span>{strings.back}</span>
		</button>
		{#if headingLevel < 3}
			<h2 class="fd-title" data-focus="details" tabindex="-1">{strings.enterDetails}</h2>
		{:else}
			<h3 class="fd-title" data-focus="details" tabindex="-1">{strings.enterDetails}</h3>
		{/if}
		{#if when}<p class="fd-when">{when}</p>{/if}
	</div>

	<div class="fd-body">
		{#if sectioned}
			<div class="fd-cards">
				{@render section(
					'details',
					strings.yourDetails,
					detailsDone ? strings.chipComplete : strings.chipRequired,
					detailsDone ? 'done' : 'neutral',
					detailsFields
				)}
				{#if maxGuests > 0}
					{@render section(
						'guests',
						strings.additionalGuests,
						fields.guests.length ? count(fields.guests.length) : strings.chipOptional,
						fields.guests.length ? 'done' : 'neutral',
						guestRows,
						guestsHelp
					)}
				{/if}
				{#if !hasResearch || questions.length}
					{@render section(
						'questions',
						strings.additionalQuestions,
						formatString(strings.chipAnswered, {
							answered,
							total: (hasResearch ? 0 : 1) + questions.length
						}),
						'neutral',
						questionFields
					)}
				{/if}
				{#if hasResearch}
					{@render section(
						'research',
						meeting ? strings.helpPrepareMeeting : strings.helpPrepareEpisode,
						researchOwed
							? strings.chipRequired
							: researchCount
								? count(researchCount)
								: strings.chipOptional,
						researchOwed ? 'neutral' : researchCount ? 'done' : 'accent',
						research,
						meeting ? strings.helpPrepareBlurbMeeting : strings.helpPrepareBlurbEpisode
					)}
					{@render section(
						'other',
						strings.anythingElse,
						filled(fields.notes) ? strings.chipAdded : strings.chipOptional,
						filled(fields.notes) ? 'done' : 'neutral',
						anythingElse
					)}
				{/if}
			</div>
		{:else}
			<div class="fd-flat">
				{@render detailsFields()}
				{@render notesField()}
				{#if maxGuests > 0}
					<div class="fd-group">
						<div class="fd-group-head">
							<svelte:element this={`h${Math.min(6, headingLevel + 1)}`} class="fd-group-title">
								{strings.additionalGuests}
							</svelte:element>
							<span class="fd-note">
								{formatString(strings.guestsCount, { count: fields.guests.length, max: maxGuests })}
							</span>
						</div>
						<p class="fd-note fd-group-help">{guestsHelp}</p>
						<div class="fd-stack">{@render guestRows()}</div>
					</div>
				{/if}
			</div>
		{/if}

		<div class="fd-legal">
			<input
				class="fd-box"
				type="checkbox"
				id="{id}-legal"
				required
				disabled={locked}
				checked={fields.legal}
				onchange={(event) => booking.setLegal(ticked(event))}
			/>
			<label for="{id}-legal">
				{#each legalParts as part, at (at)}
					{#if part.href}
						<a
							class="fd-legal-link"
							href={part.href}
							target="_blank"
							rel="noopener noreferrer"
							referrerpolicy="no-referrer">{part.text}</a
						>
					{:else}{part.text}{/if}
				{/each}
			</label>
		</div>
	</div>

	<div class="fd-foot">
		<!-- One line for all the form has to say about a request: it is
		     announced when it changes. -->
		<p
			class="fd-error"
			role="status"
			data-wait={booking.sending === 'resolving' || asked || undefined}
		>
			{asked
				? strings.checkPrompt
				: booking.sending === 'resolving'
					? strings.resolving
					: booking.sending === 'unresolved'
						? strings.unresolved
						: booking.error}
		</p>
		{#if booking.check}
			<!-- The check page: out of sight unless it needs the visitor. -->
			<div class="fd-check" data-shown={asked || undefined}>
				<iframe
					bind:this={checkFrame}
					title={strings.checkTitle}
					src={booking.check.src}
					referrerpolicy="no-referrer"
					inert={!asked}
				></iframe>
			</div>
		{/if}
		<button
			type="submit"
			class="fd-submit"
			part="submit"
			disabled={booking.sending === 'sending' || booking.sending === 'resolving'}
		>
			{submitLabel}
		</button>
	</div>
</form>

<style>
	.fd-back {
		font: inherit;
		display: none;
		align-items: center;
		gap: 0.375rem;
		margin: 0 0 0.75rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--pp-muted);
		font-size: 0.929em;
	}
	.fd-back:hover:not(:disabled) {
		color: var(--pp-fg-strong);
	}
	.fd-title {
		margin: 0;
		text-align: center;
		font-size: 1.286em;
		font-weight: 700;
		line-height: 1.4;
		color: var(--pp-fg-strong);
	}
	.fd-when {
		margin: 0.125rem 0 0;
		text-align: center;
		font-size: 0.929em;
		color: var(--pp-muted);
	}
	.fd-body {
		margin-top: 1.5rem;
	}
	.fd-cards {
		display: grid;
		gap: 0.75rem;
	}
	.fd-flat {
		display: grid;
		gap: 1.25rem;
	}
	.fd-stack {
		display: grid;
		gap: 1rem;
	}
	.fd-card {
		overflow: hidden;
		border: 1px solid var(--pp-border);
		border-radius: 0.75rem;
		background: var(--pp-bg);
	}
	.fd-card-title,
	.fd-group-title {
		margin: 0;
		font-size: 1em;
		font-weight: 700;
		color: var(--pp-fg-strong);
	}
	.fd-group-title {
		font-weight: 600;
	}
	.fd-toggle {
		font: inherit;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.625rem;
		width: 100%;
		padding: 0.875rem 1rem;
		border: 0;
		background: none;
		color: inherit;
		font-weight: inherit;
		text-align: left;
	}
	.fd-toggle:hover {
		background: var(--pp-ctrl-bg);
	}
	.fd-toggle:focus-visible {
		outline-offset: -2px;
	}
	.fd-toggle-name,
	.fd-toggle-side {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}
	.fd-toggle-side {
		flex: none;
		gap: 0.625rem;
	}
	.fd-accent {
		color: var(--pp-accent-text);
	}
	.fd-chip {
		padding: 0.25rem 0.625rem;
		border-radius: 999px;
		background: var(--pp-ctrl-bg);
		color: var(--pp-muted);
		font-size: 0.786em;
		font-weight: 700;
		line-height: 1;
	}
	.fd-chip[data-tone='done'] {
		color: var(--pp-fg-strong);
	}
	.fd-chip[data-tone='accent'] {
		background: var(--pp-tint);
		color: var(--pp-accent-text);
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}
	.fd-chevron {
		color: var(--pp-muted);
		transition: transform 0.15s;
	}
	.fd-chevron[data-open='true'] {
		transform: rotate(180deg);
	}
	@media (prefers-reduced-motion: reduce) {
		.fd-chevron {
			transition: none;
		}
	}
	.fd-panel {
		padding: 0.125rem 1rem 1rem;
	}
	.fd-panel[hidden] {
		display: none;
	}
	.fd-blurb {
		margin: 0 0 0.875rem;
		font-size: 0.857em;
		line-height: 1.6;
		color: var(--pp-muted);
	}
	.fd-label {
		display: block;
		margin-bottom: 0.375rem;
		padding: 0;
		font-size: 0.929em;
		font-weight: 600;
		color: var(--pp-fg-strong);
	}
	.fd-star,
	.fd-more {
		font: inherit;
		color: var(--pp-accent-text);
	}
	.fd-input {
		display: block;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 0.625rem 0.875rem;
		/* All that shows where a field is: 3 to 1 on the form (colours.ts). */
		border: 1px solid var(--pp-field);
		border-radius: 0.5rem;
		background: var(--pp-bg);
		color: var(--pp-fg-strong);
		font: inherit;
		line-height: 1.43;
	}
	.fd-input::placeholder {
		color: var(--pp-muted);
		opacity: 1;
	}
	.fd-input:focus-visible {
		outline-offset: 0;
		border-color: var(--pp-focus);
	}
	.fd-input[aria-invalid='true'] {
		border-color: var(--pp-error);
	}
	.fd-input:disabled,
	.fd-box:disabled {
		opacity: 0.6;
	}
	.fd-area {
		min-height: 5.5rem;
		line-height: 1.625;
		resize: vertical;
	}
	.fd-select {
		position: relative;
		color: var(--pp-muted);
	}
	.fd-select .fd-input {
		padding-right: 2.5rem;
		appearance: none;
		cursor: pointer;
	}
	.fd-select :global(svg) {
		position: absolute;
		top: 50%;
		right: 0.875rem;
		transform: translateY(-50%);
		pointer-events: none;
	}
	.fd-problem {
		margin: 0.375rem 0 0;
		font-size: 0.857em;
		color: var(--pp-error);
	}
	.fd-tick {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		padding: 0.125rem 0;
		color: var(--pp-fg);
	}
	.fd-box {
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
		margin: 0;
		accent-color: var(--pp-accent);
		cursor: pointer;
	}
	.fd-set {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.fd-links {
		display: grid;
		gap: 0.5rem;
	}
	.fd-link {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--pp-muted);
	}
	.fd-link .fd-input {
		flex: 1;
	}
	.fd-icon-button {
		font: inherit;
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;
		border: 1px solid var(--pp-border);
		border-radius: 0.5rem;
		background: none;
		color: var(--pp-muted);
	}
	.fd-plain {
		margin: -0.25rem -0.25rem 0 0;
		border: 0;
	}
	.fd-icon-button:hover:not(:disabled) {
		background: var(--pp-ctrl-bg);
		color: var(--pp-fg-strong);
	}
	.fd-more {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		min-height: 1.5rem;
		margin-top: 0.5rem;
		padding: 0;
		border: 0;
		background: none;
		font-size: 0.929em;
		font-weight: 700;
	}
	.fd-guests {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.fd-guest {
		padding: 0.75rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.5rem;
	}
	.fd-guest-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.5rem;
	}
	.fd-guest-name {
		margin: 0;
		font-size: 0.857em;
		font-weight: 600;
		letter-spacing: 0.025em;
		text-transform: uppercase;
		color: var(--pp-muted);
	}
	.fd-guest-field + .fd-guest-field {
		margin-top: 0.75rem;
	}
	.fd-consent {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		min-height: 2.75rem;
		padding: 0.75rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.5rem;
		color: var(--pp-fg-strong);
	}
	.fd-add {
		font: inherit;
		display: inline-flex;
		align-items: center;
		justify-self: start;
		gap: 0.375rem;
		min-height: 2.25rem;
		padding: 0 0.75rem;
		border: 1px dashed var(--pp-border);
		border-radius: 0.375rem;
		background: none;
		color: var(--pp-fg-strong);
		font-weight: 500;
	}
	.fd-add:hover:not(:disabled) {
		background: var(--pp-ctrl-bg);
	}
	.fd-add:disabled {
		color: var(--pp-muted);
	}
	.fd-note {
		margin: 0;
		font-size: 0.857em;
		color: var(--pp-muted);
	}
	.fd-group {
		padding: 1rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.5rem;
	}
	.fd-group-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
		margin-bottom: 0.25rem;
	}
	.fd-group-help {
		margin-bottom: 0.75rem;
	}
	.fd-legal {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		margin-top: 1.25rem;
		line-height: 1.43;
		color: var(--pp-fg-strong);
	}
	.fd-legal-link {
		color: inherit;
		text-decoration: underline;
		text-underline-offset: 0.25em;
	}
	.fd-foot {
		margin-top: 1.25rem;
	}
	.fd-error {
		margin: 0 0 0.75rem;
		color: var(--pp-error);
	}
	.fd-error[data-wait] {
		color: var(--pp-muted);
	}
	.fd-error:empty {
		display: none;
	}
	.fd-check {
		position: relative;
	}
	.fd-check iframe {
		position: absolute;
		width: 1px;
		height: 1px;
		border: 0;
		opacity: 0;
		pointer-events: none;
	}
	.fd-check[data-shown] {
		margin: 0 0 0.75rem;
	}
	.fd-check[data-shown] iframe {
		position: static;
		display: block;
		/* On a narrow form it takes the form's side padding too, centred. */
		width: min(320px, 100% + 3rem);
		margin-left: min(0px, (100% - min(320px, 100% + 3rem)) / 2);
		height: 110px;
		opacity: 1;
		pointer-events: auto;
	}
	.fd-submit {
		font: inherit;
		width: 100%;
		min-height: 3.125rem;
		padding: 0 1rem;
		border: 0;
		border-radius: 0.375rem;
		background: var(--pp-accent);
		color: var(--pp-accent-fg);
		font-size: 1.036em;
		font-weight: 700;
		box-shadow: var(--pp-play-shadow);
	}
	.fd-submit:disabled {
		opacity: 0.5;
	}
	/* Forced colours take the fill away: the button keeps an edge. */
	@media (forced-colors: active) {
		.fd-submit {
			border: 1px solid ButtonText;
		}
	}

	/* Wide: the heading and the submit button stay put and the fields scroll
	   between them. */
	@container showfm-booking (min-width: 60em) {
		.fd {
			display: flex;
			flex-direction: column;
			height: 100%;
			min-height: 0;
		}
		.fd-head {
			flex: none;
			padding: 1.5rem 1.75rem 0.875rem;
			border-bottom: 1px solid var(--pp-border);
		}
		.fd-back {
			display: flex;
		}
		.fd-title {
			text-align: left;
			font-size: 1.429em;
			letter-spacing: -0.025em;
		}
		.fd-when {
			display: none;
		}
		.fd-body {
			flex: 1;
			min-height: 0;
			margin: 0;
			padding: 1.25rem 1.75rem 1.5rem;
			overflow-y: auto;
		}
		.fd-foot {
			flex: none;
			margin: 0;
			padding: 0.9375rem 1.75rem 1.125rem;
			border-top: 1px solid var(--pp-border);
		}
		.fd-submit {
			min-height: 2.875rem;
		}
	}
</style>
