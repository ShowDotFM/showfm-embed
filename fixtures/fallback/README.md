# Fallback markup fixtures

Shared cases for the light-DOM fallback markup and the JSON-LD that
`@showfm/embed/server` produces. The WordPress plugin's PHP port runs the
same cases, so both produce the same bytes. They ship in the package at
`@showfm/embed/fixtures/fallback/*.json`.

Each file is one case:

| Field         | What it is                                                                                     |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `description` | What the case shows.                                                                           |
| `function`    | `renderEpisodeHTML`, `renderEpisodeListHTML`, `renderTranscriptHTML` or `episodeJsonLd`.       |
| `args`        | The arguments, in order.                                                                       |
| `expected`    | The exact HTML string, or for `episodeJsonLd` the object (compare decoded JSON, not the text). |

`renderTranscriptHTML` cases pass parsed cues (`{ speaker, text }`), so a
port needs no WebVTT parser to run them. The TypeScript function also takes
the WebVTT text, which it parses with `parseVtt` first.

`renderEpisodeHTML` names its audio control with the episode's title
(`aria-label`, after `src`), escaped as the title link's text is. A title
that is empty, or only spaces, tabs and line breaks, gives no name.

`src/lib/__tests__/fallback.test.ts` checks every case against the
TypeScript functions. A change to the markup changes these files, and the
PHP port has to follow.
