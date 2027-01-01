import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { aMix, anAccount, api, aProfile, render, useHarness } from '@/__tests__/harness'
import CommentsSection from '@/components/CommentsSection.vue'
import MixDetailView from '../MixDetailView.vue'

useHarness()

const PATH = '/mixes/nelly/fond-de-casserole'
const mix = aMix({
  artist: 'Ron Trent',
  tags: ['house'],
  description: 'Un dimanche.',
  coverUrl: 'covers/m1.webp',
  sourceType: 'mixcloud',
  sourceRef: '/dj/x/',
  sourcePageUrl: 'https://mixcloud.test/dj/x/',
  tracklist: [
    { id: 't1', artist: 'A', title: 'Un', timecodeSec: 0 },
    { id: 't2', artist: '', title: '', timecodeSec: 60 },
    { id: 't3', artist: 'C', title: '', timecodeSec: 120 },
  ],
})

function serve(over = {}) {
  api
    .on('GET /mixes/by-slug/nelly/fond-de-casserole', { ...mix, ...over })
    .on('GET /mixes/m1', { ...mix, ...over })
    .on('GET /users/nelly', aProfile())
    .on('GET /mixes/m1/comments', { items: [] })
    .on('GET /mixes/m1/suggestions', { items: [aMix({ id: 'm2', title: 'Voisin' })] })
    .on('GET /mixes/m1/by-artist', { items: [aMix({ id: 'm3', title: 'Du même' })] })
}

const jsonLd = () =>
  JSON.parse(document.head.querySelector('script[type="application/ld+json"]')!.textContent!)

describe('MixDetailView', () => {
  it('montre le mix, ses voisins, et le décrit aux moteurs', async () => {
    serve()
    const { wrapper } = await render(MixDetailView, { at: PATH })
    for (const text of ['par Ron Trent', 'Un dimanche.', 'Voisin', 'Du même', 'Sans titre']) {
      expect(wrapper.text()).toContain(text)
    }
    expect(document.title).toContain('Fond de casserole par Ron Trent, dégoté par Nelly')
    expect(jsonLd()).toMatchObject({
      '@type': 'MusicRecording',
      byArtist: { name: 'Ron Trent' },
      duration: 'PT1H',
      genre: ['house'],
    })
    expect(wrapper.text()).not.toContain('Modifier ce mix')
  })

  it('se passe des suggestions quand elles échouent', async () => {
    api
      .on('GET /mixes/by-slug/nelly/fond-de-casserole', aMix())
      .on('GET /users/nelly', aProfile())
      .on('GET /mixes/m1/comments', { items: [] })
    const { wrapper } = await render(MixDetailView, { at: PATH })
    expect(wrapper.get('h1').text()).toBe('Fond de casserole')
    expect(wrapper.text()).not.toContain('Dans la même veine')
  })

  it('sans minutage, liste les morceaux sans 0:00 ni lecture au clic', async () => {
    const tracklist = mix.tracklist.map((entry) => ({ ...entry, timecodeSec: 0 }))
    serve({ tracklist })
    const { wrapper } = await render(MixDetailView, { at: PATH })
    expect(wrapper.findAll('ol li')).toHaveLength(3)
    expect(wrapper.find('ol button').exists()).toBe(false)
    expect(wrapper.get('ol').text()).not.toContain('0:00')
  })

  it('ne laisse pas de point médian après la durée, sans tag', async () => {
    serve({ tags: [], sourceRef: null, sourceType: null, sourcePageUrl: null })
    const { wrapper } = await render(MixDetailView, { at: PATH })
    const line = wrapper.findAll('p').find((p) => p.text().startsWith('1 h'))
    expect(line?.text()).toBe('1 h')
  })

  it('donne la date de parution quand elle diffère du dépôt', async () => {
    serve({ createdAt: '2027-01-01T12:00:00Z', publishedAt: '2011-02-14T12:00:00Z' })
    const { wrapper } = await render(MixDetailView, { at: PATH })
    expect(wrapper.text()).toContain('paru le 14 février 2011')
    expect(wrapper.text()).not.toContain('1 janvier 2027')
  })

  it('lance un morceau, et met en avant celui qui joue', async () => {
    serve()
    const { wrapper, player } = await render(MixDetailView, { at: PATH })
    const tracks = wrapper.findAll('ol button')
    await tracks[2]!.trigger('click')
    expect(player.pendingSeekSec).toBe(120)

    player.setCurrentTime(70)
    await flushPromises()
    expect(tracks.map((t) => t.classes().includes('bg-tambouille-accent-wash'))).toEqual([
      false,
      true,
      false,
    ])
  })

  it('remplace l’ancienne adresse par la nouvelle, sans recharger', async () => {
    serve()
    const { router, route } = await render(MixDetailView, { at: '/mixes/m1?q=1#t' })
    await flushPromises()
    expect(route().fullPath).toBe(`${PATH}?q=1#t`)
    expect(api.to('GET /mixes/by-slug/nelly/fond-de-casserole')).toHaveLength(0)

    api.on('GET /mixes/by-slug/nils/autre', aMix({ id: 'm9', slug: 'autre', title: 'Autre' }))
    api.on('GET /mixes/m9/comments', { items: [] })
    await router.push('/mixes/nils/autre')
    await flushPromises()
    expect(document.querySelector('h1')!.textContent).toContain('Autre')
  })

  it('suit le nombre de commentaires', async () => {
    serve()
    const { wrapper } = await render(MixDetailView, { at: PATH })
    const comments = wrapper.getComponent(CommentsSection)
    comments.vm.$emit('count-changed', 2)
    await flushPromises()
    expect((comments.props('mix') as typeof mix).commentsCount).toBe(2)
  })

  it('supprime le mix après confirmation', async () => {
    serve()
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const { click, route } = await render(MixDetailView, {
      at: PATH,
      as: anAccount(),
      asPage: true,
    })
    await click('Supprimer ce mix')
    expect(route().name).toBe('mix-detail')

    confirm.mockReturnValue(true)
    api.on('DELETE /mixes/m1', {})
    await click('Supprimer ce mix')
    expect(api.to('DELETE /mixes/m1')).toHaveLength(1)
    expect(route().name).toBe('discover')
  })
})
