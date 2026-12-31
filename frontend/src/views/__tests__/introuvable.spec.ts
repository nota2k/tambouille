import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import {
  aMix,
  api,
  aPlaylist,
  aProfile,
  failure,
  mixPage,
  render,
  useHarness,
} from '@/__tests__/harness'
import { routes } from '@/router/routes'
import MixDetailView from '../MixDetailView.vue'
import NotFoundView from '../NotFoundView.vue'
import PlaylistDetailView from '../PlaylistDetailView.vue'
import ProfileView from '../ProfileView.vue'

useHarness()

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content')

const PAGES = [
  {
    name: 'mix',
    view: MixDetailView,
    at: '/mixes/nelly/parti',
    call: 'GET /mixes/by-slug/nelly/parti',
    found: aMix({ slug: 'parti' }),
    title: "Ce mix n'est plus au menu",
  },
  {
    name: 'profil',
    view: ProfileView,
    at: '/users/personne',
    call: 'GET /users/personne',
    found: aProfile({ username: 'personne' }),
    title: 'Personne en cuisine à cette adresse',
  },
  {
    name: 'playlist',
    view: PlaylistDetailView,
    at: '/playlists/nelly/partie',
    call: 'GET /playlists/by-slug/nelly/partie',
    found: aPlaylist({ slug: 'partie' }),
    title: "Cette playlist n'existe pas",
  },
]

describe('les adresses inconnues', () => {
  it('mènent à la page introuvable, sans prendre la place d’une vraie page', () => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    expect(router.resolve('/nimporte/quoi').name).toBe('not-found')
    expect(router.resolve('/users/nelly').name).toBe('profile')
  })

  it('proposent de découvrir, ou un mix au hasard', async () => {
    api.on('GET /mixes/random', { mix: aMix({ id: 'hasard' }) })
    const { wrapper, player, click } = await render(NotFoundView)
    expect(wrapper.get('a').attributes('href')).toBe('/')
    expect(robots()).toContain('noindex')
    await click('Au hasard')
    await flushPromises()
    expect(player.currentMix?.id).toBe('hasard')
  })
})

describe.each(PAGES)('une page de $name', ({ view, at, call, found, title }) => {
  it('dit que l’objet n’existe pas, et sort des moteurs', async () => {
    api.on(call, failure(404))
    const { wrapper } = await render(view, { at })
    expect(wrapper.get('h1').text()).toBe(title)
    expect(robots()).toContain('noindex')
  })

  it('distingue la panne de l’absence, et se recharge', async () => {
    api
      .on(call, failure(500))
      .on('GET /users/personne/followers', { items: [] })
      .on('GET /users/personne/following', { items: [] })
      .on('GET /users/personne/playlists', { items: [], total: 0 })
    const { wrapper, click } = await render(view, { at })
    expect(wrapper.text()).not.toContain(title)
    expect(robots() ?? '').not.toContain('noindex')

    api
      .on(call, found)
      .on('GET /users/nelly', aProfile())
      .on('GET /mixes', mixPage([]))
      .on('GET /mixes/m1/comments', { items: [] })
    await click('Réessayer')
    await flushPromises()
    expect(wrapper.text()).not.toContain('La cuisine ne répond pas')
    expect(wrapper.find('h1').exists()).toBe(true)
  })
})
