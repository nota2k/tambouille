<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { apiErrorMessage } from '@/utils/apiError'
import { createChannel, fetchMyChannels } from '@/utils/channels'
import type { ChannelRef } from '@/types'

/**
 * Le choix de la chaîne d'un mix, ou sa création sur place : quitter la page
 * pour en créer une ferait perdre le formulaire en cours.
 */
const model = defineModel<string>({ required: true })
/** L'intitulé à la taille de ceux du formulaire de dépôt. */
defineProps<{ large?: boolean }>()

/** La valeur de l'option qui ouvre la création. Jamais celle d'une chaîne. */
const NEW = 'new'

const channels = ref<ChannelRef[]>([])
const loaded = ref(false)

const creating = ref(false)
const title = ref('')
const busy = ref(false)
const error = ref('')
const titleField = ref<HTMLInputElement | null>(null)

const choice = computed({
  get: () => (creating.value ? NEW : model.value),
  set: (value) => {
    if (value === NEW) void open()
    else {
      close()
      model.value = value
    }
  },
})

async function open() {
  creating.value = true
  await nextTick()
  // Envoyer le mix avec un titre laissé là le rangerait nulle part, sans le
  // dire : le navigateur retient le formulaire tant que ce n'est pas tranché.
  titleField.value?.setCustomValidity('Crée cette chaîne, ou choisis-en une autre dans le menu.')
  titleField.value?.focus()
}

function close() {
  creating.value = false
  title.value = ''
  error.value = ''
}

async function create() {
  const cleanTitle = title.value.trim()
  if (!cleanTitle || busy.value) return

  busy.value = true
  error.value = ''
  try {
    const channel = await createChannel({ title: cleanTitle, description: '', cover: null })
    channels.value.push(channel)
    model.value = channel.id
    close()
  } catch (err) {
    error.value = apiErrorMessage(err, 'La chaîne n’a pas pu être créée')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  try {
    channels.value = await fetchMyChannels()
    loaded.value = true
  } catch {
    // Ranger un mix est facultatif : sans la liste, le champ reste absent.
  }
})
</script>

<template>
  <div v-if="loaded">
    <label
      for="mix-channel"
      class="mb-1.5 block text-tambouille-muted"
      :class="{ 'text-sm': !large }"
      >Chaîne</label
    >
    <select id="mix-channel" v-model="choice" :disabled="busy" class="w-full tb-field">
      <option value="">Aucune</option>
      <option v-for="channel in channels" :key="channel.id" :value="channel.id">
        {{ channel.title }}
      </option>
      <option :value="NEW">+ Nouvelle chaîne…</option>
    </select>

    <!-- Pas un `<form>` : ce champ vit déjà dans celui du mix. -->
    <template v-if="creating">
      <div class="mt-2 flex items-stretch">
        <input
          ref="titleField"
          v-model="title"
          type="text"
          maxlength="120"
          placeholder="Titre de la chaîne"
          aria-label="Titre de la nouvelle chaîne"
          class="tb-field min-w-0 flex-1 border-r-0"
          @keydown.enter.prevent="create"
        />
        <button
          type="button"
          :disabled="busy || !title.trim()"
          class="tb-btn shrink-0"
          @click="create"
        >
          {{ busy ? '…' : 'Créer' }}
        </button>
      </div>
      <p class="mt-1.5 text-xs text-tambouille-muted">
        Description, pochette et source s'ajoutent ensuite depuis la page de la chaîne.
      </p>
      <p v-if="error" class="mt-1.5 text-sm text-red-700" role="alert">{{ error }}</p>
    </template>
  </div>
</template>
