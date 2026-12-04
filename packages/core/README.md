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

If your store only accepts strings, encode values in `set` and decode them in `get`.
With a session and an Inertia v2.3.3+ client, use `inertia.flash('notice', 'Saved')`
to send a [one-time message](https://inertiajs.com/docs/v2/data-props/flash-data).
Read it from `page.flash.notice` in your component.

## Once props

Use a [once prop](https://inertiajs.com/docs/v2/data-props/once-props) for data that
changes infrequently. With an Inertia v2.2.20+ client, `loadCountries()` runs on
the first visit. The browser reuses the list when navigating between pages that
declare the same top-level prop:

```ts
return inertia.render(request, 'Checkout', {
  countries: Inertia.once(() => loadCountries()),
})
```

Use `inertia.shareOnce('countries', () => loadCountries())` to share the list across
pages. A partial reload that requests `countries` fetches it again.

- `.until(3600)` remembers the value for an hour; you can also pass a `Date`.
- `.fresh()` forces a new value even when the browser has one.
- `.as('country-list')` lets different prop names reuse the same value.
- Optional, deferred, and merge props also support `.once()`.

## Available Adapters

- [HonoJS](https://github.com/iksaku/antennajs/tree/main/packages/adapter-hono)
