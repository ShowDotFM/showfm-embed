---
'@showfm/embed': minor
---

Accessibility, to WCAG 2.2 level AA.

- Booking form: a time zone button is named by the zone it shows and shows it in full; the edge of each field stands 3:1 against the form; a search of the time zones says what it finds (two new strings, `timeZonesFoundOne` and `timeZonesFoundOther`); a focused time is never under the Confirm bar; the link under the form reads on a page of any colour; a pressed button that goes hands its focus to a neighbour; each guest's fields are in a group named for the guest; the chosen day and the filled buttons keep a mark in forced colours; the 12h and 24h switch shows its focus ring after an arrow key in every browser.
- Player: a narrow compact player keeps Mute inside its card; an audio that fails after Play is announced and focus goes to "Try again"; the scrubber has a track line that can be seen before anything has played, drawn on whole device pixels; the link and the credit of a player that could not load are 24 pixels tall and show the player's own focus ring; the sentence of a player that could not load, or whose show is not available, wraps in a narrow card and under wider text spacing and never widens the page, and the fall back's audio control stays inside the card.
- Mini-player: it keeps room for itself at the end of the page, and scrolls clear of its bar an element of the page that the keyboard brings the focus to under it, when the element fits in the room above the bar and is not fixed or sticky.
- Transcript: in a narrow card the search field keeps a row to itself, and the count of a search and its buttons go under it.
- Fallback markup: `renderEpisodeHTML` names its audio control with the episode's title (`aria-label`, after `src`). A title that is empty or only white space gives no name. The cases in `fixtures/fallback/` say the new bytes, with two new ones, and a port of the markup has to follow them.
- `load="click"`: the facade's button has a focus ring of its own on any theme, and its words wrap in a narrow column, in the player's own facade too. A transcript loaded by a press says "Transcript loaded" (a new string, `transcriptLoaded`) and takes the focus, as a list does: its search field after a press from the keyboard, its text after a pointer's press. A page that pasted an earlier loader must paste this one to get the ring and the wrapping.
