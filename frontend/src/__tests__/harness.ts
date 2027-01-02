import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, vi } from 'vitest'
import type { Component } from 'vue'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import { apiClient } from '@/api/client'
import { forgetFournee } from '@/composables/useFournee'
import { routes } from '@/router/routes'
import { useAuthStore } from '@/stores/auth'
import { usePlayerStore } from '@/stores/player'
import type {
  AdminFournee,
  AuthorSummary,
  AuthUser,
  Comment,
  Mix,
  MixListResponse,
  Playlist,
  UserProfile,
} from '@/types'

/**
 * De quoi monter un composant ou une vue comme le fait l'application.
 *
 * Le vrai client d'API, les vrais stores, la vraie table des routes : seul le
 * dernier maillon est faux, l'adaptateur d'axios, là où la requête partirait
 * sur le réseau. Une route d'API non déclarée répond 404 et se retrouve dans
 * `api.calls`, ce qui la rend visible au lieu de la laisser pendre.
 */

// --- L'API ------------------------------------------------------------------

export interface ApiCall {
  method: string
  url: string
  params: Record<string, unknown> | undefined
  body: unknown
  headers: InternalAxiosRequestConfig['headers']
  config: InternalAxiosRequestConfig
}

type Handler = (call: ApiCall) => unknown

/** Une réponse d'erreur, telle que le backend la formule. */
export class ApiFailure {
  constructor(
    readonly status: number,
    readonly data: unknown = {},
  ) {}
}

export function failure(status: number, message?: string, extra: object = {}) {
  return new ApiFailure(status, { ...(message ? { message } : {}), ...extra })
}

class FakeApi {
  calls: ApiCall[] = []
  private handlers = new Map<string, Handler>()

  /** `on('GET /mixes', reponse)` : une valeur, ou une fonction de l'appel. */
  on(route: string, reply: unknown) {
    this.handlers.set(route, typeof reply === 'function' ? (reply as Handler) : () => reply)
    return this
  }

  reset() {
    this.calls = []
    this.handlers.clear()
  }

  /** Les appels reçus par une route, dans l'ordre. */
  to(route: string) {
    return this.calls.filter((call) => `${call.method} ${call.url}` === route)
  }

  last(route: string): ApiCall {
    const call = this.to(route).at(-1)
    if (!call) {
      const seen = this.calls.map((c) => `${c.method} ${c.url}`).join(', ')
      throw new Error(`Aucun appel à ${route}. Reçus : ${seen || 'aucun'}`)
    }
    return call
  }

  async answer(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
    const method = (config.method ?? 'get').toUpperCase()
    const url = config.url ?? ''
    const body =
      typeof config.data === 'string' ? (JSON.parse(config.data) as unknown) : config.data
    const call: ApiCall = {
      method,
      url,
      params: config.params as Record<string, unknown> | undefined,
      body,
      headers: config.headers,
      config,
    }
    this.calls.push(call)

    const handler = this.handlers.get(`${method} ${url}`)
    const data = handler
      ? await handler(call)
      : failure(404, `Route non simulée : ${method} ${url}`)
    const isFailure = data instanceof ApiFailure
    const response: AxiosResponse = {
      data: isFailure ? data.data : data,
      status: isFailure ? data.status : 200,
      statusText: '',
      headers: {},
      config,
    }
    if (isFailure) {
      throw new AxiosError('échec simulé', undefined, config, undefined, response)
    }
    return response
  }
}

export const api = new FakeApi()
apiClient.defaults.adapter = (config) => api.answer(config)

/** Une réponse que le test libère quand il veut, pour voir l'état d'attente. */
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

// --- Les données ------------------------------------------------------------

export function author(over: Partial<AuthorSummary> = {}): AuthorSummary {
  return { id: 'u1', username: 'nelly', displayName: 'Nelly', avatarUrl: null, ...over }
}

export function aMix(over: Partial<Mix> = {}): Mix {
  return {
    id: 'm1',
    title: 'Fond de casserole',
    slug: 'fond-de-casserole',
    description: null,
    artist: null,
    audioUrl: 'audio/m1.mp3',
    sourceType: null,
    sourceRef: null,
    sourcePageUrl: null,
    coverUrl: null,
    durationSec: 3600,
    playsCount: 1,
    favoritesCount: 0,
    commentsCount: 0,
    isFavorited: false,
    isListened: false,
    tags: [],
    tracklist: [],
    createdAt: '2026-01-15T12:00:00.000Z',
    publishedAt: '2026-01-15T12:00:00.000Z',
    playlist: null,
    updatedAt: '2026-01-15T12:00:00.000Z',
    userId: 'u1',
    user: author(),
    ...over,
  }
}

export function mixPage(items: Mix[], over: Partial<MixListResponse> = {}): MixListResponse {
  return { items, total: items.length, page: 1, limit: 20, totalPages: 1, ...over }
}

export function aPlaylist(over: Partial<Playlist> = {}): Playlist {
  return {
    id: 'p1',
    title: 'Dimanche',
    slug: 'dimanche',
    description: null,
    coverUrl: null,
    coverUrls: [],
    order: 'manual',
    createdAt: '2026-01-15T12:00:00.000Z',
    updatedAt: '2026-01-15T12:00:00.000Z',
    userId: 'u1',
    user: author(),
    mixesCount: 0,
    followersCount: 0,
    isFollowing: false,
    source: null,
    ...over,
  }
}

export function aFournee(over: Partial<AdminFournee> = {}): AdminFournee {
  return {
    id: 'fo1',
    status: 'draft',
    startsOn: '2027-01-04',
    endsOn: '2027-01-31',
    number: 21,
    layout: 'tall',
    title: 'Sous la neige',
    period: "Tout l'hiver",
    color: '#2D5FA8',
    inverted: false,
    curator: 'la rédaction',
    intro: 'Une phrase.',
    mixes: ['f1', 'f2', 'f3', 'f4', 'f5'].map((id) => aMix({ id, title: `Mix ${id}` })),
    ...over,
  }
}

export function aComment(over: Partial<Comment> = {}): Comment {
  return {
    id: 'c1',
    body: 'Quelle transition',
    timecodeSec: 90,
    createdAt: '2026-01-15T12:00:00.000Z',
    userId: 'u2',
    user: author({ id: 'u2', username: 'tristan', displayName: 'Tristan' }),
    replies: [],
    ...over,
  }
}

export function aProfile(over: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'u1',
    username: 'nelly',
    displayName: 'Nelly',
    bio: null,
    avatarUrl: null,
    coverUrl: null,
    createdAt: '2026-01-15T12:00:00.000Z',
    mixesCount: 2,
    totalDurationSec: 7200,
    topTags: [],
    followersCount: 0,
    followingCount: 0,
    isFollowing: false,
    ...over,
  }
}

export function anAccount(over: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'u1',
    email: 'nelly@example.test',
    username: 'nelly',
    displayName: 'Nelly',
    bio: null,
    avatarUrl: null,
    createdAt: '2026-01-15T12:00:00.000Z',
    hasPassword: true,
    hasGoogle: false,
    hasKeycloak: false,
    incongruesUsername: null,
    isAdmin: false,
    ...over,
  }
}

// --- Le montage -------------------------------------------------------------

/** La table des routes de l'application, sans charger les vues : seuls les noms, chemins et meta. */
function testRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: routes.map(({ path, name, meta, redirect }) =>
      redirect ? { path, redirect } : { path, name, meta, component: { template: '<div />' } },
    ),
  })
}

let wrappers: VueWrapper[] = []

interface RenderOptions {
  props?: Record<string, unknown>
  slots?: Record<string, string>
  /** L'adresse ouverte avant le montage. */
  at?: string
  /** Le compte connecté ; absent, la visite est anonyme. */
  as?: AuthUser
  stubs?: Record<string, Component | boolean>
  /**
   * Monte la vue dans un `RouterView`, à l'adresse `at`. À demander quand le
   * test quitte la page : sans lui la vue resterait montée sur une route qui
   * n'est plus la sienne, ce qui n'arrive jamais dans l'application.
   */
  asPage?: boolean
  /** À faire une fois les stores prêts, avant le montage. */
  before?: () => void
}

/** Monte un composant dans la page, et attend que ses premiers appels aient répondu. */
export async function render(component: Component, options: RenderOptions = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  const player = usePlayerStore()
  if (options.as) auth.setSession({ accessToken: 'jeton', user: options.as })

  const router = testRouter()
  const at = options.at ?? '/'
  if (options.asPage) {
    const { path, name, meta } = router.resolve(at).matched[0]!
    router.addRoute({ path, name, meta, component })
  }
  await router.push(at)
  options.before?.()

  const wrapper = mount((options.asPage ? RouterView : component) as never, {
    props: options.props as never,
    slots: options.slots as never,
    attachTo: document.body,
    global: { plugins: [pinia, router], stubs: options.stubs },
  }) as VueWrapper
  wrappers.push(wrapper)
  await flushPromises()

  /** Le bouton (ou lien) dont le texte ou l'intitulé accessible est celui-ci. */
  const button = (label: string) => {
    const found = wrapper
      .findAll('button, a')
      .find((el) => el.text().trim() === label || el.attributes('aria-label') === label)
    if (!found) throw new Error(`Aucun bouton « ${label} » dans : ${wrapper.text()}`)
    return found
  }
  const click = async (label: string) => {
    await button(label).trigger('click')
    await flushPromises()
  }
  const submit = async (selector = 'form') => {
    await wrapper.get(selector).trigger('submit')
    await flushPromises()
  }
  const route = () => router.currentRoute.value
  return { wrapper, router, route, auth, player, button, click, submit }
}

/** Met un fichier dans un champ `type="file"`, comme le ferait le sélecteur du navigateur. */
export async function chooseFile(
  input: { element: Element; trigger: (event: string) => Promise<void> },
  file: File | null,
) {
  Object.defineProperty(input.element, 'files', {
    value: file ? [file] : [],
    configurable: true,
  })
  await input.trigger('change')
  await flushPromises()
}

export function setMatchMedia(matches: boolean) {
  const media = {
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media),
  )
  return media
}

/** À appeler en tête de fichier : chaque test part d'une page vide et d'une API muette. */
export function useHarness() {
  beforeEach(() => {
    api.reset()
    forgetFournee()
    setActivePinia(createPinia())
  })
  afterEach(() => {
    for (const wrapper of wrappers) wrapper.unmount()
    wrappers = []
    document.body.innerHTML = ''
    localStorage.clear()
    sessionStorage.clear()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
}
