---
'@antennajs/core': patch
'@antennajs/adapter-hono': patch
---

Forward history encryption and clearing settings to rendered page responses.

Bind async adapter methods to the current request's Inertia instance so history
settings are applied to that request rather than the global proxy.

Keep the Hono adapter's core dependency external so both standard and async
entrypoints accept `ScrollMetadata` and scroll props imported from
`@antennajs/core` without duplicate class identity errors.
