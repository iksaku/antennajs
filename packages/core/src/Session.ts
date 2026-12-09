export interface InertiaSession {
  get(key: string): unknown
  set(key: string, value: unknown): void
  unset(key: string): void
}

/** One request's view of the application's session store. */
export class Session {
  readonly #expiring: Set<string>

  public constructor(public readonly store: InertiaSession) {
    if (typeof store?.get !== 'function' || typeof store.set !== 'function' || typeof store.unset !== 'function') {
      throw new TypeError('Inertia session store requires get, set and unset methods.')
    }
    this.#expiring = new Set(this.flashKeys)
  }

  private get flashKeys(): string[] {
    return (this.get('_flash') ?? []) as string[]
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

  public flash(key: string, value: unknown): void {
    this.set(key, value)
    this.#expiring.delete(key)
    const keys = this.flashKeys
    if (!keys.includes(key)) this.set('_flash', [...keys, key])
  }

  public now(key: string, value: unknown): void {
    this.flash(key, value)
    this.#expiring.add(key)
  }

  public reflash(): void {
    this.#expiring.clear()
  }

  public ageFlashData(): void {
    if (!this.#expiring.size) return

    const remaining: string[] = []
    for (const key of this.flashKeys) {
      if (this.#expiring.has(key)) this.unset(key)
      else remaining.push(key)
    }
    if (remaining.length) this.set('_flash', remaining)
    else this.unset('_flash')
    this.#expiring.clear()
  }
}
