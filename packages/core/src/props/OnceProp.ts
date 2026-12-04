import type { InertiaPrimitive, Resolvable } from '../types'
import { BaseProp } from './BaseProp'
import { MergeableProp } from './MergeableProp'

interface Onceable {
  once(enabled?: boolean, as?: string, until?: Date | number): this
  as(key: string): this
  fresh(refresh?: boolean): this
  until(expiration: Date | number): this
  readonly onceEnabled: boolean
  readonly onceKey?: string
  readonly forceRefresh: boolean
  expiresAt(): number | null
}

// biome-ignore lint/suspicious/noExplicitAny: TypeScript's mixin constructor signature.
type Constructor<T> = abstract new (...args: any[]) => T

function withOnce<T extends Constructor<BaseProp>>(Base: T): Constructor<Onceable> & T {
  abstract class WithOnce extends Base {
    public onceEnabled = false
    public onceKey?: string
    public forceRefresh = false
    private expiration?: Date | number

    public once(enabled = true, as?: string, until?: Date | number): this {
      this.onceEnabled = enabled
      if (as !== undefined) this.as(as)
      if (until !== undefined) this.until(until)
      return this
    }

    public as(key: string): this {
      this.onceKey = key
      return this
    }

    public fresh(refresh = true): this {
      this.forceRefresh = refresh
      return this
    }

    public until(expiration: Date | number): this {
      this.expiration = expiration
      return this
    }

    public expiresAt(): number | null {
      if (this.expiration === undefined) return null
      return this.expiration instanceof Date ? this.expiration.getTime() : Date.now() + this.expiration * 1000
    }
  }
  return WithOnce
}

export abstract class OnceableProp extends withOnce(BaseProp) {}
export abstract class OnceableMergeableProp extends withOnce(MergeableProp) {}

export function resolvesOnce(prop: unknown): prop is Onceable {
  return (prop instanceof OnceableProp || prop instanceof OnceableMergeableProp) && prop.onceEnabled
}

export class OnceProp<TValue extends InertiaPrimitive> extends OnceableProp {
  public constructor(protected callback: Resolvable<TValue>) {
    super()
    this.once()
  }

  public resolve() {
    return this.callback()
  }
}
