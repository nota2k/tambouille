<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiClient } from '@/api/client'
import FormField from '@/components/FormField.vue'
import { apiErrorStatus } from '@/utils/apiError'
import { mediaUrl } from '@/utils/media'
import { writeErrorMessage } from '../adminError'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import LoadError from '../components/LoadError.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { counted, shortDate } from '../format'
import type { AdminUser, AdminUserChanges } from '../types'
import { useListAddress } from '../useAdminList'
import { useAdminResource } from '../useAdminResource'
import { showToast } from '../useToast'
import { useUnsavedGuard } from '../useUnsavedGuard'

const route = useRoute()
const router = useRouter()
const listAddress = useListAddress('/utilisateurs')

const endpoint = `/admin/users/${encodeURIComponent(String(route.params.id))}`
const { data: user, failure, reload } = useAdminResource<AdminUser>(endpoint)

// --- La saisie ---

const formOf = (from: AdminUser | null) => ({
  displayName: from?.displayName ?? '',
  bio: from?.bio ?? '',
  removeAvatar: false,
  removeCover: false,
})
const form = ref(formOf(null))
watch(user, (loaded, before) => {
  if (!before) form.value = formOf(loaded)
})

/** Ce qui diffère de la fiche, et rien d'autre : c'est le corps du `PATCH`. */
const changes = computed<AdminUserChanges>(() => {
  const saved = formOf(user.value)
  const { displayName, bio, removeAvatar, removeCover } = form.value
  // L'API retire les espaces du bord : ils ne font pas un changement.
  const name = displayName === saved.displayName ? displayName : displayName.trim()
  return {
    ...(name !== saved.displayName && { displayName: name }),
    ...(bio !== saved.bio && { bio }),
    ...(removeAvatar && { removeAvatar }),
    ...(removeCover && { removeCover }),
  }
})

/** Le compte n'est plus là : il n'y a plus de saisie à garder. */
const gone = ref(false)
const dirty = computed(() => !gone.value && Object.keys(changes.value).length > 0)
const deleting = ref(false)
const { asking, leave, stay } = useUnsavedGuard(
  dirty,
  computed(() => deleting.value && !gone.value),
)

function vanish() {
  gone.value = true
  failure.value = 'missing'
}

const noAvatar = ref<HTMLElement | null>(null)
const noCover = ref<HTMLElement | null>(null)

/** Le bouton cliqué disparaît avec l'image : le focus passe au texte qui la remplace. */
async function removeImage(field: 'removeAvatar' | 'removeCover') {
  form.value[field] = true
  await nextTick()
  ;(field === 'removeAvatar' ? noAvatar : noCover).value?.focus()
}

// --- L'enregistrement ---

const nameInput = ref<HTMLInputElement | null>(null)
const nameError = ref('')
const saveError = ref('')
const saving = ref(false)
watch(
  () => form.value.displayName,
  (name) => {
    if (name.trim()) nameError.value = ''
  },
)

async function save() {
  if (saving.value || !dirty.value) return
  saveError.value = ''
  nameError.value = ''
  if (changes.value.displayName === '') {
    nameError.value = 'Le nom affiché ne peut pas être vide.'
    nameInput.value?.focus()
    return
  }

  saving.value = true
  const sent = { ...form.value }
  try {
    const { data } = await apiClient.patch<AdminUser>(endpoint, changes.value)
    user.value = data
    // Ce qui a été tapé pendant l'envoi reste à enregistrer.
    const typed = form.value
    const saved = formOf(data)
    form.value = {
      displayName: typed.displayName === sent.displayName ? saved.displayName : typed.displayName,
      bio: typed.bio === sent.bio ? saved.bio : typed.bio,
      removeAvatar: typed.removeAvatar && !sent.removeAvatar,
      removeCover: typed.removeCover && !sent.removeCover,
    }
    showToast('Compte enregistré.')
  } catch (error) {
    if (apiErrorStatus(error) === 404) vanish()
    else saveError.value = writeErrorMessage(error, "L'enregistrement a échoué. Réessaie.")
  } finally {
    saving.value = false
  }
}

// --- La suppression ---

const confirming = ref(false)
const deleteError = ref('')

function askDeletion() {
  deleteError.value = ''
  confirming.value = true
}

async function remove() {
  if (deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await apiClient.delete(endpoint)
    gone.value = true
    showToast('Compte supprimé.')
    // À la place de la fiche : « Précédent » ne doit pas y ramener.
    await router.replace(listAddress.value)
  } catch (error) {
    if (apiErrorStatus(error) === 404) {
      confirming.value = false
      vanish()
    } else deleteError.value = writeErrorMessage(error, 'La suppression a échoué. Réessaie.')
  } finally {
    deleting.value = false
  }
}

// --- Les textes ---

const SIGN_IN = {
  password: 'mot de passe',
  google: 'Google',
  'member-card': 'carte de membre',
} as const

const signIn = computed(() => {
  const names = user.value?.signIn.map((kind) => SIGN_IN[kind]).join(', ') || 'aucun moyen'
  return names[0]!.toUpperCase() + names.slice(1)
})

const handle = computed(() =>
  user.value?.username ? `@${user.value.username}` : user.value?.displayName,
)

const fournees = computed(() => {
  const numbers = (user.value?.deletion.fournees ?? []).map(String)
  const last = numbers.pop()
  if (!last) return ''
  return numbers.length
    ? `les fournées n° ${numbers.join(', ')} et ${last}`
    : `la fournée n° ${last}`
})
</script>

<template>
  <div v-if="failure === 'missing'" class="py-16 text-center">
    <h1 class="text-[34px] leading-[1.1]">Ce compte n'existe plus.</h1>
    <p class="mt-6">
      <RouterLink :to="listAddress" class="underline">Retour à la liste</RouterLink>
    </p>
  </div>

  <template v-else>
    <RouterLink :to="listAddress" class="mb-3.5 inline-block underline">← Utilisateurs</RouterLink>

    <template v-if="!user">
      <h1 class="text-[34px] leading-[1.1]">Utilisateur</h1>
      <LoadError v-if="failure" @retry="reload" />
      <p v-else class="mt-5 text-tambouille-muted">Chargement…</p>
    </template>

    <template v-else>
      <div class="mb-[22px] flex flex-wrap items-center justify-between gap-4">
        <div class="flex min-w-0 items-center gap-3">
          <UserAvatar :name="user.displayName" :url="user.avatarUrl" />
          <h1 class="min-w-0 text-[34px] leading-[1.1] [overflow-wrap:anywhere]">
            {{ user.displayName }}
          </h1>
          <span v-if="user.isAdmin" class="tb-admin-tag">admin</span>
        </div>
        <button
          type="submit"
          form="user-form"
          class="tb-admin-btn tb-admin-btn-primary"
          :disabled="!dirty"
          :aria-disabled="saving"
        >
          {{ saving ? 'Enregistrement…' : 'Enregistrer' }}
        </button>
      </div>

      <div
        class="grid grid-cols-[minmax(0,1fr)_320px] gap-11 max-[800px]:grid-cols-1 max-[800px]:gap-6"
      >
        <form id="user-form" novalidate @submit.prevent="save">
          <FormField
            id="user-name"
            v-slot="{ control }"
            label="Nom affiché"
            :error="nameError"
            class="mb-[18px]"
          >
            <input
              ref="nameInput"
              v-model="form.displayName"
              v-bind="control"
              type="text"
              maxlength="50"
              autocomplete="off"
            />
          </FormField>
          <FormField id="user-bio" v-slot="{ control }" label="Bio" class="mb-[18px]">
            <textarea v-model="form.bio" v-bind="control" rows="4" maxlength="280"></textarea>
          </FormField>

          <div role="group" aria-labelledby="user-avatar" class="mb-[18px]">
            <p id="user-avatar" class="mb-1 text-sm text-tambouille-muted">Photo</p>
            <div
              v-if="user.avatarUrl && !form.removeAvatar"
              class="flex flex-wrap items-center gap-3.5"
            >
              <UserAvatar :name="user.displayName" :url="user.avatarUrl" />
              <button type="button" class="tb-admin-btn" @click="removeImage('removeAvatar')">
                Retirer la photo
              </button>
            </div>
            <p v-else ref="noAvatar" tabindex="-1" class="text-tambouille-muted">Aucune photo</p>
          </div>

          <div role="group" aria-labelledby="user-cover" class="mb-[18px]">
            <p id="user-cover" class="mb-1 text-sm text-tambouille-muted">Bannière</p>
            <div
              v-if="user.coverUrl && !form.removeCover"
              class="flex flex-wrap items-center gap-3.5"
            >
              <img
                :src="mediaUrl(user.coverUrl)"
                alt=""
                class="h-[60px] w-[200px] max-w-full object-cover"
              />
              <button type="button" class="tb-admin-btn" @click="removeImage('removeCover')">
                Retirer la bannière
              </button>
            </div>
            <p v-else ref="noCover" tabindex="-1" class="text-tambouille-muted">Aucune bannière</p>
          </div>

          <p role="alert" class="font-bold text-[#b3123f]">{{ saveError }}</p>
        </form>

        <aside
          class="border-l border-tambouille-border pl-7 max-[800px]:border-t max-[800px]:border-l-0 max-[800px]:border-black max-[800px]:pt-6 max-[800px]:pl-0"
        >
          <dl class="tb-admin-facts">
            <dt>Nom d'utilisateur</dt>
            <dd>{{ user.username ? `@${user.username}` : 'Pas encore choisi' }}</dd>
            <dt>Adresse mail</dt>
            <dd>{{ user.email }}</dd>
            <dt>Inscription</dt>
            <dd>{{ shortDate(user.createdAt) }}</dd>
            <dt>Connexion par</dt>
            <dd>{{ signIn }}</dd>
            <dt>Contenu</dt>
            <dd>
              <RouterLink
                v-if="user.mixesCount"
                :to="{ name: 'mixes', query: { userId: user.id } }"
                class="underline"
                >{{ counted(user.mixesCount, 'mix') }}</RouterLink><template v-else
                >Aucun mix</template
              >, {{ counted(user.playlistsCount, 'playlist') }},
              {{ counted(user.commentsCount, 'commentaire') }}
            </dd>
          </dl>

          <p v-if="user.isAdmin" class="text-sm text-tambouille-muted">
            Un compte administrateur ne se supprime pas d'ici.
          </p>
          <button
            v-else
            type="button"
            class="tb-admin-btn tb-admin-btn-danger"
            @click="askDeletion"
          >
            Supprimer le compte…
          </button>
        </aside>
      </div>

      <ConfirmDialog
        :open="confirming"
        :title="`Supprimer le compte ${handle} ?`"
        confirm-label="Supprimer le compte"
        :must-type="user.username ?? user.email"
        :busy="deleting"
        :error="deleteError"
        @confirm="remove"
        @cancel="confirming = false"
      >
        <p>C'est définitif. Partent avec lui :</p>
        <ul class="my-3 list-disc pl-5">
          <li>
            {{
              user.deletion.mixes
                ? `${counted(user.deletion.mixes, 'mix')}, avec leurs fichiers`
                : 'aucun mix'
            }}
          </li>
          <li>{{ counted(user.deletion.playlists, 'playlist') }}</li>
          <li>
            {{ counted(user.deletion.comments, 'commentaire') }}, ceux des autres sur ses mixs
            compris
          </li>
        </ul>
        <p v-if="fournees" class="tb-admin-warning">
          Des mixs de ce compte sont dans {{ fournees }}. À moins de trois mixs, une fournée quitte
          l'accueil.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        :open="asking"
        title="Quitter sans enregistrer ?"
        confirm-label="Quitter"
        cancel-label="Rester"
        @confirm="leave"
        @cancel="stay"
      >
        <p>Tes modifications seront perdues.</p>
      </ConfirmDialog>
    </template>
  </template>
</template>
