---
'@antennajs/adapter-hono': minor
'@antennajs/core': minor
---

Add `inertia.flash()` and `render(...).flash()` for one-time `page.flash` data on Inertia v2.3.3+ clients. With a supplied session, Hono carries page flash across redirects and asset-version reloads without extending validation errors on ordinary redirects.
