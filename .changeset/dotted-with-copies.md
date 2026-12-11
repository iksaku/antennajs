---
'@antennajs/core': patch
---

Copy the objects on a dotted `with('a.b', value)` or `withViewData('a.b', value)` path before setting it. The value was written into the shared or caller-owned object, so it also showed up in later responses.
