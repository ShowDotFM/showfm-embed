<!--
	The booking form: pick a day, pick a time, give your details, send.

	`<showfm-booking>` draws it in a shadow root. A Svelte app can render it
	itself, on the server too: give it the link's data in `initial` and the
	first paint needs no request.

	One set of markup serves every width. The form is narrow, one step at a
	time, until its own box is as wide as `--showfm-booking-wide` (960px
	unless the page sets it); from there the calendar and the times sit side
	by side next to the link's details. The root's font size carries that
	width into the container queries, so the stylesheet decides and nothing
	is measured in script.

	A heading the keyboard is sent to is a `div` with the heading role, not
	an `h2`: its level is a property, and Svelte's dynamic element with
	further attributes would add its attribute code to v1.js.

	Everything the booking host sends is drawn as text.
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { createLook } from '../look.svelte.js';
	import { formatString, languageFromTag } from '../strings.js';
	import After from './After.svelte';
	import Calendar from './Calendar.svelte';
	import Fields from './Fields.svelte';
	import Icon from './Icon.svelte';
	import TimeSlots from './TimeSlots.svelte';
	import TimezonePicker from './TimezonePicker.svelte';
	import { bookingAccentVars } from './colours.js';
	import { moveLate, type Move } from './focus.js';
	import { webAddress } from './redirect.js';
	import { createBooking, type BookingPhase } from './state.svelte.js';
	import { resolveBookingStrings, type BookingStringKey } from './strings.js';
	import { currentTime, formatClock, formatDay, zoneLabel } from './time.js';
	import type { BookingLinkData, BookingRequestedDetail } from './types.js';

	let {
		link = undefined,
		initial = undefined,
		host = undefined,
		lang = undefined,
		accent = undefined,
		theme = undefined,
		framed = false,
		headingLevel = 1,
		fallbackLink = true,
		bookAnotherHref = undefined,
		successFooter = undefined,
		strings = undefined,
		fetch: fetcher = undefined,
		onrequested = undefined
	}: {
		/** The booking page's address, or `show/link`. Not needed with `initial`. */
		link?: string | null;
		/** The link's data, when the page has already read it. */
		initial?: BookingLinkData | null;
		/** The booking host, when it is not show.fm's. */
		host?: string | null;
		/** The language: `en`, `de` or `fr`. English without it. */
		lang?: string | null;
		/** A colour for the buttons, as hex. The show's own without it. */
		accent?: string | null;
		/** `light` or `dark`. Follows the visitor's colour scheme without it. */
		theme?: string | null;
		/** The form is inside a frame: it never leaves the page by itself. */
		framed?: boolean;
		/** The level of the form's first heading: 1 for a page of its own, 2 inside a page. */
		headingLevel?: number;
		/** Whether the form shows a link to the booking page under itself. */
		fallbackLink?: boolean;
		/** Where "Book Another Time" leads. The link's booking page without it. */
		bookAnotherHref?: string | null;
		/** Drawn at the foot of the confirmation, inside its card. */
		successFooter?: Snippet;
		/** Other wording for any of the form's strings, by key. */
		strings?: unknown;
		/** The `fetch` to read and send with. */
		fetch?: typeof fetch;
		/** Called when a request is accepted, with what the event carries. */
		onrequested?: (detail: BookingRequestedDetail) => void;
	} = $props();

	let root = $state<HTMLElement | null>(null);
	let probe = $state<HTMLElement | null>(null);
	let zoneOpen = $state(false);

	const language = $derived(languageFromTag(lang));
	const s = $derived(resolveBookingStrings(language, strings));
	const level = $derived(headingLevel === 1 ? 1 : 2);

	const booking = createBooking({
		initial: () => initial,
		link: () => link,
		host: () => host,
		language: () => language,
		strings: () => s,
		framed: () => framed,
		// The stylesheet shows the probe only in the wide layout.
		wide: () => !!probe && probe.offsetWidth > 0,
		// Looked up at each call and not followed: another `fetch` is used
		// from the next call on, and nothing is read again because of it.
		fetch: (input, init) => untrack(() => fetcher ?? fetch)(input, init),
		onRequested: (detail) => {
			onrequested?.(detail);
			root?.dispatchEvent(
				new CustomEvent('showfm:booking-requested', { detail, bubbles: true, composed: true })
			);
		}
	});

	const look = createLook(
		() => root,
		() => theme,
		() => accent,
		() => booking.data?.show.accent_color
	);

	const data = $derived(booking.data);
	const show = $derived(data?.show);
	const details = $derived(data?.link);
	/** The show's cover, when its address is a web address. */
	const cover = $derived(webAddress(show?.cover_image_url));
	/** A cover address that did not load: the show's initial is drawn in its place. */
	let failedCover = $state<string | null>(null);
	/** The cover's image, while it is drawn. */
	let coverImage = $state<HTMLImageElement>();

	// Draws the show's initial when the cover does not load.
	//
	// A listener added here, not an `onerror` attribute or an action: with
	// either, markup drawn on a server carries inline handlers on the image.
	// An image still loading when the listener is added will be heard. One
	// that has already failed (in markup drawn on a server, say) may have
	// fired its event before: if none comes, an image off the page asks for
	// the same address and answers for it. If it fails, the initial is drawn;
	// if it loads, the image on the page loads again: its address is taken
	// away and given back, because one browser does not load a failed image
	// again when it is only given the same address.
	$effect(() => {
		const image = coverImage;
		if (!image) return;
		// The address the image itself holds is the one that failed.
		const failed = () => (failedCover = image.getAttribute('src'));
		image.addEventListener('error', failed);
		const timer =
			image.complete && !image.naturalWidth
				? setTimeout(() => {
						const address = cover;
						if (!address || address === failedCover) return;
						const again = document.createElement('img');
						again.setAttribute('referrerpolicy', 'no-referrer');
						// An answer about an address the form has left is not taken.
						again.addEventListener('error', () => {
							if (address === cover) failedCover = address;
						});
						again.addEventListener('load', () => {
							if (address !== cover) return;
							image.removeAttribute('src');
							image.setAttribute('src', address);
						});
						again.src = address;
					})
				: undefined;
		return () => {
			clearTimeout(timer);
			image.removeEventListener('error', failed);
		};
	});
	const slot = $derived(booking.selectedSlot);
	const zoneName = $derived(zoneLabel(booking.zone, language));

	const PLATFORMS: Record<string, string> = {
		google_meet: 'Google Meet',
		zoom: 'Zoom',
		riverside: 'Riverside',
		squadcast: 'SquadCast',
		descript_rooms: 'Descript Rooms',
		zencastr: 'Zencastr'
	};
	const inPerson = $derived(details?.meeting_platform === 'in_person');
	const platform = $derived(
		inPerson ? s.inPerson : (PLATFORMS[details?.meeting_platform ?? ''] ?? s.videoCall)
	);

	const STATES: Record<Exclude<BookingPhase, 'loading' | 'ready'>, BookingStringKey> = {
		not_found: 'stateNotFound',
		not_accepting: 'stateNotAccepting',
		upgrade: 'stateUpgrade',
		rate_limited: 'stateRateLimited',
		network: 'stateNetwork',
		check: 'stateCheck'
	};

	// The size of the wide card: it grows when the times open and settles
	// when the details replace them.
	const size = $derived(
		booking.step === 'form' ? 'form' : booking.hasOpenedTimes ? 'times' : 'calendar'
	);

	// Where the keyboard focus goes. The form's state says when
	// (`booking.focus`) and this is the one place that sends it; nothing
	// else in the form moves the focus, but the details, which open their
	// sections first for a field the host names ('invalid'), and the
	// calendar, which follows its own keys.
	//
	// After the visitor's own press, at once:
	//   a step opens                        its heading, or the day the visitor came from
	//   a guest is added or taken away      that guest's row, or the button that adds one
	//   "Try again" after a failed check    the details' heading
	//   the visitor stays on the page       the confirmation's heading
	//
	// After an answer, which comes some time after the press (LATE): only
	// when the focus is in the form or on nothing. A visitor who has gone on
	// to something else on the page is left there, and a line of the form
	// that speaks without the focus says what happened (in brackets). When
	// the form's document does not have the focus at all (another tab, or
	// the page above the form's frame), the move waits for the window to
	// have the focus again. The visitor's own press or key takes effect
	// first; the move is then made only from nothing, and without scrolling
	// the page.
	//   the check needs the visitor         the check's frame, once, when it is first shown
	//                                       [the status line: complete the check]
	//   the request is sent                 the confirmation's heading
	//                                       [the status line: the confirmation, until its
	//                                       heading has the focus]
	//   the request is still unanswered     the submit button
	//                                       [the status line over it: why]
	//   a state takes the form's place      the state's heading
	//                                       [the state's sentence, an alert]
	//   the host refuses the request        the first field it names (in the details); else
	//                                       the submit button, and that only from nothing
	//                                       [the status line over the button: the sentence]
	//   the keyboard turned the month       a day of the new month (in the calendar)
	//                                       [the calendar's status line]
	//
	// A target may be in the page twice, once per layout: the one that shows
	// takes it.
	const FOCUS = {
		times: '[data-focus="times"]',
		details: '[data-focus="details"]',
		done: '[data-focus="done"]',
		day: '[data-day][tabindex="0"]',
		guest: '[data-focus="guest"]',
		'add-guest': '[data-focus="add-guest"]',
		submit: '.fd-submit',
		state: '.bk-state-title',
		check: '.fd-check iframe',
		refused: '.fd-submit',
		invalid: ''
	} as const;
	const LATE = ['check', 'done', 'submit', 'state', 'refused'];
	// The confirmation speaks by its heading taking the focus. Until it has,
	// the status line says it: the heading's words and its first sentence.
	let unsaid = $state(false);
	const confirmation = $derived.by(() => {
		const sent = booking.confirmed;
		if (!unsaid || !sent) return '';
		const next = booking.view === 'redirect' && booking.redirect;
		const body = next
			? formatString(s.redirectBody, { host: next.host })
			: sent.data.link.kind === 'meeting'
				? s.successBodyMeeting
				: s.successBodyEpisode;
		const title = next ? s.redirectTitle : s.successTitle;
		// Two sentences to the ear: a title with no closing mark of its own
		// gets a full stop.
		return `${title}${/[.!?…]$/.test(title) ? '' : '.'} ${body}`;
	});
	$effect(() => {
		const to = booking.focus?.target;
		const selector = to && FOCUS[to];
		const form = root;
		if (!selector || !form) return;
		if (to === 'done') unsaid = true;
		const move: Move = (options) => {
			const targets = [...form.querySelectorAll<HTMLElement>(selector)];
			const target = targets.find((element) => element.getClientRects().length) ?? targets[0];
			// A state's heading is made to take the focus only when it is sent there.
			if (to === 'state') target?.setAttribute('tabindex', '-1');
			target?.focus(options);
			if (to === 'done') unsaid = false;
		};
		if (LATE.includes(to)) return moveLate(form, move, to !== 'refused');
		move();
	});
</script>

<div
	class="bk"
	part="booking"
	bind:this={root}
	style="{look.vars};{bookingAccentVars(look.accent, look.palette.bg, look.palette.border)}"
	lang={lang ?? undefined}
	data-step={booking.step}
	data-phase={booking.phase}
	data-view={booking.view}
>
	<div class="bk-body">
		<p class="bk-vh" role="status">{booking.announcement || confirmation}</p>
		<span class="bk-probe" bind:this={probe}></span>

		{#if booking.confirmed}
			<!-- An accepted request is shown whatever became of the link since. -->
			<After
				{booking}
				confirmed={booking.confirmed}
				strings={s}
				{language}
				headingLevel={level}
				{bookAnotherHref}
				footer={successFooter}
			/>
		{:else if booking.phase === 'loading'}
			<div class="bk-state" part="card">
				<div class="bk-spinner"></div>
				<p class="bk-state-text" role="status">{s.loading}</p>
			</div>
		{:else if booking.phase !== 'ready' || !show || !details}
			<div class="bk-state" part="card">
				<div class="bk-state-mark"><Icon name="off" /></div>
				<svelte:element this={`h${level}`} class="bk-state-title">{s.stateTitle}</svelte:element>
				<p class="bk-state-text" role="alert">
					{s[STATES[booking.phase === 'ready' ? 'network' : booking.phase] ?? 'stateNetwork']}
				</p>
				{#if booking.phase === 'network' || booking.phase === 'rate_limited' || booking.phase === 'check'}
					<button type="button" class="bk-retry" onclick={() => booking.retry()}>{s.retry}</button>
				{/if}
				{#if booking.phase === 'check'}
					<!-- The booking page's address in full, for a page that cannot open the link. -->
					<p class="bk-state-address">{booking.pageUrl}</p>
				{/if}
			</div>
		{:else}
			<div class="bk-card" part="card" data-size={size}>
				{#if booking.step !== 'calendar'}
					<div class="bk-back-row">
						<button
							type="button"
							class="bk-back"
							aria-label={s.goBack}
							disabled={booking.locked}
							onclick={() => booking.back()}
						>
							<Icon name="left" /><span>{s.back}</span>
						</button>
					</div>
				{/if}

				<div class="bk-side">
					<div class="bk-who">
						{#if cover && cover !== failedCover}
							<img
								class="bk-cover"
								src={cover}
								alt={show.title}
								referrerpolicy="no-referrer"
								bind:this={coverImage}
							/>
						{:else}
							<div class="bk-cover bk-initial" aria-hidden="true">
								{show.title.trim().charAt(0) || 'P'}
							</div>
						{/if}
						<p class="bk-show">{show.title}</p>
						<svelte:element this={`h${level}`} class="bk-name">
							{details.name}
						</svelte:element>
					</div>
					<ul class="bk-facts">
						<li class="bk-fact">
							<Icon name="clock" />
							<span>{formatString(s.minutes, { n: details.duration_minutes })}</span>
						</li>
						<li class="bk-fact">
							<Icon name={inPerson ? 'pin' : 'video'} /><span>{platform}</span>
						</li>
					</ul>
					<div class="bk-zone-row">
						<button
							type="button"
							class="bk-zone"
							disabled={booking.locked}
							onclick={() => (zoneOpen = true)}
						>
							<Icon name="globe" />
							<span class="bk-zone-name">
								{zoneName}{#if booking.mounted}&nbsp;({currentTime(
										booking.zone,
										booking.timeFormat
									)}){/if}
							</span>
							<!-- The name starts with the words the button shows, then says what it does. -->
							<span class="bk-vh">{s.changeTimeZone}</span>
							<Icon name="down" />
						</button>
					</div>
					{#if details.description}
						<p class="bk-about">{details.description}</p>
					{/if}
					{#if booking.selectedDate && slot}
						<div class="bk-chosen">
							<Icon name="calendar" />
							<div>
								<p class="bk-chosen-time">
									{formatString(s.timeRange, {
										start: formatClock(slot.start, booking.zone, booking.timeFormat),
										end: formatClock(slot.end, booking.zone, booking.timeFormat)
									})}
								</p>
								<p class="bk-chosen-day">{formatDay(booking.selectedDate, 'weekday', language)}</p>
							</div>
						</div>
					{/if}
				</div>

				<div class="bk-main">
					{#if booking.step === 'form'}
						<Fields {booking} strings={s} {language} headingLevel={level + 1} />
					{:else}
						<p class="bk-told" role="status">{booking.error}</p>
						<div class="bk-pick">
							<div class="bk-dates">
								{#if booking.rangeNotice}
									<p class="bk-range" role="status">{booking.rangeNotice}</p>
								{/if}
								{#if !booking.ended}
									<svelte:element this={`h${level + 1}`} class="bk-step-title">
										{s.selectDateTime}
									</svelte:element>
									<Calendar
										month={booking.month}
										dates={booking.dates}
										status={booking.mounted ? booking.datesStatus : 'loading'}
										selected={booking.selectedDate}
										{language}
										strings={s}
										headingLevel={level + 2}
										canGoBack={booking.canGoBack && !booking.locked}
										canGoForward={booking.canGoForward && !booking.locked}
										onselect={booking.selectDate}
										onmonth={booking.changeMonth}
										onretry={booking.retryDates}
									/>
								{/if}
							</div>
							{#if booking.selectedDate}
								<TimeSlots
									date={booking.selectedDate}
									slots={booking.slots}
									selected={slot}
									status={booking.slotsStatus}
									zone={booking.zone}
									timeFormat={booking.timeFormat}
									{language}
									strings={s}
									headingLevel={level + 1}
									minutes={details.duration_minutes}
									locked={booking.locked}
									onselect={booking.selectSlot}
									onconfirm={booking.confirmSlot}
									onretry={booking.retryTimes}
									onzone={() => (zoneOpen = true)}
									onformat={booking.setTimeFormat}
								/>
							{:else if booking.hasOpenedTimes}
								<p class="bk-empty">{s.selectDateFirst}</p>
							{/if}
						</div>
					{/if}
				</div>
			</div>
		{/if}

		{#if fallbackLink && booking.view !== 'success'}
			<p class="bk-fallback">
				<a
					class="bk-link"
					href={booking.pageUrl}
					target="_blank"
					rel="noopener noreferrer"
					referrerpolicy="no-referrer"
				>
					{s.openBookingPage}
				</a>
			</p>
		{/if}

		{#if zoneOpen}
			<TimezonePicker
				zone={booking.zone}
				timeFormat={booking.timeFormat}
				{language}
				strings={s}
				headingLevel={level + 1}
				onselect={booking.changeZone}
				onclose={() => (zoneOpen = false)}
			/>
		{/if}
	</div>
</div>

<style>
	/* The root is the box the layout follows. Its font size is the width
	   the wide layout starts at, divided by sixty, so "60em" in a container
	   query is that width. Nothing inside inherits it: the body sets the
	   form's own size, in rem. */
	.bk {
		--s: clamp(0.85, var(--showfm-space, 1), 1.4);
		--f: clamp(0.85, var(--showfm-font-scale, 1), 1.3);
		--r: clamp(0px, var(--showfm-radius, 16px), 28px);
		container: showfm-booking / inline-size;
		display: block;
		box-sizing: border-box;
		width: 100%;
		font-size: calc(var(--showfm-booking-wide, 960px) / 60);
		text-align: left;
	}
	.bk-body {
		font-family: var(--showfm-font, inherit);
		font-size: calc(0.875rem * var(--f));
		font-weight: 400;
		line-height: 1.43;
		color: var(--pp-fg);
		-webkit-font-smoothing: antialiased;
	}
	.bk :global(*),
	.bk :global(*::before),
	.bk :global(*::after) {
		box-sizing: border-box;
	}
	/* Each button takes the form's font in its own rule, so its size and
	   weight never depend on which stylesheet comes first. */
	.bk :global(button) {
		cursor: pointer;
	}
	.bk :global(button:disabled) {
		cursor: default;
	}
	.bk :global(:focus-visible) {
		outline: 2px solid var(--pp-focus);
		outline-offset: 2px;
	}
	.bk-vh {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	.bk-probe {
		display: none;
	}

	/* ── Narrow: one step at a time ─────────────────────────────────────── */
	.bk-card {
		width: 100%;
		max-width: 32rem;
		margin: 0 auto;
		background: var(--pp-bg);
	}
	.bk-back-row {
		padding: calc(1rem * var(--s)) 1.5rem;
	}
	.bk-back {
		font: inherit;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--pp-muted);
	}
	.bk-back:hover:not(:disabled) {
		color: var(--pp-fg-strong);
	}
	.bk[data-step='times'] .bk-side,
	.bk[data-step='form'] .bk-side,
	.bk[data-step='times'] .bk-dates {
		display: none;
	}
	.bk-who {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 2rem 1.5rem 1.25rem;
		text-align: center;
	}
	.bk-cover {
		width: 6rem;
		height: 6rem;
		border: 4px solid var(--pp-bg);
		border-radius: 50%;
		object-fit: cover;
		box-shadow: var(--pp-shadow);
	}
	.bk-initial {
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--pp-accent);
		color: var(--pp-accent-fg);
		font-size: 2.143em;
		font-weight: 600;
	}
	.bk-show {
		margin: 1rem 0 1.5rem;
		font-size: 1.143em;
		font-weight: 600;
		color: var(--pp-muted);
	}
	.bk-name {
		margin: 0;
		font-size: 1.714em;
		font-weight: 700;
		line-height: 1.33;
		color: var(--pp-fg-strong);
		overflow-wrap: anywhere;
		outline-offset: 4px;
	}
	.bk-facts {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding: 0 1.5rem;
		list-style: none;
		color: var(--pp-muted);
	}
	.bk-fact {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	.bk-zone-row {
		padding: 0 1.5rem 1.25rem;
	}
	.bk-zone {
		font: inherit;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		max-width: 100%;
		min-height: 2.75rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--pp-muted);
		text-align: left;
	}
	.bk-zone:hover:not(:disabled) {
		color: var(--pp-fg-strong);
	}
	.bk-zone-name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.bk-zone :global(svg:last-child) {
		width: 0.875em;
		height: 0.875em;
		margin-left: -0.5rem;
	}
	.bk-about {
		margin: 0;
		padding: 0 1.5rem 1.25rem;
		color: var(--pp-muted);
		overflow-wrap: anywhere;
	}
	.bk-chosen {
		display: none;
	}
	.bk-main {
		padding: 0 1.5rem 2rem;
	}
	.bk[data-step='calendar'] .bk-main {
		margin-top: 0.25rem;
		padding-top: 1.5rem;
		border-top: 1px solid var(--pp-border);
	}
	.bk-told {
		margin: 0 0 0.75rem;
		color: var(--pp-error);
	}
	.bk-told:empty {
		display: none;
	}
	.bk-range {
		margin: 0 0 1.25rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.375rem;
		background: var(--pp-ctrl-bg);
		color: var(--pp-muted);
		text-align: center;
	}
	.bk-step-title {
		margin: 0 0 1.25rem;
		text-align: center;
		font-size: 1.286em;
		font-weight: 700;
		line-height: 1.4;
		color: var(--pp-fg-strong);
	}
	.bk-empty {
		display: none;
	}

	/* ── Whole-form states ──────────────────────────────────────────────── */
	.bk-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 100%;
		max-width: 28rem;
		margin: 0 auto;
		padding: 2rem 1.5rem;
		border-radius: var(--r);
		background: var(--pp-bg);
		text-align: center;
	}
	.bk-state-mark {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 4rem;
		height: 4rem;
		margin-bottom: 1rem;
		border-radius: 50%;
		background: var(--pp-ctrl-bg);
		color: var(--pp-muted);
		font-size: 1.6em;
	}
	.bk-state-title {
		margin: 0 0 0.5rem;
		font-size: 1.429em;
		font-weight: 700;
		color: var(--pp-fg-strong);
	}
	.bk-state-text {
		margin: 0;
		color: var(--pp-muted);
	}
	.bk-state-address {
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	.bk-retry {
		font: inherit;
		min-height: 2.75rem;
		margin-top: 1.25rem;
		padding: 0 1.25rem;
		border: 1px solid var(--pp-border);
		border-radius: 0.5rem;
		background: none;
		color: var(--pp-fg-strong);
		font-weight: 600;
	}
	.bk-retry:hover {
		background: var(--pp-ctrl-bg);
	}
	.bk-spinner {
		width: 2rem;
		height: 2rem;
		margin-bottom: 1rem;
		border: 2px solid var(--pp-accent);
		border-top-color: transparent;
		border-radius: 50%;
		animation: bk-spin 0.8s linear infinite;
	}
	@keyframes bk-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bk-spinner {
			animation-duration: 4s;
		}
	}
	.bk-fallback {
		margin: 1rem 0 0;
		text-align: center;
		font-size: 0.929em;
	}
	/* This link is under the card, on the page. It stands on a patch of the
	   form's own surface, so its colour reads whatever the page's colour is;
	   the margin takes back the padding, and the line stays where it was. */
	.bk-link {
		display: inline-block;
		max-width: 100%;
		margin: -0.25rem 0;
		padding: 0.25rem 0.625rem;
		border-radius: 0.5rem;
		background: var(--pp-bg);
		color: var(--pp-accent-text);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	/* The ring is drawn on the patch, not on the page around it. */
	.bk-link:focus-visible {
		outline-offset: -2px;
	}

	/* ── Wide: the link's details, the calendar and the times side by side ─ */
	@container showfm-booking (min-width: 60em) {
		.bk-probe {
			display: block;
			position: absolute;
			width: 1px;
			height: 1px;
		}
		.bk-card {
			display: flex;
			width: 660px;
			max-width: 100%;
			overflow: hidden;
			border: 1px solid var(--pp-border);
			border-radius: var(--r);
			box-shadow: var(--pp-shadow);
		}
		.bk-card[data-size='times'] {
			width: 960px;
		}
		.bk-card[data-size='form'] {
			width: 722px;
			height: 648px;
		}
		@media (prefers-reduced-motion: no-preference) {
			.bk-card {
				transition: width 0.3s;
			}
		}
		.bk-back-row {
			display: none;
		}
		.bk[data-step] .bk-side {
			display: flex;
			flex: 0 1 288px;
			flex-direction: column;
			min-width: 0;
			padding: 1.5rem;
			border-right: 1px solid var(--pp-border);
		}
		.bk-who {
			display: block;
			margin-bottom: 1.5rem;
			padding: 0;
			text-align: left;
		}
		.bk-cover {
			width: 3rem;
			height: 3rem;
			margin-bottom: 0.75rem;
			border: 0;
			box-shadow: none;
		}
		.bk-initial {
			font-size: 1.286em;
		}
		.bk-show {
			margin: 0 0 0.25rem;
			font-size: 1em;
			font-weight: 500;
		}
		.bk-facts {
			gap: 1rem;
			padding: 0;
		}
		.bk-about {
			margin-top: 1.5rem;
			padding: 1.5rem 0 0;
			border-top: 1px solid var(--pp-border);
			white-space: pre-wrap;
		}
		.bk-chosen {
			display: flex;
			align-items: center;
			gap: 0.75rem;
			margin-top: 1.5rem;
			padding-top: 1.5rem;
			border-top: 1px solid var(--pp-border);
		}
		.bk-chosen-time,
		.bk-chosen-day {
			margin: 0;
			color: var(--pp-muted);
		}
		.bk-chosen-time {
			font-weight: 500;
			color: var(--pp-fg-strong);
		}
		/* The time zone sits under everything else in the column. */
		.bk-zone-row {
			order: 1;
			margin-top: auto;
			padding: 1.5rem 0 0;
		}
		.bk-zone {
			gap: 0.5rem;
			width: 100%;
			padding: 0 0.625rem;
			border: 1px solid var(--pp-border);
			border-radius: 0.5rem;
			background: var(--pp-ctrl-bg);
			font-size: 0.929em;
		}
		.bk-zone-name {
			flex: 1;
		}
		.bk-zone :global(svg:last-child) {
			margin-left: 0;
		}
		.bk[data-step] .bk-main {
			flex: 1;
			min-width: 0;
			margin: 0;
			padding: 0;
			border: 0;
		}
		.bk-pick {
			display: flex;
			align-items: stretch;
			padding: 1.5rem;
		}
		.bk[data-step] .bk-dates {
			display: block;
			flex: 1 1 320px;
			min-width: 0;
			max-width: 320px;
		}
		.bk-range {
			margin-bottom: 1rem;
			text-align: left;
		}
		.bk-step-title {
			margin-bottom: 1.5rem;
			text-align: left;
			font-size: 1.429em;
		}
		.bk-empty {
			display: block;
			flex: 0 1 300px;
			margin: -1.5rem -1.5rem -1.5rem 1.5rem;
			padding: 1.5rem;
			border-left: 1px solid var(--pp-border);
			color: var(--pp-muted);
		}
	}
</style>
