import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  aMix,
  anAccount,
  aPlaylist,
  api,
  aProfile,
  author,
  chooseFile,
  mixPage,
  render,
  useHarness,
} from '@/__tests__/harness'
import ProfileView from '../ProfileView.vue'

useHarness()

function serve(
  username: string,
  over = {},
  followers = [author({ id: 'u7', username: 'ana', displayName: 'Ana' })],
) {
  api
    .on(`GET /users/${username}`, aProfile({ username, ...over }))
    .on(`GET /users/${username}/followers`, { items: followers })
    .on(`GET /users/${username}/following`, { items: [] })
    .on(`GET /users/${username}/playlists`, { items: [aPlaylist()], total: 1 })
    .on(`GET /users/${username}/watched-sources`, { sources: [], items: [] })
}

beforeEach(() => {
  serve('nelly', { bio: 'Des disques', topTags: ['dub', 'house'], avatarUrl: 'avatars/n.webp' })
  serve('nils', { id: 'u2', displayName: 'Nils', followersCount: 1 })
  api.on('GET /mixes', mixPage([aMix()], { totalPages: 2 }))
  api.on(
    'GET /mixes/me/favorites',
    mixPage([aMix({ id: 'fav', title: 'Chéri' })], { totalPages: 2 }),
  )
})

describe('ProfileView, son propre profil', () => {
  const open = () => render(ProfileView, { as: anAccount(), at: '/users/nelly' })

  it('montre ses mix et ses favoris, page par page', async () => {
    const { wrapper, click } = await open()
    expect(wrapper.text()).toContain('2 h de cuisine')
    expect(wrapper.text()).toContain('surtout dub et house')
    await click('Suivant')
    expect(api.last('GET /mixes').params).toMatchObject({ username: 'nelly', page: 2 })

    await click('Favoris (1)')
    expect(wrapper.text()).toContain('Chéri')
    await click('Suivant')
    expect(api.last('GET /mixes/me/favorites').params).toMatchObject({ page: 2 })
    await click('Mix (2)')
    expect(wrapper.text()).toContain('Fond de casserole')
  })

  it('reste le sien quand l’adresse change la casse', async () => {
    api
      .on('GET /users/NELLY', aProfile({ username: 'nelly' }))
      .on('GET /users/NELLY/followers', { items: [] })
      .on('GET /users/NELLY/following', { items: [] })
      .on('GET /users/NELLY/playlists', { items: [], total: 0 })
    const { wrapper } = await render(ProfileView, { as: anAccount(), at: '/users/NELLY' })
    expect(wrapper.text()).toContain('Favoris (1)')
    expect(wrapper.findAll('input[type="file"]')).toHaveLength(2)
  })

  it('change la photo et la couverture', async () => {
    const { wrapper, auth } = await open()
    const [cover, avatar] = wrapper.findAll('input[type="file"]')
    await chooseFile(avatar!, null)
    await chooseFile(cover!, null)
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false)

    const updated = aProfile({ avatarUrl: 'avatars/2.webp', coverUrl: 'banners/2.webp' })
    api.on('POST /users/me/avatar', updated).on('POST /users/me/cover', updated)
    await chooseFile(avatar!, new File(['a'], 'a.png'))
    expect(auth.user?.avatarUrl).toBe('avatars/2.webp')
    await chooseFile(cover!, new File(['b'], 'b.png'))
    expect((api.last('POST /users/me/cover').body as FormData).get('cover')).toBeTruthy()
    expect(wrapper.get('img').attributes('src')).toBe('https://media.test/banners/2.webp')
  })

  it('crée une playlist en tête de liste', async () => {
    const { wrapper, submit } = await open()
    await submit()
    expect(api.to('POST /playlists')).toHaveLength(0)
    api.on('POST /playlists', aPlaylist({ id: 'p2', title: 'Neuve' }))
    await wrapper.get('input[placeholder="Nouvelle playlist…"]').setValue(' Neuve ')
    await submit()
    expect(api.last('POST /playlists').body).toEqual({ title: 'Neuve' })
    expect(wrapper.text().indexOf('Neuve')).toBeLessThan(wrapper.text().indexOf('Dimanche'))
  })
})

describe('ProfileView, le profil de quelqu’un d’autre', () => {
  it('suit puis ne suit plus, en tenant la liste des abonnés', async () => {
    const { wrapper, click } = await render(ProfileView, { as: anAccount(), at: '/users/nils' })
    expect(api.to('GET /mixes/me/favorites')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('Favoris')

    api.on('POST /users/nils/follow', {}).on('DELETE /users/nils/follow', {})
    await click('Suivre')
    expect(wrapper.text()).toContain('Abonnés (2)')
    expect(wrapper.find('a[title="Nelly"]').exists()).toBe(true)
    await click('Abonné⋅e')
    expect(wrapper.find('a[title="Nelly"]').exists()).toBe(false)
  })

  it('demande une connexion pour suivre', async () => {
    serve('nils', { id: 'u2' }, [])
    const { wrapper, click, route } = await render(ProfileView, {
      at: '/users/nils',
      asPage: true,
    })
    expect(wrapper.text()).toContain('Personne ne suit Nelly')
    await click('Suivre')
    expect(route().name).toBe('login')
  })

  it('recharge en passant d’un profil à l’autre', async () => {
    const { wrapper, router } = await render(ProfileView, { at: '/users/nelly' })
    await router.push('/users/nils')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Nils')
    expect(document.title).toContain('Nils')
  })
})
