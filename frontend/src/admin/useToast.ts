import { readonly, ref } from 'vue'

const DURATION_MS = 4500

const text = ref('')
let timer: ReturnType<typeof setTimeout> | undefined

/** Le message affiché par `AdminToast`, vide quand il n'y en a pas. */
export const toast = readonly(text)

/** Annonce un geste réussi, quelques secondes, au bas de l'écran. */
export function showToast(message: string) {
  clearTimeout(timer)
  text.value = message
  timer = setTimeout(clearToast, DURATION_MS)
}

export function clearToast() {
  clearTimeout(timer)
  text.value = ''
}
