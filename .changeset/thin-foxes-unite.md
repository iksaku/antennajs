---
'@antennajs/core': patch
'@antennajs/adapter-hono': patch
---

Fix infinite scrolling without an explicit wrapper: append or prepend to the `data` list on paginator objects, or to the prop itself for bare arrays.
