import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const headers = { 'X-Inertia': 'true', 'X-Inertia-Version': 'test' }

class Session extends Map {
  unset(key) {
    this.delete(key)
  }
}

for (const [format, load] of [
  ['ESM', (name) => import(name)],
  ['CommonJS', (name) => require(name)],
]) {
  const { Inertia: Core, ScrollMetadata, Session: ScopedSession } = await load('@antennajs/core')
  const { Hono } = await load('hono')
  const historyCases = [
    { clear: false, encrypt: false },
    { clear: true, encrypt: false },
    { clear: false, encrypt: true },
    { clear: true, encrypt: true },
  ]

  test(`${format}: construction rejects invalid stores and does not resolve callbacks`, () => {
    const invalid = { get() {}, set() {} }
    const error = { name: 'TypeError', message: /get, set and unset/ }
    assert.throws(() => new ScopedSession(invalid), error)
    for (const store of [invalid, null, () => new Session()]) {
      assert.throws(() => new Core('app', store), error)
    }
  })

  test(`${format}: pulling a session value leaves the same-named application key alone`, () => {
    const store = new Session([['notice', 'app notice']])
    const session = new ScopedSession(store)
    session.set('notice', false)
    assert.equal(session.pull('notice', 'missing'), false)
    assert.equal(session.pull('notice', 'missing'), 'missing')
    assert.equal(store.get('notice'), 'app notice')
  })

  test(`${format}: renewing one flash key does not extend another`, () => {
    const values = new Map()
    const store = { get: (k) => values.get(k) ?? null, set: (k, v) => values.set(k, v), unset: (k) => values.delete(k) }
    const post = new ScopedSession(store)
    post.set('user', 7)
    post.flash('errors', 'first')
    post.flash('notice', 'before redirect')
    post.ageFlashData()

    const next = new ScopedSession(store)
    next.flash('errors', 'replacement')
    assert.equal(next.get('notice'), 'before redirect')
    next.ageFlashData()

    const last = new ScopedSession(store)
    assert.equal(last.get('notice'), null)
    assert.equal(last.get('errors'), 'replacement')
    last.ageFlashData()
    assert.equal(last.get('errors'), null)
    assert.equal(last.get('user'), 7)
  })

  test(`${format}: core forwards history settings`, async () => {
    assert.throws(() => new Core().clearHistory(), {
      message: 'clearHistory() requires passing an InertiaSession to Inertia.',
    })
    for (const { clear, encrypt } of historyCases) {
      const session = new Session([['user', 7]])
      const inertia = new Core('app', session)
      assert.equal(inertia.session.store, session)
      if (clear) {
        inertia.clearHistory()
        assert.equal(session.get('inertia.clear_history'), true)
      }
      inertia.encryptHistory()
      inertia.encryptHistory(encrypt)
      const request = new Request('https://example.test/', { headers })
      const response = await inertia.render(request, 'History')
      const page = await response.json()
      assert.equal(page.clearHistory, clear)
      assert.equal(page.encryptHistory, encrypt)
      assert.equal((await (await inertia.render(request, 'Again')).json()).clearHistory, false)
      assert.equal(session.get('user'), 7)
    }
  })

  test(`${format}: the SSR renderer owns the markup even when the initial page script is enabled`, async () => {
    const inertia = new Core()
    inertia.useScriptElementForInitialPage()
    inertia.setView(({ head, body }) => head.join('') + body)
    inertia.setSSR(async (page) => ({ head: [`<title>${page.component}</title>`], body: '<main>Rendered</main>' }))

    const response = await inertia.render(new Request('https://example.test/'), 'Home')
    assert.equal(await response.text(), '<title>Home</title><main>Rendered</main>')
  })

  test(`${format}: a fluent render stays lazy and passes its Response to then()`, async () => {
    const request = new Request('https://example.test/', { headers })
    let reads = 0
    const render = new Core().render(request, 'Home', { count: () => ++reads })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(reads, 0)
    render.with('title', 'Late addition')

    const page = await render.then((res) => res.json())
    assert.deepEqual(page.props, { count: 1, title: 'Late addition' })
  })

  test(`${format}: page props serialize the values of direct and nested promises`, async () => {
    const request = new Request('https://example.test/', { headers })
    const response = await new Core().render(request, 'Profile', {
      user: Promise.resolve({ id: 7 }),
      // biome-ignore lint/suspicious/noThenProperty: PromiseLike props need not be native promises.
      team: { name: { then: (resolve) => resolve('Ops') } },
      badges: Core.always(() => [Promise.resolve(0)]),
    })
    assert.deepEqual((await response.json()).props, { user: { id: 7 }, team: { name: 'Ops' }, badges: [0] })
  })

  test(`${format}: with() replaces top-level props and view data without changing shared data`, async () => {
    const nav = { links: ['home', 'about'] }
    const meta = { title: 'Users', tags: ['a', 'b'] }
    const inertia = new Core()
    inertia.share('nav', nav)
    inertia.setView(({ data }) => JSON.stringify(data))

    const render = (request) =>
      inertia
        .render(request, 'Users', { tags: ['a', 'b', 'c'] })
        .with({ nav: { links: ['admin'] }, tags: ['x'] })
        .withViewData({ meta })
        .withViewData({ meta: { tags: ['x'] } })

    const page = await (await render(new Request('https://example.test/', { headers }))).json()
    assert.deepEqual(page.props, { nav: { links: ['admin'] }, tags: ['x'] })
    const html = await (await render(new Request('https://example.test/'))).text()
    assert.deepEqual(JSON.parse(html), { meta: { tags: ['x'] } })
    assert.deepEqual(nav, { links: ['home', 'about'] })
    assert.deepEqual(meta, { title: 'Users', tags: ['a', 'b'] })
  })

  test(`${format}: dotted with() keys leave shared and caller-owned objects unchanged`, async () => {
    const auth = { user: null, roles: ['guest'] }
    const filters = { search: '' }
    const meta = { title: 'Users' }
    const inertia = new Core()
    inertia.share('auth', auth)
    inertia.setView(({ data }) => JSON.stringify(data))

    const render = (request) =>
      inertia
        .render(request, 'Users', { filters })
        .with('auth.user', { name: 'Ada' })
        .with('auth.roles.0', 'admin')
        .with('filters.search', 'ada')
        .withViewData({ meta })
        .withViewData('meta.title', 'Ada')

    const page = await (await render(new Request('https://example.test/', { headers }))).json()
    assert.deepEqual(page.props, { auth: { user: { name: 'Ada' }, roles: ['admin'] }, filters: { search: 'ada' } })
    const html = await (await render(new Request('https://example.test/'))).text()
    assert.deepEqual(JSON.parse(html), { meta: { title: 'Users' }, 'meta.title': 'Ada' })
    assert.deepEqual(auth, { user: null, roles: ['guest'] })
    assert.deepEqual(filters, { search: '' })
    assert.deepEqual(meta, { title: 'Users' })

    const next = await (await inertia.render(new Request('https://example.test/', { headers }), 'Home')).json()
    assert.deepEqual(next.props, { auth: { user: null, roles: ['guest'] } })
  })

  test(`${format}: then() forwards the original render error to its rejection callback`, async () => {
    const failure = new Error('Count unavailable')
    for (const count of [Promise.reject(failure), () => Promise.reject(failure)]) {
      const render = new Core().render(new Request('https://example.test/', { headers }), 'Home', { count })
      const error = await render.then(undefined, (err) => err)
      assert.equal(error, failure)
    }
  })

  test(`${format}: each page uses the URL resolver selected at render time`, async () => {
    const inertia = new Core()
    const request = new Request('https://internal.test/orders/?tag=a%2Fb&tag=c+d#local', { headers })
    inertia.resolveUrlUsing((current) => {
      assert.equal(current, request)
      return '/store/orders?tag=all#recent'
    })
    const custom = inertia.render(request, 'Orders')
    inertia.resolveUrlUsing()
    assert.equal((await (await custom).json()).url, '/store/orders?tag=all#recent')
    assert.equal((await (await inertia.render(request, 'Orders')).json()).url, '/orders/?tag=a%2Fb&tag=c+d')
  })

  test(`${format}: dotted object keys expand into page props without changing shared data`, async () => {
    const inertia = new Core()
    inertia.share('auth.user.name', 'Ada')
    inertia.share({ 'auth.user.permissions': () => ({ 'posts.edit': true }) })

    const request = new Request('https://example.test/', { headers })
    const page = await (await inertia.render(request, 'Profile', { 'auth.team': 'Design' })).json()
    assert.deepEqual(page.props, {
      auth: { user: { name: 'Ada', permissions: { 'posts.edit': true } }, team: 'Design' },
    })
    assert.deepEqual(inertia.getShared('auth'), { user: { name: 'Ada' } })
  })

  test(`${format}: a dotted page prop replaces a class instance without changing the original`, async () => {
    class Account {
      name = 'Ada'
    }
    const account = new Account()
    const request = new Request('https://example.test/', { headers })
    const response = await new Core().render(request, 'Profile', { account, 'account.plan': 'pro' })

    assert.deepEqual((await response.json()).props, { account: { plan: 'pro' } })
    assert.deepEqual({ ...account }, { name: 'Ada' })
  })

  test(`${format}: class providers compose with existing page props`, async () => {
    class Rows {
      #ids = [9, 2]
      toArray() {
        return this.#ids
      }
    }
    class FeedProps {
      toInertiaProperties({ component }) {
        return { title: component }
      }
    }

    const request = new Request('https://example.test/feed', {
      headers: { ...headers, 'X-Inertia-Partial-Component': 'Feed', 'X-Inertia-Partial-Data': 'title' },
    })
    const response = await new Core().render(request, 'Feed', { rows: Core.always(new Rows()) }).with(new FeedProps())
    assert.deepEqual((await response.json()).props, { rows: [9, 2], title: 'Feed' })
  })

  test(`${format}: rows and scroll metadata use one paginator per visit with a props provider`, async () => {
    for (const number of [11, 22]) {
      const request = new Request(`https://example.test/feed?page=${number}`, { headers })
      let loads = 0
      const posts = Core.scroll(
        () => {
          loads++
          return { data: [number] }
        },
        'data',
        ({ data }) => new ScrollMetadata('page', null, null, data[0]),
      )
      const response = await new Core()
        .render(request, 'Feed', { posts })
        .with({ toInertiaProperties: () => ({ title: 'Feed' }) })
      const page = await response.json()
      assert.deepEqual(page.props, { posts: { data: [number] }, title: 'Feed' })
      assert.equal(page.scrollProps.posts.currentPage, number)
      assert.equal(loads, 1)
    }
  })

  for (const entry of ['@antennajs/core', '@antennajs/adapter-hono', '@antennajs/adapter-hono/async']) {
    const { Inertia, Middleware, createInertiaMiddleware } = await load(entry)

    test(`${format} ${entry}: location keeps its target and uses the redirect header for the request`, () => {
      const address = 'https://example.test/'
      const external = 'https://billing.test/pay?invoice=a%2Fb#details'
      for (const target of ['/orders?tab=open#latest', external, new URL(external)]) {
        for (const ordinaryHeaders of [{}, { 'X-Inertia': '' }]) {
          const ordinary = Inertia.location(new Request(address, { headers: ordinaryHeaders }), target)
          assert.equal(ordinary.status, 302)
          assert.equal(ordinary.headers.get('Location'), String(target))
          assert.equal(ordinary.headers.has('X-Inertia-Location'), false)
        }

        const visit = Inertia.location(new Request(address, { headers }), target)
        assert.equal(visit.status, 409)
        assert.equal(visit.headers.get('X-Inertia-Location'), String(target))
        assert.equal(visit.headers.has('Location'), false)
      }
    })

    test(`${format} ${entry}: the root view receives dotted and bracketed keys literally`, async () => {
      const view = ({ data }) => JSON.stringify(data)
      const withData = (page) =>
        page
          .withViewData({ site: { name: 'Main' } })
          .withViewData('site.name', 'Docs')
          .withViewData('sections[0]', 'Intro')

      let response
      if (entry === '@antennajs/core') {
        response = await withData(new Core().render(new Request('https://example.test/'), 'Home')).view(view)
      } else {
        const app = new Hono().use(createInertiaMiddleware({ view }))
        app.get('/', (ctx) => withData((entry.endsWith('/async') ? Inertia : ctx.var.Inertia).render('Home')))
        response = await app.request('/')
      }

      assert.deepEqual(await response.json(), { site: { name: 'Main' }, 'site.name': 'Docs', 'sections[0]': 'Intro' })
    })

    if (entry === '@antennajs/core') continue

    test(`${format} ${entry}: render uses only the middleware request`, async () => {
      const app = new Hono().use(createInertiaMiddleware({ view: ({ body }) => body, version: () => 'test' }))
      app.get('/context', async (ctx) => {
        const inertia = entry.endsWith('/async') ? Inertia : Inertia.from(ctx)
        assert.throws(() => inertia.render(ctx.req.raw, 'Home'), {
          name: 'TypeError',
          message: /Hono supplies the request/,
        })
        return inertia.render('Home', { id: Promise.resolve(7) })
      })

      const page = await (await app.request('/context?page=2', { headers })).json()
      assert.deepEqual([page.url, page.component, page.props.id], ['/context?page=2', 'Home', 7])
    })

    test(`${format} ${entry}: native redirects keep their location and vary by Inertia`, async () => {
      const target = 'https://example.test/orders'
      const app = new Hono().use(createInertiaMiddleware({ view: ({ body }) => body }))
      app.all('/save/:status', (ctx) => Response.redirect(target, Number(ctx.req.param('status'))))

      const visit = { 'X-Inertia': 'true' }
      for (const [method, headers, from, to] of [
        ['PUT', {}, 302, 302],
        ['GET', visit, 302, 302],
        ['POST', visit, 302, 302],
        ['PUT', visit, 302, 303],
        ['PATCH', visit, 302, 303],
        ['DELETE', visit, 302, 303],
        ['PUT', visit, 301, 301],
        ['PUT', visit, 303, 303],
        ['PUT', visit, 307, 307],
        ['PUT', visit, 308, 308],
      ]) {
        const response = await app.request(`/save/${from}`, { method, headers })
        assert.equal(response.status, to, `${method} ${from} with ${JSON.stringify(headers)}`)
        assert.equal(response.headers.get('Location'), target)
        assert.equal(response.headers.get('Vary'), 'X-Inertia')
      }

      const url = 'https://example.test/save/302?source=edit'
      const stale = await app.request(url, { headers: { ...visit, 'X-Inertia-Version': 'old' } })
      assert.equal(stale.status, 409)
      assert.equal(stale.headers.get('X-Inertia-Location'), url)
      assert.equal(stale.headers.has('Location'), false)
      assert.equal(await stale.text(), '')
    })

    test(`${format} ${entry}: a route can forward a fetch response with read-only headers`, async () => {
      const app = new Hono().use(createInertiaMiddleware({ view: ({ body }) => body }))
      app.get('/export', () => fetch('data:application/octet-stream;base64,AP9h'))

      const response = await app.request('/export', { headers: { 'X-Inertia': 'true' } })
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('Vary'), 'X-Inertia')
      assert.equal(response.headers.get('Content-Type'), 'application/octet-stream')
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), Uint8Array.of(0, 255, 97))
    })

    test(`${format} ${entry}: converting a 302 preserves its relative location, body and both cookies`, async () => {
      const location = '/orders?tab=open#latest'
      const cookies = ['cart=cleared; Path=/', 'notice=saved; Path=/']
      const app = new Hono().use(createInertiaMiddleware({ view: ({ body }) => body }))
      app.patch('/save', (ctx) => ctx.body('Order saved', 302, { Location: location, 'Set-Cookie': cookies }))

      const response = await app.request('/save', { method: 'PATCH', headers: { 'X-Inertia': 'true' } })
      assert.equal(response.status, 303)
      assert.equal(response.headers.get('Location'), location)
      assert.deepEqual(response.headers.getSetCookie(), cookies)
      assert.equal(await response.text(), 'Order saved')
    })

    test(`${format} ${entry}: an empty PUT redirects back only on an Inertia visit`, async () => {
      const referer = 'https://example.test/edit?step=2'
      const app = new Hono().use(createInertiaMiddleware({ view: ({ body }) => body }))
      app.put('/save', (ctx) => ctx.body(null, 200))

      const ordinary = await app.request('/save', { method: 'PUT', headers: { Referer: referer } })
      assert.equal(ordinary.status, 200)
      assert.equal(ordinary.headers.has('Location'), false)
      assert.equal(await ordinary.text(), '')

      const visit = await app.request('/save', { method: 'PUT', headers: { 'X-Inertia': 'true', Referer: referer } })
      assert.equal(visit.status, 303)
      assert.equal(visit.headers.get('Location'), referer)
    })

    test(`${format} ${entry}: an empty Inertia response redirects to the Referer or the site root`, async () => {
      const origin = 'https://store.test:8443'
      const app = new Hono().use(createInertiaMiddleware({ view: ({ body }) => body }))
      app.on(['GET', 'PUT'], '/orders/42/save', (ctx) => ctx.body(null, 200))

      for (const [method, referer, status, location] of [
        ['GET', undefined, 302, origin],
        ['PUT', '', 303, origin],
        ['GET', '/edit?tag=a%2Fb&tag=c+d', 302, `${origin}/edit?tag=a%2Fb&tag=c+d`],
        ['PUT', 'forms/edit?step=2', 303, `${origin}/forms/edit?step=2`],
        ['GET', '/', 302, origin],
        ['GET', '?tab=1', 302, `${origin}?tab=1`],
        ['GET', '/edit/', 302, `${origin}/edit`],
        ['GET', 'forms/edit///?next=/checkout/', 302, `${origin}/forms/edit?next=/checkout/`],
        ['GET', `${origin}/edit/`, 302, `${origin}/edit/`],
        ['GET', '//other.test/edit/', 302, 'https://other.test/edit/'],
      ]) {
        const response = await app.request(`${origin}/orders/42/save?draft=1`, {
          method,
          headers: { 'X-Inertia': 'true', ...(referer !== undefined && { Referer: referer }) },
        })
        assert.equal(response.status, status, referer)
        assert.equal(response.headers.get('Location'), location, referer)
      }
    })

    test(`${format} ${entry}: an empty-response override can reject a visit instead of redirecting`, async () => {
      const error = new Error('Empty Inertia response')
      const app = new Hono().use(
        createInertiaMiddleware({
          view: ({ body }) => body,
          onEmptyResponse() {
            throw error
          },
        }),
      )
      app.onError((err) => {
        throw err
      })
      app.get('/empty', (ctx) => ctx.body(null, 200))
      await assert.rejects(app.request('/empty', { headers: { 'X-Inertia': 'true' } }), error)
    })

    test(`${format} ${entry}: skipped or failed SSR serves the normal initial page`, async (t) => {
      t.mock.method(console, 'error', () => {})
      const failure = new Error('Renderer unavailable')
      for (const useScriptElementForInitialPage of [false, true]) {
        const visit = (ssr) => {
          const app = new Hono().use(
            createInertiaMiddleware({
              rootElementId: 'feed',
              useScriptElementForInitialPage,
              ssr,
              view: ({ head, body }) => `<head>${head.join('')}</head><body>${body}</body>`,
            }),
          )
          app.get('/feed', (ctx) => ctx.var.Inertia.render('Feed', { rows: [9, 2] }))
          return app.request('/feed')
        }
        const expected = await (await visit()).text()
        for (const render of [
          async () => null,
          () => Promise.reject(failure),
          () => {
            throw failure
          },
        ]) {
          const response = await visit(render)
          assert.equal(response.status, 200)
          assert.equal(await response.text(), expected)
        }
      }
    })

    test(`${format} ${entry}: the initial page script carries the same page as an Inertia visit`, async () => {
      const message = 'A & B: "quoted" </ScRiPt> <!-- <example> &lt; ☃'
      const app = new Hono().use(
        createInertiaMiddleware({
          rootElementId: 'sales&ops',
          useScriptElementForInitialPage: true,
          view: ({ body }) => body,
        }),
      )
      app.get('/sales', (ctx) => ctx.var.Inertia.render('Sales', { message }))

      const html = await (await app.request('/sales')).text()
      const script = html.match(/<script\b([^>]*)>([^<]*)<\/script>/i)
      assert.ok(script, 'expected an initial page script containing JSON, not HTML markup')
      assert.match(script[1], /\btype="application\/json"/)
      assert.match(script[1], /\bdata-page="sales&amp;ops"/)
      assert.match(html, /<div id="sales&amp;ops"><\/div>/)

      const page = await (await app.request('/sales', { headers: { 'X-Inertia': 'true' } })).json()
      assert.equal(page.props.message, message)
      assert.deepEqual(JSON.parse(script[2]), page)
    })

    test(`${format} ${entry}: the middleware customizes the page URL but not the version reload location`, async () => {
      const app = new Hono().use(
        createInertiaMiddleware({
          urlResolver: async (request) => {
            const { pathname, search } = new URL(request.url)
            return `/store${pathname}${search}`
          },
          version: () => 'test',
          view: ({ body }) => body,
        }),
      )
      app.get('/orders', (ctx) => ctx.var.Inertia.render('Orders'))

      const url = 'https://internal.test/orders?tag=a%2Fb&tag=c+d'
      const page = await (await app.request(url, { headers })).json()
      assert.equal(page.url, '/store/orders?tag=a%2Fb&tag=c+d')

      const reload = await app.request(url, { headers: { ...headers, 'X-Inertia-Version': 'old' } })
      assert.equal(reload.status, 409)
      assert.equal(reload.headers.get('X-Inertia-Location'), url)
    })

    test(`${format} ${entry}: only real asset version mismatches force a reload`, async () => {
      for (const [server, client, status] of [
        [null, undefined, 200],
        ['', undefined, 200],
        [null, '', 200],
        ['v2', 'v2', 200],
        ['v2', undefined, 409],
        [null, 'v1', 409],
        ['v2', 'v1', 409],
      ]) {
        const app = new Hono()
        app.use(
          '*',
          createInertiaMiddleware({ ...(server !== null && { version: () => server }), view: ({ body }) => body }),
        )
        app.get('/', (ctx) => ctx.var.Inertia.render('Home'))
        const requestHeaders = { 'X-Inertia': 'true' }
        if (client !== undefined) requestHeaders['X-Inertia-Version'] = client
        const response = await app.request('/', { headers: requestHeaders })
        assert.equal(response.status, status)
        if (status === 200) assert.equal((await response.json()).component, 'Home')
        else assert.equal(response.headers.get('X-Inertia-Location'), 'http://localhost/')
      }
    })

    test(`${format} ${entry}: clearHistory survives redirects and clears only the next page in that session`, async () => {
      const app = new Hono()
      const sessions = { alice: new Session(), bob: new Session() }
      const instance = (ctx) => (entry.endsWith('/async') ? Inertia : ctx.var.Inertia)
      app.use('*', (ctx, next) => {
        ctx.set('visitorStore', sessions[ctx.req.header('test-user')])
        return next()
      })
      app.use(
        '*',
        createInertiaMiddleware({
          session: (ctx) => ctx.var.visitorStore,
          version: () => 'test',
          view: ({ body }) => body,
        }),
      )
      app.post('/logout', (ctx) => {
        instance(ctx).clearHistory()
        if (ctx.req.query('flush')) ctx.var.visitorStore.clear()
        return ctx.redirect('/continue', 303)
      })
      app.get('/continue', (ctx) => ctx.redirect('/page'))
      app.get('/page', (ctx) => instance(ctx).render('Page'))
      app.post('/replace-store', (ctx) => {
        ctx.set('visitorStore', sessions.bob)
        instance(ctx).clearHistory()
        return ctx.redirect('/page', 303)
      })
      const alice = { ...headers, 'test-user': 'alice' }
      const redirect = await app.request('/logout', { method: 'POST', headers: alice })
      assert.equal(redirect.status, 303)
      const hop = await app.request(redirect.headers.get('Location'), { headers: alice })
      assert.equal(hop.status, 302)
      const target = hop.headers.get('Location')
      const other = await app.request(target, { headers: { ...headers, 'test-user': 'bob' } })
      assert.equal((await other.json()).clearHistory, false)
      const fullPage = await app.request(target, { headers: { 'test-user': 'alice' } })
      assert.match(await fullPage.text(), /&quot;clearHistory&quot;:true/)
      assert.equal((await (await app.request(target, { headers: alice })).json()).clearHistory, false)

      await app.request('/logout', { method: 'POST', headers: alice })
      const stale = await app.request(target, { headers: { ...alice, 'X-Inertia-Version': 'old' } })
      assert.equal(stale.status, 409)
      const reload = await app.request(stale.headers.get('X-Inertia-Location'), { headers: { 'test-user': 'alice' } })
      assert.match(await reload.text(), /&quot;clearHistory&quot;:false/)

      await app.request('/logout?flush=1', { method: 'POST', headers: alice })
      assert.equal((await (await app.request(target, { headers: alice })).json()).clearHistory, false)

      await app.request('/replace-store', { method: 'POST', headers: alice })
      assert.equal((await (await app.request(target, { headers: alice })).json()).clearHistory, true)
      const bob = await app.request(target, { headers: { ...headers, 'test-user': 'bob' } })
      assert.equal((await bob.json()).clearHistory, false)
    })

    test(`${format} ${entry}: flashed bags reach only the next request in the same session`, async () => {
      const app = new Hono()
      const sessions = new Map()
      app.use('*', async (ctx, next) => {
        const visitor = ctx.req.header('Cookie')
        const store = new Session(JSON.parse(sessions.get(visitor) ?? '[]'))
        ctx.set('visitorStore', store)
        await next()
        sessions.set(visitor, JSON.stringify([...store]))
      })
      app.use(
        '*',
        createInertiaMiddleware({
          session: (ctx) => ctx.var.visitorStore,
          view: ({ body }) => body,
          share: () => ({ title: 'Edit' }),
        }),
      )
      app.post('/form', (ctx) => {
        const inertia = entry.endsWith('/async') ? Inertia : ctx.var.Inertia
        inertia.withErrors({ email: 'Invalid' }, 'other')
        inertia.withErrors({ 'items.0.name': ['Required', 'Too short'] })
        return ctx.redirect('/form', 303)
      })
      app.get('/form', (ctx) => {
        // Reading the flashed bags here must not consume them before render.
        ctx.var.Inertia.session.get('errors')
        return ctx.var.Inertia.render('Form')
      })
      app.get('/hop', (ctx) => ctx.redirect('/form'))
      const visit = { 'X-Inertia': 'true', Cookie: 'visitor=alice' }
      const redirect = await app.request('/form', { method: 'POST', headers: visit })
      assert.equal(redirect.status, 303)
      const form = redirect.headers.get('Location')
      const partial = { ...visit, 'X-Inertia-Partial-Component': 'Form', 'X-Inertia-Partial-Data': 'title' }
      const other = await app.request(form, { headers: { ...partial, Cookie: 'visitor=bob' } })
      assert.deepEqual((await other.json()).props.errors, {})
      const scoped = await app.request(form, { headers: { ...partial, 'X-Inertia-Error-Bag': 'profile' } })
      assert.deepEqual((await scoped.json()).props, {
        title: 'Edit',
        errors: { profile: { 'items.0.name': 'Required' } },
      })
      assert.deepEqual((await (await app.request(form, { headers: partial })).json()).props.errors, {})
      await app.request('/form', { method: 'POST', headers: visit })
      assert.deepEqual((await (await app.request(form, { headers: visit })).json()).props.errors, {
        'items.0.name': 'Required',
      })

      await app.request('/form', { method: 'POST', headers: visit })
      const hop = await app.request('/hop', { headers: { Cookie: visit.Cookie } })
      assert.equal(hop.status, 302)
      assert.deepEqual(
        (await (await app.request(hop.headers.get('Location'), { headers: visit })).json()).props.errors,
        {},
      )

      await app.request('/form', { method: 'POST', headers: visit })
      const stale = await app.request(form, { headers: { ...visit, 'X-Inertia-Version': 'old' } })
      assert.equal(stale.status, 409)
      const reload = await app.request(stale.headers.get('X-Inertia-Location'), { headers: { Cookie: visit.Cookie } })
      assert.match(await reload.text(), /&quot;items\.0\.name&quot;:&quot;Required&quot;/)
      assert.deepEqual((await (await app.request(form, { headers: visit })).json()).props.errors, {})
    })

    test(`${format} ${entry}: replacing a flashed bag renews it without dropping other bags`, async () => {
      const app = new Hono()
      const store = new Session([['errors', 'application data']])
      app.use('*', createInertiaMiddleware({ session: () => store, view: ({ body }) => body }))
      app.post('/create', (ctx) => {
        ctx.var.Inertia.session.flash('errors', { profile: { email: 'Invalid' }, billing: { address: 'Missing' } })
        return ctx.redirect('/form', 303)
      })
      app.post('/replace', (ctx) => {
        ctx.var.Inertia.withErrors({ phone: 'Required' }, 'profile')
        return ctx.redirect('/form', 303)
      })
      app.get('/form', (ctx) => ctx.var.Inertia.render('Form'))
      const visit = { 'X-Inertia': 'true' }
      for (const path of ['/create', '/replace'])
        assert.equal((await app.request(path, { method: 'POST' })).status, 303)
      assert.deepEqual((await (await app.request('/form', { headers: visit })).json()).props.errors, {
        profile: { phone: 'Required' },
        billing: { address: 'Missing' },
      })
      assert.deepEqual((await (await app.request('/form', { headers: visit })).json()).props.errors, {})
      assert.equal(store.get('errors'), 'application data')
    })

    test(`${format} ${entry}: a sessionless render accepts named bags for just this request`, async () => {
      const app = new Hono()
      const bags = { profile: { email: ['Invalid', 'Too long'] }, billing: { email: 'Required' } }
      app.use('*', createInertiaMiddleware({ view: ({ body }) => body, withAllErrors: true }))
      app.post('/', (ctx) => {
        assert.throws(() => ctx.var.Inertia.withErrors({ email: 'Invalid' }), /InertiaSession/)
        ctx.set('inertiaErrors', bags)
        const props = ctx.req.query('override') ? { errors: { custom: 'Override' } } : {}
        return ctx.var.Inertia.render('Form', props)
      })
      app.get('/', (ctx) => ctx.var.Inertia.render('Form'))
      const visit = { 'X-Inertia': 'true', 'X-Inertia-Error-Bag': 'unrelated' }
      const post = { method: 'POST', headers: visit }
      assert.deepEqual((await (await app.request('/', post)).json()).props.errors, {
        profile: { email: ['Invalid', 'Too long'] },
        billing: { email: ['Required'] },
      })
      assert.deepEqual((await (await app.request('/?override=1', post)).json()).props.errors, {
        custom: 'Override',
      })
      assert.deepEqual((await (await app.request('/', { headers: visit })).json()).props.errors, {})
    })

    const app = new Hono()
    const current = (ctx) => (entry.endsWith('/async') ? Inertia : ctx.var.Inertia)

    test(`${format} ${entry}: once props skip work across pages but remain refreshable`, async () => {
      const pages = new Hono()
      let reads = 0
      const expiry = new Date('2040-06-01T12:00:00Z')
      pages.use(
        '*',
        createInertiaMiddleware({
          share: () => ({ site: 'Antenna' }),
          shareOnce: () => ({ zone: () => 'UTC', language: Core.once(() => 'en').as('locale') }),
          view: ({ body }) => body,
        }),
      )
      pages.get('/:name', (ctx) => {
        const name = ctx.req.param('name')
        current(ctx)
          .shareOnce(name, () => ++reads)
          .as('catalog')
          .until(expiry)
          .fresh(ctx.req.query('fresh') === '1')
        return current(ctx).render(name)
      })
      const visit = { 'X-Inertia': 'true' }
      const first = await (await pages.request('/plans', { headers: visit })).json()
      assert.deepEqual(first.props, { errors: {}, site: 'Antenna', zone: 'UTC', language: 'en', plans: 1 })
      assert.deepEqual(first.onceProps, {
        zone: { prop: 'zone', expiresAt: null },
        locale: { prop: 'language', expiresAt: null },
        catalog: { prop: 'plans', expiresAt: expiry.getTime() },
      })
      const known = { ...visit, 'X-Inertia-Except-Once-Props': 'zone,locale,catalog' }
      const second = await (await pages.request('/pricing', { headers: known })).json()
      assert.deepEqual(second.props, { errors: {}, site: 'Antenna' })
      assert.deepEqual(second.onceProps.catalog, { prop: 'pricing', expiresAt: expiry.getTime() })
      assert.equal(reads, 1)
      const fresh = await (await pages.request('/pricing?fresh=1', { headers: known })).json()
      assert.deepEqual(fresh.props, { errors: {}, site: 'Antenna', pricing: 2 })
      const reload = await pages.request('/pricing', {
        headers: { ...known, 'X-Inertia-Partial-Component': 'pricing', 'X-Inertia-Partial-Data': 'pricing' },
      })
      const partial = await reload.json()
      assert.deepEqual(partial.props, { errors: {}, pricing: 3 })
      assert.deepEqual(partial.onceProps, { catalog: second.onceProps.catalog })
      const html = await pages.request('/plans', { headers: { 'X-Inertia-Except-Once-Props': 'catalog' } })
      assert.match(await html.text(), /&quot;plans&quot;:4/)
    })

    test(`${format} ${entry}: once composes with optional, deferred and merge props`, async () => {
      const pages = new Hono()
      pages.use('*', createInertiaMiddleware({ view: ({ body }) => body }))
      pages.get('/', (ctx) =>
        current(ctx)
          .render('Feed', {
            choices: Inertia.optional(() => ['a']).once(),
            items: Inertia.merge(() => [3]).once(),
            stats: Inertia.defer(() => 7, 'slow')
              .once()
              .as('metrics'),
            regular: Inertia.once(() => 9).once(false),
          })
          .with({ toInertiaProperties: () => ({ labels: Inertia.once(() => ['new']) }) }),
      )
      const visit = { 'X-Inertia': 'true' }
      const first = await (await pages.request('/', { headers: visit })).json()
      assert.deepEqual(first.props, { errors: {}, items: [3], regular: 9, labels: ['new'] })
      assert.deepEqual(first.mergeProps, ['items'])
      assert.deepEqual(first.deferredProps, { slow: ['stats'] })
      assert.deepEqual(Object.keys(first.onceProps).sort(), ['choices', 'items', 'labels', 'metrics'])
      const known = { ...visit, 'X-Inertia-Except-Once-Props': 'metrics,items,labels,regular' }
      const cached = await (await pages.request('/', { headers: known })).json()
      assert.deepEqual(cached.props, { errors: {}, regular: 9 })
      assert.equal(cached.deferredProps, undefined)
      assert.deepEqual(cached.onceProps, first.onceProps)
      const reload = await pages.request('/', {
        headers: {
          ...known,
          'X-Inertia-Partial-Component': 'Feed',
          'X-Inertia-Partial-Data': 'choices,stats,items',
          'X-Inertia-Partial-Except': 'items',
        },
      })
      const partial = await reload.json()
      assert.deepEqual(partial.props, { errors: {}, choices: ['a'], stats: 7 })
      assert.deepEqual(partial.onceProps, { choices: first.onceProps.choices, metrics: first.onceProps.metrics })
      assert.equal(partial.mergeProps, undefined)
    })

    app.use(
      '*',
      createInertiaMiddleware({ session: () => new Session(), version: () => 'test', view: ({ body }) => body }),
    )
    test(`${format} ${entry}: an app-owned context session is ignored without explicit configuration`, async () => {
      const stateless = new Hono()
      stateless.use('*', (ctx, next) => {
        ctx.set('session', { user: 'alice' })
        return next()
      })
      stateless.use('*', createInertiaMiddleware({ version: () => 'test', view: ({ body }) => body }))
      stateless.get('/without-session', (ctx) => {
        const inertia = current(ctx)
        assert.equal(inertia.session, undefined)
        assert.throws(() => inertia.clearHistory(), /InertiaSession/)
        assert.throws(() => inertia.flash('notice', 'Saved'), /InertiaSession/)
        assert.deepEqual(inertia.getFlashed(), {})
        inertia.encryptHistory()
        return inertia.render('History')
      })
      const response = await stateless.request('/without-session', { headers })
      assert.equal(response.status, 200)
      const page = await response.json()
      assert.equal(page.clearHistory, false)
      assert.equal(page.encryptHistory, true)
      assert.deepEqual(page.props.errors, {})
    })

    test(`${format} ${entry}: a direct render merges flash outside partial props for this request only`, async () => {
      const pages = new Hono()
      const store = new Session()
      pages.use('*', createInertiaMiddleware({ session: () => store, view: ({ body }) => body }))
      pages.get('/saved', (ctx) =>
        current(ctx)
          .flash({ notice: { old: true }, id: 0 })
          .render('Saved', { flash: 'a regular prop', title: 'Profile' })
          .flash('notice', { saved: true }),
      )
      pages.get('/next', (ctx) => current(ctx).render('Next'))

      const partial = { 'X-Inertia': 'true', 'X-Inertia-Partial-Component': 'Saved', 'X-Inertia-Partial-Data': 'title' }
      const saved = await pages.request('/saved', { headers: partial })
      assert.equal(saved.status, 200)
      const page = await saved.json()
      assert.deepEqual(page.flash, { notice: { saved: true }, id: 0 })
      assert.deepEqual(page.props, { errors: {}, title: 'Profile' })
      assert.equal((await (await pages.request('/next', { headers: partial })).json()).flash, undefined)
    })

    test(`${format} ${entry}: redirects renew only page flash, and a version reload delivers it once`, async () => {
      const pages = new Hono()
      const store = new Session()
      pages.use(
        '*',
        createInertiaMiddleware({
          session: () => store,
          version(request) {
            if (request.path === '/broken') throw new Error('Version unavailable')
            return 'test'
          },
          view: ({ body }) => body,
        }),
      )
      pages.onError((_error, ctx) => ctx.body(null, 500))
      pages.post('/save', (ctx) => {
        current(ctx).withErrors({ email: 'Invalid' })
        current(ctx).flash('notice', 'Saved')
        return ctx.redirect('/hop', 303)
      })
      pages.get('/hop', (ctx) => Response.redirect(new URL('/page', ctx.req.url), 307))
      pages.get('/page', (ctx) => current(ctx).render('Page'))

      const saved = await pages.request('/save', { method: 'POST', headers })
      assert.equal(saved.status, 303)
      const hop = await pages.request(saved.headers.get('Location')) // A non-Inertia redirect must also renew page flash.
      assert.equal(hop.status, 307)
      const stale = await pages.request(hop.headers.get('Location'), {
        headers: { ...headers, 'X-Inertia-Version': 'old' },
      })
      assert.equal(stale.status, 409)
      const reload = await pages.request(stale.headers.get('X-Inertia-Location'))
      const html = await reload.text()
      assert.match(html, /&quot;flash&quot;:\{&quot;notice&quot;:&quot;Saved&quot;\}/)
      assert.match(html, /&quot;errors&quot;:\{\}/)
      assert.equal((await (await pages.request('/page', { headers })).json()).flash, undefined)

      await pages.request('/save', { method: 'POST', headers })
      assert.equal((await pages.request('/broken')).status, 500)
      const afterFailure = await (await pages.request('/page', { headers })).json()
      assert.equal(afterFailure.flash, undefined)
      assert.deepEqual(afterFailure.props.errors, {})
    })

    test(`${format} ${entry}: empty-response redirects and location responses keep page flash for the next visit`, async () => {
      const pages = new Hono()
      const store = new Session()
      pages.use('*', createInertiaMiddleware({ session: () => store, version: () => 'test', view: ({ body }) => body }))
      pages.put('/save', (ctx) => {
        current(ctx).flash('notice', 'Saved')
        return ctx.body(null, 200)
      })
      pages.post('/pay', (ctx) => {
        current(ctx).flash('notice', 'Redirecting')
        return Inertia.location(ctx.req, '/page')
      })
      pages.get('/page', (ctx) => current(ctx).render('Page'))

      const saved = await pages.request('/save', {
        method: 'PUT',
        headers: { ...headers, Referer: 'https://example.test/page' },
      })
      assert.equal(saved.status, 303)
      assert.deepEqual((await (await pages.request('/page', { headers })).json()).flash, { notice: 'Saved' })
      assert.equal((await (await pages.request('/page', { headers })).json()).flash, undefined)

      const paid = await pages.request('/pay', { method: 'POST', headers })
      assert.equal(paid.status, 409)
      const visit = await pages.request(paid.headers.get('X-Inertia-Location'))
      assert.match(await visit.text(), /&quot;flash&quot;:\{&quot;notice&quot;:&quot;Redirecting&quot;\}/)
      assert.equal((await (await pages.request('/page', { headers })).json()).flash, undefined)
    })

    test(`${format} ${entry}: a version-change override controls reflashing independently of its response status`, async () => {
      const store = new Session()
      class CustomMiddleware extends Middleware {
        session() {
          return store
        }
        version() {
          return 'test'
        }
        view({ body }) {
          return body
        }
        onVersionChange(request, response, inertia) {
          if (request.query('mode') === 'legacy') return super.onVersionChange(request, response)
          if (request.query('mode') === 'delegate') {
            super.onVersionChange(request, response, inertia)
            return new Response('Handled', { status: 200 })
          }
          return new Response(inertia.getFlashed().notice, { status: 409 })
        }
      }
      const pages = new Hono().use(new CustomMiddleware().toMiddleware())
      pages.post('/save', (ctx) => {
        ctx.var.Inertia.flash('notice', 'Saved')
        ctx.var.Inertia.withErrors({ email: 'Invalid' })
        return ctx.redirect('/page', 303)
      })
      pages.get('/page', (ctx) => ctx.var.Inertia.render('Page'))
      for (const mode of ['custom', 'legacy', 'delegate']) {
        await pages.request('/save', { method: 'POST', headers })
        const stale = await pages.request(`/page?mode=${mode}`, {
          headers: { ...headers, 'X-Inertia-Version': 'old' },
        })
        assert.equal(stale.status, mode === 'delegate' ? 200 : 409)
        assert.equal(stale.headers.has('X-Inertia-Location'), mode === 'legacy')
        if (mode === 'custom') assert.equal(await stale.text(), 'Saved')
        const next = await (await pages.request('/page', { headers })).json()
        assert.equal(next.flash?.notice, mode === 'delegate' ? 'Saved' : undefined)
        assert.deepEqual(next.props.errors, mode === 'delegate' ? { email: 'Invalid' } : {})
      }
    })

    app.get('/history', (ctx) => {
      const inertia = current(ctx)
      if (ctx.req.query('clear') === 'true') inertia.clearHistory()
      if (ctx.req.query('encrypt') !== undefined) {
        inertia.encryptHistory()
        inertia.encryptHistory(ctx.req.query('encrypt') === 'true')
      }
      return inertia.render('History')
    })

    test(`${format} ${entry}: history settings reach the page without leaking between requests`, async () => {
      for (const { clear, encrypt } of historyCases) {
        const response = await app.request(`/history?clear=${clear}&encrypt=${encrypt}`, { headers })
        assert.equal(response.status, 200)
        const page = await response.json()
        assert.equal(page.clearHistory, clear)
        assert.equal(page.encryptHistory, encrypt)
        const nextPage = await (await app.request('/history', { headers })).json()
        assert.equal(nextPage.clearHistory, false)
        assert.equal(nextPage.encryptHistory, false)
      }
    })

    const pagination = { pageName: 'cursor', previousPage: 'before', nextPage: null, currentPage: 'current' }
    const metadata = () => new ScrollMetadata('cursor', 'before', null, 'current')

    test(`${format} ${entry}: deferred scroll waits for its partial reload`, async () => {
      const pages = new Hono()
      let loads = 0
      pages.use(createInertiaMiddleware({ view: ({ body }) => body }))
      pages.get('/', (ctx) =>
        current(ctx).render('Feed', {
          posts: Inertia.scroll(async () => ({ rows: [++loads] }), 'rows', metadata).defer('feed'),
          count: Inertia.defer(() => 5, 'feed'),
          archive: Inertia.scroll([], 'data', metadata()).defer(),
          pinned: Inertia.scroll({ data: [42] }, 'data', metadata()),
        }),
      )
      const visit = async (extra = {}) => {
        const response = await pages.request('/', { headers: { 'X-Inertia': 'true', ...extra } })
        assert.equal(response.status, 200)
        return response.json()
      }

      const first = await visit()
      assert.deepEqual(first.props, { errors: {}, pinned: { data: [42] } })
      assert.deepEqual(first.deferredProps, { feed: ['posts', 'count'], default: ['archive'] })
      assert.deepEqual(first.scrollProps, { pinned: { ...pagination, reset: false } })

      const partial = { 'X-Inertia-Partial-Component': 'Feed' }
      const other = await visit({ ...partial, 'X-Inertia-Partial-Data': 'count' })
      assert.deepEqual(other.props, { errors: {}, count: 5 })
      assert.equal(other.scrollProps, undefined)
      assert.equal(loads, 0)

      const feed = await visit({
        ...partial,
        'X-Inertia-Partial-Data': 'posts',
        'X-Inertia-Infinite-Scroll-Merge-Intent': 'prepend',
      })
      assert.deepEqual(feed.props, { errors: {}, posts: { rows: [1] } })
      assert.deepEqual(feed.scrollProps, { posts: { ...pagination, reset: false } })
      assert.deepEqual(feed.prependProps, ['posts.rows'])
      assert.equal(feed.deferredProps, undefined)
      assert.equal(loads, 1)
    })

    test(`${format} ${entry}: a plain scroll paginator keeps its metadata method and lazy rows`, async () => {
      const paginator = {
        data: [{ id: () => 17 }],
        toInertiaScrollMetadata() {
          return { ...pagination, currentPage: this.data[0].id() }
        },
      }

      for (const [provider, currentPage] of [
        [undefined, 17],
        [metadata(), 'current'],
        [async (page) => new ScrollMetadata('cursor', 'before', null, `custom-${page.data[0].id()}`), 'custom-17'],
      ]) {
        const pages = new Hono().use(createInertiaMiddleware({ view: ({ body }) => body }))
        pages.get('/', (ctx) =>
          current(ctx).render('Scroll', { posts: Inertia.scroll(paginator, undefined, provider) }),
        )
        const response = await pages.request('/', { headers: { 'X-Inertia': 'true' } })
        assert.equal(response.status, 200)
        const page = await response.json()
        assert.deepEqual(page.props.posts, { data: [{ id: 17 }] })
        assert.deepEqual(page.scrollProps.posts, {
          ...pagination,
          currentPage,
          reset: false,
        })
      }
    })

    class ScrollPage {
      constructor(metadata) {
        this.metadata = metadata
      }
      toInertiaProperty() {
        return { data: [{ id: 17 }] }
      }
      toInertiaScrollMetadata() {
        return this.metadata
      }
    }
    const scrollCases = {
      instance: () => Inertia.scroll({ data: [{ id: 17 }] }, 'data', metadata()),
      callback: () => Inertia.scroll({ data: [{ id: 17 }] }, 'data', () => metadata()),
      asyncCallback: () => Inertia.scroll({ data: [{ id: 17 }] }, 'data', async () => metadata()),
      bareList: () => Inertia.scroll(async () => [{ id: 17 }], undefined, metadata()),
      value: () => Inertia.scroll(metadata()),
      providerInstance: () => Inertia.scroll(new ScrollPage(metadata())),
      providerObject: () => Inertia.scroll(new ScrollPage(pagination)),
      coreProp: () => Core.scroll({ data: [{ id: 17 }] }, undefined, metadata()),
    }
    app.get('/scroll/:kind', (ctx) => current(ctx).render('Scroll', { posts: scrollCases[ctx.req.param('kind')]() }))

    test(`${format} ${entry}: core metadata works with scroll values, providers and merge intents`, async () => {
      for (const kind of Object.keys(scrollCases)) {
        for (const intent of ['default', 'append', 'prepend', 'reset']) {
          const response = await app.request(`/scroll/${kind}`, {
            headers: {
              ...headers,
              'X-Inertia-Partial-Component': 'Scroll',
              'X-Inertia-Partial-Data': 'posts',
              ...(intent === 'reset' && { 'X-Inertia-Reset': 'posts' }),
              ...(['prepend', 'append'].includes(intent) && { 'X-Inertia-Infinite-Scroll-Merge-Intent': intent }),
            },
          })
          assert.equal(response.status, 200, `${kind} ${intent}`)
          const page = await response.json()
          assert.deepEqual(page.scrollProps, { posts: { ...pagination, reset: intent === 'reset' } })
          if (kind !== 'value') {
            assert.deepEqual(page.props.posts, kind === 'bareList' ? [{ id: 17 }] : { data: [{ id: 17 }] })
          }
          const path = ['value', 'bareList'].includes(kind) ? 'posts' : 'posts.data'
          assert.deepEqual(
            page.mergeProps,
            ['default', 'append'].includes(intent) ? [path] : undefined,
            `${kind} ${intent}`,
          )
          assert.deepEqual(page.prependProps, intent === 'prepend' ? [path] : undefined, `${kind} ${intent}`)
        }
      }
    })
  }
}
