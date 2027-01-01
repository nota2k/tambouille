import { ref, watch, type Ref } from 'vue'

/** La dernière valeur valide d'une saisie, que la frappe rend un temps illisible. */
export function useLastValid<T>(
  source: () => T,
  isValid: (value: T) => boolean,
  fallback: T,
): Readonly<Ref<T>> {
  const last = ref(fallback) as Ref<T>
  watch(
    source,
    (value) => {
      if (isValid(value)) last.value = value
    },
    { immediate: true },
  )
  return last
}
