---
'@antennajs/core': patch
'@antennajs/adapter-hono': patch
---

Use the metadata callback passed to `Inertia.scroll()` even when the paginator provides its own scroll metadata. Omit the callback to keep using the paginator’s metadata.
