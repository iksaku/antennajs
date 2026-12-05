import {
  Inertia as BaseInertia,
  type InertiaSession,
  type InertiaSharedProps,
  type ThenableInertiaResponse,
} from '@antennajs/core'
import type { HonoRequest } from 'hono'
import type { ErrorBag, InertiaContext } from './types'

export class Inertia extends BaseInertia {
  public constructor(
    protected readonly ctx: InertiaContext,
    _rootElementId = 'app',
    session?: InertiaSession,
  ) {
    super(_rootElementId, session)
  }

  public static from(ctx: InertiaContext): Inertia {
    const instance = ctx.get('Inertia')

    if (!instance) {
      throw new Error('Unable to access Inertia instance: Inertia not found in context.')
    }

    return instance
  }

  public withErrors(messages: ErrorBag, name = 'default'): void {
    if (!this.session) throw new Error('withErrors() requires passing an InertiaSession to Inertia.')
    const bags = this.session.get('errors') as Record<string, ErrorBag> | undefined
    this.session.flash('errors', { ...bags, [name]: messages })
  }

  /** @ts-expect-error Hono supplies the request instead of taking it as the first argument. */
  public override render(component: string, props?: InertiaSharedProps): ThenableInertiaResponse {
    if (typeof component !== 'string') {
      throw new TypeError('Pass a component name to render(); Hono supplies the request.')
    }
    return super.render(this.ctx.req.raw, component, props)
  }

  public static override location(request: Request | HonoRequest, url: string | URL): Response {
    return BaseInertia.location('raw' in request ? request.raw : request, url)
  }
}
