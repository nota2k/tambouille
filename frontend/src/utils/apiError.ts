import axios from 'axios'

/**
 * Le message qu'une erreur d'API porte, ou celui qu'on avait prévu.
 *
 * Quinze `catch (err: any)` faisaient ce travail chacun de son côté. Le `any`
 * ne coûtait pas qu'une entorse au lint : il faisait passer
 * `err.response.data.message` pour une chaîne sans que rien ne l'ait vérifié.
 * Or l'API n'en renvoie pas toujours une — NestJS rend un TABLEAU dès que
 * plusieurs champs sont invalides, et ce tableau atterrissait tel quel dans un
 * `ref<string>`, que Vue affichait collé par des virgules.
 *
 * Le corps de la réponse est donc traité pour ce qu'il est, une valeur
 * inconnue : une chaîne passe, un tableau de chaînes est assemblé, et tout le
 * reste — un nombre, un objet, une réponse vide, une panne de réseau qui n'a
 * pas de corps du tout — laisse la place au repli que l'appelant a choisi.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) return fallback

  const corps = error.response?.data as { message?: unknown } | undefined
  const message = corps?.message

  if (typeof message === 'string') return message

  if (Array.isArray(message)) {
    const lignes = message.filter((ligne): ligne is string => typeof ligne === 'string')
    if (lignes.length) return lignes.join(', ')
  }

  return fallback
}

/**
 * Les phrases d'un refus, rangées par champ. L'API écrit « champ : phrase », une
 * ligne par écart ; une ligne qui ne nomme pas de champ est laissée de côté.
 */
export function apiFieldErrors(error: unknown): Record<string, string> {
  if (!axios.isAxiosError(error)) return {}
  const message = (error.response?.data as { message?: unknown } | undefined)?.message

  const errors: Record<string, string> = {}
  for (const line of Array.isArray(message) ? message : [message]) {
    if (typeof line !== 'string') continue
    // `mixIds.3` : l'élément d'une liste, à montrer sous la liste.
    const [, field, sentence] = /^([a-z]\w*)(?:\.\w+)* : (.+)$/i.exec(line) ?? []
    if (field && sentence) errors[field] ??= sentence
  }
  return errors
}

/**
 * Le statut HTTP d'une erreur d'API, ou rien s'il n'y en a pas eu.
 *
 * La distinction compte : une panne de réseau ne porte aucune réponse, donc
 * aucun statut. `ResetPasswordView` s'en sert pour n'accuser le lien que sur un
 * vrai refus de l'API, et non dès que la requête échoue.
 */
export function apiErrorStatus(error: unknown): number | undefined {
  return axios.isAxiosError(error) ? error.response?.status : undefined
}

/** Pourquoi une page n'a rien à montrer : l'objet n'existe pas, ou l'API n'a pas su répondre. */
export type LoadFailure = 'missing' | 'unavailable'

export function loadFailure(error: unknown): LoadFailure {
  return apiErrorStatus(error) === 404 ? 'missing' : 'unavailable'
}
