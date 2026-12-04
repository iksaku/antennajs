import { get } from 'es-toolkit/compat'
import type { Promisable } from 'type-fest'
import { BaseScrollMetadata, ScrollMetadata } from '../scroll'
import { Header } from '../support'
import type { InertiaPrimitive, InertiaScrollMetadata, MaybeResolvable } from '../types'
import { providesInertiaScrollMetadata, value } from '../util'
import { MergeableProp } from './MergeableProp'

/**
 * Provides a server-side configuration for infinite scrolling.
 * It automatically configures the proper merge behavior so
 * that new data is appended or prepended to existing content
 * instead of replacing it, and normalizes pagination metadata
 * for the frontend component.
 *
 * Unlike our Laravel counterpart, we require you to provide your
 * own metadata resolver not to intervene with your implementation.
 *
 * @see {@link https://inertiajs.com/infinite-scroll#inertia-scroll-method}
 * @see {@link https://inertiajs.com/merging-props}
 */
export class ScrollProp<TValue extends InertiaPrimitive> extends MergeableProp {
  protected _resolved: Promisable<TValue> = undefined
  protected _deferGroup?: string

  public constructor(
    protected value: MaybeResolvable<TValue>,
    protected wrapper?: string,
    protected _metadata?: BaseScrollMetadata | ((value: TValue) => Promisable<BaseScrollMetadata>),
  ) {
    super()
    this._merge = true
  }

  public defer(group = 'default'): this {
    this._deferGroup = group
    return this
  }

  public shouldDefer(): boolean {
    return this._deferGroup !== undefined
  }

  public group(): string {
    return this._deferGroup ?? 'default'
  }

  public configureMergeIntent(request: Request, resolved: unknown = this.value): this {
    const wrapper = this.wrapper ?? (Array.isArray(get(resolved, 'data')) ? 'data' : undefined)
    // A shared prop can be visited in both directions. Replace only its scroll path.
    if (wrapper) {
      this._appendsAtPaths = this._appendsAtPaths.filter((path) => path !== wrapper)
      this._prependsAtPaths = this._prependsAtPaths.filter((path) => path !== wrapper)
    }

    return request.headers.get(Header.INERTIA_INFINITE_SCROLL_MERGE_INTENT) === 'prepend'
      ? this.prepend(wrapper || true)
      : this.append(wrapper || true)
  }

  protected async resolveMetadataProvider(): Promise<BaseScrollMetadata> {
    if (this._metadata instanceof BaseScrollMetadata) {
      return this._metadata
    }

    const value = await this.resolve()

    if (value instanceof BaseScrollMetadata) {
      return value
    }

    if (providesInertiaScrollMetadata(value)) {
      const metadata = value.toInertiaScrollMetadata()

      if (metadata instanceof BaseScrollMetadata) {
        return metadata
      }

      return new ScrollMetadata(metadata.pageName, metadata.previousPage, metadata.nextPage, metadata.currentPage)
    }

    if (!this._metadata) {
      throw new Error(
        'Inertia Scroll Metadata Provider was not provided. Please bring your own scroll metadata provider.',
      )
    }

    return this._metadata(value)
  }

  public async metadata(): Promise<InertiaScrollMetadata> {
    const metadataProvider = await this.resolveMetadataProvider()

    return {
      pageName: metadataProvider.getPageName(),
      previousPage: metadataProvider.getPreviousPage(),
      nextPage: metadataProvider.getNextPage(),
      currentPage: metadataProvider.getCurrentPage(),
    }
  }

  public resolve(): Promisable<TValue> {
    if (!this._resolved) {
      this._resolved = value(this.value)
    }

    return this._resolved
  }
}
