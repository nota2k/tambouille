<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import { apiClient } from '@/api/client'
import FormField from '@/components/FormField.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import { coverSrc, mediaSrcset } from '@/utils/media'
import LoadError from '../components/LoadError.vue'
import { counted, shortDate } from '../format'
import type { AdminMixRow, AdminUserRow, Page } from '../types'
import { useAdminList } from '../useAdminList'
import { useReloadOnReopen } from '../useReloadOnReopen'

const { items, total, totalPages, loading, failed, filters, page, reload } =
  useAdminList<AdminMixRow>('/admin/mixes', ['q', 'userId', 'cover', 'sort'])

const mixPage = (mix: AdminMixRow) => ({ name: 'mix', params: { id: mix.id } })

// --- Le filtre « Titulaire » ---

const users = ref<AdminUserRow[]>([])
const usersState = ref<'loading' | 'ready' | 'failed'>('loading')
let left = false
onScopeDispose(() => {
  left = true
})

/** Tous les comptes, page après page : l'API n'en rend que 25 à la fois. */
async function loadUsers() {
  usersState.value = 'loading'
  // Par identifiant : un compte créé entre deux pages décale les suivantes.
  const found = new Map<string, AdminUserRow>()
  try {
    for (let next = 1, last = 1; next <= last && !left; next++) {
      const params = { sort: 'name', page: next }
      const { data } = await apiClient.get<Page<AdminUserRow>>('/admin/users', { params })
      for (const user of data.items) found.set(user.id, user)
      last = data.totalPages
    }
    usersState.value = 'ready'
  } catch {
    usersState.value = 'failed'
  }
  users.value = [...found.values()]
}
void loadUsers()
useReloadOnReopen(() => {
  if (usersState.value === 'failed') return loadUsers()
})

/** Le compte demandé par l'adresse, quand il n'est pas parmi ceux qu'on a lus. */
const UNLISTED = {
  loading: 'Chargement…',
  ready: 'Compte inconnu',
  failed: 'Compte non chargé',
} as const

/** Les comptes qui ont un mix, et celui que l'adresse demande, quel qu'il soit. */
const owners = computed(() => {
  const asked = filters.value.userId
  const options = users.value
    .filter((user) => user.mixesCount > 0 || user.id === asked)
    .map((user) => ({ id: user.id, label: user.username ?? user.displayName }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  if (asked && !options.some(({ id }) => id === asked)) {
    options.push({ id: asked, label: UNLISTED[usersState.value] })
  }
  return options
})
</script>

<template>
  <div class="mb-[22px] flex flex-wrap items-center justify-between gap-4">
    <h1 class="text-[34px] leading-[1.1]">Mixs</h1>
    <p aria-live="polite" class="text-tambouille-muted">
      <template v-if="!failed && (items.length || !loading)">{{ counted(total, 'mix') }}</template>
    </p>
  </div>

  <div role="search" class="mb-4 flex flex-wrap items-start gap-3">
    <FormField id="mixes-q" v-slot="{ control }" label="Rechercher" class="flex-[1_1_280px]">
      <input
        v-model="filters.q"
        v-bind="control"
        type="search"
        maxlength="100"
        placeholder="Titre ou artiste"
      />
    </FormField>
    <div class="min-w-0">
      <FormField id="mixes-owner" v-slot="{ control }" label="Titulaire">
        <select v-model="filters.userId" v-bind="control">
          <option value="">Tous</option>
          <option v-for="owner in owners" :key="owner.id" :value="owner.id">
            {{ owner.label }}
          </option>
        </select>
      </FormField>
      <p v-if="usersState === 'failed'" class="mt-1 text-sm">
        Liste incomplète.
        <button type="button" class="underline" @click="loadUsers">Relire les comptes</button>
      </p>
    </div>
    <FormField id="mixes-cover" v-slot="{ control }" label="Pochette">
      <select v-model="filters.cover" v-bind="control">
        <option value="">Toutes</option>
        <option value="none">Sans pochette</option>
      </select>
    </FormField>
    <FormField id="mixes-sort" v-slot="{ control }" label="Trier par">
      <select
        v-bind="control"
        :value="filters.sort || 'recent'"
        @change="filters.sort = ($event.target as HTMLSelectElement).value"
      >
        <option value="recent">Ajout récent</option>
        <option value="title">Titre</option>
        <option value="plays">Écoutes</option>
      </select>
    </FormField>
  </div>

  <LoadError v-if="failed" @retry="reload" />
  <template v-else-if="items.length">
    <table class="tb-admin-table" :aria-busy="loading">
      <thead>
        <tr>
          <th scope="col">Mix</th>
          <th scope="col">Titulaire</th>
          <th scope="col">Ajouté le</th>
          <th scope="col" class="text-right">Écoutes</th>
          <th scope="col"><span class="sr-only">Action</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="mix in items" :key="mix.id">
          <td class="wide">
            <div class="flex min-w-0 items-center gap-3">
              <img
                :src="coverSrc(mix.coverUrl)"
                :srcset="mediaSrcset(mix.coverUrl)"
                sizes="44px"
                alt=""
                loading="lazy"
                decoding="async"
                class="size-11 shrink-0 object-cover"
              />
              <div class="min-w-0 [overflow-wrap:anywhere]">
                <RouterLink :to="mixPage(mix)" class="font-bold hover:underline">{{
                  mix.title
                }}</RouterLink>
                <br />
                <span class="text-sm text-tambouille-muted">{{
                  mix.artist || 'Sans artiste'
                }}</span>
              </div>
            </div>
          </td>
          <td class="[overflow-wrap:anywhere]">
            {{ mix.user.username ? `@${mix.user.username}` : mix.user.displayName }}
          </td>
          <td class="whitespace-nowrap">{{ shortDate(mix.createdAt) }}</td>
          <td data-label="Écoutes" class="text-right tabular-nums">
            <template v-if="mix.sourceType">
              <span aria-hidden="true" title="Lu depuis une autre plateforme">–</span>
              <span class="sr-only">Lu depuis une autre plateforme</span>
            </template>
            <template v-else>{{ mix.playsCount.toLocaleString('fr-FR') }}</template>
          </td>
          <td class="action">
            <RouterLink :to="mixPage(mix)" :aria-label="`Modifier ${mix.title}`" class="underline"
              >Modifier</RouterLink
            >
          </td>
        </tr>
      </tbody>
    </table>
    <PaginationBar v-model:page="page" :total-pages="totalPages" class="max-[800px]:gap-2" />
  </template>
  <p v-else-if="loading" class="py-11 text-center text-tambouille-muted">Chargement…</p>
  <p v-else class="border-b border-tambouille-border py-11 text-center text-tambouille-muted">
    Aucun mix ne correspond.
  </p>
</template>
