import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { aFournee, anAccount, api, deferred, failure, useHarness } from '@/__tests__/harness'
import { useAuthStore } from '@/stores/auth'
import {
  askFourneeEarly,
  FOURNEE_MEMORY_MS,
  FOURNEE_TIMEOUT_MS,
  forgetFournee,
  useFournee,
} from '../useFournee'

useHarness()

function start() {
  let state!: ReturnType<typeof useFournee>
  const wrapper = mount({
    setup() {
      state = useFournee()
      return () => null
    },
  })
  return { ...state, wrapper }
}

function hold() {
  const answer = deferred<unknown>()
  api.on('GET /fournees/current', () => answer.promise)
  return answer
}

describe('useFournee', () => {
  it('attend la réponse, puis la rend', async () => {
    const answer = hold()
    const { fournee, ready } = start()
    await flushPromises()
    expect(api.to('GET /fournees/current')).toHaveLength(1)
    expect(ready.value).toBe(false)
    answer.resolve({ fournee: aFournee() })
    await flushPromises()
    expect(ready.value).toBe(true)
    expect(fournee.value?.number).toBe(21)
  })

  it.each([
    ['aucune fournée', { fournee: null }],
    ['une panne', failure(500)],
    ['une page HTML', '<!doctype html>'],
    ['un corps vide', null],
    ['des mix absents', { fournee: { ...aFournee(), mixes: undefined } }],
    ['un mix illisible', { fournee: { ...aFournee(), mixes: [null] } }],
    ['un gabarit inconnu', { fournee: { ...aFournee(), layout: 'carousel' } }],
    ['une couleur absente', { fournee: { ...aFournee(), color: null } }],
  ])('se passe de bandeau : %s', async (_case, reply) => {
    const error = vi.spyOn(console, 'error')
    api.on('GET /fournees/current', reply)
    const { fournee, ready } = start()
    await flushPromises()
    expect(ready.value).toBe(true)
    expect(fournee.value).toBeNull()
    expect(error).not.toHaveBeenCalled()
  })

  it.each([
    ['une réponse', (answer: ReturnType<typeof hold>) => answer.resolve({ fournee: aFournee() })],
    ['un échec', (answer: ReturnType<typeof hold>) => answer.reject(new Error('coupure'))],
  ])('n’attend pas au-delà du délai, et ignore %s ensuite', async (_case, settle) => {
    vi.useFakeTimers()
    const answer = hold()
    const { fournee, ready } = start()
    await vi.advanceTimersByTimeAsync(FOURNEE_TIMEOUT_MS - 1)
    expect(ready.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(ready.value).toBe(true)
    settle(answer)
    await flushPromises()
    expect(fournee.value).toBeNull()
  })

  it('annule le délai à la réponse, et au démontage', async () => {
    vi.useFakeTimers()
    const answer = hold()
    const first = start()
    answer.resolve({ fournee: null })
    await flushPromises()
    expect(first.ready.value).toBe(true)
    expect(vi.getTimerCount()).toBe(0)

    forgetFournee()
    hold()
    const second = start()
    expect(vi.getTimerCount()).toBe(1)
    second.wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('useFournee, au retour sur l’accueil', () => {
  const asked = () => api.to('GET /fournees/current').length

  it.each([
    ['la fournée', { fournee: aFournee() }, 21],
    ['l’absence de fournée', { fournee: null }, undefined],
    ['une panne', failure(500), undefined],
  ])('retient %s, sans attendre ni redemander', async (_case, reply, number) => {
    api.on('GET /fournees/current', reply)
    start().wrapper.unmount()
    await flushPromises()
    const { fournee, ready } = start()
    expect(ready.value).toBe(true)
    expect(fournee.value?.number).toBe(number)
    await flushPromises()
    expect(asked()).toBe(1)
    expect(localStorage).toHaveLength(0)
    expect(sessionStorage).toHaveLength(0)
  })

  it('redemande une fois la mémoire périmée', async () => {
    vi.useFakeTimers()
    api.on('GET /fournees/current', { fournee: aFournee() })
    start()
    await flushPromises()
    vi.advanceTimersByTime(FOURNEE_MEMORY_MS - 1)
    expect(start().ready.value).toBe(true)
    vi.advanceTimersByTime(1)
    const late = start()
    expect(late.ready.value).toBe(false)
    expect(late.fournee.value).toBeNull()
    await flushPromises()
    expect(late.fournee.value?.number).toBe(21)
    expect(asked()).toBe(2)
  })

  it('retient un délai dépassé, que la réponse tardive ne corrige pas', async () => {
    vi.useFakeTimers()
    const answer = hold()
    start()
    await vi.advanceTimersByTimeAsync(FOURNEE_TIMEOUT_MS)
    answer.resolve({ fournee: aFournee() })
    await flushPromises()
    const { fournee, ready } = start()
    expect(ready.value).toBe(true)
    expect(fournee.value).toBeNull()
    expect(asked()).toBe(1)
  })

  it.each([
    ['à temps', FOURNEE_TIMEOUT_MS - 1, true],
    ['trop tard', FOURNEE_TIMEOUT_MS, false],
  ])('quittée avant l’issue, ne retient que la réponse venue %s', async (_case, delay, kept) => {
    vi.useFakeTimers()
    const answer = hold()
    start().wrapper.unmount()
    await vi.advanceTimersByTimeAsync(delay)
    answer.resolve({ fournee: aFournee() })
    await flushPromises()
    const { fournee, ready } = start()
    expect(ready.value).toBe(kept)
    expect(fournee.value?.number).toBe(kept ? 21 : undefined)
  })

  it('oublie sur demande, réponse en route comprise', async () => {
    api.on('GET /fournees/current', { fournee: aFournee() })
    start()
    await flushPromises()
    forgetFournee()

    const before = hold()
    expect(start().ready.value).toBe(false)
    await flushPromises()
    // Une modification est enregistrée pendant que l'ancienne réponse arrive.
    forgetFournee()
    before.resolve({ fournee: aFournee() })
    await flushPromises()
    expect(start().ready.value).toBe(false)
  })

  it('oublie quand la session change : les favoris sont ceux du compte', async () => {
    api.on('GET /fournees/current', { fournee: aFournee() })
    start()
    await flushPromises()
    useAuthStore().setSession({ accessToken: 'jeton', user: anAccount() })
    expect(start().ready.value).toBe(false)
  })
})

describe('useFournee, après une demande faite en avance', () => {
  const asked = () => api.to('GET /fournees/current').length

  it('reprend la demande en route, sans la refaire', async () => {
    const answer = hold()
    askFourneeEarly()
    const { fournee, ready } = start()
    await flushPromises()
    expect(ready.value).toBe(false)
    answer.resolve({ fournee: aFournee() })
    await flushPromises()
    expect(fournee.value?.number).toBe(21)
    expect(asked()).toBe(1)
  })

  it.each([
    ['la fournée', { fournee: aFournee() }, 21],
    ['une panne', failure(500), undefined],
  ])('n’attend pas quand %s est déjà connue', async (_case, reply, number) => {
    api.on('GET /fournees/current', reply)
    askFourneeEarly()
    await flushPromises()
    const { fournee, ready } = start()
    expect(ready.value).toBe(true)
    expect(fournee.value?.number).toBe(number)
    await flushPromises()
    expect(asked()).toBe(1)
  })

  it('compte le délai depuis l’attente de la page, et ignore la réponse ensuite', async () => {
    vi.useFakeTimers()
    const answer = hold()
    askFourneeEarly()
    await vi.advanceTimersByTimeAsync(FOURNEE_TIMEOUT_MS)
    const { ready } = start()
    await vi.advanceTimersByTimeAsync(FOURNEE_TIMEOUT_MS - 1)
    expect(ready.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(ready.value).toBe(true)
    answer.resolve({ fournee: aFournee() })
    await flushPromises()
    expect(start().fournee.value).toBeNull()
    expect(asked()).toBe(1)
  })

  it('redemande une fois la réponse périmée', async () => {
    vi.useFakeTimers()
    api.on('GET /fournees/current', { fournee: aFournee() })
    askFourneeEarly()
    await flushPromises()
    vi.advanceTimersByTime(FOURNEE_MEMORY_MS)
    expect(start().ready.value).toBe(false)
    await flushPromises()
    expect(asked()).toBe(2)
  })

  it.each([
    ['une modification', () => forgetFournee()],
    [
      'un changement de session',
      () => useAuthStore().setSession({ accessToken: 'jeton', user: anAccount() }),
    ],
  ])('ne reprend pas la demande après %s', async (_case, change) => {
    const before = hold()
    askFourneeEarly()
    await flushPromises()
    change()
    const after = hold()
    const { fournee, ready } = start()
    before.resolve({ fournee: aFournee({ number: 20 }) })
    await flushPromises()
    expect(ready.value).toBe(false)
    after.resolve({ fournee: aFournee() })
    await flushPromises()
    expect(fournee.value?.number).toBe(21)
    expect(asked()).toBe(2)
  })
})
