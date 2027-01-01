<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import {
  isNavigationFailure,
  NavigationFailureType,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
  type RouteLocationNormalized,
} from 'vue-router'
import FourneeForm from '@/components/FourneeForm.vue'
import FourneePreview from '@/components/FourneePreview.vue'
import PageNotice from '@/components/PageNotice.vue'
import { useFourneeEditor } from '@/composables/useFourneeEditor'
import { useLastValid } from '@/composables/useLastValid'
import { useSeo } from '@/composables/useSeo'
import { taireLeProchainVoile } from '@/composables/useTransitionDePage'
import { keepNextScroll } from '@/router/scroll'
import {
  isFourneeNumber,
  MIXES_BY_LAYOUT,
  overlapping,
  shownFirst,
  statusLabel,
} from '@/utils/fournee'
import NotFoundView from '@/views/NotFoundView.vue'

/** Composer une fournée, la voir, la publier. Sans `id`, elle est à créer. */
const props = defineProps<{ id?: string }>()
/** Elle vient d'être créée, et va prendre son adresse. */
const emit = defineEmits<{ created: [id: string] }>()

const route = useRoute()
const router = useRouter()

const LIST = { path: '/settings', hash: '#fournees' }

const {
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
  ...editor
} = useFourneeEditor(props.id, openCreated)

/** Rien ne dit encore laquelle c'est tant qu'elle n'est pas chargée. */
const title = computed(() => {
  if (saved.value) return `Fournée n°${saved.value.number}`
  return props.id ? 'Fournée' : 'Nouvelle fournée'
})
useSeo(() => {
  // Lue pour être suivie : à la création, le routeur change d'adresse et vide le `<head>`.
  void route.fullPath
  return { title: title.value, noindex: true }
})

/** Vrai dès que la sortie est acceptée : la page suivante peut être longue à venir. */
let left = false
onUnmounted(() => (left = true))

/** La fournée prend son adresse sans que l'écran change : ni voile, ni retour en haut. */
async function openCreated(id: string) {
  if (left) return
  emit('created', id)
  taireLeProchainVoile()
  keepNextScroll()
  let arrived = false
  try {
    arrived = !(await router.replace({ name: 'fournee-edit', params: { id } }))
  } finally {
    // Aboutie, elle a déjà consommé les deux demandes, ou est en train de le faire.
    if (!arrived) {
      taireLeProchainVoile(false)
      keepNextScroll(false)
    }
  }
}

async function load() {
  if ((await editor.load()) === 401 && !left) {
    await router.replace({ name: 'login', query: { redirect: route.fullPath } })
  }
}
onMounted(load)

// --- Les actions ------------------------------------------------------------

const form = ref<HTMLFormElement | null>(null)
const saveButton = ref<HTMLButtonElement | null>(null)

/** Un bouton désactivé perd le focus : il le retrouve, ou le premier champ en faute. */
async function run(action: () => Promise<boolean>) {
  if (writing.value) return
  const origin = document.activeElement
  const done = await action()
  await nextTick()
  if (left) return
  const faulty = done ? null : form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
  if (faulty) {
    faulty.focus({ preventScroll: true })
    faulty.scrollIntoView({ block: 'center' })
  } else if (document.activeElement === document.body || !document.activeElement) {
    const target = origin?.isConnected && origin !== document.body ? origin : saveButton.value
    ;(target as HTMLElement | null)?.focus({ preventScroll: true })
  }
}

async function remove() {
  if (!confirm('Supprimer ce brouillon ? Il ne pourra pas être récupéré.')) return false
  const done = await editor.remove()
  if (done && !left) await router.push(LIST)
  return done
}

// --- La sortie --------------------------------------------------------------

const EDITOR_ROUTES = ['fournee-new', 'fournee-edit']

function confirmLeave(to: RouteLocationNormalized): boolean {
  // Sa propre adresse : celle qu'elle prend à la création, ou un simple fragment.
  const same = EDITOR_ROUTES.includes(String(to.name)) && to.params.id === saved.value?.id
  if (same) return true
  if (dirty.value && !confirm('Quitter sans enregistrer ?')) return false
  left = true
  return true
}
onBeforeRouteLeave(confirmLeave)
// D'une fournée à l'autre, la route reste la même.
onBeforeRouteUpdate(confirmLeave)

// Acceptée ici puis refusée ailleurs : on est encore là.
onUnmounted(
  router.afterEach((_to, _from, failure) => {
    if (isNavigationFailure(failure, NavigationFailureType.aborted)) left = false
  }),
)

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value) event.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onUnmounted(() => window.removeEventListener('beforeunload', onBeforeUnload))

// --- Ce que l'écran affiche -------------------------------------------------

const status = computed(() => saved.value?.status ?? 'draft')

const publishLabel = computed(() => {
  if (status.value === 'paused') return 'Republier'
  return draft.value.startsOn && draft.value.startsOn > today.value ? 'Programmer' : 'Publier'
})

const progress = computed(() => {
  if (writing.value) return 'Enregistrement…'
  return dirty.value ? 'Modifications non enregistrées' : success.value
})

/** Les mix supprimés du site depuis la publication, et ce que l'accueil en fait. */
const missing = computed(() => {
  if (!saved.value || status.value === 'draft') return ''
  const remaining = saved.value.mixes.length
  const count = MIXES_BY_LAYOUT[saved.value.layout] - remaining
  if (count <= 0) return ''
  const lack = count === 1 ? 'un mix, supprimé du site' : `${count} mix, supprimés du site`
  const effect =
    status.value === 'paused'
      ? ''
      : remaining >= 3
        ? 'La fournée reste en ligne avec les autres. '
        : "La fournée n'apparaît plus sur l'accueil : il en faut au moins trois. "
  return `Il manque ${lack}. ${effect}Complète la liste au prochain enregistrement.`
})

const number = useLastValid(() => draft.value.number, isFourneeNumber, 1)
const overlaps = computed(() => {
  const self = { ...draft.value, number: number.value }
  return overlapping(self, saved.value?.id ?? null, others.value).map((other) => ({
    id: other.id,
    text:
      `Les dates de la n°${self.number} croisent celles de la fournée n°${other.number}, ` +
      `« ${other.title} ». Les jours communs, l'accueil montrera la n°${shownFirst(self, other).number}.`,
  }))
})

const big = ref(false)
const previewSection = ref<HTMLElement | null>(null)
async function toggleBig() {
  big.value = !big.value
  await nextTick()
  // L'aperçu passe au-dessus du formulaire : sans cela il sortirait de l'écran.
  if (big.value) previewSection.value?.scrollIntoView({ block: 'start' })
}

const tagStyles = {
  draft: 'bg-tambouille-jaune text-black',
  published: 'bg-black text-white',
  paused: '',
}
</script>

<template>
  <NotFoundView v-if="failure === 'missing'" />
  <PageNotice v-else-if="failure" :failure="failure" title="" message="" @retry="load" />
  <p v-else-if="loading" class="py-16 text-center text-tambouille-muted">Chargement…</p>

  <div v-else>
    <!-- Sous l'en-tête du site, lui aussi collant et haut de `h-16`. -->
    <header class="border-b-2 border-black bg-white lg:sticky lg:top-16 lg:z-20">
      <div
        class="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3"
        :aria-busy="writing"
      >
        <RouterLink :to="LIST" class="py-2 underline">← Réglages</RouterLink>
        <h1 class="text-2xl max-lg:w-full">
          {{ saved ? `Fournée n°${saved.number}` : 'Nouvelle fournée' }}
        </h1>
        <span
          v-if="saved"
          class="border-2 border-black px-2 py-0.5 text-sm font-bold"
          :class="tagStyles[status]"
        >
          {{ statusLabel(saved, today) }}
        </span>
        <p role="status" class="text-sm text-tambouille-muted">{{ progress }}</p>

        <div class="flex flex-wrap items-center gap-3 lg:ml-auto">
          <button
            v-if="saved && status === 'draft'"
            type="button"
            :disabled="writing"
            class="min-h-11 px-1 underline disabled:opacity-40"
            @click="run(remove)"
          >
            Supprimer
          </button>
          <button
            ref="saveButton"
            type="button"
            :disabled="writing"
            :class="status === 'draft' ? 'tb-btn-outline' : 'tb-btn'"
            @click="run(editor.save)"
          >
            Enregistrer
          </button>
          <button
            v-if="status === 'published'"
            type="button"
            :disabled="writing"
            class="tb-btn-outline"
            @click="run(editor.pause)"
          >
            Mettre en veille
          </button>
          <button
            v-else
            type="button"
            :disabled="writing"
            :class="status === 'draft' ? 'tb-btn' : 'tb-btn-outline'"
            @click="run(editor.publish)"
          >
            {{ publishLabel }}
          </button>
        </div>
        <p v-if="alert" role="alert" class="w-full font-bold text-red-700">{{ alert }}</p>
      </div>
    </header>

    <div
      class="mx-auto grid max-w-[1480px] items-start gap-8 px-4 py-6"
      :class="big ? '' : 'lg:grid-cols-[minmax(360px,440px)_minmax(0,1fr)]'"
    >
      <!-- Sans bouton d'envoi : Entrée dans un champ ne met rien en ligne. -->
      <form
        ref="form"
        novalidate
        class="min-w-0"
        :class="{ 'lg:max-w-[720px]': big }"
        @submit.prevent
      >
        <p v-if="status === 'published'" class="mb-5">
          Cette fournée est publiée : ce que tu enregistres part aussitôt en ligne.
        </p>
        <p v-if="missing" class="mb-5 bg-tambouille-jaune px-3 py-2.5">{{ missing }}</p>

        <FourneeForm
          v-model="draft"
          :errors="errors"
          :frozen-number="status !== 'draft'"
          :disabled="writing"
          :warnings="overlaps"
        />
      </form>

      <section
        ref="previewSection"
        aria-labelledby="fournee-preview"
        class="min-w-0 scroll-mt-44"
        :class="big ? 'lg:-order-1' : 'lg:sticky lg:top-44'"
      >
        <div class="mb-2 flex min-h-11 items-center justify-between">
          <h2 id="fournee-preview" class="text-lg">Aperçu</h2>
          <button type="button" class="min-h-11 px-1 underline max-lg:hidden" @click="toggleBig">
            {{ big ? 'Réduire' : 'Voir en grand' }}
          </button>
        </div>
        <FourneePreview :draft="draft" />
      </section>
    </div>
  </div>
</template>
