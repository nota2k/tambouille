import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { api, deferred, failure, type ApiCall } from '@/__tests__/harness'
import { useAdminList } from '../useAdminList'
import { anAdmin, mountAdmin, useAdminHarness } from './harness'

useAdminHarness()

const LIST = 'GET /admin/users'
type Row = { id: string }

const pageOf = (id: string, over: object = {}) => ({
  items: [{ id }],
  total: 1,
  page: 1,
  limit: 25,
  totalPages: 1,
  ...over,
})

/** Monte une liste d'essai à la place de l'écran des comptes. */
async function mountList(path = '/utilisateurs') {
  let list!: ReturnType<typeof useAdminList<Row>>
  const view = defineComponent({
    setup() {
      list = useAdminList<Row>('/admin/users', ['q', 'sort'])
      return {}
    },
    template: '<h1>Liste</h1>',
  })
  const admin = await mountAdmin(path, { views: { users: view } })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const wait = async (ms: number) => {
    await flushPromises()
    vi.advanceTimersByTime(ms)
    await flushPromises()
  }
  const ids = () => list.items.value.map(({ id }) => id)
  return { ...admin, list, wait, ids }
}

describe('useAdminList', () => {
  it('lit les filtres et la page dans l’adresse', async () => {
    api.on(LIST, pageOf('u1', { total: 51, page: 2, totalPages: 3 }))
    const { list, ids } = await mountList('/utilisateurs?q=ne&sort=name&page=2&autre=1')
    expect(api.last(LIST).params).toEqual({ q: 'ne', sort: 'name', page: 2 })
    expect(list.filters.value).toEqual({ q: 'ne', sort: 'name' })
    expect(list.page.value).toBe(2)
    expect(list.total.value).toBe(51)
    expect(list.totalPages.value).toBe(3)
    expect(list.loading.value).toBe(false)
    expect(ids()).toEqual(['u1'])
  })

  it.each(['0', '-2', 'abc', '1.5'])('tient « page=%s » pour la première', async (page) => {
    api.on(LIST, pageOf('u1'))
    const { list } = await mountList(`/utilisateurs?page=${page}`)
    expect(list.page.value).toBe(1)
    expect(api.last(LIST).params).toEqual({})
  })

  it('attend la fin de la frappe, et revient à la première page', async () => {
    api.on(LIST, pageOf('u1', { totalPages: 3 }))
    const { list, wait, route } = await mountList('/utilisateurs?sort=name&page=2')
    list.filters.value.q = 'n'
    await wait(299)
    list.filters.value.q = 'ne'
    await wait(299)
    expect(api.to(LIST)).toHaveLength(1)
    await wait(1)
    expect(api.to(LIST)).toHaveLength(2)
    expect(api.last(LIST).params).toEqual({ q: 'ne', sort: 'name' })
    expect(route().fullPath).toBe('/utilisateurs?q=ne&sort=name')
  })

  it('ne reprend pas l’espace en train d’être tapée', async () => {
    api.on(LIST, pageOf('u1'))
    const { list, wait, route } = await mountList()
    list.filters.value.q = 'la '
    await wait(300)
    expect(route().query).toEqual({ q: 'la' })
    expect(list.filters.value.q).toBe('la ')
  })

  it('écrit la page dans l’adresse, et la suit au retour', async () => {
    api.on(LIST, pageOf('u1', { totalPages: 3 }))
    const { list, route, router } = await mountList('/utilisateurs?q=ne')
    list.page.value = 3
    await flushPromises()
    expect(route().fullPath).toBe('/utilisateurs?q=ne&page=3')
    expect(api.last(LIST).params).toEqual({ q: 'ne', page: 3 })
    router.back()
    await flushPromises()
    expect(list.page.value).toBe(1)
    expect(api.last(LIST).params).toEqual({ q: 'ne' })
  })

  it('suit une adresse changée d’ailleurs', async () => {
    api.on(LIST, pageOf('u1'))
    const { list, router, wait } = await mountList('/utilisateurs?q=ne')
    await router.push('/utilisateurs')
    await wait(300)
    expect(list.filters.value).toEqual({ q: '', sort: '' })
    expect(api.to(LIST)).toHaveLength(2)
  })

  it('ignore une réponse lente, arrivée après une plus récente', async () => {
    const slow = deferred<unknown>()
    api.on(LIST, ({ params }: ApiCall) => (params?.page === 2 ? slow.promise : pageOf('récent')))
    const { list, ids } = await mountList('/utilisateurs?page=2')
    expect(list.loading.value).toBe(true)
    list.page.value = 1
    await flushPromises()
    expect(ids()).toEqual(['récent'])
    slow.resolve(pageOf('ancien', { totalPages: 2 }))
    await flushPromises()
    expect(ids()).toEqual(['récent'])
    expect(list.loading.value).toBe(false)
  })

  it('montre la dernière page quand celle demandée n’existe plus', async () => {
    api.on(LIST, ({ params }: ApiCall) =>
      params?.page === 2
        ? pageOf('u2', { totalPages: 2 })
        : { ...pageOf(''), items: [], totalPages: 2 },
    )
    const { ids, route, list } = await mountList('/utilisateurs?q=ne&page=3')
    expect(route().fullPath).toBe('/utilisateurs?q=ne&page=2')
    expect(ids()).toEqual(['u2'])
    expect(list.loading.value).toBe(false)
  })

  it('signale une panne, et repart à la demande', async () => {
    api.on(LIST, failure(500))
    const { list, ids } = await mountList()
    expect(list.failed.value).toBe(true)
    expect(list.loading.value).toBe(false)
    api.on(LIST, pageOf('u1'))
    await list.reload()
    expect(list.failed.value).toBe(false)
    expect(ids()).toEqual(['u1'])
  })

  it('ne ramène pas à la liste après l’avoir quittée', async () => {
    api.on(LIST, pageOf('u1'))
    const { list, router, route, wait } = await mountList()
    list.filters.value.q = 'ne'
    await flushPromises()
    await router.push('/')
    await wait(300)
    expect(route().fullPath).toBe('/')
    expect(api.to(LIST)).toHaveLength(1)
  })

  it('se recharge seule quand la session rouvre', async () => {
    api.on(LIST, failure(401))
    const { signIn, ids, login } = await mountList()
    expect(login().exists()).toBe(true)
    api.on(LIST, pageOf('u1')).on('POST /auth/login', { accessToken: 'neuf', user: anAdmin() })
    await signIn()
    expect(ids()).toEqual(['u1'])
    expect(api.to(LIST)).toHaveLength(2)
  })

  it('applique au retour la recherche tapée avant la fermeture', async () => {
    api.on(LIST, pageOf('u1', { totalPages: 2 }))
    const { list, signIn, route, wait } = await mountList()
    list.filters.value.q = 'ne'
    await flushPromises()
    api.on(LIST, failure(401))
    await list.reload()
    await wait(300)
    expect(route().query).toEqual({})
    api.on(LIST, pageOf('u2')).on('POST /auth/login', { accessToken: 'neuf', user: anAdmin() })
    await signIn()
    expect(route().query).toEqual({ q: 'ne' })
    expect(api.last(LIST).params).toEqual({ q: 'ne' })
  })
})
