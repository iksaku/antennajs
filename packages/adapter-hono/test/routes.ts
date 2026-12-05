import { createInertiaMiddleware, Inertia } from '@antennajs/adapter-hono'
import { Inertia as asyncInertia, createInertiaMiddleware as asyncMiddleware } from '@antennajs/adapter-hono/async'
import { Inertia as Core, ScrollMetadata, type ScrollProp } from '@antennajs/core'
import { Hono } from 'hono'

const view = ({ body }: { body: string }) => body
const app = new Hono().use(createInertiaMiddleware({ view }))
app.get('/', async (ctx) => ctx.var.Inertia.render('Home'))
app.get('/users', async (ctx) => Inertia.from(ctx).render('Users').with('count', 2))
new Hono().use(asyncMiddleware({ view })).get('/', async () => asyncInertia.render('Home', { id: 1 }).cache(60))

const metadata = async () => new ScrollMetadata('page', null, 2, 1)
Inertia.scroll([1], undefined, metadata)
asyncInertia.scroll([1], undefined, metadata) satisfies ScrollProp<number[]>

const request = new Request('https://example.test/')
new Core().render(request, 'Home')
// @ts-expect-error Hono always uses the request from its context.
app.get('/explicit', async (ctx) => ctx.var.Inertia.render(ctx.req.raw, 'Home'))
// @ts-expect-error The async entrypoint has the same context-bound render signature.
asyncInertia.render(request, 'Home')
// @ts-expect-error Standalone core does not have a context-provided request.
new Core().render('Home')
