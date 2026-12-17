import { isFunction, isPlainObject, mapValues, merge, omit, omitBy, pick, pickBy, uniq } from 'es-toolkit'
import { castArray, omit as omitDeep, pick as pickDeep, setWith } from 'es-toolkit/compat'
import { encode } from 'html-entities'
import type { Arrayable, Promisable } from 'type-fest'
import { PropertyContext, RenderContext } from './context'
import type { Inertia } from './Inertia'
import { AlwaysProp, BaseProp, DeferProp, MergeableProp, resolvesOnce, ScrollProp } from './props'
import { Header } from './support'
import type {
  InertiaPageResponse,
  InertiaPrimitive,
  InertiaPropsContainer,
  InertiaRenderProps,
  InertiaSharedProps,
  InertiaSSR,
  InertiaUrlResolver,
  InertiaView,
  ProvidesInertiaProperties,
} from './types'
import {
  castsToArray,
  castsToInertiaProperty,
  isPromiseLike,
  objectGroupBy,
  objectPartition,
  providesInertiaProperties,
  providesInertiaScrollMetadata,
} from './util'

// Copy each prop container on the dotted path, so shared and caller-owned objects stay untouched.
function setOnCopies(target: Record<string, unknown>, key: string, value: unknown): void {
  setWith(target, key, value, (branch) => {
    if (Array.isArray(branch)) return [...branch]
    if (isPlainObject(branch)) return { ...branch }
  })
}

export type ThenableInertiaResponse = PromiseLike<Response> & Omit<InertiaResponse, 'then'>

// with() reads the provider's result; it doesn't choose a return type for the caller.
type PropsProvider = {
  toInertiaProperties(context: RenderContext): ReturnType<ProvidesInertiaProperties['toInertiaProperties']>
}

export class InertiaResponse implements PromiseLike<Response> {
  protected _viewData: Record<string, unknown> = {}

  protected _cacheFor: (number | Date)[] = []

  protected _inertiaPropsProviders: ProvidesInertiaProperties[] = []

  public constructor(
    protected readonly request: Request,
    protected readonly _rootElementId: string,
    protected _version: Promisable<string | null>,
    protected _component: string,
    protected _props: InertiaSharedProps,
    protected _view?: InertiaView,
    protected _ssr?: InertiaSSR,
    protected _clearHistory = false,
    protected _encryptHistory = false,
    private readonly inertia?: Inertia,
    protected readonly _useScriptElementForInitialPage = false,
    protected readonly _urlResolver?: InertiaUrlResolver,
  ) {}

  public flash(key: string | Record<string, unknown>, value: unknown = null): ThenableInertiaResponse {
    if (!this.inertia) throw new Error('Use Inertia.render() to flash data on a response.')
    this.inertia.flash(key, value)
    return this
  }

  /**
   * Add additional properties to the page.
   *
   * @see {@link https://inertiajs.com/responses#properties}
   */
  public with(data: InertiaSharedProps): ThenableInertiaResponse
  public with(props: PropsProvider): ThenableInertiaResponse
  public with(key: string, value: unknown): ThenableInertiaResponse
  public with(key: string | InertiaSharedProps | PropsProvider, value: unknown = undefined): ThenableInertiaResponse {
    if (typeof key === 'string') {
      setOnCopies(this._props, key, value)
    } else if (providesInertiaProperties(key)) {
      this._inertiaPropsProviders.push(key)
    } else if (isPlainObject(key)) {
      this._props = { ...this._props, ...key }
    }

    return this
  }

  /**
   * Add additional data to the view.
   *
   * @see {@link https://inertiajs.com/responses#root-template-data}
   */
  public withViewData(data: Record<string, unknown>): ThenableInertiaResponse
  public withViewData(key: string, value: unknown): ThenableInertiaResponse
  public withViewData(key: string | Record<string, unknown>, value: unknown = undefined): ThenableInertiaResponse {
    if (typeof key === 'string') {
      this._viewData = { ...this._viewData, [key]: value }
    } else if (isPlainObject(key)) {
      this._viewData = { ...this._viewData, ...key }
    }

    return this
  }

  public view(view: InertiaView): ThenableInertiaResponse {
    this._view = view

    return this
  }

  public cache(cacheFor: Arrayable<number | Date>): ThenableInertiaResponse {
    this._cacheFor = castArray(cacheFor)

    return this
  }

  // biome-ignore lint/suspicious/noThenProperty: Awaiting the builder renders the response.
  public then: PromiseLike<Response>['then'] = (resolve, reject) => this.toResponse().then(resolve, reject)

  protected async toResponse(): Promise<Response> {
    this._props = await this.resolveInertiaPropsProviders(this._props)
    const props = await this.resolveProperties({ ...this._props })

    const page: InertiaPageResponse = {
      ...{
        component: this._component,
        props: props,
        url: await this.getUrl(),
        version: await this._version,
        clearHistory: this._clearHistory,
        encryptHistory: this._encryptHistory,
      },
      ...this.resolveMergeProps(props),
      ...this.resolveDeferredProps(),
      ...this.resolveOnceProps(),
      ...this.resolveCacheDirections(),
      ...(await this.resolveScrollProps()),
    }

    const flash = this.inertia?.getFlashed()
    if (flash && Object.keys(flash).length) page.flash = flash

    if (this.request.headers.get(Header.INERTIA)) {
      return new Response(JSON.stringify(page), {
        status: 200,
        headers: {
          [Header.INERTIA]: 'true',
          'Content-Type': 'application/json; charset=UTF-8',
        },
      })
    }

    if (!this._view) {
      throw new Error('Inertia View has not been provided. Please bring your own view.')
    }

    let ssr: Awaited<ReturnType<InertiaSSR>> = null
    if (this._ssr) {
      try {
        ssr = await this._ssr(page)
      } catch (error) {
        console.error(error)
      }
    }

    const { head, body } = ssr ?? { head: [], body: this.renderRootElement(page) }
    const renderProps: InertiaRenderProps = {
      request: this.request,
      data: this._viewData,
      head: head,
      body,
    }

    return new Response(await this._view(renderProps), {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=UTF-8',
      },
    })
  }

  protected getUrl(): Promisable<string> {
    if (this._urlResolver) return this._urlResolver(this.request)
    const { pathname, search } = new URL(this.request.url)
    return pathname + search
  }

  protected renderRootElement(page: InertiaPageResponse): string {
    const id = encode(this._rootElementId)
    const json = JSON.stringify(page)

    if (this._useScriptElementForInitialPage) {
      const data = json.replaceAll('<', '\\u003C').replaceAll('>', '\\u003E')
      return `<script data-page="${id}" type="application/json">${data}</script><div id="${id}"></div>`
    }

    return `<div id="${id}" data-page="${encode(json)}"></div>`
  }

  /**
   * Resolve the properties for the response.
   */
  protected async resolveProperties(props: InertiaSharedProps): Promise<InertiaSharedProps> {
    props = this.resolvePartialProperties(props)
    if (this.request.headers.get(Header.INERTIA) && !this.isPartial()) props = this.excludeRememberedOnce(props)
    props = await this.resolveArrayableProperties(props)
    props = this.resolveAlways(props)
    props = await this.resolvePropertyInstances(props)

    return props
  }

  /**
   * Resolve the ProvidesInertiaProperties props.
   */
  protected async resolveInertiaPropsProviders(props: InertiaSharedProps) {
    if (!this._inertiaPropsProviders.length) return props

    const renderContext = new RenderContext(this._component, this.request)
    // Copy the prop containers, but keep class instances as the receivers of their methods.
    const resolved = merge({}, props)

    for (const value of this._inertiaPropsProviders) {
      merge(resolved, await value.toInertiaProperties(renderContext))
    }

    return resolved
  }

  /**
   * Resolve properties for partial requests. Filters properties based on
   * 'only' and 'except' headers from the client, allowing for selective
   * data loading to improve performance.
   */
  protected resolvePartialProperties(props: InertiaSharedProps): InertiaSharedProps {
    if (!this.isPartial()) {
      return pickBy(
        props,
        (prop) =>
          !(prop instanceof BaseProp && prop.ignoreFirstLoad) && !(prop instanceof ScrollProp && prop.shouldDefer()),
      )
    }

    const only = this.getOnlyProps()
    const except = this.getExceptProps()

    if (only.length) {
      // Filter properties even if in dot-notation.
      props = pickDeep(props, only)
    }

    if (except.length) {
      // Omit properties even if in dot-notation.
      props = omitDeep(props, except)
    }

    return props
  }

  /**
   * Resolve arrayable properties and closures. Converts Arrayable objects
   * to arrays, evaluates closures, and handles dot notation properties
   * for nested data structures.
   */
  protected async resolveArrayableProperties<T extends InertiaPropsContainer>(
    props: T,
    unpackDotProps = true,
  ): Promise<T> {
    const resolved = (Array.isArray(props) ? [] : {}) as T
    const entries = Array.isArray(props) ? props.entries() : Object.entries(props)

    for (let [key, value] of entries) {
      if (isFunction(value)) {
        value = await value()
      }

      if (castsToArray(value)) {
        value = await value.toArray()
      }

      // Leave thenables for the instance pass; their then method is not a prop callback.
      if ((Array.isArray(value) || isPlainObject(value)) && !isPromiseLike(value)) {
        value = await this.resolveArrayableProperties(value, false)
      }

      if (unpackDotProps && typeof key === 'string' && key.includes('.')) {
        const path = key.split('.')
        if (path.includes('__proto__')) continue
        // Only descend into prop containers, never a class instance or an inherited method.
        setWith(resolved, path, value, (branch) => {
          if (branch !== undefined && !Array.isArray(branch) && !isPlainObject(branch)) return {}
        })
      } else {
        resolved[key] = value
      }
    }

    return resolved
  }

  protected resolveOnly(props: InertiaSharedProps): InertiaSharedProps {
    // Filter properties even if in dot-notation.
    return pickDeep(props, this.getOnlyProps())
  }

  protected resolveExcept(props: InertiaSharedProps): InertiaSharedProps {
    // Omit properties even if in dot-notation.
    return omitDeep(props, this.getExceptProps())
  }

  protected resolveAlways(props: InertiaSharedProps): InertiaSharedProps {
    const always = pickBy(this._props, (value) => value instanceof AlwaysProp)

    return merge(always, props)
  }

  /**
   * Resolve all necessary class instances in the given props.
   */
  protected async resolvePropertyInstances<T extends InertiaPropsContainer>(props: T, parentKey?: string): Promise<T> {
    const entries = Array.isArray(props) ? props.entries() : Object.entries(props)

    for (let [key, value] of entries) {
      if (isFunction(value)) {
        value = await value()
      } else if (value instanceof BaseProp) {
        value = await value.resolve()
      } else if (isPromiseLike(value)) {
        value = await value
      }

      const paginator = props[key] instanceof ScrollProp ? value : undefined
      const currentKey = parentKey ? `${parentKey}.${key}` : String(key)

      if (castsToInertiaProperty(value)) {
        value = await value.toInertiaProperty(new PropertyContext(currentKey, props, this.request))
      }

      if (castsToArray(value)) {
        value = await value.toArray()
      }

      if (Array.isArray(value)) {
        value = await this.resolvePropertyInstances([...value], currentKey)
      } else if (isPlainObject(value)) {
        const data =
          value === paginator && providesInertiaScrollMetadata(value)
            ? omit(value, ['toInertiaScrollMetadata'])
            : { ...value }
        value = await this.resolvePropertyInstances(data, currentKey)
      }

      props[key] = value
    }

    return props
  }

  /**
   * Resolve the cache directions for the response.
   */
  protected resolveCacheDirections(): { cache?: number[] } {
    if (this._cacheFor.length === 0) {
      return {}
    }

    return {
      cache: this._cacheFor.map((value) => {
        if (value instanceof Date) {
          return Math.floor(Math.abs((Date.now() - value.getTime()) / 1000))
        }

        return value
      }),
    }
  }

  protected parsePropsFromHeader(header: string): string[] {
    return this.request.headers.get(header)?.split(',').filter(Boolean) ?? []
  }

  protected getOnlyProps(): string[] {
    return this.parsePropsFromHeader(Header.PARTIAL_ONLY)
  }

  protected getExceptProps(): string[] {
    return this.parsePropsFromHeader(Header.PARTIAL_EXCEPT)
  }

  /**
   * Get the props that should be reset based on the request headers.
   */
  protected getResetProps(): string[] {
    return this.parsePropsFromHeader(Header.RESET)
  }

  protected getExceptOnceProps(): string[] {
    return this.parsePropsFromHeader(Header.EXCEPT_ONCE_PROPS)
  }

  /**
   * Get the props that should be considered for merging based on the request headers.
   */
  protected getMergePropsForRequest(rejectResetProps = true): InertiaSharedProps<MergeableProp> {
    const only = this.getOnlyProps()
    let props = pickBy(
      this._props,
      (prop) => prop instanceof MergeableProp && prop.shouldMerge(),
    ) as InertiaSharedProps<MergeableProp>
    if (rejectResetProps) props = omit(props, this.getResetProps())
    if (only.length) props = pick(props, only)
    return omit(props, this.getExceptProps())
  }

  private excludeRememberedOnce<T>(props: InertiaSharedProps<T>): InertiaSharedProps<T> {
    const keys = this.getExceptOnceProps()
    if (!keys.length) return props
    const remembered = new Set(keys)
    return omitBy(props, (prop, key) => resolvesOnce(prop) && !prop.forceRefresh && remembered.has(prop.onceKey ?? key))
  }

  protected resolveOnceProps(): Pick<InertiaPageResponse, 'onceProps'> {
    const only = this.getOnlyProps()
    const props = only.length ? pick(this._props, only) : this._props
    const entries = Object.entries(omit(props, this.getExceptProps())).flatMap(([key, prop]) =>
      resolvesOnce(prop) ? [[prop.onceKey ?? key, { prop: key, expiresAt: prop.expiresAt() }] as const] : [],
    )
    return entries.length ? { onceProps: Object.fromEntries(entries) } : {}
  }

  /**
   * Resolve merge props configuration for client-side prop merging.
   */
  protected resolveMergeProps(resolved: InertiaSharedProps = {}): Record<string, string[]> {
    const mergeProps = this.getMergePropsForRequest()
    for (const [key, prop] of Object.entries(mergeProps)) {
      if (prop instanceof ScrollProp && Object.hasOwn(resolved, key)) {
        prop.configureMergeIntent(this.request, resolved[key])
      }
    }

    return pickBy(
      {
        mergeProps: this.resolveAppendMergeProps(mergeProps),
        prependProps: this.resolvePrependMergeProps(mergeProps),
        deepMergeProps: this.resolveDeepMergeProps(mergeProps),
        matchPropsOn: this.resolveMergeMatchingKeys(mergeProps),
      },
      (props) => props.length > 0,
    )
  }

  /**
   * Resolve props that should be appended during merging.
   */
  protected resolveAppendMergeProps(props: InertiaSharedProps<MergeableProp>): string[] {
    const [rootAppendProps, nestedAppendProps] = objectPartition(
      omitBy(props, (prop) => prop.shouldDeepMerge()),
      (prop) => prop.appendsAtRoot(),
    )

    return uniq(
      Object.entries(nestedAppendProps)
        .flatMap(([key, prop]) => prop.appendsAtPaths().map((path) => `${key}.${path}`))
        .concat(...Object.keys(rootAppendProps)),
    )
  }

  /**
   * Resolve props that should be prepended during merging.
   */
  protected resolvePrependMergeProps(props: InertiaSharedProps<MergeableProp>): string[] {
    const [rootPrependProps, nestedPrependProps] = objectPartition(
      omitBy(props, (prop) => prop.shouldDeepMerge()),
      (prop) => prop.prependsAtRoot(),
    )

    return uniq(
      Object.entries(nestedPrependProps)
        .flatMap(([key, prop]) => prop.prependsAtPaths().map((path) => `${key}.${path}`))
        .concat(...Object.keys(rootPrependProps)),
    )
  }

  /**
   * Resolve props that should be deeply merged.
   */
  protected resolveDeepMergeProps(props: InertiaSharedProps<MergeableProp>): string[] {
    return Object.keys(pickBy(props, (prop) => prop.shouldDeepMerge()))
  }

  /**
   * Resolve the matching keys for merge props.
   */
  protected resolveMergeMatchingKeys(props: InertiaSharedProps<MergeableProp>): string[] {
    return Object.entries(props).flatMap(([key, prop]) => prop.matchesOn().map((strategy) => `${key}.${strategy}`))
  }

  /**
   * Resolve deferred props configuration for client-side lazy loading.
   */
  protected resolveDeferredProps(): { deferredProps?: Record<string, string[]> } {
    if (this.isPartial()) {
      return {}
    }

    const deferred = pickBy(
      this._props,
      (prop) => prop instanceof DeferProp || (prop instanceof ScrollProp && prop.shouldDefer()),
    ) as InertiaSharedProps<DeferProp<InertiaPrimitive> | ScrollProp<InertiaPrimitive>>
    const deferredProps = mapValues(
      objectGroupBy(this.excludeRememberedOnce(deferred), (prop) => prop.group()),
      (group) => Object.keys(group),
    )

    return Object.keys(deferredProps).length > 0 ? { deferredProps } : {}
  }

  /**
   * Resolve scroll props configuration for client-side infinite scrolling.
   */
  protected async resolveScrollProps(): Promise<{ scrollProps?: InertiaPageResponse['scrollProps'] }> {
    const resetProps = this.getResetProps()
    const isPartial = this.isPartial()

    const scrollProps: InertiaPageResponse['scrollProps'] = {}

    for (const [key, prop] of Object.entries(
      pickBy(this.getMergePropsForRequest(false), (prop) => prop instanceof ScrollProp) as InertiaSharedProps<
        ScrollProp<InertiaPrimitive>
      >,
    )) {
      if (!isPartial && prop.shouldDefer()) continue
      scrollProps[key] = {
        ...(await prop.metadata()),
        reset: resetProps.includes(key),
      }
    }

    return Object.keys(scrollProps).length > 0 ? { scrollProps } : {}
  }

  /**
   * Determine if the request is a partial request.
   */
  public isPartial(): boolean {
    return this.request.headers.get(Header.PARTIAL_COMPONENT) === this._component
  }
}
