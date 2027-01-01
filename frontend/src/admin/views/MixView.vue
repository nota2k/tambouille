<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'
import MixForm from '@/components/MixForm.vue'
import { apiErrorStatus } from '@/utils/apiError'
import { nomDeLaSource } from '@/utils/source'
import { writeErrorMessage } from '../adminError'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import LoadError from '../components/LoadError.vue'
import { listed, namedFournees, shortDate } from '../format'
import { siteUrl } from '../siteUrl'
import type { AdminMix } from '../types'
import { useListAddress } from '../useAdminList'
import { useAdminResource } from '../useAdminResource'
import { useDeletion } from '../useDeletion'
import { showToast } from '../useToast'
import { useUnsavedGuard } from '../useUnsavedGuard'

const FORM_ID = 'mix-form'

const route = useRoute()
const listAddress = useListAddress('/mix')

const endpoint = `/admin/mixes/${encodeURIComponent(String(route.params.id))}`
const { data: mix, failure, reload } = useAdminResource<AdminMix>(endpoint)

const {
  confirming,
  busy: deleting,
  error: deleteError,
  gone,
  pending,
  ask: askDeletion,
  remove,
} = useDeletion(endpoint, { failure, listAddress, done: 'Mix supprimé.' })

// --- La saisie, que tient `MixForm` ---

const formDirty = ref(false)
const saving = ref(false)
const dirty = computed(() => formDirty.value && !gone.value)
const { asking, leave, stay } = useUnsavedGuard(dirty, { pending, gone })

function onSaved() {
  showToast('Mix enregistré.')
  void reload()
}

async function onFailed(reason: 'tracklist' | 'request' | 'cover' | 'source', cause?: unknown) {
  if (reason === 'source') {
    // Le mix a disparu, ou seulement l'épisode chez sa source : le même 404 dit les
    // deux, la fiche relue tranche. Elle ne touche pas à une saisie en cours.
    if (apiErrorStatus(cause) === 404) void reload()
    return
  }
  if (apiErrorStatus(cause) === 404) {
    failure.value = 'missing'
    return
  }
  // Sans relire la fiche : le formulaire repartirait d'elle, et perdrait son message.
  if (reason === 'cover') showToast('Mix enregistré, sauf la pochette.')
  // Le message est au bas des champs, et le bouton en haut de la page. Au centre :
  // l'annonce couvre le bas de l'écran.
  await nextTick()
  document.getElementById(FORM_ID)?.lastElementChild?.scrollIntoView({ block: 'center' })
}

// --- Les textes ---

const owner = computed(() => {
  const user = mix.value?.user
  return user?.username ? `@${user.username}` : user?.displayName
})

/** L'adresse publique. Elle porte le nom du titulaire : sans lui, le mix n'en a pas. */
const address = computed(() => {
  const username = mix.value?.user.username
  if (!mix.value || !username) return null
  return `/mixes/${encodeURIComponent(username)}/${encodeURIComponent(mix.value.slug)}`
})

const plays = computed(() => {
  if (!mix.value) return ''
  const { sourceType, sourceRef, playsCount } = mix.value
  if (!sourceType) return playsCount.toLocaleString('fr-FR')
  return `Non comptées, lu depuis ${nomDeLaSource(sourceType, sourceRef) ?? 'un autre site'}`
})
</script>

<template>
  <div v-if="failure === 'missing'" class="py-16 text-center">
    <h1 class="text-[34px] leading-[1.1]">Ce mix n'existe plus.</h1>
    <p class="mt-6">
      <RouterLink :to="listAddress" class="underline">Retour à la liste</RouterLink>
    </p>
  </div>

  <template v-else>
    <RouterLink :to="listAddress" class="mb-3.5 inline-block underline">← Mixs</RouterLink>

    <template v-if="!mix">
      <h1 class="text-[34px] leading-[1.1]">Mix</h1>
      <LoadError v-if="failure" @retry="reload" />
      <p v-else class="mt-5 text-tambouille-muted">Chargement…</p>
    </template>

    <template v-else>
      <div class="mb-[22px] flex flex-wrap items-center justify-between gap-4">
        <h1 class="max-w-[800px] min-w-0 text-[34px] leading-[1.1] [overflow-wrap:anywhere]">
          {{ mix.title }}
        </h1>
        <button
          type="submit"
          :form="FORM_ID"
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
        <MixForm
          :key="mix.id"
          :mix="mix"
          :endpoint="endpoint"
          :form-id="FORM_ID"
          :describe-error="writeErrorMessage"
          @saved="onSaved"
          @failed="onFailed"
          @update:dirty="formDirty = $event"
          @update:saving="saving = $event"
        />

        <aside
          class="border-l border-tambouille-border pl-7 max-[800px]:border-t max-[800px]:border-l-0 max-[800px]:border-black max-[800px]:pt-6 max-[800px]:pl-0"
        >
          <dl class="tb-admin-facts">
            <dt>Titulaire</dt>
            <dd>
              <RouterLink :to="{ name: 'user', params: { id: mix.user.id } }" class="underline">{{
                owner
              }}</RouterLink>
            </dd>
            <dt>Ajouté le</dt>
            <dd>{{ shortDate(mix.createdAt) }}</dd>
            <dt>Écoutes</dt>
            <dd>{{ plays }}</dd>
            <dt>{{ mix.fournees.length > 1 ? 'Fournées' : 'Fournée' }}</dt>
            <dd>{{ mix.fournees.length ? `N° ${listed(mix.fournees)}` : 'Aucune' }}</dd>
            <dt>Adresse, qui ne change pas</dt>
            <dd>
              {{ address ?? "Aucune tant que le titulaire n'a pas de nom d'utilisateur" }}
            </dd>
          </dl>

          <p v-if="address" class="mb-4">
            <a :href="siteUrl(address)" target="_blank" rel="noopener" class="tb-admin-btn"
              >Voir sur le site <span aria-hidden="true">↗</span
              ><span class="sr-only">(nouvel onglet)</span></a
            >
          </p>
          <button type="button" class="tb-admin-btn tb-admin-btn-danger" @click="askDeletion">
            Supprimer le mix…
          </button>
        </aside>
      </div>

      <ConfirmDialog
        :open="confirming"
        title="Supprimer ce mix ?"
        confirm-label="Supprimer le mix"
        :busy="deleting"
        :error="deleteError"
        @confirm="remove"
        @cancel="confirming = false"
      >
        <p class="[overflow-wrap:anywhere]">
          <strong>{{ mix.title }}</strong>, de {{ owner }}.
        </p>
        <p class="mt-3">
          C'est définitif : ses commentaires, ses favoris et ses fichiers partent avec lui.
        </p>
        <p v-if="mix.fournees.length" class="tb-admin-warning mt-3">
          Ce mix est dans {{ namedFournees(mix.fournees) }}, qui
          {{ mix.fournees.length > 1 ? 'le perdront' : 'le perdra' }}.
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
