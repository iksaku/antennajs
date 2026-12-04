# @antennajs

Integrate the [InertiaJS](https://inertiajs.com) protocol in your
JavaScript backends, allowing you to create full-stack applications
writen completely in JavaScript.

## Features

- 🔋 Complete coverage of the [InertiaJS Protocol](https://inertiajs.com/the-protocol).
- 🌈 Bring your own Inertia-compatible frontend framework.
- 📝 Server-side Rendering without running extra processes.
- 🛠️ Customizable middleware logic.

## Sessions

You can pass the visitor's session to `new Inertia('app', session)`. The optional
session implements `InertiaSession` from `@antennajs/core`: synchronous `get(key)`,
`set(key, value)`, and `unset(key)` methods. Providing a session enables
`inertia.clearHistory()` across redirects.

`inertia.session.flash(key, value)` stores a value for the rest of this request
and the next; `get` does not consume it. Hono ages flashed keys at request end.
Other adapters should call `session.ageFlashData()` after handling each request,
before the app commits its store. On an asset-version conflict, call
`session.reflash()` first to keep the values for the reload. These methods act
only on Antenna's flashed keys; `inertia._flash` is reserved for their names.
Store JSON-compatible values, or encode/decode them in a string-only store's adapter.

## Available Adapters

- [HonoJS](https://github.com/iksaku/antennajs/tree/main/packages/adapter-hono)
