import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { aFournee, api, deferred, failure, useHarness } from '@/__tests__/harness'
import { FOURNEE_TIMEOUT_MS, useFournee } from '../useFournee'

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

    hold()
    const second = start()
    expect(vi.getTimerCount()).toBe(1)
    second.wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
