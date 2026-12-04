import type { Promisable } from 'type-fest'
import type { InertiaPrimitive, Resolvable } from '../types'
import { OnceableProp } from './OnceProp'

/**
 * NEVER included on standard visits
 * OPTIONALLY included on partial reloads
 * ONLY evaluated when needed
 *
 * @see {@link https://inertiajs.com/partial-reloads#lazy-data-evaluation}
 */
export class OptionalProp<TValue extends InertiaPrimitive> extends OnceableProp {
  public constructor(protected callback: Resolvable<TValue>) {
    super()
    this.ignoreFirstLoad = true
  }

  public resolve(): Promisable<TValue> {
    return this.callback()
  }
}
