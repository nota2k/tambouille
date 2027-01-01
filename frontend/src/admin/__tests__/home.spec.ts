import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { api, failure } from '@/__tests__/harness'
import type { AdminMixRow, AdminStats } from '../types'
import { anAdmin, mountAdmin, useAdminHarness } from './harness'

useAdminHarness()

const STATS = 'GET /admin/stats'
const LOGIN = 'POST /auth/login'

const MONTHS = [
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
  '2026-12',
  '2027-01',
]

const aRow = (over: Partial<AdminMixRow> = {}): AdminMixRow => ({
  id: 'm1',
  title: 'Mon mix',
  slug: 'mon-mix',
  artist: 'Nota',
  coverUrl: 'covers/c.jpg',
  sourceType: null,
  playsCount: 1234,
  createdAt: '2026-12-04T12:00:00.000Z',
  user: { id: 'u1', username: 'pierrot', displayName: 'Pierrot la Lune' },
  ...over,
})

const someStats = (over: Partial<AdminStats> = {}): AdminStats => ({
  asOf: '2026-12-31T23:30:00.000Z',
  totals: {
    users: { total: 5, recent: 3 },
    mixes: { total: 1200, recent: 4 },
    playlists: { total: 8, recent: 0 },
    comments: { total: 57, recent: 34 },
    favorites: { total: 41, recent: 18 },
    plays: 12345,
    recentListeners: 6,
    mixesWithoutCover: 7,
  },
  months: MONTHS.map((month, i) => ({ month, mixes: i === 6 ? 0 : i + 1, users: 0 })),
  topMixes: [aRow(), aRow({ id: 'm2', title: 'Sans artiste', artist: null, playsCount: 1 })],
  topUsers: [
    {
      id: 'u1',
      username: 'pierrot',
      displayName: 'Pierrot la Lune',
      avatarUrl: null,
      mixesCount: 12,
      plays: 2000,
    },
  ],
  ...over,
})

async function mountHome(stats: unknown = someStats()) {
  api.on(STATS, stats)
  const admin = await mountAdmin('/')
  const section = (title: string) =>
    admin.wrapper.findAll('section').find((el) => el.find('h2').text() === title)!
  return { ...admin, section }
}

/** Les nombres au format français portent des espaces insécables. */
const plain = (text: string) => text.replace(/\s+/g, ' ').trim()

describe("l'accueil du backoffice", () => {
  it('montre les huit cases, dans l’ordre', async () => {
    const { wrapper } = await mountHome()

    const tiles = wrapper
      .findAll('[data-tile]')
      .map((tile) => tile.findAll(':scope > *').map((part) => plain(part.text())))
    expect(tiles).toEqual([
      ['Comptes', '5', '+3 en 30 jours'],
      ['Mixs', '1 200', '+4 en 30 jours'],
      ['Écoutes', '12 345', 'hors mixs lus depuis une autre plateforme'],
      ['Auditeurs récents', '6', 'comptes ayant écouté un mix en 30 jours'],
      ['Playlists', '8', '+0 en 30 jours'],
      ['Commentaires', '57', '+34 en 30 jours'],
      ['Favoris', '41', '+18 en 30 jours'],
      ['Mixs sans pochette', '7', 'à compléter'],
    ])
    // La date, à l'heure de Paris.
    expect(wrapper.text()).toContain('Au 1 janv. 2027')
    expect(wrapper.text()).toContain(
      'Ces chiffres ne comptent que ce qui existe encore : supprimer un mix ou un compte le retire aussi des mois passés.',
    )
  })

  it('mène de trois cases à leur liste', async () => {
    const { wrapper } = await mountHome()

    const links = wrapper.findAll('a[data-tile]')
    expect(links.map((link) => [link.find('span').text(), link.attributes('href')])).toEqual([
      ['Comptes', '/utilisateurs'],
      ['Mixs', '/mix'],
      ['Mixs sans pochette', '/mix?cover=none'],
    ])
  })

  it('montre douze mois, avec leur valeur, zéro compris', async () => {
    const { section } = await mountHome()
    const chart = section('Nouveaux mixs par mois')

    const bars = chart.findAll('[data-bar]')
    expect(bars.map((bar) => bar.text())).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '0',
      '8',
      '9',
      '10',
      '11',
      '12',
    ])
    expect(bars[6]!.find('i').attributes('style')).toContain('height: 0%')
    expect(bars[11]!.find('i').attributes('style')).toContain('height: 86%')

    const items = chart.findAll('ul.sr-only li').map((item) => plain(item.text()))
    expect(items).toHaveLength(12)
    expect(items[0]).toBe('février 2026 : 1')
    expect(items[6]).toBe('août 2026 : 0')
    expect(items[11]).toBe('janvier 2027 : 12')
    expect(chart.get('[data-bar]').element.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('tient avec douze zéros', async () => {
    const { section } = await mountHome()
    const bars = section('Nouveaux comptes par mois').findAll('[data-bar]')

    expect(bars).toHaveLength(12)
    for (const bar of bars) {
      expect(bar.text()).toBe('0')
      expect(bar.find('i').attributes('style')).toContain('height: 0%')
    }
  })

  it('ouvre la fiche d’un mix du classement', async () => {
    const { section, route } = await mountHome()
    const ranking = section('Les mixs les plus écoutés')

    const rows = ranking.findAll('li').map((row) => plain(row.text()))
    expect(rows[0]).toMatch(/^1 ?Mon mix ?Nota ?1 234 écoutes$/)
    expect(rows[1]).toMatch(/^2 ?Sans artiste ?pierrot ?1 écoute$/)

    await ranking.get('a').trigger('click')
    await flushPromises()
    expect(route().fullPath).toBe('/mix/m1')
  })

  it('ouvre la fiche d’un compte du classement', async () => {
    const { section, route } = await mountHome()
    const ranking = section('Les comptes les plus actifs')

    expect(plain(ranking.get('li').text())).toMatch(
      /^1 ?P ?Pierrot la Lune ?2 000 écoutes ?12 mixs$/,
    )

    await ranking.get('a').trigger('click')
    await flushPromises()
    expect(route().fullPath).toBe('/utilisateurs/u1')
  })

  it('dit quand les classements sont vides', async () => {
    const { section } = await mountHome(someStats({ topMixes: [], topUsers: [] }))

    expect(section('Les mixs les plus écoutés').text()).toContain("Aucune écoute pour l'instant.")
    expect(section('Les comptes les plus actifs').text()).toContain("Aucun mix pour l'instant.")
  })

  it('propose de réessayer après une panne', async () => {
    const { wrapper, click } = await mountHome(failure(500))

    expect(wrapper.get('[role="alert"]').text()).toContain("L'API ne répond pas")

    api.on(STATS, someStats())
    await click('Réessayer')

    expect(api.to(STATS)).toHaveLength(2)
    expect(wrapper.findAll('[data-tile]')).toHaveLength(8)
  })

  it('relit les chiffres après une reconnexion', async () => {
    const { wrapper, login, signIn } = await mountHome(failure(401))
    expect(login().exists()).toBe(true)

    api.on(STATS, someStats()).on(LOGIN, { accessToken: 'neuf', user: anAdmin() })
    await signIn()

    expect(wrapper.findAll('[data-tile]')).toHaveLength(8)
  })
})
