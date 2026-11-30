import type { InertiaSession } from '@antennajs/core'
import type { Context, Env } from 'hono'
import type { Inertia } from './index'

export interface InertiaEnv extends Env {
  Variables: { Inertia: Inertia; session?: InertiaSession }
}

export type InertiaContext = Context<InertiaEnv>
