<script setup lang="ts">
import FormField from '@/components/FormField.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import LoadError from '../components/LoadError.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { counted, shortDate } from '../format'
import type { AdminUserRow } from '../types'
import { useAdminList } from '../useAdminList'

const { items, total, totalPages, loading, failed, filters, page, reload } =
  useAdminList<AdminUserRow>('/admin/users', ['q', 'sort'])

const userPage = (user: AdminUserRow) => ({ name: 'user', params: { id: user.id } })
</script>

<template>
  <div class="mb-[22px] flex flex-wrap items-center justify-between gap-4">
    <h1 class="text-[34px] leading-[1.1]">Utilisateurs</h1>
    <p aria-live="polite" class="text-tambouille-muted">
      <template v-if="!failed && (items.length || !loading)">{{
        counted(total, 'compte')
      }}</template>
    </p>
  </div>

  <div role="search" class="mb-4 flex flex-wrap items-end gap-3">
    <FormField id="users-q" v-slot="{ control }" label="Rechercher" class="flex-[1_1_280px]">
      <input
        v-model="filters.q"
        v-bind="control"
        type="search"
        maxlength="100"
        placeholder="Nom, nom affiché ou adresse mail"
      />
    </FormField>
    <FormField id="users-sort" v-slot="{ control }" label="Trier par">
      <select
        v-bind="control"
        :value="filters.sort || 'recent'"
        @change="filters.sort = ($event.target as HTMLSelectElement).value"
      >
        <option value="recent">Inscription récente</option>
        <option value="name">Nom</option>
        <option value="mixes">Nombre de mixs</option>
      </select>
    </FormField>
  </div>

  <LoadError v-if="failed" @retry="reload" />
  <template v-else-if="items.length">
    <table class="tb-admin-table" :aria-busy="loading">
      <thead>
        <tr>
          <th scope="col">Compte</th>
          <th scope="col">Adresse mail</th>
          <th scope="col">Inscription</th>
          <th scope="col" class="text-right">Mixs</th>
          <th scope="col"><span class="sr-only">Action</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="user in items" :key="user.id">
          <td class="wide">
            <div class="flex min-w-0 items-center gap-3">
              <UserAvatar :name="user.displayName" :url="user.avatarUrl" />
              <div class="min-w-0 [overflow-wrap:anywhere]">
                <RouterLink :to="userPage(user)" class="font-bold hover:underline">{{
                  user.displayName
                }}</RouterLink>
                <span v-if="user.isAdmin" class="tb-admin-tag ml-1.5">admin</span>
                <br />
                <span v-if="user.username" class="text-sm text-tambouille-muted"
                  >@{{ user.username }}</span
                >
                <span v-else class="tb-admin-tag tb-admin-tag-warning">inscription inachevée</span>
              </div>
            </div>
          </td>
          <td class="wide [overflow-wrap:anywhere]">{{ user.email }}</td>
          <td data-label="Inscription">{{ shortDate(user.createdAt) }}</td>
          <td data-label="Mixs" class="text-right tabular-nums">
            {{ user.mixesCount.toLocaleString('fr-FR') }}
          </td>
          <td class="action">
            <RouterLink
              :to="userPage(user)"
              :aria-label="`Modifier ${user.displayName}`"
              class="underline"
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
    Aucun compte ne correspond.
  </p>
</template>
