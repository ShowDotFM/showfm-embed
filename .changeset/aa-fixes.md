---
'@showfm/embed': minor
---

Accessibility, to WCAG 2.2 level AA.

- Booking form: a time zone button is named by the zone it shows and shows it in full; the edge of each field stands 3:1 against the form; a search of the time zones says what it finds; a focused time is never under the Confirm bar; the link under the form reads on a page of any colour; a pressed button that goes hands its focus to a neighbour; each guest's fields are in a group named for the guest; the chosen day and the filled buttons keep a mark in forced colours; the 12h and 24h switch shows its focus ring after an arrow key in every browser.
- Player: a narrow compact player keeps Mute inside its card; an audio that fails after Play is announced and focus goes to "Try again"; the scrubber has a track line that can be seen before anything has played; the link and the credit of a player that could not load are 24 pixels tall and show the player's own focus ring; a suspended show's message no longer widens a narrow page under wider text spacing.
- Mini-player: it keeps room for itself at the end of the page and scrolls a focused element of the page clear of its bar.
- Transcript: in a narrow card the search field keeps a row to itself, and the count of a search and its buttons go under it.
- Fallback markup: `renderEpisodeHTML` names its audio control with the episode's title (`aria-label`, after `src`). A title that is empty or only white space gives no name. The cases in `fixtures/fallback/` say the new bytes, with two new ones, and a port of the markup has to follow them.
- `load="click"`: the facade's button has a focus ring of its own on any theme, and its words wrap in a narrow column. A transcript loaded by a press says "Transcript loaded" and takes the focus, as a list does. A page that pasted an earlier loader must paste this one to get the ring and the wrapping.
