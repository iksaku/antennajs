---
'@antennajs/core': patch
'@antennajs/adapter-hono': patch
---

Fix Hono's strict TypeScript declarations. Hono's `render(component, props?)` always uses the middleware request and throws if you pass a request instead of a component name. Standalone core still takes `render(request, component, props?)`.

`render().then(...)` now passes the rendered `Response` to the fulfillment callback and render errors to the rejection callback.
