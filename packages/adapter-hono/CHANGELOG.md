# @antennajs/adapter-hono

## 2.1.1

### Patch Changes

- af876a1: Pin the Hono adapter to the exact core version it was released with.
- Updated dependencies [46ebf60]
  - @antennajs/core@2.1.1

## 2.1.0

### Minor Changes

- 9237285: Support `Inertia.scroll(...).defer()` and named deferred groups. Scroll data and pagination metadata load together on the requested partial reload.
- ce7ede5: Customize `page.url` with `inertia.resolveUrlUsing()` or Hono's `urlResolver` middleware option.
- 35f9d64: Use the request's session for `clearHistory()` so it survives redirects and is consumed by the next Inertia render. `inertia.session` provides `get`, `set`, `unset`, and `pull`, scoped to `inertia.` keys.

  Pass a store to core or return it from Hono's `session` middleware option for the current request. Construction throws a `TypeError` if a supplied store lacks callable `get`, `set`, or `unset` methods. These methods must be synchronous. With no session, pages still render normally, but calling `clearHistory()` throws.

- ea58de3: Fall back to client rendering when the SSR callback fails or returns `null`, using the configured initial page format.
- ea76d58: Add an opt-in `useScriptElementForInitialPage` setting to send initial page data in a JSON script element. The root element's `data-page` attribute remains the default.
- ea36418: Add `inertia.flash()` and `render(...).flash()` for one-time `page.flash` data on Inertia v2.3.3+ clients. With a supplied session, Hono carries page flash across redirects and asset-version reloads without extending validation errors on ordinary redirects.
- cb14c08: Support Inertia v2 once props and shared once props. Matching clients can reuse values across pages without rerunning their server callbacks. Once props support custom keys, expiry, forced refresh, partial reloads, and composition with optional, deferred, and merge props.
- 83bfeae: Flash validation errors with Hono's `withErrors(messages, bag)` before redirecting. The next request shares them in `props.errors`, including on partial visits, and an asset-version conflict keeps them for the browser reload. The session wrapper implements flash over the existing `get`, `set`, and `unset` store interface. Sessionless direct renders can still supply `inertiaErrors`. The middleware supports named bags, `X-Inertia-Error-Bag`, and `withAllErrors`.

### Patch Changes

- 8016312: Allow async scroll metadata callbacks in the TypeScript declarations for `@antennajs/adapter-hono/async`.
- 2947036: Return the page instead of a 409 reload when neither the client nor the server has an asset version.
- 668d98b: Forward history encryption and clearing settings to rendered page responses.

  Bind async adapter methods to the current request's Inertia instance so history
  settings are applied to that request rather than the global proxy.

  Keep the Hono adapter's core dependency external so both standard and async
  entrypoints accept `ScrollMetadata` and scroll props imported from
  `@antennajs/core` without duplicate class identity errors.

- 6e9c07a: Use the metadata callback passed to `Inertia.scroll()` even when the paginator provides its own scroll metadata. Omit the callback to keep using the paginator’s metadata.
- 14a5439: Fix Hono's strict TypeScript declarations. Hono's `render(component, props?)` always uses the middleware request and throws if you pass a request instead of a component name. Standalone core still takes `render(request, component, props?)`.

  `render().then(...)` now passes the rendered `Response` to the fulfillment callback and render errors to the rejection callback.

- ec83462: Recognize class methods for page props, array conversion, and scroll metadata. Class instances retain access to their private fields when composing props.
- 1dbd168: Pass the request's Inertia instance as the third argument to `onVersionChange`. The default handler preserves flash for the browser's reload; returning a custom 409 does not. Subclasses that delegate to `super.onVersionChange` should forward the instance to preserve flash. Expire old flash data even if middleware setup fails after the session has loaded.

  Route redirects now call the protected `reflash(inertia)` hook. If your middleware subclass already uses that name for a different helper, rename the helper.

- b411770: Fix infinite scrolling without an explicit wrapper: append or prepend to the `data` list on paginator objects, or to the prop itself for bare arrays.
- 3f0e008: Install the `type-fest` dependency referenced by the public TypeScript declarations so consumers do not need to install it themselves.
- 0b6bf74: Fix plain-object scroll paginators: resolve page data without overwriting `toInertiaScrollMetadata()` or exposing its result as a page prop.
- Updated dependencies [9237285]
- Updated dependencies [ce7ede5]
- Updated dependencies [668d98b]
- Updated dependencies [6e9c07a]
- Updated dependencies [14a5439]
- Updated dependencies [35f9d64]
- Updated dependencies [ea58de3]
- Updated dependencies [ea76d58]
- Updated dependencies [ec83462]
- Updated dependencies [ea36418]
- Updated dependencies [436e303]
- Updated dependencies [cb14c08]
- Updated dependencies [83bfeae]
- Updated dependencies [b411770]
- Updated dependencies [3f0e008]
- Updated dependencies [0b6bf74]
  - @antennajs/core@2.1.0

## 2.0.0

### Major Changes

- eaaf87a: InertiaJS 2.0 compatibility

  ### What Changed

  We have upgraded the core implementation to be compatible with the new InertiaJS v2 features.
  This also applies for our HonoJS adapter (currently the only we distribute).

  ### Breaking changes

  - There were some improvements in typings across all codebase. This shouldn't represent an inconvenience
    for most of you, instead, it should more clearly outline what data types we support in every API

  ### Patch Changes

  - 9cc8989: enhancement(infinite-scroll): Ability for scroll value to provide scroll metadata
    - Testing ability to omit scroll "data wrapper".
    - Fixed typings from ScrollMetadata
  - c8be4fb: fix(ScrollProps): Throw error after making sure we cannot get a scroll metadata provider
  - 5151f85: fix(adapter-hono): Fix static methods cannot be called in `adapter-hono/async`
  - Updated dependencies [9cc8989]
  - Updated dependencies [a368cec]
  - Updated dependencies [c8be4fb]
  - Updated dependencies [ef8d603]
  - Updated dependencies [eaaf87a]
  - Updated dependencies [d298183]
    - @antennajs/core@2.0.0

## 2.0.0-beta.3

### Patch Changes

- c8be4fb: fix(ScrollProps): Throw error after making sure we cannot get a scroll metadata provider
- Updated dependencies [c8be4fb]
  - @antennajs/core@2.0.0-beta.3

## 2.0.0-beta.2

### Patch Changes

- 019d69e: enhancement(infinite-scroll): Ability for scroll value to provide scroll metadata
  - Testing ability to omit scroll "data wrapper".
  - Fixed typings from ScrollMetadata
- Updated dependencies [019d69e]
  - @antennajs/core@2.0.0-beta.2

## 2.0.0-beta.1

### Patch Changes

- 5151f85: fix(adapter-hono): Fix static methods cannot be called in `adapter-hono/async`
- Updated dependencies [ef8d603]
  - @antennajs/core@2.0.0-beta.1

## 2.0.0-beta.0

### Major Changes

- eaaf87a: InertiaJS 2.0 compatibility

### What Changed

We have upgraded the core implementation to be compatible with the new InertiaJS v2 features.
This also applies for our HonoJS adapter (currently the only we distribute).

### Breaking changes

- There were some improvements in typings across all codebase. This shouldn't represent an inconvenience
  for most of you, instead, it should more clearly outline what data types we support in every API

#### Patch Changes

- Updated dependencies [eaaf87a]
- @antennajs/core@2.0.0-beta.0

## 1.0.0

### Major Changes

- 5273708: Preparing for v1: Revamped implementation

### Changes

- New `createInertiaMiddleware()` function to configure an Inertia middleware easily.
- New `@antennajs/adapter-hono/async` package that makes Inertia globally accessible. [Checkout our new documentation](../packages/adapter-hono#globally-available-inertia-instance) to learn more.
- Updated documentation to reflect new features.
- General clean up to align with `core` changes.

### Breaking Changes

- A default export is no longer provided for the package. Please use: `import { Inertia } from '@antennajs/adapter-hono'`
- `Inertia` instance no longer accepts Hono's context as a parameter in its methods. Please use `Inertia.from(ctx)` instead as the Inertia instance is now context-aware.
- `Inertia.middleware()` method no longer available. Please the new exported function: `import { createInertiaMiddleware } from '@antennajs/adapter-hono'`.
  - If you prefer, you can extend our `Middleware` class. [Checkout our new documentation](../packages/adapter-hono#class-based-middleware) to learn more.

### Patch Changes

- 3e79ea1: Fix `main` package entry, add `module` package entry
- Updated dependencies [3e79ea1]
- Updated dependencies [67b1f0c]
  - @antennajs/core@1.0.0

## 1.0.0-beta.1

### Patch Changes

- 01a7af9: Fix `main` package entry, add `module` package entry.
- Updated dependencies [01a7af9]
  - @antennajs/core@1.0.0-beta.1

## 1.0.0-beta.0

### Major Changes

- 5273708: Preparing for v1: Revamped implementation

### Changes

- New `createInertiaMiddleware()` function to configure an Inertia middleware easily.
- New `@antennajs/adapter-hono/async` package that makes Inertia globally accessible. [Checkout our new documentation](../packages/adapter-hono#globally-available-inertia-instance) to learn more.
- Updated documentation to reflect new features.
- General clean up to align with `core` changes.

### Breaking Changes

- A default export is no longer provided for the package. Please use: `import { Inertia } from '@antennajs/adapter-hono'`
- `Inertia` instance no longer accepts Hono's context as a parameter in its methods. Please use `Inertia.from(ctx)` instead as the Inertia instance is now context-aware.
- `Inertia.middleware()` method no longer available. Please the new exported function: `import { createInertiaMiddleware } from '@antennajs/adapter-hono'`.
  - If you prefer, you can extend our `Middleware` class. [Checkout our new documentation](../packages/adapter-hono#class-based-middleware) to learn more.

### Patch Changes

- Updated dependencies [67b1f0c]
  - @antennajs/core@1.0.0-beta.0

## 0.2.1

### Patch Changes

- 44975bf: Fix InertiaResponse not properly working as a thenable
- 36dc52a: Lint + Format with Biome
- Updated dependencies [44975bf]
- Updated dependencies [36dc52a]
  - @antennajs/core@0.2.1

## 0.2.0

### Minor Changes

- 55f8186: Match Inertia's SSR spec and expect SSR payload's `head` property to be an array of strings instead of a string.

### Patch Changes

- Updated dependencies [55f8186]
  - @antennajs/core@0.2.0

## 0.1.4

### Patch Changes

- 8206f79: adapter-hono: Expose Inertia.share() API
- Updated dependencies [5633d3f]
  - @antennajs/core@0.1.3

## 0.1.3

### Patch Changes

- 9bc131b: bug(middleware): Pull referer value from request headers instead of request property
