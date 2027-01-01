<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { apiClient } from '@/api/client'
import { mediaUrl } from '@/utils/media'
import { formatTime } from '@/utils/time'
import { buildTracklist, type TrackRow } from '@/utils/tracklist'
import TracklistEditor from '@/components/TracklistEditor.vue'
import MixAudioPreview from '@/components/MixAudioPreview.vue'
import TagsField from '@/components/TagsField.vue'
import type { Mix, MixImport, TracklistEntry } from '@/types'
import { apiErrorMessage } from '@/utils/apiError'

// Partagé entre le site et le backoffice : ni routeur, ni `useSeo`, que ce
// dernier n'a pas. L'écran qui l'emploie dit où aller après l'enregistrement.
// Sans le titulaire : le formulaire ne le montre pas, et au backoffice il peut ne
// pas avoir de nom d'utilisateur.
type EditableMix = Omit<Mix, 'user'>

const props = defineProps<{
  mix: EditableMix
  /** L'adresse du mix dans l'API : `/mixes/<id>` ou `/admin/mixes/<id>`. */
  endpoint: string
  /** Pour un bouton d'envoi placé hors du formulaire, via son attribut `form`. */
  formId?: string
  /** Ce qu'un échec de l'API veut dire pour l'écran ; par défaut, ses propres mots. */
  describeError?: (error: unknown, fallback: string) => string
}>()
const emit = defineEmits<{
  saved: []
  /**
   * L'enregistrement n'a pas eu lieu, ou pas en entier : le message est au bas
   * des champs. Pour `source`, c'est la relecture de la source qui a échoué, et
   * le message est sous son bouton. `cause` est l'erreur de l'API, s'il y en a une.
   */
  failed: [reason: 'tracklist' | 'request' | 'cover' | 'source', cause?: unknown]
  'update:dirty': [boolean]
  'update:saving': [boolean]
}>()
defineSlots<{ actions(props: { saving: boolean; dirty: boolean }): unknown }>()

const describe = (err: unknown, fallback: string) =>
  (props.describeError ?? apiErrorMessage)(err, fallback)

const title = ref('')
const artist = ref('')
const description = ref('')
const tags = ref('')
const trackRows = ref<TrackRow[]>([])
/** Null on a Mixcloud-hosted mix, which stores no audio of its own — there is nothing to preview. */
const previewSrc = computed(() => mediaUrl(props.mix.audioUrl) ?? null)
const coverFile = ref<File | null>(null)
const coverPreview = ref<string | null>(null)

const saving = ref(false)
const error = ref('')

const recuperation = ref(false)
/** Affichés sous le bouton, et non en bas d'un formulaire que la tracklist peut rendre très long. */
const erreurSource = ref('')
const avertissementSource = ref('')
/** Le champ de fichier de la pochette, pour le vider quand la source en fournit une. */
const champPochette = ref<HTMLInputElement | null>(null)
/**
 * La pochette trouvée par « Récupérer depuis la source ». Envoyée à
 * l'enregistrement, où le serveur la télécharge — sauf si un fichier a été
 * choisi à la main, qui l'emporte, comme à l'import.
 */
const coverSourceUrl = ref<string | null>(null)

function toRows(tracklist: Omit<TracklistEntry, 'id'>[]): TrackRow[] {
  if (tracklist.length === 0) return [{ timecode: '', artist: '', title: '' }]
  return tracklist.map((entry) => ({
    timecode: formatTime(entry.timecodeSec),
    artist: entry.artist,
    title: entry.title,
  }))
}

/** Ce que les champs montrent pour un mix. */
function valuesOf(mix: EditableMix) {
  return {
    title: mix.title,
    artist: mix.artist ?? '',
    description: mix.description ?? '',
    tags: mix.tags.join(', '),
    rows: toRows(mix.tracklist),
  }
}

/** La saisie en cours, en une chaîne : la tracklist est modifiée en place. */
function snapshot() {
  return JSON.stringify({
    title: title.value,
    artist: artist.value,
    description: description.value,
    tags: tags.value,
    // Les lignes vides ne sont pas envoyées : en ajouter une ne change rien.
    rows: trackRows.value.filter((row) => Object.values(row).some((value) => value.trim())),
  })
}

/** La dernière saisie enregistrée. */
const saved = ref('')
const dirty = computed(
  () => coverFile.value !== null || coverSourceUrl.value !== null || snapshot() !== saved.value,
)

/** Le mix dont viennent les champs. */
let shownId = ''

function reset() {
  shownId = props.mix.id
  const values = valuesOf(props.mix)
  title.value = values.title
  artist.value = values.artist
  description.value = values.description
  tags.value = values.tags
  trackRows.value = values.rows
  coverFile.value = null
  coverPreview.value = null
  coverSourceUrl.value = null
  if (champPochette.value) champPochette.value.value = ''
  error.value = ''
  erreurSource.value = ''
  avertissementSource.value = ''
  saved.value = snapshot()
}

// Sur les valeurs, et non sur l'objet : une fiche relue à l'identique ne change
// rien. Et tant qu'une saisie attend, la fiche relue du même mix ne l'efface pas.
watch(
  () => {
    const { id, audioUrl, coverUrl, sourcePageUrl } = props.mix
    return JSON.stringify([id, audioUrl, coverUrl, sourcePageUrl, valuesOf(props.mix)])
  },
  () => {
    if (props.mix.id !== shownId || !dirty.value) reset()
  },
  { immediate: true },
)

// `sync` : le parent sait que tout est enregistré avant de recevoir `saved`,
// et peut quitter l'écran sans être retenu.
watch(dirty, (value) => emit('update:dirty', value), { immediate: true, flush: 'sync' })
watch(saving, (value) => emit('update:saving', value), { flush: 'sync' })

/**
 * Relit la source et remplace TOUT le formulaire par ce qu'elle dit — titre,
 * artiste, description, tags, tracklist, pochette. Rien n'est enregistré :
 * « Enregistrer » ou « Annuler » tranchent ensuite.
 */
async function recupererDepuisLaSource() {
  erreurSource.value = ''
  avertissementSource.value = ''
  recuperation.value = true
  const mixId = props.mix.id
  try {
    const { data } = await apiClient.post<MixImport & { autreFichier?: boolean }>(
      `${props.endpoint}/source`,
    )
    // Un autre mix a pris la place pendant l'attente : la réponse n'est pas pour lui.
    if (mixId !== props.mix.id) return
    title.value = data.title
    artist.value = data.artist ?? ''
    description.value = data.description
    tags.value = data.tags.join(', ')
    trackRows.value = toRows(data.tracklist)
    coverSourceUrl.value = data.coverSourceUrl ?? null
    // « Tout remplacer » vaut aussi pour un fichier choisi à la main avant le
    // clic : sans ça, il garderait la priorité, à l'aperçu comme à l'envoi.
    if (data.coverSourceUrl) {
      coverFile.value = null
      coverPreview.value = null
      if (champPochette.value) champPochette.value.value = ''
    }
    if (data.autreFichier) {
      avertissementSource.value =
        'Attention : la source désigne un autre fichier audio que celui de ce mix. Vérifiez que ce sont bien ses infos avant d’enregistrer.'
    }
  } catch (err) {
    if (mixId !== props.mix.id) return
    erreurSource.value = describe(err, 'La source n’a pas pu être relue')
    emit('failed', 'source', err)
  } finally {
    recuperation.value = false
  }
}

function onCapture(seconds: number) {
  trackRows.value.push({ timecode: formatTime(seconds), artist: '', title: '' })
}

function onCoverChange(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0] ?? null
  coverFile.value = file
  coverPreview.value = file ? URL.createObjectURL(file) : null
}

async function onSubmit() {
  // Un bouton d'envoi grisé retient déjà la touche Entrée. La garde sert à
  // l'écran qui ne griserait pas le sien.
  if (saving.value) return
  error.value = ''
  const tracklist = buildTracklist(trackRows.value)
  if (!tracklist.ok) {
    error.value = tracklist.error
    emit('failed', 'tracklist')
    return
  }

  saving.value = true
  const mixId = props.mix.id
  const sent = snapshot()
  const sentFile = coverFile.value
  const sourceUrl = coverSourceUrl.value

  const formData = new FormData()
  formData.append('title', title.value)
  // Envoyé même vide, contrairement à `UploadView` : ici il peut y avoir une
  // valeur existante à effacer (un artiste importé à tort), et un champ absent
  // ne l'effacerait pas — le backend ignore ce qu'il ne reçoit pas.
  formData.append('artist', artist.value.trim())
  formData.append('description', description.value)
  formData.append('tags', tags.value)
  formData.append('tracklist', JSON.stringify(tracklist.entries))
  if (sentFile) formData.append('cover', sentFile)
  else if (sourceUrl) formData.append('coverSourceUrl', sourceUrl)

  try {
    const { data } = await apiClient.patch<{ pochetteNonImportee?: boolean }>(
      props.endpoint,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    )
    if (mixId !== props.mix.id) return
    saved.value = sent
    // L'aperçu continue de montrer la pochette envoyée, qui n'est plus à envoyer.
    if (coverFile.value === sentFile) coverFile.value = null
    // Un fichier envoyé écarte aussi la pochette de la source.
    if (coverSourceUrl.value === sourceUrl) {
      coverSourceUrl.value = null
      // Un fichier choisi pendant l'envoi garde l'aperçu.
      if (!sentFile && coverFile.value === null && sourceUrl && !data.pochetteNonImportee) {
        coverPreview.value = sourceUrl
      }
    }
    // Le reste est enregistré, mais la pochette montrée en aperçu n'a pas été
    // prise : on reste ici pour le dire, plutôt que de repartir en silence sur
    // l'ancienne pochette.
    if (data.pochetteNonImportee) {
      error.value =
        'Enregistré, sauf la pochette : elle n’a pas pu être téléchargée depuis la source. Vous pouvez en choisir une à la main.'
      emit('failed', 'cover')
      return
    }
    emit('saved')
  } catch (err) {
    if (mixId !== props.mix.id) return
    error.value = describe(err, 'Échec de la mise à jour')
    emit('failed', 'request', err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form :id="formId" class="space-y-5" @submit.prevent="onSubmit">
    <div v-if="mix.sourcePageUrl" class="flex flex-wrap items-center gap-3">
      <button
        type="button"
        :disabled="recuperation"
        class="tb-btn-outline"
        @click="recupererDepuisLaSource"
      >
        {{ recuperation ? 'Récupération…' : 'Récupérer depuis la source' }}
      </button>
      <p class="text-xs text-tambouille-muted">
        Remplace tous les champs par ce que dit la source. Rien n'est enregistré avant « Enregistrer
        ».
      </p>
      <p v-if="erreurSource" class="w-full text-sm text-red-400">{{ erreurSource }}</p>
      <p v-if="avertissementSource" class="w-full text-sm text-amber-400">
        {{ avertissementSource }}
      </p>
    </div>

    <div>
      <label class="mb-1 block text-sm text-tambouille-muted">Titre</label>
      <input v-model="title" type="text" required maxlength="120" class="w-full tb-field" />
    </div>

    <div>
      <label class="mb-1 block text-sm text-tambouille-muted">Artiste</label>
      <input v-model="artist" type="text" maxlength="120" class="w-full tb-field" />
    </div>

    <div>
      <label class="mb-1 block text-sm text-tambouille-muted">Description</label>
      <textarea v-model="description" rows="4" maxlength="2000" class="w-full tb-field" />
    </div>

    <div>
      <label class="mb-1 block text-sm text-tambouille-muted"
        >Tags (séparés par des virgules)</label
      >
      <TagsField v-model="tags" placeholder="house, deep-house, live" />
    </div>

    <!--
      A Mixcloud-hosted mix has no `audioUrl`, so `MixAudioPreview` renders nothing.
      The label and the "écoutez l'aperçu ci-dessus" instruction below are hidden with
      it rather than left pointing at empty space. The tracklist editor stays: timecodes
      can still be typed by hand, only the capture button is out of reach.
    -->
    <div v-if="previewSrc">
      <label class="mb-1 block text-sm text-tambouille-muted">Aperçu audio</label>
      <MixAudioPreview :src="previewSrc" @capture="onCapture" />
    </div>

    <div>
      <label class="mb-2 block text-sm text-tambouille-muted">Tracklist</label>
      <p v-if="previewSrc" class="mb-2 text-xs text-tambouille-muted">
        Écoutez l'aperçu ci-dessus et cliquez sur « + Ajouter un morceau ici » pour capturer le
        timecode.
      </p>
      <TracklistEditor v-model="trackRows" />
    </div>

    <div>
      <label class="mb-1 block text-sm text-tambouille-muted">Pochette</label>
      <input
        ref="champPochette"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        class="w-full text-sm text-tambouille-muted file:mr-4 file:rounded-none file:border-0 file:bg-tambouille-surface-hover file:px-4 file:py-2 file:font-semibold hover:file:bg-tambouille-border"
        @change="onCoverChange"
      />
      <img
        v-if="coverPreview || coverSourceUrl || mix.coverUrl"
        :src="coverPreview ?? coverSourceUrl ?? mediaUrl(mix.coverUrl)"
        loading="lazy"
        decoding="async"
        class="mt-3 h-32 w-32 rounded-none object-cover"
        alt=""
      />
    </div>

    <p v-if="error" class="text-sm text-red-400">{{ error }}</p>

    <slot name="actions" :saving="saving" :dirty="dirty" />
  </form>
</template>
