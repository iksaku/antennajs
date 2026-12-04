---
'@antennajs/core': minor
'@antennajs/adapter-hono': minor
---

Use the request's session for `clearHistory()` so it survives redirects and is consumed by the next Inertia render. `inertia.session` provides `get`, `set`, `unset`, and `pull`, scoped to `inertia.` keys.

Pass a store to core or return it from Hono's `session` middleware option for the current request. Construction throws a `TypeError` if a supplied store lacks callable `get`, `set`, or `unset` methods. These methods must be synchronous. With no session, pages still render normally, but calling `clearHistory()` throws.
