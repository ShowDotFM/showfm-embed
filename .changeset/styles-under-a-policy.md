---
'@showfm/embed': minor
---

The elements are styled on a page whose Content Security Policy allows no inline styles.

- Every element's shadow root adopts its CSS as constructed style sheets, which a policy on inline styles does not refuse. `style-src` needs nothing for the elements, so a policy that held `'unsafe-inline'` only for them can drop it.
- A browser without constructed style sheets (by compatibility data Firefox before 101 and Safari before 16.4) is given `<style>` elements as before, now with the page's nonce: the nonce of the `v1.js` script tag, else of a `<meta property="csp-nonce" nonce="...">` in the page. The `<meta>` is new, and is how a page gives its nonce to the npm build. By the same data a `<meta>` has a `nonce` to read from Firefox 75 and Safari 15.4.
- The `load="click"` loader gives its `<style>` element the nonce of its own tag. Where a page refuses the element, the document adopts the same rules instead. A site that pasted an earlier loader must paste this one in its place for either.
- In Svelte (`@showfm/embed/svelte`) the video's stage and the transcript reader each add one `<style>` element where the player stands, with the `<meta>`'s nonce when there is one. Where a page refuses the element, the document, or the shadow root the player is in, adopts the same rules instead until the last player that needs them has gone. A player built outside a document is looked at once it is in one.
- The three style attributes in the elements' markup are now rules in their stylesheets.
- On a page with no policy every element looks and behaves as it did, also after a page has moved it into another document, where it is given its CSS again. What a page's script can see differently: in a browser with constructed style sheets a shadow root holds no `<style>` elements, and its CSS is in `adoptedStyleSheets`. So a `<style>` element that a page's script puts inside one of the elements' shadow roots now comes before the element's CSS in the cascade, wherever it stands in the root. Style sheets of the page's own that such a root adopts keep their places.

The README's "Content Security Policy" section says what a page's policy must still allow.
