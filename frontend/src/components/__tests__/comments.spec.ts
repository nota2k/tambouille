import { describe, expect, it, vi } from 'vitest'
import {
  aComment,
  aMix,
  anAccount,
  api,
  author,
  failure,
  render,
  useHarness,
} from '@/__tests__/harness'
import CommentsSection from '../CommentsSection.vue'

useHarness()

const mix = aMix()
const ROUTE = '/mixes/m1/comments'
const TIMECODE = 'input[placeholder="mm:ss"]'
const BODY = 'input[placeholder="Commenter ce mix..."]'

async function open(
  comments = [aComment()],
  as: ReturnType<typeof anAccount> | null = anAccount(),
) {
  api.on(`GET ${ROUTE}`, { items: comments })
  const view = await render(CommentsSection, { props: { mix }, as: as ?? undefined })
  const counted = () => view.wrapper.emitted('count-changed')?.flat() ?? []
  return { ...view, counted }
}

describe('CommentsSection', () => {
  it('publie au minutage saisi, et range le commentaire à sa place', async () => {
    const { wrapper, submit, counted } = await open()
    api.on(`POST ${ROUTE}`, aComment({ id: 'c2', body: 'Au début', timecodeSec: 5 }))
    await wrapper.get(TIMECODE).setValue('0:05')
    await wrapper.get(BODY).setValue(' Au début ')
    await submit()

    expect(api.last(`POST ${ROUTE}`).body).toEqual({ body: 'Au début', timecodeSec: 5 })
    expect(wrapper.findAll('li').map((li) => li.text().includes('Au début'))).toEqual([true, false])
    expect(counted()).toEqual([1])
  })

  it('prend la position de lecture quand ce mix est en cours', async () => {
    const { wrapper, player, submit } = await open([])
    expect(wrapper.text()).toContain('Aucun commentaire')
    player.play(mix)
    player.setCurrentTime(42.9)
    api.on(`POST ${ROUTE}`, aComment())
    await wrapper.get(BODY).setValue('Là')
    await submit()
    expect(api.last(`POST ${ROUTE}`).body).toEqual({ body: 'Là', timecodeSec: 42 })
  })

  it('refuse un texte vide ou un minutage illisible, et montre l’échec d’envoi', async () => {
    const { wrapper, submit } = await open()
    await submit()
    expect(wrapper.text()).toContain('ne peut pas être vide')

    await wrapper.get(BODY).setValue('Bien')
    await wrapper.get(TIMECODE).setValue('abc')
    await submit()
    expect(wrapper.text()).toContain('Timecode invalide')
    expect(api.to(`POST ${ROUTE}`)).toHaveLength(0)

    await wrapper.get(TIMECODE).setValue('1:00')
    api.on(`POST ${ROUTE}`, failure(429, 'Doucement'))
    await submit()
    expect(wrapper.text()).toContain('Doucement')
  })

  it('envoie une visite anonyme se connecter, pour commenter comme pour répondre', async () => {
    const first = await open([aComment()], null)
    await first.submit()
    expect(first.route().name).toBe('login')

    const second = await open([aComment()], null)
    await second.click('Répondre')
    expect(second.route().name).toBe('login')
  })
})

describe('CommentItem', () => {
  const reply = {
    id: 'r1',
    body: 'Pas mieux',
    createdAt: '2026-01-15T12:00:00.000Z',
    userId: 'u1',
    user: author({ avatarUrl: 'avatars/n.webp' }),
  }

  it('lance le mix au moment commenté', async () => {
    const { player, click } = await open()
    await click('1:30')
    expect(player.pendingSeekSec).toBe(90)
  })

  it('ajoute une réponse sous le commentaire', async () => {
    const { wrapper, click, submit, counted } = await open()
    await click('Répondre')
    await submit('li form')
    expect(api.to(`POST ${ROUTE}`)).toHaveLength(0)

    api.on(`POST ${ROUTE}`, failure(500, 'Raté'))
    await wrapper.get('li input').setValue('Pas mieux')
    await submit('li form')
    expect(wrapper.text()).toContain('Raté')

    api.on(`POST ${ROUTE}`, reply)
    await submit('li form')
    expect(api.last(`POST ${ROUTE}`).body).toEqual({ body: 'Pas mieux', parentId: 'c1' })
    expect(wrapper.get('li li').text()).toContain('Pas mieux')
    expect(wrapper.find('li form').exists()).toBe(false)
    expect(counted()).toEqual([1])
  })

  it('demande confirmation avant de supprimer, puis retire aussi les réponses du compte', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const { wrapper, click, counted } = await open([aComment({ replies: [reply] })])
    await click('Supprimer')
    expect(api.calls.some((call) => call.method === 'DELETE')).toBe(false)

    confirm.mockReturnValue(true)
    api.on('DELETE /comments/c1', {})
    await click('Supprimer')
    expect(wrapper.text()).toContain('Aucun commentaire')
    expect(counted()).toEqual([-2])
  })

  it('supprime une réponse seule', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const { wrapper, counted } = await open([aComment({ replies: [reply] })])
    const button = wrapper.get('li li button')
    await button.trigger('click')
    expect(counted()).toEqual([])

    confirm.mockReturnValue(true)
    api.on('DELETE /comments/r1', {})
    await button.trigger('click')
    await expect.poll(counted).toEqual([-1])
    expect(wrapper.find('li li').exists()).toBe(false)
  })

  it('ne propose la suppression qu’à l’auteur du commentaire ou du mix', async () => {
    const { wrapper } = await open([aComment()], anAccount({ id: 'u9' }))
    expect(wrapper.text()).not.toContain('Supprimer')
  })
})
