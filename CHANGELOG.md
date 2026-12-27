# @showfm/embed

## 1.11.0

### Minor Changes

- [#41](https://github.com/ShowDotFM/showfm-embed/pull/41) [`8d4da22`](https://github.com/ShowDotFM/showfm-embed/commit/8d4da22d94f73e3b9b9c7d1d511fafcb8ac0771b) Thanks [@danmaby](https://github.com/danmaby)! - The elements are styled on a page whose Content Security Policy allows no inline styles.

  - Every element's shadow root adopts its CSS as constructed style sheets, which a policy on inline styles does not refuse. `style-src` needs nothing for the elements, so a policy that held `'unsafe-inline'` only for them can drop it.
  - A browser without constructed style sheets (by compatibility data Firefox before 101 and Safari before 16.4) is given `<style>` elements as before, now with the page's nonce: the nonce of the `v1.js` script tag, else of a `<meta property="csp-nonce" nonce="...">` in the page. The `<meta>` is new, and is how a page gives its nonce to the npm build. By the same data a `<meta>` has a `nonce` to read from Firefox 75 and Safari 15.4.
  - The `load="click"` loader gives its `<style>` element the nonce of its own tag. Where a page refuses the element, the document adopts the same rules instead. A site that pasted an earlier loader must paste this one in its place for either.
  - In Svelte (`@showfm/embed/svelte`) the video's stage and the transcript reader each add one `<style>` element where the player stands, with the `<meta>`'s nonce when there is one. Where a page refuses the element, the document, or the shadow root the player is in, adopts the same rules instead until the last player that needs them has gone. A player built outside a document is looked at once it is in one.
  - The three style attributes in the elements' markup are now rules in their stylesheets.
  - On a page with no policy every element looks and behaves as it did, also after a page has moved it into another document, where it is given its CSS again. What a page's script can see differently: in a browser with constructed style sheets a shadow root holds no `<style>` elements, and its CSS is in `adoptedStyleSheets`. So a `<style>` element that a page's script puts inside one of the elements' shadow roots now comes before the element's CSS in the cascade, wherever it stands in the root. Style sheets of the page's own that such a root adopts keep their places.

  The README's "Content Security Policy" section says what a page's policy must still allow.

### Patch Changes

- [#41](https://github.com/ShowDotFM/showfm-embed/pull/41) [`a4fea14`](https://github.com/ShowDotFM/showfm-embed/commit/a4fea14e441f02dd156561408440a1166d9ab074) Thanks [@danmaby](https://github.com/danmaby)! - Player: a standard player with a Transcript button, as narrow as a 320 pixel window, keeps its whole row of controls inside its card at every speed, in a font as wide as DejaVu Sans too. The row tightens further there: 2 pixels between the controls, the Back, Forward and Mute buttons 28 pixels wide, and less padding in the speed and Transcript buttons.

- [#41](https://github.com/ShowDotFM/showfm-embed/pull/41) [`dab2951`](https://github.com/ShowDotFM/showfm-embed/commit/dab2951b87b58c4b30d3bf54de747e160cc6fac6) Thanks [@danmaby](https://github.com/danmaby)! - Mini-player: a radio button that takes the focus under the bar is scrolled clear of it, also where the browser does not count an arrow key's focus on it as a focus with a ring (WebKit).

## 1.10.0

### Minor Changes

- [#39](https://github.com/ShowDotFM/showfm-embed/pull/39) [`4778da3`](https://github.com/ShowDotFM/showfm-embed/commit/4778da3510d9d20dda45aad119c61c782eceb2bd) Thanks [@danmaby](https://github.com/danmaby)! - Accessibility, to WCAG 2.2 level AA.

  - Booking form: a time zone button is named by the zone it shows and shows it in full; the edge of each field stands 3:1 against the form; a search of the time zones says what it finds (two new strings, `timeZonesFoundOne` and `timeZonesFoundOther`); a focused time is never under the Confirm bar; the link under the form reads on a page of any colour; a pressed button that goes hands its focus to a neighbour; each guest's fields are in a group named for the guest; the chosen day and the filled buttons keep a mark in forced colours; the 12h and 24h switch shows its focus ring after an arrow key in every browser.
  - Player: a narrow compact player keeps Mute inside its card, and a standard player as narrow as a 320 pixel window keeps its whole row of controls there at every speed, in a font as wide as DejaVu Sans too; an audio that fails after Play is announced and focus goes to "Try again"; the scrubber has a track line that can be seen before anything has played, drawn on whole device pixels, at least two of them on a display scaled by a fraction such as 125%; the link and the credit of a player that could not load are 24 pixels tall and show the player's own focus ring; the sentence of a player that could not load, or whose show is not available, wraps in a narrow card and under wider text spacing and never widens the page, and the fall back's audio control stays inside the card.
  - Mini-player: it keeps room for itself at the end of the page, and scrolls clear of its bar an element of the page that takes the focus under it with a focus ring, when the element fits in the room above the bar and nothing fixed or stuck holds it in its place; a focus that comes while a pointer's press is under way moves nothing.
  - Transcript: in a narrow card the search field keeps a row to itself, and the count of a search and its buttons go under it.
  - Fallback markup: `renderEpisodeHTML` names its audio control with the episode's title (`aria-label`, after `src`). A title that is empty or only white space gives no name. The cases in `fixtures/fallback/` say the new bytes, with two new ones, and a port of the markup has to follow them.
  - `load="click"`: the facade's button has a focus ring of its own on any theme, and its words wrap in a narrow column, in the player's own facade too. A transcript loaded by a press says "Transcript loaded" (a new string, `transcriptLoaded`) and takes the focus, as a list does: its search field after a press from the keyboard, its text after a pointer's press. A page that pasted an earlier loader must paste this one to get the ring and the wrapping.

- [#38](https://github.com/ShowDotFM/showfm-embed/pull/38) [`f1bf54f`](https://github.com/ShowDotFM/showfm-embed/commit/f1bf54f73a844dc47caad6c11f291cd9e0f4d3e2) Thanks [@danmaby](https://github.com/danmaby)! - The booking form tells screen readers the date when a day is chosen ("Selected date: Saturday, December 26, 2026"), in English, German and French, with a new `dateSelected` string to reword it.

### Patch Changes

- [#38](https://github.com/ShowDotFM/showfm-embed/pull/38) [`f60a995`](https://github.com/ShowDotFM/showfm-embed/commit/f60a9958d2ef0641424707908c901fa2562e5bb0) Thanks [@danmaby](https://github.com/danmaby)! - The booking form shows the show's initial when its cover image does not load.

- [#39](https://github.com/ShowDotFM/showfm-embed/pull/39) [`a6b3264`](https://github.com/ShowDotFM/showfm-embed/commit/a6b3264b115c67fc3976e817d92a8da518592684) Thanks [@danmaby](https://github.com/danmaby)! - The booking form keeps a day's times when the chosen day is pressed a second time. On a wide form they were taken away and "Finding times…" stayed.

- [#38](https://github.com/ShowDotFM/showfm-embed/pull/38) [`79f16ce`](https://github.com/ShowDotFM/showfm-embed/commit/79f16ce44716e53307b26901a361011547a18035) Thanks [@danmaby](https://github.com/danmaby)! - Ship `THIRD-PARTY-NOTICES.txt` next to `v1.js` (`@showfm/embed/cdn/THIRD-PARTY-NOTICES.txt`), with the licences and notices of the third-party code in the built files.

## 1.9.1

### Patch Changes

- [#35](https://github.com/ShowDotFM/showfm-embed/pull/35) [`1fd2545`](https://github.com/ShowDotFM/showfm-embed/commit/1fd2545bea864f1badf523e735b6b5f5550d63a5) Thanks [@danmaby](https://github.com/danmaby)! - `showfm.load()` now loads every `load="click"` booking form and thank-you message, on a page with no player as well and before `v1.js` has arrived: both loaders (`click-loader.js` and `click-loader-local.js`) mark them and add `v1.js` for them. They still get no facade. A site that pasted an earlier loader inline must paste this one in its place. The loaders are 62 bytes larger as written.

## 1.9.0

### Minor Changes

- [#33](https://github.com/ShowDotFM/showfm-embed/pull/33) [`b2198a9`](https://github.com/ShowDotFM/showfm-embed/commit/b2198a9feda8f3dbcea2438aeb7de2b038930e2b) Thanks [@danmaby](https://github.com/danmaby)! - Add the booking form. `<showfm-booking link="show/link">` puts a show's booking link on any page: a calendar, the times of a day in the visitor's time zone, a 12 or 24 hour switch, the link's questions, research questions, extra guests, and a request sent to the host. It is one form for every width, wide from 960px of its own width (`--showfm-booking-wide`), in English, German and French. After a request it shows a confirmation, or a notice with a link to the page a show sends its guests to, and fires `showfm:booking-requested` with `detail: { receipt, redirecting }`. Every state links to the booking page.

  `<showfm-booking-receipt>` is the thank-you message for that page: it reads `showfm_receipt` from the address, takes it out, thanks the guest by first name, and fires `showfm:booking-receipt` with `detail: { state }`.

  Both elements share one chunk next to `v1.js` (under 42 kB gzipped), loaded when one is on the page; the npm root imports it on first use. With `load="click"` either one loads no code and asks the booking host nothing, and shows its fallback, until `showfm.load()` runs; neither has a facade to press. When a link asks for a check before a request, the form loads the booking host's check page in a frame at the press of submit, out of sight unless it needs the visitor, and sends the request with its token; a page's Content Security Policy needs `https://book.show.fm` in `frame-src` for it. The form stores one thing, at the visitor's press: the 12 or 24 hour choice, in `localStorage` (`showfm:booking-time-format`). Both send no referrer: not with a request to the booking host, not for the cover, and not from a link.

  `@showfm/embed/svelte` exports `BookingForm` and `BookingReceipt` as Svelte source that renders on the server. The root and `@showfm/embed/server` export `readBookingReceipt({ ref, apiKey })`, `BOOKING_DEFAULT_HOST`, `BOOKING_ERROR_CODES` and the booking types. The JSX typings and the element types cover both tags and both events.

  The palette gains an error colour, held to 4.5:1 like other text, with the `--showfm-error` hook. `v1.js`'s size budget moves from 31.6 kB to 31.8 kB: the two elements' stubs, the error colour and four small pieces of Svelte's runtime that only the form uses (178 bytes over the old budget).

## 1.8.0

### Minor Changes

- [#29](https://github.com/ShowDotFM/showfm-embed/pull/29) [`d8619be`](https://github.com/ShowDotFM/showfm-embed/commit/d8619be2235add43c4477e1d38ae95395425b02c) Thanks [@danmaby](https://github.com/danmaby)! - Add video to the player. When an episode's data carries a `video` (an HLS playlist with its poster, size and whether it has captions), the standard player plays it in the same space, at the same height: the picture on top, the compact controls under it. Safari and iOS play the HLS natively; other browsers load hls.js, a chunk of its own, on the first play. Captions (off by default, the choice remembered), quality, picture in picture and full screen sit on the picture, all by keyboard, with a Transcript button that opens the reader when `transcript="reader"` is set. If the video cannot play, the player plays the episode's audio from the same point, with a notice. The compact player, and every episode without a video, is the audio player as before. `PlayerCore` takes `videoLayout="fluid"` to let the picture span the width at the video's own shape. When the episode's `links.report` is set, every player, standard or compact, has a More button with "Report this episode". hls.js (Apache-2.0) is the package's one runtime dependency. `v1.js`'s size budget moves from 31 kB to 31.6 kB.

## 1.7.0

### Minor Changes

- [#24](https://github.com/ShowDotFM/showfm-embed/pull/24) [`b44a8f3`](https://github.com/ShowDotFM/showfm-embed/commit/b44a8f34d40bb06a2f861178b436ef626600d016) Thanks [@danmaby](https://github.com/danmaby)! - Add the transcript reader: `transcript="reader"` makes the player's Transcript button open the follow-along transcript full screen, in a modal dialog with the same player pinned on top, search, and each speaker's photo or initials beside their lines (`speaker-photos="off"` shows initials only). `openTranscript()` opens it from a page's own button, and `showfm:transcript-close` says when it has closed. The episode payload's `people` can now carry `photo_url`. `v1.js`'s size budget moves from 30 kB to 31 kB to hold the reader's hooks.

## 1.6.2

### Patch Changes

- [#21](https://github.com/ShowDotFM/showfm-embed/pull/21) [`8647f35`](https://github.com/ShowDotFM/showfm-embed/commit/8647f350eec7da45249d66b151c067d7554d4ec6) Thanks [@danmaby](https://github.com/danmaby)! - No development hostnames in the bundle. The built-in media hosts are production only, so `isShowfmMediaUrl()` without a `hosts` argument no longer accepts staging media URLs. A staging or development page can add its media host at runtime with `window.showfmMediaHosts`, set before the elements load.

## 1.6.1

### Patch Changes

- [#18](https://github.com/Minim-Digital/showfm-embed/pull/18) [`f211d0d`](https://github.com/Minim-Digital/showfm-embed/commit/f211d0df4b83ae5306e2d9bcdb879137f2eeeef8) Thanks [@danmaby](https://github.com/danmaby)! - Add `@showfm/embed/cdn/click-loader-local.js`, the `load="click"` loader for the show.fm WordPress plugin and other self-hosters. It is the same loader with no CDN default: it takes `v1.js` from `window.showfmEmbedSrc`, then from its `data-src`, and with neither it does nothing, so the elements keep their fallback markup. The file names no remote host. `click-loader.js` is unchanged.

## 1.6.0

### Minor Changes

- [#16](https://github.com/Minim-Digital/showfm-embed/pull/16) [`d999505`](https://github.com/Minim-Digital/showfm-embed/commit/d9995050f46a99c832b259be1c5afa8ae8ec495e) Thanks [@danmaby](https://github.com/danmaby)! - `<showfm-player>` gets `mini-player="on"` (off by default) and `mini-player-position`: when the visitor scrolls the player out of view while it plays, the page's mini-player takes over the player's own audio, so nothing restarts, and one audio still plays at a time. The episode list's playing or paused row now has a Transcript button that opens the follow-along transcript inside the row, or in a grid as a full-width panel under the playing card's row with a Close button. It is offered only when the episode's audio and transcript are on show.fm, and not in the compact layout.

  "Powered by show.fm" now follows the show's plan on every element: `credit="off"` hides it only when the public API's branding payload allows it (a show whose plan includes branding removal and that has turned the credit off), and it shows when no payload has loaded, including under the player's and the list's error cards. The WordPress plugin passes `platform="wordpress"`, with which `credit="off"` hides it for any show, as WordPress.org requires a credit in plugin code to be opt-in. The elements' API calls no longer parse `Retry-After`, which none of them waits on; `apiGet` still does.

## 1.5.0

### Minor Changes

- [#12](https://github.com/Minim-Digital/showfm-embed/pull/12) [`029a7e1`](https://github.com/Minim-Digital/showfm-embed/commit/029a7e1bae28cb7ec25cdffccd4148c534d6cd85) Thanks [@danmaby](https://github.com/danmaby)! - Every element now reads the same `--showfm-*` styling hooks (accent, accent text, surface, background, text, muted, border, waveform, focus ring, font, title font, font scale, radius, space, bottom offset and height), and every colour derived from them reaches WCAG AA in light and dark, in every state: the player's error message is now a card in its palette, and the play button's messages use the palette (on `--showfm-background`) instead of the page's text colour. The player now uses the page's font, as the other elements do, and its four heights are unchanged in any font. The episode list's play buttons and Minimal's play pill are drawn as designed, round and in the accent: they had no styles since the list shipped.

## 1.4.1

### Patch Changes

- [#13](https://github.com/Minim-Digital/showfm-embed/pull/13) [`ebcb704`](https://github.com/Minim-Digital/showfm-embed/commit/ebcb7043279db4ac7d45e73a7ec3c948876c8e2f) Thanks [@danmaby](https://github.com/danmaby)! - Fix catastrophic backtracking in the VTT parser

## 1.4.0

### Minor Changes

- [#10](https://github.com/Minim-Digital/showfm-embed/pull/10) [`44d63b2`](https://github.com/Minim-Digital/showfm-embed/commit/44d63b290b0ffbd1f1269cdb6b6cebb792193273) Thanks [@danmaby](https://github.com/danmaby)! - Add `<showfm-transcript>`, the follow-along transcript. It follows a player or list on the page (`for`), an episode (`episode`), or whatever plays, and highlights the line being spoken, word by word when the WebVTT has word timings (falling back to whole lines when it has none, or when the timings no longer match the audio). A click on a line seeks. It has search with match navigation, "Back to now" when the visitor scrolls away, a narrow layout for sidebars, loading, error, suspended and empty states at a fixed height, and only the lines near the one in view are in the DOM, so long transcripts stay light. It takes `height`, `heading-level`, `load="click"`, `theme`, `accent` and `lang`, and its strings ship in English, German and French. On the CDN its code is a lazy chunk (`cdn/chunks/transcript-*.js`); the npm root bundles it.

  The player gets `transcript="on|open"`: a Transcript button that opens the transcript under the standard player, which grows downwards. The player mounts the transcript itself, so the option works from `@showfm/embed/svelte` too. The mini-player gets its Transcript toggle: a panel above the bar, or in the phone sheet, that follows the shared audio. The click loader draws a "Load transcript" facade for a `load="click"` transcript, and `showfm.load()` now also marks elements added after the loader ran, which load when `v1.js` arrives. Removing `load="click"` from an element that has not loaded yet loads it. `@showfm/embed/server` adds `renderTranscriptHTML`, the transcript as paragraphs for search engines and visitors without JavaScript, with shared fixtures, and `v1-fallback.css` keeps that text inside `--showfm-height` until the element upgrades.

  The episode list's accent text in the dark theme now reaches 4.5:1 on the tint; it had stayed at the 3:1 fill colour.

## 1.3.0

### Minor Changes

- [#8](https://github.com/Minim-Digital/showfm-embed/pull/8) [`617b046`](https://github.com/Minim-Digital/showfm-embed/commit/617b04656e28199563a0d063c29feb7cfe304a02) Thanks [@danmaby](https://github.com/danmaby)! - Add `<showfm-play>`, a play button for one episode (by UUID, or the latest for a podcast) as an icon, a labelled button or a link in a sentence, in two sizes, with every state: loading, playing, paused, can't be played, blocked by the browser, suspended and collapsed on 404. It keeps one line of the same height in every state, takes `credit`, `load="click"`, `theme`, `accent` and `lang`, and its strings ship in English, German and French.

  Add the page's mini-player, which the first play from a button opens (`mini-player`, on by default) and which `<showfm-episodes mini-player="on">` now opens too: a bar along the bottom of the window, a pill in either corner when collapsed (`mini-player-position`), and on phones a 64px bar with a sheet for the full controls. It follows the page's shared audio, carries "Powered by show.fm" when no embed above it does, and rises above a cookie bar with `--showfm-bottom-offset`. On the CDN the button and the mini-player are one lazy chunk (`cdn/chunks/play-*.js`); the npm root bundles it. The click loader draws a play button's facade as its button alone, and `v1-fallback.css` keeps the button's line before it upgrades.

## 1.2.0

### Minor Changes

- [#6](https://github.com/Minim-Digital/showfm-embed/pull/6) [`265e807`](https://github.com/Minim-Digital/showfm-embed/commit/265e8073f98d8530f7b484e9e5c665811f56d8d3) Thanks [@danmaby](https://github.com/danmaby)! - Add `<showfm-episodes>`, a podcast's episodes as a list or grid, each one playable. It has Card and Minimal variants (`variant`), list, grid and compact layouts with an `auto` rule, `count` with "Load more", `season` and `hide` filters, `descriptions`, `heading-level`, `credit`, `load="click"`, `theme`, `accent` and `lang`, and keeps `--showfm-height` as its minimum height. On the CDN its code is a lazy chunk (`cdn/chunks/`) that `v1.js` adds only when a list is on the page; the npm root bundles it. JSX typings and the Custom Elements Manifest include it.

  The player and the list now drop any URL from the API that is not absolute `http` or `https` before it can become a link, an image or the audio source.

## 1.1.0

### Minor Changes

- [#4](https://github.com/Minim-Digital/showfm-embed/pull/4) [`9e02a43`](https://github.com/Minim-Digital/showfm-embed/commit/9e02a432910c99e2d79cc64daa22b3efaa33a3cc) Thanks [@danmaby](https://github.com/danmaby)! - Shared foundations for every element. The player gets `heading-level`, `credit` and `load="click"` (with an inline click loader and `showfm.load()`), German and French strings with overrides, one error string, a page audio controller (one plays at a time, "Powered by show.fm" once per page), collapse on 404 with no schedule leak, a suspended-show message on 403, and no Download for audio hosted elsewhere. `@showfm/embed/server` adds `renderEpisodeHTML`, `renderEpisodeListHTML`, `episodeJsonLd`, the API client and the WebVTT parser, and the package ships `cdn/click-loader.js`, `cdn/v1-fallback.css` and shared fallback fixtures. The CDN script carries English only and loads German or French from `cdn/locales/` when an element needs them.

## 1.0.0

### Major Changes

- [#2](https://github.com/Minim-Digital/showfm-embed/pull/2) [`3fb1bc0`](https://github.com/Minim-Digital/showfm-embed/commit/3fb1bc08cdf8e340e57ae17545899a05f0179b9e) Thanks [@danmaby](https://github.com/danmaby)! - First release. The show.fm player as the `<showfm-player>` custom element (with the `<podcasterplus-player>` alias), imported unchanged from the show.fm app. It ships as a classic script (`dist/cdn/v1.js`, the file served as `/player/v1.js`), an ESM entry that registers the elements, and Svelte 5 source at `@showfm/embed/svelte`. It also includes the height contract constants, a Custom Elements Manifest and JSX typings for React, Preact and Solid.
