import { expect, it, vi } from 'vitest'
import { anAccount, render, useHarness } from '@/__tests__/harness'
import SettingsView from '../SettingsView.vue'

useHarness()

// À part de `SettingsView.spec.ts` : la section n'est chargée qu'une fois par
// fichier, et son échec vaudrait pour tous les autres tests.
vi.mock('@/components/SettingsFournees.vue', () => {
  throw new Error('morceau introuvable')
})

it('dit de recharger la page quand la section des fournées ne se charge pas', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { wrapper } = await render(SettingsView, {
    as: anAccount({ isAdmin: true }),
    at: '/settings',
  })
  await expect.poll(() => wrapper.find('#fournees').text()).toContain('Recharge la page')
})
