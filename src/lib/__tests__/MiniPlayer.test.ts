/**
 * The page's mini-player (design page 3.3, with pages 5 and 9), driven the
 * way a page drives it: <showfm-play> and <showfm-episodes> registered as
 * v1.js registers them, pressed, and the <showfm-mini-player> they add.
 *
 * Covers when it appears, the bar, the pill and the phone sheet, every
 * control, where focus goes, the suspended state, the credit's placement,
 * the position and bottom offset, the strings, the announcements and
 * jest-axe on each layout. (Which parts each layout shows is CSS: the
 * browser tests measure that.)
 */
import { axe } from 'jest-axe';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineShowfmPlay } from '../play-element';
import { defineShowfmEpisodes } from '../episodes-element';
import { pageController } from '../controller';
import {
	API,
	AXE,
	EPISODE_ID,
	HOSTED_AUDIO,
	api,
	clearPage,
	deepActive,
	fetchMock,
	installMedia,
	media,
	mediaEvent,
	payload,
	resetPage,
	settle,
	sharedAudio,
	viewport
} from './play-harness';

beforeAll(() => {
	installMedia();
	defineShowfmPlay();
	defineShowfmEpisodes();
});
beforeEach(resetPage);
afterEach(clearPage);

type Mini = HTMLElement & { shadowRoot: ShadowRoot };

/** Adds a play button and waits for its chunk to mount it. */
async function addButton(attributes: Record<string, string> = {}) {
	const host = document.createElement('showfm-play');
	host.setAttribute('api', API);
	host.setAttribute('episode', EPISODE_ID);
	for (const [name, value] of Object.entries(attributes)) host.setAttribute(name, value);
	document.body.append(host);
	// The first import compiles the chunk, so give it time.
	await vi.waitFor(() => expect(host.shadowRoot?.querySelector('[data-play]')).toBeTruthy(), {
		timeout: 10_000
	});
	const play = () => host.shadowRoot!.querySelector<HTMLButtonElement>('[data-play]')!;
	return { host, play };
}

async function press(button: HTMLElement) {
	button.focus();
	button.click();
	await settle();
}

/** Presses a new play button and waits for the mini-player it opens. */
async function open(attributes: Record<string, string> = {}) {
	const button = await addButton(attributes);
	await press(button.play());
	const mini = await vi.waitFor(
		() => {
			const found = document.querySelector('showfm-mini-player') as Mini | null;
			expect(found?.shadowRoot?.querySelector('section')).toBeTruthy();
			return found!;
		},
		{ timeout: 10_000 }
	);
	const root = mini.shadowRoot;
	const section = () => root.querySelector<HTMLElement>('section');
	const control = (name: string) => root.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`);
	const spoken = () => root.querySelector('p[role="status"]')!.textContent;
	return { ...button, mini, root, section, control, spoken };
}

describe('when it appears', () => {
	it('only after the first play, once per page, at the end of the body', async () => {
		const { play } = await addButton();
		expect(document.querySelector('showfm-mini-player')).toBeNull();
		await press(play());
		const { mini, host } = await open();
		expect(document.querySelectorAll('showfm-mini-player')).toHaveLength(1);
		expect(mini.parentElement).toBe(document.body);
		// Added after the first button, before the second.
		expect(document.querySelector('showfm-play')!.nextElementSibling).toBe(mini);
		expect(mini.nextElementSibling).toBe(host);
	});

	it('never for a button with mini-player="off"', async () => {
		const { play } = await addButton({ 'mini-player': 'off' });
		await press(play());
		await settle();
		expect(document.querySelector('showfm-mini-player')).toBeNull();
	});

	it('for a list row when the list has mini-player="on" (the event EMB-3 dispatches)', async () => {
		const list = document.createElement('showfm-episodes');
		list.setAttribute('api', API);
		list.setAttribute('podcast', 'the-long-table');
		list.setAttribute('mini-player', 'on');
		document.body.append(list);
		await vi.waitFor(
			() => expect(list.shadowRoot?.querySelector('[data-row] [data-play]')).toBeTruthy(),
			{ timeout: 10_000 }
		);
		await press(list.shadowRoot!.querySelector<HTMLElement>('[data-row] [data-play]')!);
		await vi.waitFor(() =>
			expect(document.querySelector('showfm-mini-player')?.shadowRoot?.textContent).toContain(
				'Sourdough, salt and the slow return of the village bakery'
			)
		);
	});
});

describe('the bar (desktop)', () => {
	it('shows the episode and every control, and is axe-clean', async () => {
		const { mini, root, section, control, spoken } = await open();
		expect(section()!.getAttribute('role')).toBe('region');
		expect(section()!.getAttribute('aria-label')).toBe('Now playing');
		expect(root.querySelector('.title')!.textContent).toBe('Episode One');
		// "S2 · E4" shows; "Season 2, episode 4" is read.
		expect(root.querySelector('.sub')!.textContent).toBe(
			'Test Signal · S2 · E4Season 2, episode 4'
		);
		expect(root.querySelector('.sub [aria-hidden="true"]')!.textContent).toBe('S2 · E4');
		for (const name of [
			'Back 15 seconds',
			'Pause: Episode One',
			'Forward 30 seconds',
			'Playback speed, currently 1×',
			'Collapse player',
			'Close player and stop playback'
		]) {
			expect(control(name), name).not.toBeNull();
		}
		const seek = root.querySelector('input[type="range"]')!;
		expect(seek.getAttribute('aria-label')).toBe('Seek');
		expect(seek.getAttribute('aria-valuetext')).toBe('0:00 of 52:18');
		expect(spoken()).toBe('Now playing: Episode One');
		// Opening does not take focus from the button that was pressed.
		expect(mini.shadowRoot.contains(deepActive())).toBe(false);
		expect(await axe(mini, AXE)).toHaveNoViolations();
	});

	it('drives the shared audio: play, pause, skip, seek and speed, and says so', async () => {
		const { root, control, spoken } = await open();
		const audio = sharedAudio();
		await press(control('Pause: Episode One')!);
		expect(audio.paused).toBe(true);
		expect(spoken()).toBe('Paused');
		await press(control('Play: Episode One')!);
		expect(audio.paused).toBe(false);
		expect(spoken()).toBe('Playing');
		await press(control('Forward 30 seconds')!);
		expect(audio.currentTime).toBe(30);
		await press(control('Back 15 seconds')!);
		expect(audio.currentTime).toBe(15);
		await press(control('Back 15 seconds')!);
		expect(audio.currentTime).toBe(0);
		const seek = root.querySelector<HTMLInputElement>('input[type="range"]')!;
		seek.value = '846';
		seek.dispatchEvent(new Event('input', { bubbles: true }));
		await settle();
		expect(audio.currentTime).toBe(846);
		expect(seek.getAttribute('aria-valuetext')).toBe('14:06 of 52:18');
		expect(root.querySelector('.time')!.textContent).toBe('38 min left');
		await press(control('Playback speed, currently 1×')!);
		expect(audio.playbackRate).toBe(1.25);
		expect(spoken()).toBe('Playback speed 1.25×');
		expect(control('Playback speed, currently 1.25×')).not.toBeNull();
	});

	it('shows whatever the shared audio is doing, whoever started it', async () => {
		const { control, root, spoken } = await open();
		mediaEvent(sharedAudio(), 'waiting');
		await settle();
		expect(control('Pause: Episode One')!.classList.contains('busy')).toBe(true);
		// A list row (mini-player off) plays next: the mini-player follows it.
		const list = document.createElement('showfm-episodes');
		list.setAttribute('api', API);
		list.setAttribute('podcast', 'the-long-table');
		document.body.insertBefore(list, document.body.firstChild);
		await vi.waitFor(
			() => expect(list.shadowRoot?.querySelector('[data-row] [data-play]')).toBeTruthy(),
			{ timeout: 10_000 }
		);
		await press(list.shadowRoot!.querySelector<HTMLElement>('[data-row] [data-play]')!);
		expect(root.querySelector('.title')!.textContent).toBe(
			'Sourdough, salt and the slow return of the village bakery'
		);
		expect(spoken()).toBe('Now playing: Sourdough, salt and the slow return of the village bakery');
	});
});

describe('nothing stale lands', () => {
	it('"Playing" is not said for an episode the shared audio no longer holds', async () => {
		const { control, spoken } = await open();
		await press(control('Pause: Episode One')!);
		// Play from the mini-player, and before that play resolves another
		// element starts a different episode on the shared audio.
		control('Play: Episode One')!.click();
		void pageController().playShared(
			{},
			{ id: 'other', title: 'Another episode' },
			'https://m.cdn.media/other.mp3'
		);
		await settle();
		expect(spoken()).toBe('Now playing: Another episode');
	});
});

describe('collapse, expand and close (focus goes with them)', () => {
	it('Collapse makes the pill, keeps playing and moves focus to Expand; Expand comes back', async () => {
		const { mini, root, section, control } = await open();
		await press(control('Collapse player')!);
		expect(section()!.classList.contains('pill')).toBe(true);
		expect(sharedAudio().paused).toBe(false);
		expect(deepActive()).toBe(control('Expand player'));
		expect(root.querySelector('.time')!.textContent).toBe('52 min left');
		expect(await axe(mini, AXE)).toHaveNoViolations();
		await press(control('Expand player')!);
		expect(section()!.classList.contains('pill')).toBe(false);
		expect(deepActive()).toBe(control('Collapse player'));
	});

	it('keeps room for itself at the end of the page while it is open, and gives it back', async () => {
		const { mini, control } = await open();
		// At the end of the body, as tall as the bar stands from the window's
		// foot (jsdom measures nothing, so here that is the window's height).
		expect(mini.style.display).toBe('block');
		expect(mini.style.height).toBe(`${innerHeight}px`);
		expect(document.documentElement.style.scrollPaddingBottom).toBe('');
		await press(control('Collapse player')!);
		expect(mini.style.display).toBe('block');
		await press(control('Close player and stop playback')!);
		expect(mini.style.display).toBe('');
		expect(mini.style.height).toBe('');
	});

	describe('an element of the page that takes the focus under the bar', () => {
		const box = (top: number, bottom: number) =>
			({ top, bottom, left: 0, right: 800, width: 800, height: bottom - top }) as DOMRect;
		/** What the page hears of a pointer, one event after another. */
		const hears = (...types: string[]) => {
			for (const type of types) document.body.dispatchEvent(new Event(type, { bubbles: true }));
		};
		/** How far down the page the window is, as `scrollBy` and `scrollTo` leave it. */
		let page = { y: 0, end: Infinity };
		/**
		 * The bar from 620 to the window's foot at 700. `scrolled` hears what the
		 * page was scrolled by, `back` where it was put back to, `instant` each
		 * call's `behavior`. The page moves, and with it every element that
		 * nothing holds.
		 */
		const under = async () => {
			const opened = await open();
			page = { y: 0, end: Infinity };
			const scrolled = vi.fn();
			const back = vi.fn();
			const instant: unknown[] = [];
			vi.stubGlobal('scrollY', 0);
			Object.defineProperty(globalThis, 'scrollY', { get: () => page.y, configurable: true });
			vi.stubGlobal('scrollBy', (...to: [ScrollToOptions] | [number, number]) => {
				const top = typeof to[0] === 'object' ? to[0].top! : to[1]!;
				instant.push(typeof to[0] === 'object' ? to[0].behavior : undefined);
				const from = page.y;
				page.y = Math.min(page.end, page.y + top);
				scrolled(0, top, page.y - from);
			});
			vi.stubGlobal('scrollTo', (to: ScrollToOptions) => {
				instant.push(to.behavior);
				page.y = to.top!;
				back(to.top);
			});
			opened.section()!.getBoundingClientRect = () => box(620, 700);
			return { ...opened, scrolled, back, instant };
		};
		afterEach(() => {
			vi.useRealTimers();
		});
		/**
		 * Says for `element` what a browser answers for `:focus-visible`: jsdom
		 * does not know which focus the keyboard brought.
		 */
		const broughtBy = <T extends Element>(element: T, keyboard: boolean | 'unknown'): T => {
			const matches = element.matches.bind(element);
			element.matches = (selector: string) => {
				if (!selector.startsWith(':focus-visible')) return matches(selector);
				if (keyboard === 'unknown') throw new SyntaxError('not a selector here');
				// The mini-player asks for a radio button in the same selector.
				return keyboard || matches('[type=radio]');
			};
			return element;
		};
		/**
		 * Gives `element` its box at `top` to `bottom` of the page as it lies
		 * before any scroll. It goes up the window as the page is scrolled,
		 * unless something fixed or stuck holds it (`held`).
		 */
		const placed = <T extends Element>(
			element: T,
			top: number,
			bottom: number,
			held = false
		): T => {
			element.getBoundingClientRect = () =>
				held ? box(top, bottom) : box(top - page.y, bottom - page.y);
			return broughtBy(element, true);
		};
		/** A text field of the page under the bar: a browser shows its ring after a pointer's press too. */
		const field = () => {
			const element = document.createElement('input');
			document.body.append(element);
			return placed(element, 640, 660);
		};
		/** A link of the page with its box at `top` to `bottom`, inside `parent`, with its focus ring. */
		const link = (top: number, bottom: number, parent: Element = document.body, held = false) => {
			const element = document.createElement('a');
			element.href = '#';
			parent.append(element);
			return placed(element, top, bottom, held);
		};

		it('is scrolled clear of the bar when the keyboard brought the focus, and the bar’s own controls are left be', async () => {
			const { root, control, scrolled } = await under();
			// Its foot is under the bar's head.
			const low = link(640, 660);
			low.focus();
			expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
			// One that is clear of it: nothing moves.
			scrolled.mockClear();
			link(500, 520).focus();
			expect(scrolled).not.toHaveBeenCalled();
			// The bar's own controls are on it, not under it.
			control('Collapse player')!.getBoundingClientRect = () => box(640, 680);
			broughtBy(control('Collapse player')!, true).focus();
			expect(scrolled).not.toHaveBeenCalled();
			expect(root.activeElement).toBe(control('Collapse player'));
		});

		it('is left where it is when the browser shows no focus ring for it', async () => {
			const { scrolled } = await under();
			broughtBy(link(640, 660), false).focus();
			expect(scrolled).not.toHaveBeenCalled();
		});

		it('is left where it is while a pointer’s press is under way, a text field too, until the turn of its click is over', async () => {
			const { scrolled } = await under();
			vi.useFakeTimers();
			hears('pointerdown', 'mousedown');
			field().focus();
			expect(scrolled).not.toHaveBeenCalled();
			// The release and the click: what the click brings the focus to is the pointer's too.
			hears('pointerup', 'mouseup', 'click');
			field().focus();
			expect(scrolled).not.toHaveBeenCalled();
			// The turn is over, and so is the press: a focus that comes now is scrolled clear.
			vi.advanceTimersByTime(0);
			field().focus();
			expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
		});

		it('is left where it is for 300 ms after a release that no click follows', async () => {
			const { scrolled } = await under();
			vi.useFakeTimers();
			hears('pointerdown', 'mousedown', 'pointerup', 'mouseup');
			vi.advanceTimersByTime(299);
			field().focus();
			expect(scrolled).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			field().focus();
			expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
		});

		it('is left where it is at the mousedown a browser sends for a finger after the finger has left', async () => {
			const { scrolled } = await under();
			vi.useFakeTimers();
			hears('pointerdown', 'pointerup');
			vi.advanceTimersByTime(300);
			// The press was over; the finger's mousedown begins it again.
			hears('mousedown');
			field().focus();
			hears('mouseup', 'click');
			expect(scrolled).not.toHaveBeenCalled();
			vi.advanceTimersByTime(0);
			field().focus();
			expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
		});

		it.each(['pointercancel', 'contextmenu'])(
			'is scrolled clear after the turn of a %s, which ends the press with no release',
			async (end) => {
				const { scrolled } = await under();
				vi.useFakeTimers();
				hears('pointerdown', 'mousedown', end);
				field().focus();
				expect(scrolled).not.toHaveBeenCalled();
				vi.advanceTimersByTime(0);
				field().focus();
				expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
			}
		);

		it('is left where it is when a second press comes before the first is over', async () => {
			const { scrolled } = await under();
			vi.useFakeTimers();
			hears('pointerdown', 'pointerup');
			vi.advanceTimersByTime(200);
			hears('pointerdown');
			// 400 ms after the first release, with the second press still down.
			vi.advanceTimersByTime(200);
			field().focus();
			expect(scrolled).not.toHaveBeenCalled();
		});

		it('is scrolled clear when a click from the keyboard brings the focus: no press is under way', async () => {
			const { scrolled } = await under();
			// Enter on a button sends a click and no pointer.
			hears('click');
			field().focus();
			expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
		});

		it('is left where it is in a browser that does not know :focus-visible', async () => {
			const { scrolled } = await under();
			const low = broughtBy(link(640, 660), 'unknown');
			expect(() => low.focus()).not.toThrow();
			expect(scrolled).not.toHaveBeenCalled();
		});

		it('is left where it is when it is taller than the room above the bar: its top stays in the window', async () => {
			const { scrolled } = await under();
			// 612 pixels of room above the bar, less the 8 kept clear.
			link(0, 4894).focus();
			link(100, 900).focus();
			// Its top would go 1 pixel above the window.
			link(47, 660).focus();
			expect(scrolled).not.toHaveBeenCalled();
			// The tallest that still fits ends with its top at the window's own.
			link(48, 660).focus();
			expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
		});

		it('is put back where it was, in the same turn, when something fixed or stuck holds it: in the page, in a shadow root, or slotted into a closed one', async () => {
			const { scrolled, back } = await under();
			// The tree does not say what holds each of these: nothing in it is styled.
			const own = link(640, 660, document.body, true);
			const inner = document.createElement('div');
			document.body.append(inner);
			const deep = placed(document.createElement('button'), 640, 660, true);
			inner.attachShadow({ mode: 'open' }).append(deep);
			const panel = document.createElement('div');
			panel.attachShadow({ mode: 'closed' }).append(document.createElement('slot'));
			document.body.append(panel);
			const slotted = link(640, 660, panel, true);
			expect(slotted.assignedSlot).toBeNull();
			for (const element of [own, deep, slotted]) {
				scrolled.mockClear();
				back.mockClear();
				element.focus();
				// The page was moved to see whether the element goes with it, and put back.
				expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
				expect(back).toHaveBeenCalledWith(0);
				expect(page.y).toBe(0);
			}
			// From further down the page it goes back to where it was, not to the top.
			page.y = 300;
			own.blur();
			own.focus();
			expect(back).toHaveBeenLastCalledWith(300);
			expect(page.y).toBe(300);
		});

		it('stays scrolled when the element went up the window with the page, in a shadow root and in a slot too', async () => {
			const { scrolled, back } = await under();
			const inner = document.createElement('div');
			document.body.append(inner);
			const deep = placed(document.createElement('button'), 640, 660);
			inner.attachShadow({ mode: 'open' }).append(deep);
			deep.focus();
			expect(scrolled).toHaveBeenCalledWith(0, 48, 48);
			expect(page.y).toBe(48);
			const panel = document.createElement('div');
			panel.attachShadow({ mode: 'closed' }).append(document.createElement('slot'));
			document.body.append(panel);
			link(700, 720, panel).focus();
			expect(page.y).toBe(108);
			expect(back).not.toHaveBeenCalled();
		});

		it('stays scrolled as far as the page went when its end came first', async () => {
			const { scrolled, back } = await under();
			page.end = 20;
			link(640, 660).focus();
			// Asked for 48, moved 20: the element went up with it.
			expect(scrolled).toHaveBeenCalledWith(0, 48, 20);
			expect(back).not.toHaveBeenCalled();
			expect(page.y).toBe(20);
		});

		it('moves the page at once, there and back, whatever the page’s own scroll behaviour is', async () => {
			const { instant } = await under();
			link(640, 660).focus();
			link(640, 660, document.body, true).focus();
			expect(instant).toEqual(['instant', 'instant', 'instant']);
		});

		it('is left where it is while the phone sheet is open, which keeps no room either', async () => {
			viewport({ phone: true });
			const { mini, control, scrolled } = await under();
			await press(control('Expand player')!);
			expect(mini.style.display).toBe('');
			expect(mini.style.height).toBe('');
			link(640, 660).focus();
			expect(scrolled).not.toHaveBeenCalled();
			// Collapsed to the pill again, the room and the scroll are back.
			await press(control('Collapse player')!);
			expect(mini.style.display).toBe('block');
			const low = link(640, 660);
			low.focus();
			expect(scrolled).toHaveBeenCalled();
		});
	});

	it('Close stops playback, hides it and gives focus back; the next play brings back the bar', async () => {
		const { play, section, control } = await open();
		await press(control('Collapse player')!);
		await press(control('Close player and stop playback')!);
		expect(sharedAudio().paused).toBe(true);
		expect(section()).toBeNull();
		expect(deepActive()).toBe(play());
		await press(play());
		expect(section()).not.toBeNull();
		expect(section()!.classList.contains('pill')).toBe(false);
	});

	it('sits in the corner the opener asks for, lifted by its --showfm-bottom-offset', async () => {
		const { mini, root } = await open({
			'mini-player-position': 'left',
			style: '--showfm-bottom-offset: 72px'
		});
		expect(root.querySelector('.mini')!.className).toContain('pos-left');
		expect(mini.style.getPropertyValue('--showfm-bottom-offset')).toBe('72px');
		// The styles that use it, and the reduced-motion rule, are checked in
		// the built chunk (tests/contract/play.test.ts): Vitest loads no CSS.
	});
});

describe('per opener', () => {
	it('drops a bottom offset the next opener does not set', async () => {
		const { mini, control } = await open({ style: '--showfm-bottom-offset: 72px' });
		expect(mini.style.getPropertyValue('--showfm-bottom-offset')).toBe('72px');
		await press(control('Close player and stop playback')!);
		const other = await open({ episode: '22222222-2222-4333-8444-555555555555' });
		expect(other.mini).toBe(mini);
		expect(mini.style.getPropertyValue('--showfm-bottom-offset')).toBe('');
	});

	it("takes the opener's own strings for its keys and the player's", async () => {
		const host = document.createElement('showfm-play');
		host.setAttribute('api', API);
		host.setAttribute('episode', EPISODE_ID);
		(host as HTMLElement & { strings?: unknown }).strings = {
			closePlayer: 'Stop listening',
			back15: 'Back a bit'
		};
		document.body.append(host);
		await vi.waitFor(() => expect(host.shadowRoot?.querySelector('[data-play]')).toBeTruthy(), {
			timeout: 10_000
		});
		await press(host.shadowRoot!.querySelector<HTMLElement>('[data-play]')!);
		const root = await vi.waitFor(() => {
			const found = document.querySelector('showfm-mini-player')?.shadowRoot;
			expect(found?.querySelector('section')).toBeTruthy();
			return found!;
		});
		expect(root.querySelector('[aria-label="Stop listening"]')).not.toBeNull();
		expect(root.querySelector('[aria-label="Back a bit"]')).not.toBeNull();
		expect(root.querySelector('[aria-label="Collapse player"]')).not.toBeNull();
	});
});

describe('an episode of unknown length', () => {
	it('shows no time left rather than " left", in every language', async () => {
		api.payload = {
			audio: { url: HOSTED_AUDIO, content_type: 'audio/mpeg', duration_seconds: null }
		};
		media.duration = Number.NaN;
		for (const lang of ['en', 'de', 'fr']) {
			const { root, control } = await open({ lang });
			expect(root.querySelector('.time')!.textContent, lang).toBe('');
			const collapse = control(
				lang === 'en'
					? 'Collapse player'
					: lang === 'de'
						? 'Player verkleinern'
						: 'Réduire le lecteur'
			)!;
			await press(collapse);
			expect(root.querySelector('.time')!.textContent, lang).toBe('');
			// The next language's button plays the same episode afresh.
			sharedAudio().pause();
			document.body.innerHTML = '';
			await settle();
		}
	});
});

describe('the phone sheet', () => {
	it('Expand opens a modal sheet with focus inside; Tab stays in it; Escape closes it', async () => {
		viewport({ phone: true });
		const { mini, root, section, control } = await open();
		await press(control('Expand player')!);
		const sheet = section()!;
		expect(sheet.getAttribute('role')).toBe('dialog');
		expect(sheet.getAttribute('aria-modal')).toBe('true');
		expect(sheet.getAttribute('aria-label')).toBe('Audio player: Episode One');
		expect(root.querySelector('.backdrop')).not.toBeNull();
		expect(deepActive()).toBe(control('Collapse player'));
		expect(await axe(mini, AXE)).toHaveNoViolations();
		// Tab from the last control wraps to the first, and back.
		const controls = [...sheet.querySelectorAll<HTMLElement>('button, input, a[href]')];
		controls.at(-1)!.focus();
		sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
		expect(deepActive()).toBe(controls[0]);
		sheet.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })
		);
		expect(deepActive()).toBe(controls.at(-1));
		sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await settle();
		expect(section()!.getAttribute('role')).toBe('region');
		expect(root.querySelector('.backdrop')).toBeNull();
		expect(deepActive()).toBe(control('Expand player'));
	});

	it("the sheet's Collapse makes the pill; the pill's Expand brings back the phone bar", async () => {
		viewport({ phone: true });
		const { section, control } = await open();
		await press(control('Expand player')!);
		await press(control('Collapse player')!);
		expect(section()!.classList.contains('pill')).toBe(true);
		await press(control('Expand player')!);
		expect(section()!.classList.contains('pill')).toBe(false);
		// The phone bar's own Expand.
		expect(deepActive()).toBe(control('Expand player'));
	});
});

describe('the transcript toggle (design page 3.3)', () => {
	const VTT = 'https://m.cdn.media/test-signal/episode-one.vtt';
	const withTranscript = () => (api.payload = { transcript: { url: VTT, type: 'text/vtt' } });
	const toggle = (root: ShadowRoot) => root.querySelector<HTMLButtonElement>('button.tr') ?? null;
	const panel = (root: ShadowRoot) => root.querySelector('showfm-transcript');

	it('opens the transcript above the bar, next to the speed, and closes it again', async () => {
		withTranscript();
		const { mini, root } = await open();
		const button = toggle(root)!;
		expect(button.textContent).toBe('Transcript');
		expect(button).toHaveAttribute('aria-expanded', 'false');
		expect(button.previousElementSibling).toBe(
			root.querySelector('[aria-label="Playback speed, currently 1×"]')
		);
		expect(panel(root)).toBeNull();
		expect(await axe(mini, AXE)).toHaveNoViolations();
		await press(button);
		expect(button).toHaveAttribute('aria-expanded', 'true');
		expect(panel(root)!.className).toBe('panel');
		await press(button);
		expect(panel(root)).toBeNull();
	});

	it('is not offered without a transcript, or for media off show.fm (design page 9)', async () => {
		const { root } = await open();
		expect(toggle(root)).toBeNull();
		clearPage();
		resetPage();
		api.payload = { transcript: { url: 'https://other.example.test/one.vtt' } };
		const external = await open();
		expect(toggle(external.root)).toBeNull();
	});

	it('goes in the phone sheet, and away when the player collapses', async () => {
		withTranscript();
		viewport({ phone: true });
		const { root, control } = await open();
		await press(control('Expand player')!);
		await press(toggle(root)!);
		expect(panel(root)!.className).toBe('panel in-sheet');
		await press(control('Collapse player')!);
		expect(panel(root)).toBeNull();
	});

	it('follows the shared audio, whoever started it', async () => {
		withTranscript();
		const { defineShowfmTranscript } = await import('../transcript-element');
		defineShowfmTranscript();
		const vtt =
			'WEBVTT\n\n00:00.000 --> 00:05.000\n<v Maya>Hello there.</v>\n\n00:05.000 --> 00:09.000\n<v Tom>Hi.</v>\n';
		vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
			String(input) === VTT ? new Response(vtt) : fetchMock(input)
		);
		const { root } = await open();
		await press(toggle(root)!);
		const transcript = panel(root) as HTMLElement;
		await vi.waitFor(
			() => expect(transcript.shadowRoot?.querySelectorAll('.line')).toHaveLength(2),
			{ timeout: 10_000 }
		);
		sharedAudio().currentTime = 6;
		await settle();
		expect(
			transcript.shadowRoot!.querySelector<HTMLElement>('.line[aria-current="true"]')!.dataset.i
		).toBe('1');
	});
});

describe('suspended mid-listen (design page 5)', () => {
	it('stops, keeps the title and artwork, and leaves only Close', async () => {
		const { mini, root, section, spoken } = await open();
		api.recheck = 403;
		mediaEvent(sharedAudio(), 'error');
		await vi.waitFor(() => expect(section()!.classList.contains('msg')).toBe(true));
		expect(root.querySelector('.message')!.textContent).toBe(
			'This show isn’t available right now.'
		);
		expect(root.querySelector('.title')!.textContent).toBe('Episode One');
		expect(root.querySelector('img.art')).not.toBeNull();
		expect([...root.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([
			'Close player and stop playback'
		]);
		expect(spoken()).toBe('This show isn’t available right now.');
		expect(sharedAudio().paused).toBe(true);
		expect(await axe(mini, AXE)).toHaveNoViolations();
	});

	it('collapsed when it happens: Play becomes an info mark, Expand becomes Close', async () => {
		const { mini, root, section, control } = await open();
		await press(control('Collapse player')!);
		api.recheck = 403;
		mediaEvent(sharedAudio(), 'error');
		await vi.waitFor(() => expect(section()!.classList.contains('msg')).toBe(true));
		expect(section()!.classList.contains('pill')).toBe(true);
		const mark = root.querySelector('.info')!;
		expect(mark.getAttribute('role')).toBe('img');
		expect(mark.getAttribute('aria-label')).toBe('This show isn’t available right now.');
		expect(root.querySelector('.time')!.textContent).toBe('This show isn’t available right now.');
		expect(root.querySelector('[data-play], [data-expand]')).toBeNull();
		expect(control('Close player and stop playback')).not.toBeNull();
		expect(await axe(mini, AXE)).toHaveNoViolations();
	});
});

describe('"Powered by show.fm" (decision 3)', () => {
	it('goes in the mini-player when the page has only play buttons', async () => {
		const { root } = await open();
		const credit = root.querySelector<HTMLAnchorElement>('.credit')!;
		expect(credit.textContent).toBe('Powered by show.fm');
		expect(credit.href).toBe('https://show.fm/?ref=player');
	});

	it('stays on an embed above it that shows it, and is off for credit="off"', async () => {
		const list = document.createElement('showfm-episodes');
		list.setAttribute('api', API);
		list.setAttribute('podcast', 'the-long-table');
		document.body.append(list);
		await vi.waitFor(() => expect(list.shadowRoot?.querySelector('.powered-by')).toBeTruthy(), {
			timeout: 10_000
		});
		const { root } = await open();
		expect(root.querySelector('.credit')).toBeNull();
		list.remove();
		await settle();
		expect(root.querySelector('.credit')).not.toBeNull();
	});

	it('stays on for credit="off" when the show cannot hide it', async () => {
		const { root } = await open({ credit: 'off' });
		expect(root.querySelector('.credit')).not.toBeNull();
	});

	it('is off for credit="off" when the show may hide it, or on the WordPress plugin', async () => {
		api.branded = false;
		const { root } = await open({ credit: 'off' });
		expect(root.querySelector('.credit')).toBeNull();
		document.body.innerHTML = '';
		delete (globalThis as unknown as Record<symbol, unknown>)[
			Symbol.for('showfm.page-audio-controller.v1')
		];
		api.branded = true;
		const plugin = await open({ credit: 'off', platform: 'wordpress' });
		expect(plugin.root.querySelector('.credit')).toBeNull();
	});
});

// ── <showfm-player mini-player="on"> (EMB-7) ──────────────────────────
describe('a player with mini-player="on"', () => {
	/** IntersectionObservers the mini-player made: the tests scroll by calling them. */
	let observers: { callback: IntersectionObserverCallback; target?: Element; live: boolean }[];
	beforeEach(() => {
		observers = [];
		vi.stubGlobal(
			'IntersectionObserver',
			class {
				record: (typeof observers)[number];
				constructor(callback: IntersectionObserverCallback) {
					this.record = { callback, live: true };
					observers.push(this.record);
				}
				observe(target: Element) {
					this.record.target = target;
					// As a browser does: once at the start, in view.
					this.record.callback(
						[{ isIntersecting: true, target } as IntersectionObserverEntry],
						this as unknown as IntersectionObserver
					);
				}
				disconnect() {
					this.record.live = false;
				}
			}
		);
	});
	async function scroll(target: Element, inView: boolean) {
		for (const observer of observers.filter((o) => o.live && o.target === target)) {
			observer.callback(
				[{ isIntersecting: inView, target } as IntersectionObserverEntry],
				{} as IntersectionObserver
			);
		}
		await settle();
	}

	/**
	 * A stand-in for <showfm-player>: its own audio in a shadow root, attached
	 * to the controller as PlayerCore attaches it, and the event PlayerCore
	 * sends on every play.
	 */
	function addPlayer(attributes: Record<string, string> = { 'mini-player': 'on' }, wrap = false) {
		const player = document.createElement('showfm-player');
		player.id = 'player';
		for (const [name, value] of Object.entries(attributes)) player.setAttribute(name, value);
		const root = player.attachShadow({ mode: 'open' });
		const card = document.createElement('div');
		const audio = document.createElement('audio');
		audio.src = HOSTED_AUDIO;
		root.append(card, audio);
		if (wrap) {
			// The site's own web component around the player.
			const site = document.createElement('site-card');
			site.attachShadow({ mode: 'open' }).append(player);
			document.body.prepend(site);
		} else {
			document.body.prepend(player);
		}
		const detach = pageController().attach(audio, audio, {
			...payload(),
			transcript: { url: 'https://m.cdn.media/test-signal/transcript.vtt' },
			podcastTitle: 'Test Signal',
			artworkUrl: null,
			accent: '#0ea5e9',
			theme: 'dark',
			credit: false
		});
		const play = async () => {
			await audio.play();
			card.dispatchEvent(
				new CustomEvent('showfm:mini-player', { bubbles: true, composed: true, detail: audio })
			);
			await settle();
		};
		return { player, audio, play, detach };
	}
	async function miniPlayer() {
		return vi.waitFor(
			() => {
				const found = document.querySelector('showfm-mini-player') as Mini | null;
				expect(found?.shadowRoot).toBeTruthy();
				return found!;
			},
			{ timeout: 10_000 }
		);
	}

	it('takes over the playing audio once the player scrolls out of view', async () => {
		const { player, audio, play } = addPlayer();
		await play();
		const mini = await miniPlayer();
		// In view: watched, not opened.
		expect(mini.shadowRoot.querySelector('section')).toBeNull();
		await scroll(player, false);
		const root = mini.shadowRoot;
		expect(root.querySelector('section')).not.toBeNull();
		expect(root.querySelector('.title')!.textContent).toBe('Episode One');
		expect(root.querySelector('.sub')!.textContent).toContain('S2 · E4');
		// The same audio, not the page's shared one: nothing restarts.
		expect(pageController().sharedState()).toBeNull();
		expect(
			(mini as Mini & { showfmFollowing?: { audio: HTMLAudioElement } }).showfmFollowing?.audio
		).toBe(audio);
		expect(audio.paused).toBe(false);
		// Its controls drive the player's audio.
		root.querySelector<HTMLButtonElement>('[aria-label="Pause: Episode One"]')!.click();
		await settle();
		expect(audio.paused).toBe(true);
		// The transcript toggle, since the audio and VTT are on show.fm.
		expect(root.querySelector('.tr')).not.toBeNull();
		expect(await axe(mini, AXE)).toHaveNoViolations();
	});

	it('does not open for a paused player, nor while it is in view', async () => {
		const { player, audio, play } = addPlayer();
		await play();
		const mini = await miniPlayer();
		await scroll(player, true);
		expect(mini.shadowRoot.querySelector('section')).toBeNull();
		audio.pause();
		await scroll(player, false);
		expect(mini.shadowRoot.querySelector('section')).toBeNull();
	});

	it('is off by default: no mini-player for a player without the attribute', async () => {
		const { player, play } = addPlayer({});
		await play();
		await scroll(player, false);
		expect(document.querySelector('showfm-mini-player')).toBeNull();
	});

	it('takes mini-player-position and the hooks from the player', async () => {
		const { player, play } = addPlayer({ 'mini-player': 'on', 'mini-player-position': 'left' });
		player.style.setProperty('--showfm-bottom-offset', '24px');
		await play();
		const mini = await miniPlayer();
		await scroll(player, false);
		expect(mini.shadowRoot.querySelector('.mini')).toHaveClass('pos-left');
		expect(mini.style.getPropertyValue('--showfm-bottom-offset')).toBe('24px');
	});

	it('one audio at a time: a play button starting takes the mini-player back', async () => {
		const { player, audio, play } = addPlayer();
		await play();
		const mini = await miniPlayer();
		await scroll(player, false);
		const { play: button } = await addButton();
		await press(button());
		// The page's controller paused the player when the button started.
		expect(audio.paused).toBe(true);
		expect(sharedAudio().paused).toBe(false);
		await vi.waitFor(() =>
			expect((mini as Mini & { showfmFollowing?: unknown }).showfmFollowing).toBeNull()
		);
		// The button's episode, on the shared audio.
		expect(pageController().sharedState()!.owner).not.toBe(audio);
		mini.shadowRoot.querySelector<HTMLButtonElement>('[aria-label="Pause: Episode One"]')!.click();
		await settle();
		expect(sharedAudio().paused).toBe(true);
	});

	it('finds the player inside a site’s own shadow root', async () => {
		const { player, audio, play } = addPlayer({ 'mini-player': 'on' }, true);
		await play();
		const mini = await miniPlayer();
		await scroll(player, false);
		expect(mini.shadowRoot.querySelector('section')).not.toBeNull();
		expect(
			(mini as Mini & { showfmFollowing?: { audio: HTMLAudioElement } }).showfmFollowing?.audio
		).toBe(audio);
	});

	it('closes when the player it took over goes, and stops watching it', async () => {
		const { player, play, detach } = addPlayer();
		await play();
		const mini = await miniPlayer();
		await scroll(player, false);
		expect(mini.shadowRoot.querySelector('section')).not.toBeNull();
		// The player leaves the page (its audio detaches from the controller).
		player.remove();
		detach();
		await settle();
		expect(mini.shadowRoot.querySelector('section')).toBeNull();
		expect(observers.every((observer) => !observer.live)).toBe(true);
	});

	it('stops watching a player that leaves the page before any hand-off', async () => {
		const { player, play, detach } = addPlayer();
		await play();
		await miniPlayer();
		expect(observers.some((observer) => observer.live)).toBe(true);
		player.remove();
		detach();
		await settle();
		expect(observers.every((observer) => !observer.live)).toBe(true);
	});

	it('reads mini-player at hand-off: taking it away after play stops the hand-off', async () => {
		const { player, play } = addPlayer();
		await play();
		const mini = await miniPlayer();
		player.removeAttribute('mini-player');
		await scroll(player, false);
		expect(mini.shadowRoot.querySelector('section')).toBeNull();
		player.setAttribute('mini-player', 'on');
		await scroll(player, false);
		expect(mini.shadowRoot.querySelector('section')).not.toBeNull();
	});

	it('Close stops the player’s audio, and a later play and scroll open it again', async () => {
		const { player, audio, play } = addPlayer();
		await play();
		const mini = await miniPlayer();
		await scroll(player, false);
		mini.shadowRoot.querySelector<HTMLButtonElement>('.close')!.click();
		await settle();
		expect(audio.paused).toBe(true);
		expect(mini.shadowRoot.querySelector('section')).toBeNull();
		await scroll(player, true);
		await play();
		await scroll(player, false);
		expect(mini.shadowRoot.querySelector('section')).not.toBeNull();
	});
});

describe('strings', () => {
	it("speaks the opener's language", async () => {
		const { section, control } = await open({ lang: 'de' });
		expect(section()!.getAttribute('aria-label')).toBe('Läuft gerade');
		expect(control('Player verkleinern')).not.toBeNull();
		expect(control('Player schließen und Wiedergabe beenden')).not.toBeNull();
		expect(control('15 Sekunden zurück')).not.toBeNull();
	});
});
