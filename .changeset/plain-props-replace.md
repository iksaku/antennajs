---
'@antennajs/core': patch
---

Replace top-level props and view data passed to `with({ ... })` and `withViewData({ ... })`, as `render()` does. They were deep-merged before, so a shorter array kept the old items past its length and shared objects were changed for later requests.
