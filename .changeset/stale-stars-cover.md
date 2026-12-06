---
'@antennajs/adapter-hono': patch
---

Pass the request's Inertia instance as the third argument to `onVersionChange`. The default handler preserves flash for the browser's reload; returning a custom 409 does not. Subclasses that delegate to `super.onVersionChange` should forward the instance to preserve flash. Expire old flash data even if middleware setup fails after the session has loaded.

Route redirects now call the protected `reflash(inertia)` hook. If your middleware subclass already uses that name for a different helper, rename the helper.
