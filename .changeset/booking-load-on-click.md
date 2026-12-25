---
'@showfm/embed': patch
---

`showfm.load()` now loads every `load="click"` booking form and thank-you message, on a page with no player as well and before `v1.js` has arrived: both loaders (`click-loader.js` and `click-loader-local.js`) mark them and add `v1.js` for them. They still get no facade. A site that pasted an earlier loader inline must paste this one in its place. The loaders are 62 bytes larger as written.
