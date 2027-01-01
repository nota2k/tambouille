<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import FormField from '@/components/FormField.vue'

/**
 * Une question avant un geste qui ne se rattrape pas. La fente dit ce qui se perd.
 * La fenêtre ne se ferme pas d'elle-même : c'est l'appelant qui baisse `open`.
 */
const props = defineProps<{
  open: boolean
  title: string
  confirmLabel: string
  cancelLabel?: string
  /** Le mot à retaper à l'identique avant de pouvoir confirmer. */
  mustType?: string
  /** La demande est partie : ni second envoi, ni annulation. */
  busy?: boolean
  error?: string
}>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()

const id = useId()
const dialog = ref<HTMLDialogElement | null>(null)
const typed = ref('')
const allowed = computed(() => props.mustType === undefined || typed.value === props.mustType)

async function sync() {
  if (!props.open) {
    dialog.value?.close()
    return
  }
  typed.value = ''
  await nextTick()
  if (!props.open || !dialog.value || dialog.value.open) return
  dialog.value.showModal()
  // Sans mot à retaper, le focus va au choix qui ne perd rien.
  dialog.value.querySelector<HTMLElement>('input, button[type="button"]')?.focus()
}
onMounted(sync)
watch(() => props.open, sync)

function confirm() {
  if (allowed.value && !props.busy) emit('confirm')
}

function cancel() {
  if (!props.busy) emit('cancel')
}

/** Le navigateur peut fermer la fenêtre malgré tout : un second Échap y suffit. */
function onClose() {
  if (!props.open) return
  if (props.busy) dialog.value?.showModal()
  else emit('cancel')
}
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="`${id}-title`"
    class="m-auto w-[calc(100%-32px)] max-w-[500px] border-2 border-black bg-white p-[26px] text-black backdrop:bg-black/60"
    @cancel.self.prevent="cancel"
    @close="onClose"
  >
    <form @submit.prevent="confirm">
      <h2 :id="`${id}-title`" class="mb-3.5 text-[21px] leading-[1.2] font-bold break-words">
        {{ title }}
      </h2>
      <slot />

      <FormField
        v-if="mustType !== undefined"
        :id="`${id}-word`"
        v-slot="{ control }"
        :label="`Retape « ${mustType} » pour confirmer`"
        class="mt-4 break-words"
      >
        <input
          v-model="typed"
          v-bind="control"
          type="text"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
        />
      </FormField>

      <p role="alert" class="mt-3 font-bold text-[#b3123f]">{{ error }}</p>

      <div class="mt-[22px] flex flex-wrap justify-end gap-2.5">
        <button type="button" class="tb-admin-btn" :aria-disabled="busy" @click="cancel">
          {{ cancelLabel ?? 'Annuler' }}
        </button>
        <button
          type="submit"
          class="tb-admin-btn tb-admin-btn-danger"
          :disabled="!allowed"
          :aria-disabled="busy"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </form>
  </dialog>
</template>
