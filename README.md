# @showfm/embed

The show.fm podcast player as a web component. Drop `<showfm-player>` into any page and it plays an episode from [show.fm](https://show.fm). `<showfm-episodes>` lists a show's episodes, each one playable (see [The episode list](#the-episode-list)). `<showfm-play>` is a play button for one episode, with a mini-player for the page (see [The play button](#the-play-button)). `<showfm-transcript>` is the follow-along transcript (see [The transcript](#the-transcript)). `<showfm-booking>` is a show's booking form, and `<showfm-booking-receipt>` its thank-you message (see [The booking form](#the-booking-form)).

It is the same player that show.fm serves as `/player/v1.js` today. This package is where that player is built and released.

## Use it from the CDN

Load the script once per page, then add a player:

```html
<script async src="https://embed.cdn.media/player/v1.js"></script>

<showfm-player
	episode="11111111-2222-4333-8444-555555555555"
	style="display:block;min-height:291px"
>
	<a href="https://show.fm/your-show/e/your-episode">Listen to Your Episode on show.fm</a>
</showfm-player>
```

- The link inside the element is the fallback. It shows before the script loads, without JavaScript, and if the episode cannot be played. See [Fallback markup](#fallback-markup) for the full form.
- The inline `min-height` reserves the player's height before the script loads, so the page does not jump. Use the value for your size and branding from [the height contract](#the-height-contract).
- The embed code builder in show.fm writes all of this for you.

`<podcasterplus-player>` is the player's old name. It is still registered, with the same attributes, so embeds pasted before the rename keep working.

## Use it from npm

```sh
npm install @showfm/embed
```

### Any framework (custom element)

Importing the package registers the elements, exactly as the CDN script does:

```js
import '@showfm/embed';
```

The package root also exports the player's pure helpers and the height contract:

```js
import { PLAYER_MIN_HEIGHTS, IFRAME_HEIGHTS } from '@showfm/embed';
```

Importing the root is safe in Node, SSR and workers: it only registers the elements where `customElements` exists. For code that never runs in a browser, `@showfm/embed/server` exports the same helpers and constants with no side effects and no DOM use at all:

```js
import { PLAYER_MIN_HEIGHTS, renderEpisodeHTML } from '@showfm/embed/server';
```

Besides the height contract, both entries export:

- `renderEpisodeHTML`, `renderEpisodeListHTML`, `renderTranscriptHTML`, `episodeJsonLd` and `serializeJsonLd`: see [Fallback markup](#fallback-markup).
- `apiGet`, the public API client the elements use. It returns a typed status (`ok`, `not-modified`, `not-found`, `unavailable`, `rate-limited` or `error`) and never throws. Pass `etag` from a server to get `not-modified` back; in a browser the HTTP cache already revalidates.
- `parseVtt` and its helpers (`activeCueIndex`, `activeWordIndex`, `matchingCueIndexes` and others): a tolerant WebVTT parser that runs in linear time.
- `STRING_TABLES`, `resolveStrings` and `formatString`: the elements' strings.
- `isShowfmMediaUrl` and `canOfferTranscript`: whether media is on a show.fm host.

### Svelte 5

`@showfm/embed/svelte` ships the player as Svelte source. Render `PlayerCore` directly with episode data you already have. Nothing is registered as a custom element.

```svelte
<script>
	import { PlayerCore } from '@showfm/embed/svelte';
	let { episode } = $props();
</script>

<PlayerCore {episode} size="compact" />
```

It ships the booking form and its thank-you message too: see [The booking form in Svelte](#the-booking-form-in-svelte).

### TypeScript and JSX

The root entry types `document.querySelector('showfm-player')`. For JSX, load the typings for your framework once, for example in a `.d.ts` file:

```ts
import type {} from '@showfm/embed/jsx-react'; // or jsx-preact, jsx-solid
```

Then `<showfm-player episode="..." size="compact" />`, `<showfm-episodes podcast="..." layout="grid" />`, `<showfm-play episode="..." variant="icon" />`, `<showfm-transcript for="..." />`, `<showfm-booking link="..." />` and `<showfm-booking-receipt />` type-check, including the attribute values. The two booking events are typed for `addEventListener`.

The package also ships a [Custom Elements Manifest](https://custom-elements-manifest.open-wc.org/) (`custom-elements.json`) for editors and tools. [docs/elements.md](docs/elements.md) is the same reference as Markdown, generated from it: every element's attributes, events, slots, CSS custom properties and parts. The repository's [`llms.txt`](llms.txt) sums up the elements for AI assistants.

### The classic script

`@showfm/embed/cdn/v1.js` is the same file the CDN serves, if you want to host it yourself. Put `@showfm/embed/cdn/locales/` and `@showfm/embed/cdn/chunks/` next to it: `v1.js` loads its German and French strings, the episode list's, the play button's, the transcript's, the video's and the booking form's code from there, and hls.js for the video. Host `@showfm/embed/cdn/THIRD-PARTY-NOTICES.txt` next to it as well: it carries the licences and notices of the third-party code in these files.

## Attributes

| Attribute              | Values                        | Default               | What it does                                                                                                                                |
| ---------------------- | ----------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `episode`              | episode UUID                  |                       | Plays that episode. Wins over `podcast`.                                                                                                    |
| `podcast`              | podcast slug or UUID          |                       | Plays the show's latest released episode.                                                                                                   |
| `theme`                | `auto`, `light`, `dark`       | the show's setting    | Pins the theme. `auto` follows the visitor's colour scheme.                                                                                 |
| `size`                 | `standard`, `compact`         | `standard`            | Player size.                                                                                                                                |
| `accent`               | hex colour, such as `#0ea5e9` | the show's colour     | Pins the accent. It is adjusted, if needed, to meet contrast rules.                                                                         |
| `wave`                 | `true`, `false`               | the show's setting    | Pins the waveform on or off. Off shows a plain progress bar.                                                                                |
| `api`                  | URL                           | `https://api.show.fm` | API origin. For development and testing only.                                                                                               |
| `heading-level`        | `2` to `6`                    | none                  | Wraps the episode title in a heading of that level. Without it the title is a link and no heading is emitted.                               |
| `credit`               | `auto`, `on`, `off`           | `auto`                | The "Powered by show.fm" footer. See [The credit](#the-credit).                                                                             |
| `load`                 | `click`                       |                       | Draws a facade and requests nothing until it is pressed. See [Load on click](#load-on-click).                                               |
| `transcript`           | `on`, `open`, `reader`        | none                  | A Transcript button that opens the follow-along transcript under the player. `open` opens it at once. `reader` opens a full-screen reader.  |
| `speaker-photos`       | `on`, `off`                   | `on`                  | The reader shows speakers' photos. `off` shows their initials. See [The transcript reader](#the-transcript-reader).                         |
| `mini-player`          | `on`, `off`                   | `off`                 | The page's mini-player takes over when the player scrolls out of view. See [The mini-player option](#the-mini-player-option).               |
| `mini-player-position` | `left`, `right`               | `right`               | The corner the collapsed mini-player sits in, when this player opens it.                                                                    |
| `platform`             | `wordpress`                   | none                  | For the show.fm WordPress plugin only. See [The credit](#the-credit).                                                                       |
| `lang`                 | language tag                  | `<html lang>`         | The language of the player's own strings. See [Strings and languages](#strings-and-languages).                                              |
| `strings`              | JSON object                   | none                  | Overrides for the player's own strings, by key. Usually set as the `strings` property. See [Strings and languages](#strings-and-languages). |

Set `episode` or `podcast`. With neither, the player shows its fallback.

### What a visitor sees when an episode is not public

- **Not found (404).** Scheduled, unpublished, deleted and unknown episodes all get the same answer from the API, so they look the same on the page: the element renders nothing and gives back its reserved height, and its fallback link is hidden with it. Nothing about a schedule can leak. When the tab becomes visible again the element checks once more, so a page left open still shows the episode once it is published. It never polls.
- **Suspended show (403).** The player shows "This show isn't available right now." with no actions.
- **Anything else** (a server error, rate limiting, no network). The player shows "This episode can’t be played right now." and the fallback link.

### More than one embed on a page

- Only one plays at a time. Pressing play on one pauses the others.
- "Powered by show.fm" shows once per page, on the first embed (in page order) that shows it. The others render at their unbranded height, inside the space their snippet reserved, so the page does not move.

### The credit

"Powered by show.fm" follows the show's plan, as the public API resolves it: `branding.show_powered_by` is `false` only for a show whose plan includes branding removal and that has turned the credit off. Every element follows the same rule:

- `auto` (the default) and `off` hide the credit only when the payload allows it, except with `platform="wordpress"` (below). `credit="off"` on a show without branding removal still shows it.
- With no payload (the episode or list could not load) the credit shows. While an element is loading it holds the decision, so the credit does not jump to a later embed and back.
- `on` always shows it.
- `platform="wordpress"` is for the show.fm WordPress plugin only. The plugin passes `credit="off"` unless the site owner opts in, because a credit that ships in plugin code must be opt-in (WordPress.org guideline 10). With it, `credit="off"` hides the credit for any show.
- It still shows once per page: on the first embed that shows it. On a page with only play buttons it is in the mini-player, or, when the buttons have `mini-player="off"`, beside the first button.

### Audio hosted elsewhere

When an episode's audio is not on a show.fm media host (`m.cdn.media` or `media.podcasterplus.com`), it still plays, but there is no Download button and no transcript is offered. No other environment's host is built in: for staging or testing, a page can add hosts with `window.showfmMediaHosts = ['media.example.test']`, set before the elements load.

The player's colours, font and corners follow the [styling hooks](#styling-hooks). Its parts can also be styled with `::part()`: `container`, `artwork`, `title`, `subtitle`, `controls`, `play`, `seek`, `rate`, `mute`, `share`, `download`, `transcript`, `footer` and `error`.

### The transcript option

With `transcript="on"`, the standard player has a Transcript button next to the speed button. Pressing it opens the follow-along transcript under the controls: the player grows downwards by 395px (340px of text and the search row), and "Powered by" moves under the transcript. `transcript="open"` opens it at once. It is the same transcript as [`<showfm-transcript>`](#the-transcript), following this player.

- The button is offered only when the episode has a transcript and both the audio and the transcript are on a show.fm media host. The compact player has none.
- The transcript's code loads when it is first opened, not before. The player mounts it itself, so it works from `@showfm/embed/svelte` too (`<PlayerCore transcript="on" />`), where no elements are registered; there the code is a dynamic import.
- The transcript follows the element it is in, and takes its colours from it.
- Embed snippets reserve the closed player's height; an open transcript adds to it. For a fixed height, use the iframe's transcript variant.

### The transcript reader

With `transcript="reader"`, the Transcript button opens the transcript as a full-screen reader instead of a panel: the player moves to the top in its compact layout, with the episode's title, a search field and the follow-along text under it (the listen page design, frames 2d and 2e). It is the same transcript, with search, word-by-word highlighting, a click to seek and "Back to now".

```html
<showfm-player id="player" episode="..." transcript="reader"></showfm-player>
<button type="button" onclick="document.getElementById('player').openTranscript()">
	Read the transcript
</button>
```

- **One player.** The reader holds the player itself, not a copy: the audio plays on through opening and closing, and there is only ever one `<audio>` element.
- **A modal dialog.** The rest of the page is inert and does not scroll behind it. Escape closes it (after clearing a search, if one is typed), and so does its Close button, which takes focus when it opens. On close, focus goes back to whatever opened it.
- **Your own button.** `openTranscript()` opens it from a button of your own and returns `true`, or `false` when the player is not ready or offers no transcript (the episode has none, or its audio or transcript is not on show.fm), so you can link to the transcript file instead. The player fires `showfm:transcript-close` (bubbles, composed) after focus has gone back. With `on` or `open`, `openTranscript()` opens the panel. The method is there once the element has connected, a moment after it is added to the page, so call it from a click or another later event.
- **Speaker photos.** Each speaker's first line in a turn shows their photo from the episode's credits (the API's `people[].photo_url`, matched by name), or their initials when there is none or it fails to load. `speaker-photos="off"` shows initials for everyone. Only the reader shows them; the panel does not.
- **The header** reads "Transcript" over the season, the episode number and the title. When the title already carries the numbering, the title stands alone.
- **Older browsers.** A browser without a modal `<dialog>` (Safari before 15.4, Firefox before 98) gets the transcript under the player, as with `on`.
- **Not in an iframe.** A reader cannot cover the page from inside an iframe, so use the element. The iframe keeps `?transcript=open`.
- From Svelte: `<PlayerCore bind:this={player} transcript="reader" ontranscriptclose={...} />`, then `player.openTranscript()`. `speakerPhotos={false}` is the attribute's `off`.

### The mini-player option

With `mini-player="on"`, when the visitor scrolls the player out of view while it plays, the page's [mini-player](#the-mini-player) takes over. It drives the player's own audio, so nothing restarts or loads again, and the visitor keeps seek, skip, speed, the time left and the Transcript button. It is off by default.

- It opens only while the player plays: a paused player that scrolls away stays where it is. `mini-player` is read again at that moment, so taking it away stops the hand-off. Scrolling back to the player leaves the mini-player open; both control the same audio. Close stops it.
- One audio plays at a time, as always: a list or a play button starting takes the mini-player over, and pauses the player.
- `mini-player-position` and the [styling hooks](#styling-hooks) set on the player reach the mini-player, as they do from a list.
- The iframe pages leave it off: a mini-player cannot leave a frame.

### Video

When an episode has a video, the standard player plays it. Nothing changes on the page: the same element, the same attributes and the same reserved height. An episode without one, and every compact player, is the audio player as before.

- **The layout.** The picture fills the top of the player (190px, or 169px without "Powered by"), letterboxed on black, with the compact controls under it, so the player keeps the [height contract](#the-height-contract). Download, Share and More sit on the picture, with the video's own buttons.
- **Before play.** The poster shows (the episode's artwork if the video has none). Nothing else loads, and nothing plays by itself.
- **Playing.** Safari and iOS play the video's HLS themselves. Other browsers play it with [hls.js](https://github.com/video-dev/hls.js), which the player loads from next to itself on the first press of Play (about 180 kB gzipped), never before and never for audio. Chrome and Edge play HLS too, but without its captions or its choice of quality, so they get hls.js as well.
- **Controls.** Play, seek, skip, speed and mute drive the video as they drive the audio, with the same keys, and a click on the picture plays or pauses. On the picture:
  - **Captions**, when the video has them. Off by default. The choice is remembered for the next video on the same site (see [Privacy](#privacy)).
  - **Quality**: Auto, or one of the video's sizes. Safari picks the size itself, so it has no menu.
  - **Picture in picture**, where the browser offers it.
  - **Full screen**: the whole player, controls included. On an iPhone, the system's own player.
  - **Transcript**, with `transcript="reader"`: it opens the reader, as on the audio player, and focus comes back to it when the reader closes.
- **When the video cannot play** (its playlist does not load, or the browser can play neither HLS nor hls.js), the player plays the episode's audio instead, from the same point, and says so where the show's name and date were, and to screen readers: "The video can't play right now. Here's the audio." The play counts as before.
- **The transcript.** Captions take the place of the transcript under the player, so `transcript="on"` and `"open"` offer no panel with a video. `transcript="reader"` still opens the reader, from the Transcript button on the picture.
- **In an iframe**, Full screen and Picture in picture need `allow="fullscreen; picture-in-picture"` on the `<iframe>`. Without it the buttons are not offered.
- **A Content Security Policy** must allow the video's host in `connect-src` and `media-src` (hls.js fetches the playlist and its segments), `blob:` in `media-src` (hls.js feeds the video through one), and the video's poster host in `img-src`. hls.js runs without a worker, so `worker-src` needs nothing. The rest is in [Content Security Policy](#content-security-policy).
- From Svelte: `<PlayerCore {episode} videoLayout="fluid" />` lets the picture take the player's whole width at the video's own shape, with the controls under it, for a page of your own. The default, `fixed`, is the embed's layout.

### Report this episode

When the episode data carries a report link (`links.report`), every player has a More button (three dots) with "Report this episode" in it: beside Share in the standard player, on the picture with a video, and after the time in the compact player. The link opens show.fm's report form for that episode in a new tab. Without the link there is no More button.

### The episode data

`PlayerCore` takes the public API's episode payload (`GET /v1/episodes/{id}`, the `data` member). The video mode and Report read two fields, both optional:

| Field          | Shape                                                                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `video`        | `{ url, poster_url, width, height, captions }` or `null`: the HLS playlist, its poster (or `null`), its size in pixels, and whether its playlist carries captions |
| `links.report` | the URL of the episode's report form                                                                                                                              |

A URL that is not `http` or `https` is ignored, as with the audio.

## The episode list

`<showfm-episodes>` shows a podcast's episodes as a list or a grid. Each episode plays in place, through the same page audio as the players.

```html
<script async src="https://embed.cdn.media/player/v1.js"></script>

<showfm-episodes
	podcast="99999999-8888-4777-8666-555555555555"
	style="display:block;--showfm-height:640px;min-height:var(--showfm-height)"
>
	<ul>
		<li><a href="https://show.fm/your-show/e/latest">The latest episode</a></li>
		<li><a href="https://show.fm/your-show/e/one-before">The one before</a></li>
	</ul>
</showfm-episodes>
```

- The list of links is the fallback (`renderEpisodeListHTML`). It shows until the list loads and without JavaScript, and search engines follow its links.
- `--showfm-height` reserves the list's height. The list keeps it as its minimum height and grows downwards only, so nothing below it moves when it loads. The embed code builder measures the list and writes the value.
- The list's code is a separate file that `v1.js` adds from `chunks/` next to itself the first time a list is on the page, with the page's CSP nonce. What a page's policy must allow for the list is in [Content Security Policy](#content-security-policy). A page without a list never downloads it. From npm it is bundled.

| Attribute              | Values                              | Default               | What it does                                                                                                          |
| ---------------------- | ----------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `podcast`              | podcast UUID or slug                |                       | The show. Prefer the UUID: it survives a slug change.                                                                 |
| `variant`              | `card`, `minimal`                   | `card`                | Card shows artwork and descriptions. Minimal is a quieter text list.                                                  |
| `layout`               | `auto`, `list`, `grid`, `compact`   | `auto`                | `auto` is a grid from 900px wide, else a list. For Card, only when at least half the episodes have their own artwork. |
| `count`                | `1` to `50`                         | `10`                  | Episodes per page. "Load more episodes" fetches the next page.                                                        |
| `season`               | season number                       | every season          | Only this season.                                                                                                     |
| `hide`                 | `trailer`, `bonus`, `trailer,bonus` | none                  | Leaves those episode types out.                                                                                       |
| `descriptions`         | `on`, `off`                         | `on`                  | Episode descriptions. In a list they show two lines, with "More" when they are longer.                                |
| `mini-player`          | `on`, `off`                         | `off`                 | Playing a row opens the page's mini-player (see [The mini-player](#the-mini-player)).                                 |
| `mini-player-position` | `left`, `right`                     | `right`               | The corner the collapsed mini-player sits in, when this list opens it.                                                |
| `heading-level`        | `2` to `6`                          | none                  | Wraps each episode title in a heading of that level. Without it no headings are emitted.                              |
| `credit`               | `auto`, `on`, `off`                 | `auto`                | The "Powered by show.fm" footer. See [The credit](#the-credit). Once per page.                                        |
| `platform`             | `wordpress`                         | none                  | For the show.fm WordPress plugin only. See [The credit](#the-credit).                                                 |
| `load`                 | `click`                             |                       | Requests nothing, not even the list's code, until the facade is pressed. See [Load on click](#load-on-click).         |
| `theme`                | `auto`, `light`, `dark`             | the show's setting    | Pins the theme.                                                                                                       |
| `accent`               | hex colour                          | the show's colour     | Pins the accent.                                                                                                      |
| `api`                  | URL                                 | `https://api.show.fm` | API origin. For development and testing only.                                                                         |
| `lang`                 | language tag                        | `<html lang>`         | The language of the list's own strings.                                                                               |

- A grid narrower than 480px shows as a list. Card and Minimal both have list, grid and compact layouts.
- After "Load more episodes", focus moves to the first new episode. After the last page the list says so.
- One episode plays at a time across the page's lists and players.
- A show with no episodes yet says so. A list that cannot load shows "Episodes can’t be loaded right now." with Retry. A suspended show (403) shows "This show isn’t available right now." with no actions. An unknown or unpublished show (404) renders nothing and gives back the reserved height.
- An episode that cannot be played shows its message in its row, with Retry and a link to show.fm. The rest of the list keeps working.
- The parts are `card` (each episode), `title`, `play`, `footer` and `error`.

### The list's transcript

The playing or paused row has a Transcript button when the episode has a transcript and both its audio and the transcript are on a show.fm media host. External audio gets none. It is on by default, with no attribute: the design names none.

- In a list it opens the follow-along [transcript](#the-transcript) inside the row, under the waveform (300px of text). Pressing the button again closes it.
- In a grid a card cannot grow, so it opens as a full-width panel under the playing card's row, and the rows below move down. Its header names the episode and has a Close button, which returns focus to the card's Transcript button.
- The compact layout has no room for it: there the mini-player's Transcript button is the way to it.
- It follows what the list plays and takes the list's colours. It closes when its row stops playing; if focus was inside it, focus moves to the row's play button.
- The transcript's code loads when one is first opened.

## The play button

`<showfm-play>` plays one episode from a button. Every button on the page plays through the same page audio as the players and lists, so pressing one pauses the rest.

```html
<script async src="https://embed.cdn.media/player/v1.js"></script>

<showfm-play episode="11111111-2222-4333-8444-555555555555">
	<a href="https://show.fm/your-show/e/your-episode">Your Episode</a>
	<audio controls preload="none" src="https://m.cdn.media/..." aria-label="Your Episode"></audio>
</showfm-play>
```

- The link and the audio control are the fallback (`renderEpisodeHTML`, the same markup as the player's). They show until the button loads and without JavaScript; with `v1-fallback.css` the link is visually hidden and the line keeps the button's height.
- The button keeps one line of the same height in every state, so only its width changes: 40px for the small size, 48px (label) or 56px (icon) for the large one.
- Its code is a separate file that `v1.js` adds from `chunks/` next to itself the first time a button is on the page, with the page's CSP nonce. What a page's policy must allow for the button is in [Content Security Policy](#content-security-policy). The page's mini-player is in the same file. From npm it is bundled.

| Attribute              | Values                  | Default               | What it does                                                                                                                       |
| ---------------------- | ----------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `episode`              | episode UUID            |                       | Plays that episode. Wins over `podcast`.                                                                                           |
| `podcast`              | podcast slug or UUID    |                       | Plays the show's latest released episode.                                                                                          |
| `variant`              | `icon`, `label`, `link` | `label`               | `icon` is a round button (for a table). `label` shows "Play episode · 52 min" or the time left. `link` is text in a sentence.      |
| `size`                 | `sm`, `lg`              | `sm`                  | `sm` is a 32px icon or a 36px label in a 40px line. `lg` is a 56px icon or a 48px label. The link takes the text around it.        |
| `mini-player`          | `on`, `off`             | `on`                  | The first play opens the page's mini-player. With `off`, visitors can only play and pause, and the button shows the credit itself. |
| `mini-player-position` | `left`, `right`         | `right`               | The corner the collapsed mini-player sits in.                                                                                      |
| `credit`               | `auto`, `on`, `off`     | `auto`                | "Powered by show.fm" in the mini-player. See [The credit](#the-credit). Once per page.                                             |
| `platform`             | `wordpress`             | none                  | For the show.fm WordPress plugin only. See [The credit](#the-credit).                                                              |
| `load`                 | `click`                 |                       | Requests nothing, not even the button's code, until the facade is pressed. See [Load on click](#load-on-click).                    |
| `theme`                | `auto`, `light`, `dark` | the show's setting    | Pins the theme of the button and the mini-player it opens.                                                                         |
| `accent`               | hex colour              | the show's colour     | Pins the accent.                                                                                                                   |
| `api`                  | URL                     | `https://api.show.fm` | API origin. For development and testing only.                                                                                      |
| `lang`                 | language tag            | `<html lang>`         | The language of the button's own strings, and of the mini-player it opens.                                                         |

- The labels: "Play" (small), "Play episode · 52 min" (large), "Listen · 52 min" (link), then "Loading…", "Pause · 38 min left" and "Resume · 38 min left". The accessible name starts with the label and ends with the episode title, such as "Play: The Episode". The button never emits a heading.
- A button and any other button or list row for the same episode show the same state.
- An episode that cannot be played shows "This episode can’t be played right now." with Try again in the button's place; focus moves to Try again when the visitor pressed play. A browser that blocks playback shows "Your browser blocked audio playback." beside the button, which stays ready. A suspended show (403) shows "This show isn’t available right now." with no actions. The icon variant has room for a mark, not a sentence: it shows a quiet info mark named by the message, or a quiet Try again button described by it. An unknown or unpublished episode (404) renders nothing and gives back its line.
- The parts are `play` and `error`.
- A builder that lets people turn the mini-player off should say what that means: the string `miniPlayerOff` ("Visitors can only play and pause.") is in `STRING_TABLES` for that, translated.

### The mini-player

The page has one mini-player. It appears after the first play from a play button (or a list with `mini-player="on"`), at the end of the page's body, and shows whatever the page's shared audio is doing, whoever started it. Players with their own audio pause it as they always have. A player with `mini-player="on"` hands its own audio to it when it scrolls out of view while it plays (see [The mini-player option](#the-mini-player-option)).

- **Desktop:** a bar along the bottom of the window with the artwork, the title, the show and episode number, back 15 seconds, play, forward 30 seconds, the waveform to seek, the speed, Collapse and Close.
- **Collapsed:** a pill in the bottom right corner (or left, with `mini-player-position="left"`) with play, the title and the time left, and Expand. Collapse keeps playing.
- **Phones (640px and under):** a floating 64px bar with the title on one line, play and Expand. Expand opens a sheet with everything, the full title and Share. The sheet is a modal dialog: Tab stays inside it and Escape closes it.
- **Transcript:** for an episode whose audio and transcript are on show.fm, a Transcript button next to the speed opens the follow-along transcript (see [The transcript](#the-transcript)) in a panel above the bar's right end, following the shared audio. On a phone it is in the sheet, under the controls. Without a transcript the waveform takes the button's width.
- **Close** stops playback and hides the mini-player until the next play. Focus goes back to the button that opened it.
- **Suspended mid-listen:** playback stops, the title and artwork stay, the message takes the controls' place and only Close remains.
- **"Powered by show.fm"** shows in the mini-player when no embed above it on the page shows it, so a page with only play buttons still carries it once. Buttons with `mini-player="off"` open no mini-player, so the first of them shows the credit beside itself, in the button's muted text. It never wraps, so the button keeps its 40px line (48px for the large label): where "Powered by show.fm" does not fit, it shows "show.fm", never less, in any font. Where even that leaves too little room, the button's label gives way and ends in an ellipsis ("Pause · 52 min left" is long); the button keeps its full name. The credit is always a link named "Powered by show.fm". Give a button that carries the credit at least about 90px of width with `size="sm"`, or about 130px with `size="lg"` (its icon alone is 56px, its label keeps 60px of padding and icon): below that, the button and "show.fm" can't share one line, so the credit runs past the container's edge rather than wrapping or disappearing.
- `--showfm-bottom-offset` lifts it above a cookie bar or a chat bubble. Set it on the page (`:root`) or on the element that opens the mini-player. The other [styling hooks](#styling-hooks) work the same way: the mini-player takes those of the element that opened it.
- Opening it never moves focus. It says "Now playing: {title}" through a polite live region, and announces pausing, playing, a speed change and a suspended show. Under reduced motion nothing animates.
- While the bar or the pill is there, the `showfm-mini-player` element at the end of the body is as tall as the bar stands from the foot of the window, so the last lines of the page can be scrolled clear of it. An element of the page that takes the focus under the bar, and that the browser shows a focus ring for (`:focus-visible`), is scrolled clear of it when it fits in the room above the bar. An element that something fixed or stuck holds in its place is left alone, in any shadow root: the page is moved and, when the element has not moved with it, put back before the browser draws. Both moves are made at once, also on a page that scrolls smoothly. A focus that comes while a pointer's press on the page is under way moves nothing, a text field included: from the press until its click has been handled, so also for the field that a label or a click's listener gives the focus, and for 300 ms after a release that no click follows. A focus that a script brings when no press is under way is scrolled clear like any other. A press is hidden from the mini-player only on a page whose own listeners on the window, added before the mini-player's, stop both `pointerdown` and `mousedown` there. A focus inside a closed shadow root shows no ring at the root's host, so it is not seen. Closing the mini-player gives the room back.
- From outside, style it with `showfm-mini-player::part(mini-player)`.
- The mini-player keeps playing while the visitor scrolls, not across page loads (unless the site is a single-page app).

## The transcript

`<showfm-transcript>` shows an episode's transcript and follows along: the line being spoken is highlighted, word by word when the transcript has word timings, and the text scrolls with it.

```html
<showfm-player id="episode-player" episode="11111111-2222-4333-8444-555555555555"></showfm-player>

<showfm-transcript
	for="episode-player"
	style="display:block;--showfm-height:377px;min-height:var(--showfm-height)"
></showfm-transcript>
```

What it follows:

- `for="id"`: the `showfm-player` or `showfm-episodes` with that id. With a list, it shows the transcript of the episode the list plays, in the accent and theme the list pinned.
- `episode="uuid"`: that episode's transcript. It follows along whenever that episode plays anywhere on the page, and reads as text otherwise. With `for` as well, only when that element plays it.
- Neither: whatever plays on the page. Until something plays it says "Play an episode to follow its transcript here."
- Changing `episode` or `for` starts afresh: a removed `episode`, or a `for` naming an element that has not played yet, shows nothing from before.

What the visitor can do:

- Click a line, or its timestamp, to play from there. The timestamp is the line's one button, named "Jump to 14 minutes 2 seconds, Tom", so the transcript is not hundreds of tab stops.
- Search it, ignoring case and accents. "3 of 12" says which match is active; the arrows, Enter and Shift+Enter move between matches, and Escape or the clear button ends the search. Matches are amber; the active one is ringed.
- Scroll away from the line being spoken, with the mouse, touch or keyboard. Following stops, and "Back to now · 14:02" (with an arrow towards it) brings it back. Searching stops following too.

How it behaves:

- Every attribute is live: change `episode`, `for` or `api` and it loads or follows afresh (an answer for the old value never lands); change `height`, `heading-level`, `theme`, `accent` or `lang` and it redraws. Removing `load="click"` before it has loaded loads it, as `showfm.load()` would.
- It keeps its height in every state: the search row (55px) over a text area of `height` pixels (320 by default), inside a 1px border, 377px in all. Loading shows a skeleton, and the search field is read-only (marked `aria-disabled`, so it keeps focus) until the text arrives.
- In a box under 400px wide (a sidebar) the timestamp moves onto the speaker line and the text takes the full width.
- Speaker names come from the transcript's voice tags and show when the speaker changes. Unlabelled speakers ("Speaker A") show no name.
- A transcript without word timings highlights whole lines. So does one whose timings no longer match the audio (a word outside its line, or lines that run past the end of the audio), which happens when the audio is replaced after transcription.
- Long transcripts stay light: only the lines near the one in view are in the page, plus the line being spoken and the active match. A 15,000-word transcript keeps well under 300 lines in the DOM.
- Nothing in it is a live region except the search count, so a screen reader is not interrupted by every word, nor by its loading, error or suspended messages. (A transcript that a `load="click"` press loaded says so once: see [Load on click](#load-on-click).) In a card under 400px wide the search field has a row to itself, and the count and its buttons go under it. The line being spoken has `aria-current`. When the area under the search row changes (Try again, a new episode, a suspended show) and focus was in it, focus moves to what replaces it rather than to the page.
- Under reduced motion it jumps to the line instead of scrolling smoothly. Nothing animates.
- The transcript is offered only when the audio and the WebVTT are both on a show.fm media host. Otherwise, with `episode` the element renders nothing; following, it says "There’s no transcript for this episode."
- If the transcript cannot load it says so, with Try again; playback is not affected. A suspended show shows "This show isn’t available right now." An unknown or unpublished `episode` (404) renders nothing and gives back its reserved height.

| Attribute       | Values                  | Default               | What it does                                                                                                                                |
| --------------- | ----------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `episode`       | episode UUID            |                       | That episode's transcript.                                                                                                                  |
| `for`           | element id              |                       | Follows what that player or list plays.                                                                                                     |
| `height`        | `120` to `2000`         | `320`                 | Height of the text area in pixels.                                                                                                          |
| `heading-level` | `2` to `6`              | none                  | Makes the name "Transcript" a heading of that level. Without it no heading is emitted.                                                      |
| `load`          | `click`                 |                       | Requests nothing, not even the transcript's code, until its facade is pressed or `showfm.load()` runs. See [Load on click](#load-on-click). |
| `theme`         | `auto`, `light`, `dark` | the show's setting    | Pins the theme.                                                                                                                             |
| `accent`        | hex colour              | the show's colour     | Pins the accent.                                                                                                                            |
| `api`           | URL                     | `https://api.show.fm` | API origin. For development and testing only.                                                                                               |
| `lang`          | language tag            | `<html lang>`         | The language of the transcript's own strings.                                                                                               |

- The transcript's code is a separate file that `v1.js` adds from `chunks/` the first time a transcript is on the page (or a player's transcript is opened). A page without one never downloads it.
- Put the transcript as text inside the element (`renderTranscriptHTML`) so search engines and visitors without JavaScript can read it. It scrolls inside `--showfm-height` until the element upgrades.
- The part is `card`, the panel.

## The booking form

`<showfm-booking>` puts a show's booking link on your page. A guest picks a day and a time, answers the link's questions and sends a request to the host, without leaving your site. `<showfm-booking-receipt>` is the thank-you message for the page a show sends its guests to afterwards (see [The thank-you message](#the-thank-you-message)).

```html
<script async src="https://embed.cdn.media/player/v1.js"></script>

<showfm-booking link="your-show/guest-interview">
	<a href="https://book.show.fm/your-show/guest-interview">Book a time on show.fm</a>
</showfm-booking>
```

- `link` is the booking page's address (`https://book.show.fm/your-show/guest-interview`) or its last two parts.
- The link inside the element is the fallback. It shows before the script loads and without JavaScript.
- The form's code loads the first time one is on the page (a chunk next to `v1.js`, under 43 kB gzipped). A page with no booking element loads none of it.
- With `load="click"` the form waits: it loads no code and asks the booking host nothing, and shows its fallback, until `showfm.load()` runs. It has no facade to press: see [Load on click](#load-on-click).
- On a page with a Content Security Policy, the form needs the booking host allowed: see [Content Security Policy](#content-security-policy).

What the guest does:

- Picks a day in a month calendar, then a time. Times are in the guest's own time zone, which they can change; a 12 or 24 hour switch rewrites every time shown.
- Fills in their name and email, the phone number when the link asks for one, and the link's own questions: text, long text, a choice from a list, or a tick box. A link can also ask what helps the host prepare, and let the guest invite other people.
- Agrees to the terms and sends the request. The host confirms it later, by email.

How it behaves:

- It is one form for every width. Narrow, it shows one step at a time with a Back button. From 960px of its own width it shows the link's details, the calendar and the times side by side. That width is `--showfm-booking-wide`; to switch at a width of the window instead, set it inside a media query:

  ```css
  showfm-booking {
  	--showfm-booking-wide: 100000px;
  }
  @media (min-width: 1024px) {
  	showfm-booking {
  		--showfm-booking-wide: 0px;
  	}
  }
  ```

- Focus follows the steps: to the times after a day is chosen (on a narrow form), to the details' heading, back to the times, back to the calendar's first day with a time, and to the heading of the screen after a request. Step changes and problems are announced to screen readers, each once. So is a chosen day: "Selected date: Saturday, December 26, 2026" (the `dateSelected` string), in a line of the form that is not drawn, at the press and before the count of that day's times. A turn of the month announces no day, and a change of `lang` empties that line: the sentence is not left in the old language, nor said again in the new. A second press of the chosen day changes nothing: its times, and a time chosen among them, stay. The calendar is one tab stop with arrow keys, Home, End, Page Up and Page Down.
- A time zone button is named by the zone it shows and then by what it does ("UK, Ireland Time (10:00 AM GMT) Change time zone"), and shows the zone's name in full, on two lines where one is too short. In the chooser, a search says what it finds in a status line: "3 time zones" (the `timeZonesFoundOne` and `timeZonesFoundOther` strings) or "No timezones found for ...".
- A pressed button that goes hands its focus on: a month button that reaches the end of the range, to the other one; "Retry availability", to the month's name; "Retry times", to the heading over the times; "Remove link", to "Add another link". Each guest's Name and Email are in a group named for the guest ("Guest 1").
- The edge of each field stands 3:1 against the form, in both appearances and with a `--showfm-border` of your own. The link under the form stands on a patch of the form's surface, so it reads on a page of any colour.
- Its type follows the page's font and font size. Nothing in it has a fixed pixel size, so it holds at 200% text size and at 320px wide.
- Its headings are heading elements and start at the second level (`h2`), for a form inside a page that has its own `h1`.
- Every attribute is live: change `link` and it starts again on that link; change `theme`, `accent` or `lang` and it redraws. A change of `lang`, or of its strings, keeps the day, the time and the answers; a ticked consent whose sentence now reads differently is asked for again, in the new words. From the press of the submit button until the booking host has answered, a change of `link` or `host` waits, and a request that is accepted always shows its confirmation. Moving the element within the page changes nothing in it.
- Its filled buttons and the chosen day take the colour the booking page gives the same show: the show's colour (or `accent`), darkened on a light form until white text reads on it, and lightened on a dark form until dark text does.
- Everything the booking host sends is drawn as text.
- It grows and shrinks with its steps, so there is no height to reserve.

Every state links to the booking page ("Open the booking page"), so a guest always has a way to book: loading, the calendar, the times, the details, sending, checking that a request arrived, the screen after a request, the notice before another page, link not found, not accepting bookings, bookings ended, check could not load, upgrade required, too many requests, and no connection.

- A request is sent once. If the answer does not arrive, the form asks again with the same request, three times over ten seconds, and says "Still checking that your request arrived". Nothing can be edited meanwhile. If it still does not know, it says so and the submit button becomes "Check again", which takes the keyboard focus and sends the same request again, exactly as it was first sent.
- A form taken out of the page while a request is unanswered carries on: it asks again in the same way, and an accepted request with a page on the form's own site still takes the visitor there.
- When the host refuses a request, the form says why, once, above the submit button, and keeps what the guest typed. When the refusal names fields, each is marked with its own message and the first takes focus. When it names none and focus is on nothing, focus goes to the submit button, under the sentence.
- A link can ask for a check before a request. At the press of submit the form then loads the booking host's check page in a frame, out of sight, and sends the request with what the check gives it. Each send of a request has a check of its own.
- When the check needs the visitor, the frame is shown above the submit button (320 by 110 px, or as wide as a narrow form allows), the form says "Please complete the security check to send your request." and focus moves into the frame, unless the visitor has moved it to something else on the page.
- The check has failed when its page has not started within 10 seconds, when it has started and 20 seconds pass with no answer and no need for the visitor, or when it reports that it failed. A link that requires the check then sends nothing and shows "The security check could not load", with Try again, the link to the booking page and its address in full; a link that only asks for the check sends the request without it. A request that has already gone and is being sent again goes without the check either way. The same state shows when the booking host refuses a request that went without the check.
- Try again brings the form back with everything the visitor gave, runs the check again and sends the same request. Focus moves to the state's heading when it appears, and to the details' heading on Try again.
- Focus that follows an answer moves only when focus is inside the form or on nothing: to the confirmation, to "Check again", to a state that takes the form's place, to a field a refusal names, into the check's frame, and to a day of a month turned by keyboard. A visitor who has moved to something else on the page, in the page itself or in another frame of it, is left there, and a line of the form that a screen reader follows says what happened: the confirmation (its heading and first sentence, in the form's status line, until the heading has focus), why "Check again" is there, the state's sentence, the refusal's sentence, the request to complete the check, or the calendar's line. When the form's document does not have focus at that moment (the visitor is in another tab, or in the page above a frame the form is in), the move waits for the window to have focus again. The form then lets the visitor's own press or key take effect first, and makes the move once, only if focus is then on nothing, and without scrolling the page.
- Once the check is shown, a link that requires it waits for the visitor as long as it takes. A link that only asks for it waits 30 seconds, then puts the check away and sends the request without it.
- Inside a sandboxed frame the check needs `allow-same-origin` (with `allow-scripts` and `allow-forms`). Without it the check page cannot answer the form, and the 10 second rule above applies.
- "This booking form is out of date" shows when the booking host no longer accepts this version of the form. A newer version of the package, or of a cached `v1.js`, clears it.

| Attribute | Values                              | Default                | What it does                                             |
| --------- | ----------------------------------- | ---------------------- | -------------------------------------------------------- |
| `link`    | booking page address or `show/link` |                        | The booking link to show.                                |
| `lang`    | `en`, `de`, `fr`                    | the page's language    | The form's language. German is formal.                   |
| `accent`  | hex colour                          | the show's colour      | The buttons and the chosen day and time.                 |
| `theme`   | `light`, `dark`                     | the visitor's          | Pins the theme.                                          |
| `host`    | origin                              | `https://book.show.fm` | Booking host override, for development and testing only. |

Parts: `booking` (the whole form), `card`, `day`, `slot` and `submit`.

### After a request

The form shows "Booking Request Sent!" with what was booked and what happens next, and fires `showfm:booking-requested` on the element. The event bubbles out of the shadow root:

```js
document.addEventListener('showfm:booking-requested', (event) => {
	event.detail; // { receipt: 'reference', redirecting: false }
});
```

`detail` has exactly those two keys and nothing the guest typed. `receipt` is the request's reference, or `null` when the request has none (see [Reading a request on your server](#reading-a-request-on-your-server)); `redirecting` says whether a page of the show's follows.

A show can send its guests on to a page of its own. The form goes there only when the address is `https`:

- When that page is on the same site as the page the form is on (ignoring one leading `www.`), the form goes straight to it.
- Otherwise it shows a notice that names the site, with "Continue" and "Stay here". Nothing happens on a timer.
- Inside a frame it never leaves by itself: "Continue" opens the page in the whole window, and the address is written out.

### The thank-you message

Put `<showfm-booking-receipt>` on the page a show sends its guests to:

```html
<showfm-booking-receipt>
	<p>Thanks. Your request has been sent.</p>
</showfm-booking-receipt>
```

The address of that page arrives with `?showfm_receipt=…`. The element reads it, takes it out of the address with `history.replaceState` (so it is not bookmarked or shared; your other parameters stay), and asks the booking host what it stands for. It then shows "Thanks, Ada." with the link, the show and the time. With no reference, or one that is over 10 minutes old, it shows "Thanks. Your request has been sent." It fires `showfm:booking-receipt` once, with `detail: { state: 'shown' }` or `{ state: 'generic' }` and nothing about the guest.

Its attributes are `lang`, `accent`, `theme` and `host`, as on the form. Its parts are `receipt` and `card`. It shares the form's code, and with `load="click"` it waits as the form does, until `showfm.load()` runs: until then the address keeps the reference. See [Load on click](#load-on-click).

### Reading a request on your server

A server can read the whole request behind a reference, with a show.fm API key that has the `bookings:read` scope:

```js
import { readBookingReceipt } from '@showfm/embed/server';

const result = await readBookingReceipt({ ref, apiKey: process.env.SHOWFM_API_KEY });
if (result.status === 'ok') {
	result.data.guest.email;
}
```

It never throws: `status` is `ok`, `not-found`, `unauthorized`, `rate-limited` or `error`. A reference can be read for 10 minutes. Keep the key on the server.

### The booking form in Svelte

`@showfm/embed/svelte` exports the form and the message as Svelte 5 source. They draw in the page (no shadow root), with scoped styles, and render on the server:

```svelte
<script>
	import { BookingForm, BookingReceipt } from '@showfm/embed/svelte';
	let { data } = $props();
</script>

<BookingForm link="your-show/guest-interview" initial={data.booking} headingLevel={2} />
```

- `initial` is the link's data when your server has already read it (`GET https://book.show.fm/api/embed/v1/links/{show}/{link}?contract=1`, the `data` of the answer). With it the server's HTML is the calendar; without it, the loading state. A new object for the same link is fresher data: the form takes it and keeps the day, the time and the answers. A tick is asked for again when its words have changed: the legal one when either text or its version has, a ticked question when its wording has. An answer goes only when its question has gone, has changed its kind or no longer offers the choice, and the time only when the link's length or time zone has changed. The form says so on the step the visitor is on. An object that names another link starts the form again.
- `headingLevel` is the level of the form's first heading: 1 (the default) for a page of its own, 2 inside a page. `fallbackLink={false}` leaves out the link to the booking page. `framed` says the form is inside a frame. `onrequested` is called with the event's `detail`; `BookingReceipt` has `onreceipt`.
- `bookAnotherHref` is where "Book Another Time" leads. Without it the link goes to the link's booking page, written from the root (`/your-show/guest-interview`) when the page is on the booking host itself. `successFooter` is a snippet drawn at the foot of the confirmation, inside its card.
- `BOOKING_ERROR_CODES` lists every refusal the booking host can send, and `BOOKING_DEFAULT_HOST` is `https://book.show.fm`.

## Content Security Policy

A page with a Content Security Policy must allow what the elements draw with and what they load.

- **The script.** `script-src` must allow `v1.js`: by its host, which also serves the `chunks/` and `locales/` files `v1.js` adds from beside itself, or by a nonce on its script tag, which `v1.js` gives to the script files it adds. The optional `v1-fallback.css` is a stylesheet file, so its host goes in `style-src`, or in `style-src-elem` where the policy has one.
- **The `load="click"` loader** is an inline script, which a host in `script-src` does not allow. Give its tag a nonce, or put the hash of the copy you pasted in `script-src`. The loader gives its nonce to `v1.js`, which gives it to the script files it adds. With a hash there is no nonce to pass on, so `script-src` must also allow `v1.js` by its host.
- **Styles.** Every element keeps its CSS inside its shadow root: the player, the list, the play button and its mini-player, the transcript, the booking form and the thank-you message. Each shadow root adopts its CSS as constructed style sheets, which a policy on inline styles does not refuse: the elements are drawn under `style-src 'self'` as they are with no policy, and `style-src` needs nothing for them. The elements have no style attributes in their own markup, and what they set on an element's style they set from script, which a policy does not refuse either. An element that a page moves into another document is given its CSS again there. Style sheets of your own that one of these shadow roots adopts keep their places.
- **A browser without constructed style sheets** is given `<style>` elements inside each shadow root instead, with the same CSS in the same order. By compatibility data those are Firefox before 101 and Safari before 16.4 (Chrome has them from 73, Edge from 79); none of those versions was run for this. The `<style>` elements carry the page's nonce, so a nonce in `style-src` allows them: the nonce of the `v1.js` script tag, which the loader gives `v1.js` from its own, and without one the nonce of a `<meta property="csp-nonce" nonce="...">` in the page. The npm build has no script tag of its own, so there the `<meta>` is how a page gives its nonce. By the same data a `<meta>` has a `nonce` to read from Firefox 75 and Safari 15.4; a browser older than those takes no nonce from it. With no nonce, or under a policy that names none, such a browser refuses the `<style>` elements: the element still loads and works, but it has no styles.
- **The loader's facades.** The `load="click"` loader adds one `<style>` element to the page's `<head>` for its facades, with the nonce of its own tag. A loader allowed by its hash has no nonce to give it. Where the page refuses that element, the document adopts the same rules as a constructed style sheet instead, and the facades are drawn the same. Adopted rules come after every stylesheet of the page, wherever the loader stands in it. A page that does not refuse the `<style>` element adopts nothing. In a browser without constructed style sheets a refused `<style>` element leaves the facades without their styles.
- **The `style` attribute in the snippets on this page** is your page's own markup. Where your policy refuses style attributes, give the element its `display: block` and its `min-height` in your stylesheet.
- **In Svelte** (`@showfm/embed/svelte`) your own build compiles the components and decides where their CSS goes. The parts that keep a shadow root of their own (the video's controls, the transcript) adopt their CSS as the elements do. The video's stage and the transcript reader each add one `<style>` element where the player stands (your page, or a shadow root you put it in), with the nonce of the `<meta>` when there is one. Where your policy refuses that element, the document (or that shadow root) adopts the same rules as a constructed style sheet instead, after its own stylesheets, and gives them up when the last player that needs them has gone; the browser still reports the refused element. A player that is built outside a document is looked at once it is in one. A player that is moved to another document after it was drawn is not given its adopted CSS again there: draw it there instead. In a browser without constructed style sheets, give the nonce.
- **The player, the list, the play button and the transcript** ask the show.fm API (`https://api.show.fm`) for their data, which `connect-src` must allow. The audio's host goes in `media-src`: without it the player says "This episode can’t be played right now." The artwork's host goes in `img-src`: without it the artwork is not shown. The transcript fetches the episode's WebVTT from a show.fm media host (`m.cdn.media` or `media.podcasterplus.com`), which `connect-src` must allow too. The reader's speaker photos load from the addresses in the episode's credits, which `img-src` must allow: without it the initials show. The elements load no fonts. A video needs more: see [Video](#video).
- **The booking form and its thank-you message** need the booking host (`https://book.show.fm`) in `connect-src`, for the form's and the message's requests, and in `frame-src`, for the check page a link can ask for before a request. Without `frame-src` the check page does not load, and the form does what it does when the check page has not started. The show's cover loads from its own address, which `img-src` must allow; without it the form shows the show's initial, as it does for a show with no cover.
- **A site that must style the elements in a browser without constructed style sheets, and has no nonce to give,** can use the iframe pages of the player and the list: the embed code builder in show.fm writes their code. A framed page is styled under its own host's policy, not the site's, and the site's policy needs only that host, embed.cdn.media, in `frame-src`.

## Accessibility

The elements are built and tested to WCAG 2.2 level AA: in Chromium, Firefox and WebKit, in the light and dark appearances, at 320 CSS pixels wide and at 200% zoom, with axe-core and with tests of the keyboard, the focus and what is announced.

What the elements do:

- Every control has a name and a role, works from the keyboard, and shows a focus ring that stands 3:1 against what is around it. A control that carries words is named by those words: a time zone button reads "UK, Ireland Time (10:00 AM GMT) Change time zone".
- Text reaches 4.5:1 on the surface it is on, whatever the [styling hooks](#styling-hooks) are set to. What marks a control reaches 3:1: the fill of a button, the edge of a field in the booking form, the played waveform, and the scrubber's track line before anything has played.
- What changes without the focus moving is announced once, in a polite status line: playing, pausing, a speed change, an episode that cannot be played, the count a search finds, a chosen day, a list or a transcript that a press loaded.
- Focus never falls to the page. When a pressed control goes, focus moves to its neighbour: "Try again" when the audio fails, the other month button at the end of the calendar's range, the heading over what a retry reloads, "Add another link" when a link is removed, and the first control of a list or a transcript that a `load="click"` press loaded.
- A focused control is not left wholly under something else: each time in the booking form has a scroll margin, by which the browser scrolls it clear of the Confirm bar, and the [mini-player](#the-mini-player) keeps room for itself at the end of the page and scrolls clear of its bar an element of the page that the keyboard brings the focus to there. In Chromium before 148 (measured in 143) a time that takes the keyboard's focus while it is inside the window can be left under the bar at the foot of a narrow, short window; Enter still chooses it, and the bar then names it.
- Nothing is pushed out of a card at 320 pixels, and the sentences the elements say for themselves wrap there: the `load="click"` facade's, and a player's that could not load or whose show is not available. What stays on one line and ends in an ellipsis is what a show wrote, where the [height contract](#the-height-contract) leaves it one line: an episode's title and its show and date line in the player (the video fall back's message stands in that line), the title in the mini-player, and the reader's line of context. The whole title is in the link's name and on the page it opens. A list's descriptions are clamped to the lines its layout gives them.
- Targets are 24 by 24 pixels or more, or 24 pixels clear of each other. Under reduced motion nothing animates but the loading spinners, slowly. In forced colours the chosen day and the filled buttons keep a mark.

What the page must provide:

- **Room for the mini-player.** While it is open, the mini-player's own element, at the end of the body, is as tall as the bar, so the end of the page scrolls clear of it. A page whose body is a row of columns (`display: flex` with a row direction, or a grid) gets that room as one more item: give `showfm-mini-player` a place in the layout, or wrap the page's content in one element.
- **Contrast for elements with no card.** The play button, its messages and the Minimal list are drawn on the page: set `--showfm-background` to the page's colour when it is not white (see [Styling hooks](#styling-hooks)). The link under the booking form needs nothing: it stands on a patch of the form's own surface.
- **A heading above the booking form.** Its headings start at the second level.
- **Captions and transcripts.** The elements show a show's captions and transcript when it has them. Whether it has them is the show's.
- A page's own styles do not reach inside the elements. A style that hides the focus ring of every button on the page (`outline: none`) does reach the `load="click"` facade, which is drawn in the page until it is pressed: the facade's own ring is more specific than a rule for `button` or `:focus`, and loses to a more specific rule (one with an id in it, say) or to `!important`.

## Styling hooks

Every element reads the same `--showfm-*` custom properties. Set them on the page (`:root`) to style every embed, or on one element. They are a stable part of the package: a hook is never renamed or dropped within v1.

```css
:root {
	--showfm-accent: #0e7c66;
	--showfm-surface: #fbf7ef;
	--showfm-font: 'Source Serif 4', Georgia, serif;
	--showfm-radius: 6px;
}
```

| Hook                     | Elements                       | Default                  | What it does                                                                                                                                                  |
| ------------------------ | ------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--showfm-accent`        | all                            | the show's colour        | The accent, one colour in. The fill (3:1), text in the accent (4.5:1), the colour on the fill, the tint and the glow are derived from it, for light and dark. |
| `--showfm-accent-text`   | all                            | from the accent          | Text and links in the accent.                                                                                                                                 |
| `--showfm-surface`       | all                            | white, or `#17151f` dark | The card background. It decides between dark and light text, whatever `theme` says.                                                                           |
| `--showfm-background`    | list (Minimal), play button    | `--showfm-surface`       | The page's colour behind an element with no card of its own. Its text colours are derived from it.                                                            |
| `--showfm-text`          | all                            | from the surface         | Titles and body text.                                                                                                                                         |
| `--showfm-muted`         | all                            | from the surface         | Secondary text: dates, times, "Powered by".                                                                                                                   |
| `--showfm-border`        | all                            | from the surface         | Card borders and dividers.                                                                                                                                    |
| `--showfm-wave`          | player, list, mini-player      | from the surface         | The unplayed waveform bars.                                                                                                                                   |
| `--showfm-wave-played`   | player, list, mini-player      | the accent fill          | The played part of the waveform.                                                                                                                              |
| `--showfm-focus`         | all                            | the accent text          | The keyboard focus ring.                                                                                                                                      |
| `--showfm-error`         | booking form                   | red, for the theme       | Text that reports a problem with an answer or a request.                                                                                                      |
| `--showfm-font`          | all                            | `inherit`                | The font. Unset, every element uses the page's font.                                                                                                          |
| `--showfm-font-title`    | player, list, mini-player      | `--showfm-font`          | Episode titles only.                                                                                                                                          |
| `--showfm-font-scale`    | list, transcript, booking form | `1`                      | Scales the list's type, the transcript's lines and the booking form's type, 0.85 to 1.3.                                                                      |
| `--showfm-radius`        | all                            | `14px`                   | Corners of the cards, 0 to 28px (16px by default on the booking form). Artwork follows at 70%. Play buttons and pills stay round.                             |
| `--showfm-space`         | list, booking form             | `1`                      | The list's and the booking form's spacing, 0.85 to 1.4.                                                                                                       |
| `--showfm-bottom-offset` | mini-player                    | `0px`                    | Lifts the mini-player above a cookie bar or a chat bubble.                                                                                                    |
| `--showfm-height`        | list, transcript               | `0`                      | The height to reserve before the element loads. See [The episode list](#the-episode-list) and [The transcript](#the-transcript).                              |
| `--showfm-booking-wide`  | booking form                   | `960px`                  | The width of the booking form from which it uses its wide layout. See [The booking form](#the-booking-form).                                                  |

Colours stay readable whatever is set:

- Every state uses these colours: the loading skeleton, the facade, the error and suspended messages, the blocked note and the empty list as well as the ready element. Elements with no card (the play button and its messages, the Minimal list) sit on the page, so set `--showfm-background` to your page's colour when it is not white, or the theme's dark.

- Every text colour reaches WCAG AA (4.5:1) on each surface it sits on: the card, the tint and the controls. A hook that does not is darkened or lightened until it does, so `--showfm-text`, `--showfm-muted` and `--showfm-accent-text` are preferences, not exact colours. The accent fill, the focus ring and the played waveform reach 3:1 on the card and on the tint (a playing row, the line being spoken). A pale accent is darkened, as the `accent` attribute always was.
- A mid-tone `--showfm-surface` is lightened or darkened until text can reach 7:1 on it, which leaves room for the tint and the controls.
- `--showfm-error` reaches 4.5:1 in the same way.
- `--showfm-border` and `--showfm-wave` are decorative and used as written, with two exceptions that mark a control. The edge of a field in the booking form is the border colour moved away from the form's surface until it stands 3:1 against it. The scrubber's track line, one pixel tall from one end of the waveform to the other (up to two on a display scaled by a fraction, such as 125%, so that a whole row of the screen shows it), is the track's colour (`--showfm-wave`) moved until it stands 3:1 on the card.
- Colours can be hex, `rgb()`, `hsl()` or a name. A translucent colour, or one the browser cannot read as sRGB, is ignored and the element keeps its own.
- A pinned `accent` attribute wins over `--showfm-accent`, which wins over the show's colour. A surface wins over `theme`: set `--showfm-surface` inside `@media (prefers-color-scheme: dark)`, or under your site's own dark-mode class, to give dark mode its own.
- The colour hooks are read again when the visitor's colour scheme changes and when an attribute changes on the element, `<html>` or `<body>`, which is how sites switch their own dark mode. A hook changed anywhere else shows on the element's next render.

Fonts and sizes:

- Since 1.5 the player takes the page's font, as the other elements always have. No font is downloaded. Before 1.5 it asked for Geist and fell back to the system font.
- The [height contract](#the-height-contract) holds in any font: CI measures the four heights in the platform's UI font, Geist, a wide serif (Merriweather) and a narrow sans (Oswald), set on the page and through `--showfm-font`. Type sizes in the player, the play button and the mini-player are fixed for the same reason, so `--showfm-font-scale` does not reach them.
- Fonts without tabular figures make times jitter as they count.
- The iframe pages show.fm serves on embed.cdn.media use the system font (`system-ui`): an iframe cannot see the page's font.

The click loader's `load="click"` facade draws before any code is here, so it takes only the `accent` attribute and `--showfm-font`; once `v1.js` is on the page, a facade follows every hook. The parts (`::part()`) remain an unsupported escape hatch for anything the hooks do not cover.

For builders, `STYLE_HOOKS` lists every hook's name, and `resolvePalette(accent, theme, hooks)` returns the colours an element would derive, so a builder can show the adjusted colour next to the one picked.

## Load on click

For sites that need consent before any third-party request, `load="click"` makes the element request nothing from show.fm until the visitor presses it. Paste the loader inline after the elements instead of loading `v1.js`:

```html
<showfm-player
	episode="11111111-2222-4333-8444-555555555555"
	load="click"
	style="display:block;min-height:291px"
>
	<a href="https://show.fm/your-show/e/your-episode">Your Episode</a>
	<audio controls preload="none" src="https://m.cdn.media/..." aria-label="Your Episode"></audio>
</showfm-player>
<script>
	/* the contents of @showfm/embed/cdn/click-loader.js */
</script>
```

- Until a press, the loader draws a facade that knows only the accent, the element type and the reserved height. Nothing is requested from show.fm or embed.cdn.media.
- The first press adds `v1.js` once. A player loads and plays; focus stays on its play button. If the browser no longer treats the press as permission to play, the player shows its blocked message with Play ready.
- Other facades stay facades until they are pressed.
- `showfm.load()` loads every facade at once, and every `load="click"` booking form and thank-you message, for consent tools, including elements added after the loader ran. It may run before `v1.js` has arrived: each element is marked, and loads when `v1.js` upgrades it.
- A list's facade loads the list and moves focus to its first episode. Without the loader, a `load="click"` list shows its fallback links until `showfm.load()` runs.
- A play button's facade is its button alone, in its 40px line. One press loads and plays, and opens the mini-player; focus stays on the button. Without the loader, it shows its fallback until `showfm.load()` runs.
- A transcript's facade, "Load transcript", keeps the height the element reserves (`--showfm-height`, else 377px) and hides the fallback text behind it. One press loads the transcript and says "Transcript loaded" (the `transcriptLoaded` string). A press from the keyboard moves focus to its search field; a pointer's press moves it to the transcript's text, so a touch screen's keyboard does not come up over it. On a page with only a transcript, `showfm.load()` adds `v1.js` too.
- A facade's button has a focus ring of its own, in the facade's text colour, whatever ring the page's theme draws. Its words wrap in a narrow column, so a facade there can be taller than the height the element reserves.
- The booking form and its thank-you message have no facade: the loader draws nothing for them and there is nothing to press. With `load="click"` one of them loads no code and asks the booking host nothing, and shows its fallback, until `showfm.load()` runs. If the attribute is taken away it loads as soon as `v1.js` is on the page. `showfm.load()` marks them as it marks a facade and adds `v1.js` for them too, so it loads them on a page with no player as well. One added to the page after `showfm.load()` ran waits for the next `showfm.load()`. Without `load="click"`, on a page that uses the loader, they show their fallback until `v1.js` loads, which a press on any facade brings, and so does `showfm.load()` on a page with a facade or a `load="click"` booking element.
- Set `data-src` on the loader's `<script>` to load a self-hosted copy of `v1.js`. Without it, the loader loads `v1.js` from embed.cdn.media.
- The loader is about 5 kB as written (2.4 kB gzipped). iframes cannot be facades.
- The loader is pasted into the page, so a page keeps the copy it was given. A site that pasted the loader of 1.9.0 or earlier must paste this one in its place for `showfm.load()` to load a booking form or a thank-you message.

### The self-hosting loader

`@showfm/embed/cdn/click-loader-local.js` is the loader for the show.fm WordPress plugin and other self-hosters. It is the same loader with no CDN default: the file names no host at all, so no path through it can load remote code (WordPress.org guideline 8). It is about 5.05 kB as written (2.45 kB gzipped).

```html
<script>
	window.showfmEmbedSrc = '/wp-content/plugins/showfm/assets/showfm-embed/v1.js';
</script>
<script data-src="/wp-content/plugins/showfm/assets/showfm-embed/v1.js">
	/* the contents of @showfm/embed/cdn/click-loader-local.js */
</script>
```

- It takes `v1.js` from `window.showfmEmbedSrc`, then from `data-src` on its own `<script>`. Set the global in an inline script before it: optimisers that combine or delay scripts can drop `data-src`, or run the loader where it is not its own `<script>`, but they keep inline scripts and run them in order.
- It takes the first of the two that is a URL with an origin, as `v1.js` needs (so not `data:`, `javascript:` or `file:`). A relative URL resolves against the page. Any host is accepted: only the page's own markup or script can set either, so a host check would protect nothing, and it would break sites that serve their assets from a CDN host of their own.
- With neither, it does nothing at all: no facade, no style, no request, and no `showfm.load()`. The elements keep their [fallback markup](#fallback-markup), so a misconfigured page shows links, never remote code.
- Everything else (the facades, `showfm.load()`, the strings) is as above.

## Fallback markup

Each element upgrades the markup inside it. That markup is what shows before the script loads, without JavaScript, and to search engines, which keep following its links.

| Element             | Markup inside it                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `showfm-player`     | `<a href="listen URL">title</a><audio controls preload="none" src="audio URL" aria-label="title"></audio>` |
| `showfm-episodes`   | `<ul><li><a href="listen URL">title</a></li>...</ul>`                                                      |
| `showfm-play`       | the same as the player                                                                                     |
| `showfm-transcript` | `<div><p><strong>Speaker:</strong> text</p>...</div>`                                                      |

The audio control is named with the episode's title (`aria-label`), so a page with several players does not read as several unnamed controls before the script loads or without it. A title that is empty, or only spaces, tabs and line breaks, gives no name.

`renderEpisodeHTML(episode, options)` and `renderEpisodeListHTML(podcast, episodes, options)` in `@showfm/embed/server` produce exactly this markup from public API payloads, HTML-escaped, and drop any link that is not `http` or `https`. `renderTranscriptHTML(cuesOrVtt, options)` takes the WebVTT text or parsed cues: one paragraph per speaker's turn, named, and one per cue for unlabelled speakers. `episodeJsonLd(episode)` returns optional schema.org `PodcastEpisode` data; put it in a `<script type="application/ld+json">` with `serializeJsonLd`, which escapes `<`.

The shared test cases are in the package at `@showfm/embed/fixtures/fallback/*.json`, so ports to other languages (the WordPress plugin's PHP) can prove they produce the same bytes.

`@showfm/embed/cdn/v1-fallback.css` is an optional stylesheet (under 0.6 kB gzipped) for that markup. It styles players only until they are defined, so it never touches an upgraded player. A list or a play button is defined as soon as `v1.js` runs but mounts when its code arrives, so its fallback stays styled until then; it also makes the list a block that keeps `--showfm-height`, and the play button a line of its own height. A transcript's fallback text scrolls inside `--showfm-height` (377px if it is not set), so the upgrade does not move the page.

## Strings and languages

- The player's strings follow the element's `lang`, else the page's `<html lang>`, else English. English, German and French ship. Episode titles and descriptions are never translated.
- From npm, German and French are bundled. The CDN script carries English only: when an element's language resolves to German or French, it adds `locales/de.js` or `locales/fr.js` (under 0.6 kB gzipped) from next to itself, once per page, and the element re-renders in that language. An English page downloads nothing more.
- The booking form's strings, in the same three languages, are part of its own code, so it loads no locale file. Its German is formal ("Sie"). In English it shows a refusal in the booking host's own words; in German and French it shows its own sentence for the refusal's code.
- Override any string for every element with `window.showfmStrings = { error: '...' }` before the script runs, or for one element with `element.strings = { play: '...' }`. The element's own overrides win. The keys are in `STRING_TABLES.en`; the booking form's are the `BookingStringKey` type, listed in `BOOKING_STRING_TABLES.en` from `@showfm/embed/svelte`.
- Keep overrides short. The compact player has 1px of spare height, so error, blocked and suspended messages must fit one line (40 characters is the limit the shipped strings keep). A longer one in a loaded player is cut with an ellipsis rather than adding a line. The sentence of a player that could not load, or whose show is not available, wraps instead: a second line fits in the standard card and makes the compact one taller.

## The height contract

Embed code reserves the player's height before the script loads. These heights are part of the v1 contract: they are pasted into pages we cannot edit, so they only change in a new major version.

| Size       | With "Powered by" | Without |
| ---------- | ----------------- | ------- |
| `standard` | 291px             | 252px   |
| `compact`  | 101px             | 83px    |

The iframe embed uses 300px (standard) and 110px (compact). The loading skeleton uses the smaller value for each size, so it never exceeds the reserved space.

The constants are exported as `PLAYER_MIN_HEIGHTS` and `IFRAME_HEIGHTS`. CI measures the four heights in Chromium on every change, in four fonts (see [Styling hooks](#styling-hooks)).

## Privacy

The player, the list, the play button, the mini-player and the transcript set no cookies. They use no storage, with one exception: a video's Captions button remembers the viewer's choice, at their press, in the page's `localStorage` (`showfm.captions`, `on` or `off`). Inside the iframe, that is show.fm's origin. A video's poster loads with the player; its playlist and segments load only when the viewer presses play. The transcript fetches the episode's WebVTT from show.fm's media host. The transcript reader also loads the speakers' photos from the addresses in the episode's credits; with `speaker-photos="off"` it loads none. They request episode data from the show.fm API, and the audio only loads when the listener presses play (`preload="none"`). With `load="click"` an element requests nothing at all until the visitor presses it.

The booking form and its thank-you message set no cookies either. The form stores one thing: the visitor's choice of the 12 or 24 hour clock, at their press on that switch, in the page's `localStorage` (`showfm:booking-time-format`, `12h` or `24h`). A visitor who never presses it stores nothing. The thank-you message reads that choice and stores nothing. The form requests the link, its days and its times from the booking host (`book.show.fm`), and the show's cover from its own address. What the visitor types stays in the page until they send the request; then it goes from their browser to the booking host, with the page's origin. The thank-you message sends the booking host the reference from the page's address, and takes it out of the address. When a link asks for a check before a request, the form loads the booking host's check page in a frame at the press of submit, and gives it the link and the page's origin; that page is the booking host's own and runs the check. Both send no referrer: not with a request to the booking host, not for the cover, not for the check page, and not from a link. Neither event carries anything about the visitor.

## Origin

This code was imported from the show.fm app (`ShowDotFM/podcaster-plus-app`) at commit `f7bf738a1674fa14cfa202f8bcc7d8eca4cf43e8`, without its history. The built `v1.js` is the same code as the app's build of that commit. The only difference is the generated names of Svelte's scoped CSS classes, which are derived from the file path and stay inside the shadow root.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE).
