import { computed, ref } from 'vue'
import { apiClient } from '@/api/client'
import { forgetFournee } from '@/composables/useFournee'
import { useAuthStore } from '@/stores/auth'
import type { AdminFournee } from '@/types'
import { apiErrorMessage, apiErrorStatus, apiFieldErrors, type LoadFailure } from '@/utils/apiError'
import {
  FOURNEE_FIELDS,
  formatDay,
  parisToday,
  publicationErrors,
  type FourneeDraft,
  type FourneeField,
} from '@/utils/fournee'

const BASE = '/admin/fournees'

/** Ce qu'un brouillon doit déjà tenir pour que l'API l'accepte. */
const DRAFT_FIELDS: readonly FourneeField[] = ['number', 'color']
/** Une couleur illisible se signale dès la saisie : l'aperçu ne la suit pas. */
const ALWAYS_CHECKED: readonly FourneeField[] = ['color']

const FAILED = "Le site n'a pas répondu comme prévu. Ta saisie est toujours là : réessaie."

const blank = (): FourneeDraft => ({
  number: 1,
  layout: 'large',
  title: '',
  period: '',
  color: '#ff2d6f',
  inverted: false,
  curator: '',
  intro: '',
  startsOn: null,
  endsOn: null,
  mixes: [],
})

/** Ce que l'API reçoit. Un champ de date vidé rend un texte vide. */
function toBody(d: FourneeDraft) {
  return {
    number: d.number,
    layout: d.layout,
    title: d.title,
    period: d.period,
    color: d.color,
    inverted: d.inverted === true,
    curator: d.curator,
    intro: d.intro,
    startsOn: d.startsOn || null,
    endsOn: d.endsOn || null,
    mixIds: d.mixes.map(({ id }) => id),
  }
}

const fingerprint = (d: FourneeDraft) => JSON.stringify(toBody(d))

function toDraft(fournee: AdminFournee): FourneeDraft {
  const { id: _id, status: _status, ...draft } = fournee
  return { ...draft, mixes: [...draft.mixes] }
}

/**
 * Une fournée en cours d'édition : sa saisie, sa version enregistrée, et les
 * écritures qui font passer de l'une à l'autre.
 *
 * Une seule écriture à la fois. `writing` ferme le formulaire pendant ce temps :
 * sa réponse peut donc remplacer la saisie sans rien écraser.
 *
 * `onCreated` est attendu entre la création et la publication, le temps que
 * l'écran prenne l'adresse de la nouvelle fournée.
 */
export function useFourneeEditor(
  id: string | undefined,
  onCreated: (id: string) => Promise<unknown>,
) {
  const draft = ref<FourneeDraft>(blank())
  /** `null` tant que la fournée n'existe pas en base. */
  const saved = ref<AdminFournee | null>(null)
  const others = ref<AdminFournee[]>([])
  const today = ref(parisToday())

  const loading = ref(true)
  const failure = ref<LoadFailure | null>(null)
  const writing = ref(false)

  const reference = ref(fingerprint(draft.value))
  const dirty = computed(() => fingerprint(draft.value) !== reference.value)

  /** Ce que la dernière action a réussi, ou ce qui l'a empêchée. */
  const success = ref('')
  const problem = ref('')

  const checked = ref(ALWAYS_CHECKED)
  /** Les refus de l'API, avec la valeur refusée : changée, elle n'est plus en faute. */
  const refused = ref<Partial<Record<FourneeField, { sentence: string; value: string }>>>({})

  const errors = computed(() => {
    const broken = publicationErrors(draft.value)
    const body = toBody(draft.value)
    const shown: Partial<Record<FourneeField, string>> = {}
    for (const field of FOURNEE_FIELDS) {
      const refusal = refused.value[field]
      if (broken[field] && checked.value.includes(field)) shown[field] = broken[field]
      else if (refusal?.value === JSON.stringify(body[field])) shown[field] = refusal.sentence
    }
    return shown
  })

  /** L'action que des champs retiennent, pour dire combien il en reste. */
  const blocked = ref('')
  const alert = computed(() => {
    const count = Object.keys(errors.value).length
    const fields =
      blocked.value && count
        ? `${count} point${count > 1 ? 's' : ''} à compléter avant ${blocked.value}`
        : ''
    return [problem.value, fields].filter(Boolean).join(' ')
  })

  function forgetOutcome() {
    success.value = ''
    problem.value = ''
    blocked.value = ''
    checked.value = ALWAYS_CHECKED
    refused.value = {}
  }

  /** La version de l'API devient la saisie. */
  function adopt(fournee: AdminFournee) {
    saved.value = fournee
    draft.value = toDraft(fournee)
    reference.value = fingerprint(draft.value)
  }

  /** Rend le statut d'un échec, pour que l'écran sache quoi en faire. */
  async function load(): Promise<number | undefined> {
    loading.value = true
    failure.value = null
    try {
      const [list, one] = await Promise.all([
        apiClient.get<{ items: AdminFournee[] }>(BASE),
        id ? apiClient.get<AdminFournee>(`${BASE}/${encodeURIComponent(id)}`) : null,
      ])
      others.value = list.data.items.filter((fournee) => fournee.id !== id)
      if (one) {
        adopt(one.data)
      } else {
        draft.value.number = Math.max(0, ...others.value.map(({ number }) => number)) + 1
        draft.value.curator = useAuthStore().user?.displayName ?? ''
        reference.value = fingerprint(draft.value)
      }
    } catch (error) {
      const status = apiErrorStatus(error)
      failure.value = status === 403 || status === 404 ? 'missing' : 'unavailable'
      return status
    } finally {
      loading.value = false
    }
  }

  /** Vrai si rien ne s'oppose à l'action ; sinon les champs en cause sont marqués. */
  function check(fields: readonly FourneeField[], action: string): boolean {
    forgetOutcome()
    checked.value = [...ALWAYS_CHECKED, ...fields]
    blocked.value = action
    return Object.keys(errors.value).length === 0
  }

  function explain(error: unknown, action: string) {
    const status = apiErrorStatus(error)
    if (status === 400 || status === 409) {
      const refusals = Object.entries(apiFieldErrors(error))
      const known = (name: string): name is FourneeField =>
        (FOURNEE_FIELDS as readonly string[]).includes(name)
      const body = toBody(draft.value)
      for (const [field, sentence] of refusals) {
        if (known(field)) refused.value[field] = { sentence, value: JSON.stringify(body[field]) }
      }
      blocked.value = action
      if (!refusals.length || refusals.some(([field]) => !known(field))) {
        problem.value = apiErrorMessage(error, FAILED)
      }
    } else if (status === 401) {
      problem.value =
        'Ta session a expiré. Ta saisie est toujours là : copie-la avant de te reconnecter.'
    } else if (status === 403) {
      problem.value = "Ton compte n'a plus le droit de gérer les fournées."
    } else if (status === 404) {
      problem.value = "Cette fournée n'existe plus : elle a été supprimée."
    } else {
      problem.value = FAILED
    }
  }

  /** Rend vrai quand l'écriture est allée au bout. */
  async function write(action: string, work: () => Promise<void>): Promise<boolean> {
    if (writing.value) return false
    writing.value = true
    today.value = parisToday()
    try {
      await work()
      return true
    } catch (error) {
      explain(error, action)
      return false
    } finally {
      writing.value = false
    }
  }

  async function persist() {
    const current = saved.value
    const body = toBody(draft.value)
    const { data } = current
      ? await apiClient.patch<AdminFournee>(`${BASE}/${current.id}`, body)
      : await apiClient.post<AdminFournee>(BASE, body)
    forgetFournee()
    adopt(data)
    forgetOutcome()
    if (!current) await onCreated(data.id)
  }

  async function save(): Promise<boolean> {
    const action = "d'enregistrer"
    if (writing.value) return false
    const isDraft = !saved.value || saved.value.status === 'draft'
    if (!check(isDraft ? DRAFT_FIELDS : FOURNEE_FIELDS, action)) return false
    return write(action, async () => {
      await persist()
      success.value = {
        draft: 'Brouillon enregistré',
        published: 'Enregistré : le site est à jour',
        paused: 'Enregistré',
      }[saved.value!.status]
    })
  }

  /** Enregistre d'abord : on publie ce qu'on voit, et non la version d'avant. */
  async function publish(): Promise<boolean> {
    const action = 'de publier'
    if (writing.value || !check(FOURNEE_FIELDS, action)) return false
    let persisted = false
    const done = await write(action, async () => {
      await persist()
      persisted = true
      const { data } = await apiClient.post<AdminFournee>(`${BASE}/${saved.value!.id}/publish`)
      forgetFournee()
      adopt(data)
      success.value =
        data.startsOn && data.startsOn > today.value
          ? `Programmée pour le ${formatDay(data.startsOn)}`
          : 'Publiée'
    })
    if (!done && persisted) {
      problem.value =
        `La saisie est enregistrée, mais la fournée n'est pas publiée. ${problem.value}`.trim()
    }
    return done
  }

  async function pause(): Promise<boolean> {
    if (writing.value) return false
    forgetOutcome()
    return write('', async () => {
      const { data } = await apiClient.post<AdminFournee>(`${BASE}/${saved.value!.id}/pause`)
      forgetFournee()
      if (dirty.value) {
        // Seul l'état a changé : ce qui est en cours de saisie reste à enregistrer.
        saved.value = data
        reference.value = fingerprint(toDraft(data))
      } else {
        adopt(data)
      }
      success.value = "En veille : elle n'est plus sur l'accueil"
    })
  }

  async function remove(): Promise<boolean> {
    if (writing.value) return false
    forgetOutcome()
    return write('', async () => {
      await apiClient.delete(`${BASE}/${saved.value!.id}`)
      forgetFournee()
      // Il n'y a plus rien à enregistrer : la sortie ne demandera pas.
      reference.value = fingerprint(draft.value)
    })
  }

  return {
    draft,
    saved,
    others,
    today,
    loading,
    failure,
    writing,
    dirty,
    errors,
    success,
    alert,
    load,
    save,
    publish,
    pause,
    remove,
  }
}
