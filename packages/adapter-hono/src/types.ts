import type { Context, Env } from 'hono'
import type { Inertia } from './index'

export type ErrorBag = Record<string, string | string[]>

export interface InertiaEnv extends Env {
  Variables: { Inertia: Inertia; inertiaErrors?: Record<string, ErrorBag> }
}

export type InertiaContext = Context<InertiaEnv>
