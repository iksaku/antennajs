import type {
  InertiaRenderProps,
  InertiaSession,
  InertiaSharedProps,
  InertiaSSR,
  InertiaUrlResolver,
  InertiaView,
} from '@antennajs/core'
import { Header } from '@antennajs/core'
import type { Context, HonoRequest, Next } from 'hono'
import { createMiddleware as createHonoMiddleware } from 'hono/factory'
import type { Promisable } from 'type-fest'
import { Inertia } from './Inertia'
import type { ErrorBag, InertiaContext, InertiaEnv } from './types'

// Laravel treats these statuses as redirects, including for non-Inertia visits.
const isRedirect = (response: Response) => [201, 301, 302, 303, 307, 308].includes(response.status)

export abstract class Middleware {
  public get rootElementId(): string {
    return 'app'
  }

  protected get useScriptElementForInitialPage(): boolean {
    return false
  }

  public session(_ctx: Context): InertiaSession | undefined {
    return undefined
  }

  protected get withAllErrors(): boolean {
    return false
  }

  protected resolveValidationErrors(ctx: InertiaContext): ErrorBag | Record<string, ErrorBag> {
    const bags =
      ctx.get('inertiaErrors') ?? (ctx.var.Inertia.session?.get('errors') as Record<string, ErrorBag> | undefined)
    if (!bags) return {}

    const format = (bag: ErrorBag) =>
      Object.fromEntries(
        Object.entries(bag).map(([field, value]) => {
          const messages = typeof value === 'string' ? [value] : value
          return [field, this.withAllErrors ? messages : messages[0]]
        }),
      )

    if (bags.default) {
      const errors = format(bags.default)
      const name = ctx.req.header(Header.ERROR_BAG)
      return name ? { [name]: errors } : errors
    }

    return Object.fromEntries(Object.entries(bags).map(([name, bag]) => [name, format(bag)]))
  }

  public version(_request: HonoRequest): Promisable<string | null> {
    return null
  }

  public urlResolver(): InertiaUrlResolver | undefined {
    return undefined
  }

  public share(_request: HonoRequest): InertiaSharedProps {
    return {}
  }

  public shareOnce(_request: HonoRequest): InertiaSharedProps<Parameters<Inertia['shareOnce']>[1]> {
    return {}
  }

  public abstract view(props: InertiaRenderProps): ReturnType<InertiaView>

  public ssr(): InertiaSSR | undefined {
    return undefined
  }

  public async handle(ctx: InertiaContext, next: Next): Promise<void> {
    const request = ctx.req
    const inertia = new Inertia(ctx, this.rootElementId, this.session(ctx))

    try {
      inertia.version(this.version(request))
      inertia.resolveUrlUsing(this.urlResolver())
      inertia.share(
        'errors',
        Inertia.always(() => this.resolveValidationErrors(ctx)),
      )
      inertia.share(this.share(request))
      for (const [key, value] of Object.entries(this.shareOnce(request))) inertia.shareOnce(key, value)
      inertia.setView(this.view.bind(this))
      inertia.useScriptElementForInitialPage(this.useScriptElementForInitialPage)
      inertia.setSSR(this.ssr())

      ctx.set('Inertia', inertia)
      await next()

      ctx.header('Vary', Header.INERTIA)
      let response = ctx.res

      // The client follows Inertia.location() with a full page visit, so it keeps flash data like a redirect.
      const isLocation = response.status === 409 && response.headers.has(Header.LOCATION)
      if (isRedirect(response) || isLocation) this.reflash(inertia)

      if (!request.header(Header.INERTIA)) return

      if (request.method === 'GET' && (request.header(Header.VERSION) ?? '') !== ((await inertia.getVersion()) ?? '')) {
        response = this.onVersionChange(request, response, inertia)
      }

      if (response.status === 200 && (await response.clone().text()).trim() === '') {
        response = this.onEmptyResponse(request, response)
        if (isRedirect(response)) this.reflash(inertia)
      }

      if (response.status === 302 && ['PUT', 'PATCH', 'DELETE'].includes(request.method)) {
        response = new Response(response.body, {
          status: 303,
          headers: response.headers,
        })
      }

      // Set to undefined initially to prevent merging response headers
      ctx.res = undefined
      ctx.res = response
    } finally {
      inertia.session?.ageFlashData()
    }
  }

  public toMiddleware() {
    return createHonoMiddleware<InertiaEnv>(this.handle.bind(this))
  }

  protected reflash(inertia: Inertia): void {
    const flashed = inertia.getFlashed()
    if (Object.keys(flashed).length) inertia.session?.flash('flash_data', flashed)
  }

  public onEmptyResponse(request: HonoRequest, _response: Response): Response {
    const referer = request.header('referer')
    const origin = new URL(request.url).origin
    let location = origin

    if (referer) {
      const url = new URL(referer, origin)
      // Laravel trims trailing slashes only when it builds a URL from a local path.
      location = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(referer)
        ? url.href
        : url.origin + url.pathname.replace(/\/+$/, '') + url.search + url.hash
    }

    return new Response('', { status: 302, headers: { Location: location } })
  }

  public onVersionChange(request: HonoRequest, _response: Response, inertia?: Inertia): Response {
    inertia?.session?.reflash()
    return Inertia.location(request, request.url)
  }
}

export type InertiaMiddlewareOpts = {
  rootElementId?: string
  useScriptElementForInitialPage?: boolean
  session?: Middleware['session']
  withAllErrors?: boolean
  version?: (request: HonoRequest) => string | null
  urlResolver?: InertiaUrlResolver
  share?: (request: HonoRequest) => InertiaSharedProps
  shareOnce?: Middleware['shareOnce']
  view: InertiaView
  ssr?: InertiaSSR
  onEmptyResponse?: (request: HonoRequest, response: Response) => Response
  onVersionChange?: Middleware['onVersionChange']
}

export function createMiddlewareFrom(base: typeof Middleware, opts: InertiaMiddlewareOpts) {
  const middleware = new (class extends base {
    public get rootElementId(): string {
      return opts.rootElementId ?? super.rootElementId
    }

    protected get useScriptElementForInitialPage() {
      return opts.useScriptElementForInitialPage ?? super.useScriptElementForInitialPage
    }

    public session(ctx: Context) {
      return opts.session ? opts.session(ctx) : super.session(ctx)
    }

    protected get withAllErrors() {
      return opts.withAllErrors ?? super.withAllErrors
    }

    public version(request: HonoRequest) {
      return opts.version?.(request) ?? super.version(request)
    }

    public urlResolver() {
      return opts.urlResolver ?? super.urlResolver()
    }

    public share(request: HonoRequest) {
      return opts.share?.(request) ?? super.share(request)
    }

    public shareOnce(request: HonoRequest) {
      return opts.shareOnce?.(request) ?? super.shareOnce(request)
    }

    public view(...args: Parameters<InertiaView>): ReturnType<InertiaView> {
      return opts.view(...args)
    }

    public ssr(): InertiaSSR {
      return opts.ssr ?? super.ssr()
    }

    public onEmptyResponse(request: HonoRequest, response: Response): Response {
      return opts.onEmptyResponse?.(request, response) ?? super.onEmptyResponse(request, response)
    }

    public onVersionChange(...args: Parameters<Middleware['onVersionChange']>): Response {
      return opts.onVersionChange?.(...args) ?? super.onVersionChange(...args)
    }
  })()

  return middleware.toMiddleware()
}

export function createInertiaMiddleware(opts: InertiaMiddlewareOpts) {
  return createMiddlewareFrom(Middleware, opts)
}

export function EncryptHistoryMiddleware() {
  return createHonoMiddleware(async (ctx, next) => {
    Inertia.from(ctx).encryptHistory()

    await next()
  })
}
