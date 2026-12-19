---
'@antennajs/adapter-hono': patch
---

Keep page flash data for the next visit when the middleware redirects an empty Inertia response back, and when a route returns `Inertia.location()` on an Inertia visit.
