---
'@antennajs/core': patch
'@antennajs/adapter-hono': patch
---

Fix plain-object scroll paginators: resolve page data without overwriting `toInertiaScrollMetadata()` or exposing its result as a page prop.
