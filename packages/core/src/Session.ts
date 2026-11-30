export interface InertiaSession {
  get(key: string): unknown
  set(key: string, value: unknown): void
  unset(key: string): void
}

/** One request's view of the application's session store. */
export class Session {
  public constructor(public readonly store: InertiaSession) {
    if (typeof store?.get !== 'function' || typeof store.set !== 'function' || typeof store.unset !== 'function') {
      throw new TypeError('Inertia session store requires get, set and unset methods.')
    }
  }

  public get(key: string, fallback?: unknown): unknown {
    const value = this.store.get(`inertia.${key}`)
    return value === undefined ? fallback : value
  }

  public set(key: string, value: unknown): void {
    this.store.set(`inertia.${key}`, value)
  }

  public unset(key: string): void {
    this.store.unset(`inertia.${key}`)
  }

  public pull(key: string, fallback?: unknown): unknown {
    const value = this.get(key)
    if (value === undefined) return fallback
    this.unset(key)
    return value
  }
}
