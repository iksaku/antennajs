---
'@antennajs/adapter-hono': patch
---

Fix Hono middleware returning a 500 when a route returns a response with read-only headers, such as `Response.redirect()` or a response from `fetch()`.
