---
'@antennajs/adapter-hono': minor
'@antennajs/core': minor
---

Flash validation errors with Hono's `withErrors(messages, bag)` before redirecting. The next request shares them in `props.errors`, including on partial visits, and an asset-version conflict keeps them for the browser reload. The session wrapper implements flash over the existing `get`, `set`, and `unset` store interface. Sessionless direct renders can still supply `inertiaErrors`. The middleware supports named bags, `X-Inertia-Error-Bag`, and `withAllErrors`.
