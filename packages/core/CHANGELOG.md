# @antennajs/core

## 2.1.1

### Patch Changes

- 46ebf60: Replace top-level props and view data passed to `with({ ... })` and `withViewData({ ... })`, as `render()` does. They were deep-merged before, so a shorter array kept the old items past its length and shared objects were changed for later requests.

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
- 436e303: Render top-level dotted keys such as `auth.user` in shared and page props as nested data. Dots inside nested data remain literal.
- b411770: Fix infinite scrolling without an explicit wrapper: append or prepend to the `data` list on paginator objects, or to the prop itself for bare arrays.
- 3f0e008: Install the `type-fest` dependency referenced by the public TypeScript declarations so consumers do not need to install it themselves.
- 0b6bf74: Fix plain-object scroll paginators: resolve page data without overwriting `toInertiaScrollMetadata()` or exposing its result as a page prop.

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
  - a368cec: fix: Nullable ScrollMetadata methods
  - c8be4fb: fix(ScrollProps): Throw error after making sure we cannot get a scroll metadata provider
  - ef8d603: fix(core): Fixed response props resolvers. Improved typings

    - Missing `await` when resolving `toInertiaProperties()` methods.
    - Fixed `Inertia.resolvePartialProperties()` only resolving `BaseProp` instances for full requests.
    - Fixed resolving properties from `only` and `except` headers not supporting dot-notation filtering.
    - Fixed `Inertia.resolveArrayableProperties()` trying to resolve dot-notated property keys in nested object/arrays.
    - Fixed `Inertia.resolveAlways()` always filtering `onlyProps` even if there were no keys listed.
    - Improved internal typings to keep as close as client-side Inertia typings, but only with the types we need on the server-side.

  - d298183: chore: Allow esbuild in workspace

## 2.0.0-beta.3

### Patch Changes

- c8be4fb: fix(ScrollProps): Throw error after making sure we cannot get a scroll metadata provider

## 2.0.0-beta.2

### Patch Changes

- 019d69e: enhancement(infinite-scroll): Ability for scroll value to provide scroll metadata
  - Testing ability to omit scroll "data wrapper".
  - Fixed typings from ScrollMetadata

## 2.0.0-beta.1

### Patch Changes

- ef8d603: fix(core): Fixed response props resolvers. Improved typings
  - Missing `await` when resolving `toInertiaProperties()` methods.
  - Fixed `Inertia.resolvePartialProperties()` only resolving `BaseProp` instances for full requests.
  - Fixed resolving properties from `only` and `except` headers not supporting dot-notation filtering.
  - Fixed `Inertia.resolveArrayableProperties()` trying to resolve dot-notated property keys in nested object/arrays.
  - Fixed `Inertia.resolveAlways()` always filtering `onlyProps` even if there were no keys listed.
  - Improved internal typings to keep as close as client-side Inertia typings, but only with the types we need on the server-side.

## 2.0.0-beta.0

### Major Changes

- eaaf87a: InertiaJS 2.0 compatibility

### What Changed

We have upgraded the core implementation to be compatible with the new InertiaJS v2 features.
This also applies for our HonoJS adapter (currently the only we distribute).

### Breaking changes

- There were some improvements in typings across all codebase. This shouldn't represent an inconvenience
  for most of you, instead, it should more clearly outline what data types we support in every API

## 1.0.0

### Major Changes

- 67b1f0c: Preparing for v1: General clean up and standardization

### Breaking changes

- `InertiaVersion` type now also accepts raw `string`, `null` values or Promises returning such types, as well as functions returning `Promise`s or non-`Promise`s.
- `Inertia.getVersion()` may return a `Promise`, depending on the implementation given.

### Patch Changes

- 3e79ea1: Fix `main` package entry, add `module` package entry

## 1.0.0-beta.1

### Patch Changes

- 01a7af9: Fix `main` package entry, add `module` package entry

## 1.0.0-beta.0

### Major Changes

- 67b1f0c: Preparing for v1: General clean up and standardization

### Breaking changes

- `InertiaVersion` type now also accepts raw `string`, `null` values or Promises returning such types, as well as functions returning `Promise`s or non-`Promise`s.
- `Inertia.getVersion()` may return a `Promise`, depending on the implementation given.

## 0.2.1

### Patch Changes

- 44975bf: Fix InertiaResponse not properly working as a thenable
- 36dc52a: Lint + Format with Biome

## 0.2.0

### Minor Changes

- 55f8186: Match Inertia's SSR spec and expect SSR payload's `head` property to be an array of strings instead of a string.

## 0.1.3

### Patch Changes

- 5633d3f: core: Add support for parsing Location from URL object. Fixed bug where location API receved Response instead of Request object
