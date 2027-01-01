<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Fournee } from '@/types'
import { isFourneeNumber, isHexColor, type FourneeDraft } from '@/utils/fournee'
import FourneeBanner from './FourneeBanner.vue'

/**
 * Le vrai bandeau, réduit à la colonne de l'éditeur. Ses tailles dépendent de la
 * fenêtre et non de sa place : il est donc rendu à la largeur d'un ordinateur,
 * puis mis à l'échelle. Sous `lg`, il reprend sa largeur naturelle.
 */
const props = defineProps<{ draft: FourneeDraft }>()

const WIDTH = 1280

// Une valeur en cours de frappe n'est pas encore une couleur, ni un numéro.
const color = ref('#ff2d6f')
const number = ref(1)
watch(
  () => [props.draft.color, props.draft.number] as const,
  ([newColor, newNumber]) => {
    if (isHexColor(newColor)) color.value = newColor
    if (isFourneeNumber(newNumber)) number.value = newNumber
  },
  { immediate: true },
)

const fournee = computed<Fournee>(() => {
  const { layout, title, period, curator, intro, inverted, mixes } = props.draft
  return {
    layout,
    inverted,
    mixes,
    color: color.value,
    number: number.value,
    title: title.trim() || 'Titre de la fournée',
    period: period.trim() || 'Période',
    intro: intro.trim() || "Le texte d'intention.",
    curator: curator.trim() || '…',
  }
})

const frame = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
/** `null` sous `lg` : pas de réduction. */
const scaled = ref<{ scale: number; height: number } | null>(null)

function fit() {
  if (!frame.value || !content.value) return
  if (!window.matchMedia('(min-width: 64rem)').matches) {
    scaled.value = null
    return
  }
  const scale = frame.value.clientWidth / WIDTH
  scaled.value = { scale, height: content.value.offsetHeight * scale }
}

let observer: ResizeObserver | undefined
let pending = 0
onMounted(() => {
  fit()
  // À l'image suivante : changer une taille dans l'observateur le relancerait aussitôt.
  observer = new ResizeObserver(() => {
    cancelAnimationFrame(pending)
    pending = requestAnimationFrame(fit)
  })
  observer.observe(frame.value!)
  observer.observe(content.value!)
})
onUnmounted(() => {
  observer?.disconnect()
  cancelAnimationFrame(pending)
})
</script>

<template>
  <div
    ref="frame"
    class="overflow-hidden border border-black"
    :style="scaled ? { height: `${scaled.height}px` } : undefined"
  >
    <!-- `inert` : ni lien ni lecture ici, le bandeau ne fait que se montrer. -->
    <div
      ref="content"
      inert
      class="origin-top-left [&>section]:my-0"
      :style="scaled ? { width: `${WIDTH}px`, transform: `scale(${scaled.scale})` } : undefined"
    >
      <FourneeBanner :fournee="fournee" preview />
    </div>
  </div>
</template>
