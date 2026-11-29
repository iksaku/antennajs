import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const headers = { 'X-Inertia': 'true', 'X-Inertia-Version': 'test' }

for (const [format, load] of [
  ['ESM', (name) => import(name)],
  ['CommonJS', (name) => require(name)],
]) {
  const { Inertia: Core, ScrollMetadata } = await load('@antennajs/core')
  const { Hono } = await load('hono')
  const historyCases = [
    { clear: false, encrypt: false },
    { clear: true, encrypt: false },
    { clear: false, encrypt: true },
    { clear: true, encrypt: true },
  ]

  test(`${format}: core forwards history settings`, async () => {
    for (const { clear, encrypt } of historyCases) {
      const inertia = new Core()
      if (clear) inertia.clearHistory()
      inertia.encryptHistory()
      inertia.encryptHistory(encrypt)
      const response = await inertia.render(new Request('https://example.test/', { headers }), 'History')
      const page = await response.json()
      assert.equal(page.clearHistory, clear)
      assert.equal(page.encryptHistory, encrypt)
    }
  })

  for (const entry of ['@antennajs/adapter-hono', '@antennajs/adapter-hono/async']) {
    const { Inertia, createInertiaMiddleware } = await load(entry)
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

    const app = new Hono()
    const current = (ctx) => (entry.endsWith('/async') ? Inertia : ctx.var.Inertia)
    app.use('*', createInertiaMiddleware({ version: () => 'test', view: ({ body }) => body }))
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
    class ScrollPage {
      constructor(metadata) {
        this.toInertiaScrollMetadata = () => metadata
      }
    }
    const scrollCases = {
      instance: () => Inertia.scroll({ data: [{ id: 17 }] }, 'data', metadata()),
      callback: () => Inertia.scroll({ data: [{ id: 17 }] }, 'data', () => metadata()),
      asyncCallback: () => Inertia.scroll({ data: [{ id: 17 }] }, 'data', async () => metadata()),
      value: () => Inertia.scroll(metadata()),
      providerInstance: () => Inertia.scroll(new ScrollPage(metadata())),
      providerObject: () => Inertia.scroll(new ScrollPage(pagination)),
      coreProp: () => Core.scroll({ data: [{ id: 17 }] }, 'data', metadata()),
    }
    app.get('/scroll/:kind', (ctx) => current(ctx).render('Scroll', { posts: scrollCases[ctx.req.param('kind')]() }))

    test(`${format} ${entry}: core metadata works with scroll values, providers and merge intents`, async () => {
      for (const kind of Object.keys(scrollCases)) {
        for (const intent of ['append', 'prepend', 'reset']) {
          const response = await app.request(`/scroll/${kind}`, {
            headers: {
              ...headers,
              'X-Inertia-Partial-Component': 'Scroll',
              'X-Inertia-Partial-Data': 'posts',
              ...(intent === 'reset'
                ? { 'X-Inertia-Reset': 'posts' }
                : { 'X-Inertia-Infinite-Scroll-Merge-Intent': intent }),
            },
          })
          assert.equal(response.status, 200, `${kind} ${intent}`)
          const page = await response.json()
          assert.deepEqual(page.scrollProps, { posts: { ...pagination, reset: intent === 'reset' } })
          if (['instance', 'callback', 'asyncCallback', 'coreProp'].includes(kind)) {
            assert.deepEqual(page.props.posts, { data: [{ id: 17 }] })
            assert.deepEqual(page.mergeProps, intent === 'append' ? ['posts.data'] : undefined)
            assert.deepEqual(page.prependProps, intent === 'prepend' ? ['posts.data'] : undefined)
          }
        }
      }
    })
  }
}
