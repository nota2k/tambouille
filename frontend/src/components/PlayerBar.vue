<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { usePlayerStore } from '@/stores/player'
import { mixRoute } from '@/utils/routes'
import { apiClient } from '@/api/client'
import { coverSrc, mediaUrl } from '@/utils/media'
import { formatTime } from '@/utils/time'
import { isTimed } from '@/utils/tracklist'
import { loadMixcloudWidgetApi, mixcloudIframeSrc, type MixcloudWidget } from '@/utils/mixcloud'
import {
  createSoundcloudWidget,
  loadSoundcloudWidgetApi,
  soundcloudIframeSrc,
  type SoundcloudWidget,
} from '@/utils/soundcloud'
import { mixCredit } from '@/composables/useMixCredit'
import { useListeningTime } from '@/composables/useListeningTime'

/** A cloudcast that was removed or made private never answers `ready`; fail loudly instead of hanging. */
const WIDGET_READY_TIMEOUT_MS = 15000
/** Passé ce délai sans un son, un départ sans clic est tenu pour refusé par le navigateur. */
const CHAINED_START_TIMEOUT_MS = 30000
/** Au-delà, c'est le réseau qui manque, pas les mix. */
const MAX_SKIPS = 5
const SKIP_NOTICE_MS = 10000

const route = useRoute()
const playerStore = usePlayerStore()

/**
 * Dans une intégration, les liens de la barre sortent du cadre.
 *
 * Sans cela, cliquer sur le titre remplacerait le lecteur par le site entier à
 * l'intérieur des deux cents pixels du cadre — l'auditeur perdrait sa lecture
 * et se retrouverait devant une page illisible, chez quelqu'un d'autre.
 *
 * `_blank` suffit à désarmer `RouterLink` : son gestionnaire de clic laisse
 * passer au navigateur tout lien qui porte une cible. `rel` va avec, comme
 * pour tout lien qui ouvre un onglet.
 */
const enCadre = computed(() => route.meta.layout === 'embed')
const cibleDesLiens = computed(() => (enCadre.value ? '_blank' : undefined))
useListeningTime(() => !enCadre.value)

const audioEl = ref<HTMLAudioElement | null>(null)
const mixcloudFrame = ref<HTMLIFrameElement | null>(null)
const soundcloudFrame = ref<HTMLIFrameElement | null>(null)
const duration = ref(0)
const widgetError = ref('')
/**
 * True while a Mixcloud widget is being brought up and no sound has started yet: from the
 * moment the mix becomes current, through the script fetch and the `getDuration` polling,
 * until the widget emits `play` (or the user gives up, or it fails).
 *
 * It exists because that window is long — seconds, on a slow connection — and the store
 * flips `isPlaying` the instant the button is clicked. Without this the bar would show a
 * pause icon and 0:00 while nothing whatsoever is playing, which is a claim it cannot back.
 */
const widgetLoading = ref(false)

/** Cloudcast key. Null unless this mix plays through the Mixcloud widget. */
const mixcloudRef = computed(() =>
  playerStore.currentMix?.sourceType === 'mixcloud' ? playerStore.currentMix.sourceRef : null,
)
/** URL de page SoundCloud. Nulle sauf si ce mix passe par le widget SoundCloud. */
const soundcloudRef = computed(() =>
  playerStore.currentMix?.sourceType === 'soundcloud' ? playerStore.currentMix.sourceRef : null,
)
/**
 * A directly playable URL: R2 goes through `mediaUrl`, anything else is already
 * absolute. Both end up on the same `<audio>` element — the point of the
 * source pair is that only Mixcloud needs its own engine.
 */
const audioSrc = computed(() => {
  const mix = playerStore.currentMix
  if (!mix) return undefined
  if (mix.sourceType === 'remote') return mix.sourceRef ?? undefined
  return mediaUrl(mix.audioUrl)
})
/** Neither source: the backend forbids it, but a stale payload must still not look playable. */
const hasNoSource = computed(
  () =>
    playerStore.currentMix != null && !audioSrc.value && !mixcloudRef.value && !soundcloudRef.value,
)
/** Set when the element itself fails, as opposed to the Mixcloud widget. */
const audioError = ref('')
const playbackError = computed(() =>
  hasNoSource.value
    ? "Ce mix n'a pas de source audio et ne peut pas être lu."
    : widgetError.value || audioError.value,
)
const canPlay = computed(() => !hasNoSource.value && !widgetError.value && !audioError.value)

// Toujours un objet non nul : le bloc qui le lit est déjà gardé par
// `v-if="playerStore.currentMix"` dans le template, mais le typage d'un
// computed ne le sait pas — autant éviter les `?.` inutiles côté template.
const credit = computed(() =>
  playerStore.currentMix ? mixCredit(playerStore.currentMix) : { primary: '', secondary: null },
)

const currentTrack = computed(() => {
  const tracklist = playerStore.currentMix?.tracklist
  if (!tracklist || !isTimed(tracklist)) return null

  let active = null
  for (const entry of tracklist) {
    if (entry.timecodeSec <= playerStore.currentTime) {
      active = entry
    } else {
      break
    }
  }
  return active
})

// --- Mixcloud widget ------------------------------------------------------
// The iframe belongs to this component, which persists across route changes, so a
// navigation mid-playback never touches it. `widget` is deliberately a plain binding:
// nothing in the template reads it, and reactivity would only add proxy noise.

let widget: MixcloudWidget | null = null
let soundcloudWidget: SoundcloudWidget | null = null
/**
 * `ready` only means the widget's own API is wired up — Mixcloud may not have fetched the
 * cloudcast yet, and a `play()` sent before it has is accepted and silently dropped. This
 * turns true once the cloudcast is demonstrably loaded, which is when commands start landing.
 */
let widgetLoaded = false
/** True once the widget has actually started; before that its `pause` events are setup noise. */
let widgetHasPlayed = false
/**
 * The record of "a real gesture asked to play while the widget was not yet taking commands",
 * and the only thing that lets the load path call `play()`. Both watchers below set it, and
 * both do so within the originating click's activation window — the `isPlaying` one inside
 * the click's own call stack, the mix-change one on the scheduler tick just after.
 */
let playWhenLoaded = false
/** Les mix illisibles passés depuis le dernier son entendu. */
let skips = 0
let startTimer: ReturnType<typeof setTimeout> | undefined
let noticeTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Ce que `PlayerBar` demande à un moteur, et que les deux savent faire. Ni les
 * `events` de Mixcloud ni le `bindEnded` de SoundCloud n'y figurent : chacun
 * s'abonne à sa manière, dans sa propre mise en place.
 */
interface PlaybackWidget {
  play(): Promise<void>
  pause(): Promise<void>
  seek(seconds: number): Promise<unknown>
  getPosition(): Promise<number>
  getDuration(): Promise<number>
}

/** Le moteur en place, quel qu'il soit. Null tant qu'aucun n'est monté. */
function activeWidget(): PlaybackWidget | null {
  return soundcloudWidget ?? widget
}

/**
 * Reads the browser's transient activation. Both callers run within the originating
 * click's activation window, so this is a truthful answer to "did a real gesture ask for
 * this". Browsers without the API fall back to true.
 *
 * It gates *recording* the intent to play, not the eventual `play()` call — see
 * `awaitCloudcast`, which issues that one long after any transient activation has expired.
 */
function hasUserActivation(): boolean {
  const activation = navigator.userActivation
  return activation ? activation.isActive : true
}

/** Un mix qui s'enchaîne n'a pas de clic à montrer : c'est celui du premier mix qui vaut pour lui. */
function mayStart(): boolean {
  return playerStore.chained || hasUserActivation()
}

function onSound() {
  skips = 0
  clearTimeout(startTimer)
}

/**
 * Un mix qui jouait et que rien ne peut lire : on passe au suivant, sans quoi
 * le son s'arrêterait là. L'erreur reste à l'écran si aucun autre ne prend le
 * relais, ou si personne n'avait demandé à écouter.
 */
function onUnreadable() {
  widgetLoading.value = false
  const mix = playerStore.currentMix
  if (!mix || !playerStore.isPlaying || skips >= MAX_SKIPS) {
    playerStore.pause()
    return
  }
  skips += 1
  void playerStore.advance(mix.title)
}

function onWidgetProgress(position: number, total: number) {
  if (total && total !== duration.value) {
    duration.value = total
    playerStore.setDuration(total)
  }
  playerStore.setCurrentTime(position)
}

function onWidgetPlay() {
  widgetHasPlayed = true
  onSound()
  widgetLoading.value = false
  widgetError.value = ''
}

function onWidgetPause() {
  // Mixcloud emits `pause` while it is still wiring itself up; mirroring that would
  // cancel the click that started playback. Only follow it once sound has been heard.
  if (widgetHasPlayed) playerStore.pause()
}

function onWidgetError() {
  widgetError.value = "La lecture Mixcloud a échoué — le mix n'y est peut-être plus disponible."
  onUnreadable()
}

function teardownWidget() {
  widgetLoading.value = false
  if (widget) {
    widget.events.progress.off(onWidgetProgress)
    widget.events.play.off(onWidgetPlay)
    widget.events.pause.off(onWidgetPause)
    widget.events.ended.off(onEnded)
    widget.events.error.off(onWidgetError)
    widget = null
  }
  widgetLoaded = false
  widgetHasPlayed = false
  // `playWhenLoaded` is deliberately left alone: it records a user's intent, not a widget's
  // lifetime, and the mix-change watcher tears the old widget down *after* the click that
  // set it has already been seen.
  soundcloudWidget?.destroy()
  soundcloudWidget = null
}

/**
 * Waits for Mixcloud to answer `getDuration()` with a real number. That answer is the first
 * observable proof that the cloudcast itself has loaded, so it doubles as the cue to start
 * playing and as the source of the scrubber's range. A cloudcast that never loads — deleted,
 * made private — never answers, and the loop ends in a visible error rather than a dead bar.
 */
async function awaitCloudcast(owner: MixcloudWidget) {
  for (const delay of [0, 250, 500, 1000, 2000, 4000]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
    if (widget !== owner) return

    const total = await owner.getDuration().catch(() => 0)
    // Ownership has to be re-checked *after* this await, not only before it. A mix switch
    // can land while the call is in flight: this run then resumes into a world where its
    // widget was torn down, and every write below is module-level — `widgetLoaded`,
    // `duration`, `playWhenLoaded`, `widgetLoading`. The damaging one is `playWhenLoaded`,
    // which records the *new* mix's play intent; a stale run consuming it leaves the new
    // mix loaded, silent, and showing no error. Same shape as the shared ready timer:
    // every await is a place the world can change, so every await needs its own check.
    if (widget !== owner) return
    if (!total) continue

    widgetLoaded = true
    duration.value = total
    playerStore.setDuration(total)

    if (playWhenLoaded) {
      playWhenLoaded = false
      // This is NOT an in-gesture call, and nothing here should be written as though it
      // were. It runs from a promise chain, after a script fetch and up to ~7.75 s of
      // polling above; the click's transient activation expired long ago. What makes it
      // land is the iframe's `allow="autoplay"`, which delegates the autoplay permission
      // to Mixcloud's origin, and browsers grant that off *sticky* activation — "this
      // page has been interacted with at some point" — not off a live gesture.
      //
      // That is a policy, not a guarantee: a browser that insists on transient activation
      // drops this silently, and no error comes back. Hence `widgetLoading` stays true
      // here and is only cleared by the widget's own `play` event: the bar claims playback
      // once sound has demonstrably started, never merely because a play was requested.
      void Promise.resolve(owner.play()).catch(() => {})
    } else {
      widgetLoading.value = false
    }
    applyPendingSeek()
    return
  }

  if (widget !== owner) return
  widgetError.value = "Ce mix n'a pas pu être chargé depuis Mixcloud — il y a peut-être été retiré."
  onUnreadable()
}

/**
 * Is `mixId` still the mix this run is building for? Every await re-asks, so a fast mix
 * switch cannot leave two widgets alive.
 *
 * The question is asked about the mix *id*, never the cloudcast key. A key is not unique
 * across rows — two users can import the same public cloudcast — so a key comparison would
 * answer "yes, still current" after a switch between two mixes that happen to share one,
 * and this run would go on wiring itself to a frame that has since been replaced.
 */
function isCurrentMix(mixId: string): boolean {
  return playerStore.currentMix?.id === mixId
}

/**
 * Attend `ready`, ou le délai `WIDGET_READY_TIMEOUT_MS`, le premier des deux qui gagne.
 * Rend `true` si `ready` a gagné, `false` si le délai a expiré. Factorise la course
 * commune à `setupWidget` et `setupSoundcloud` — chaque appelant garde son propre
 * message d'échec, qui n'est pas le même selon le moteur.
 */
async function raceReady(ready: Promise<unknown>): Promise<boolean> {
  let readyTimer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      ready,
      new Promise<never>((_, reject) => {
        readyTimer = setTimeout(() => reject(new Error('ready timed out')), WIDGET_READY_TIMEOUT_MS)
      }),
    ])
    return true
  } catch {
    return false
  } finally {
    clearTimeout(readyTimer)
  }
}

/**
 * Builds the widget for the mix `mixId`, whose cloudcast is `key`.
 *
 * The order below is not incidental. `PlayerWidget()` completes its handshake by catching the
 * message the iframe posts once it has loaded; a widget built after that message has already
 * gone by never resolves `ready`. So the iframe is rendered blank, the script is fetched, the
 * widget is built on the empty frame, and only then is the feed URL assigned.
 */
async function setupWidget(mixId: string, key: string) {
  teardownWidget()
  widgetLoading.value = true

  // The iframe is rendered by `v-if` on the same tick the mix changed, and keyed on the mix
  // id, so this is a pristine element with no src yet.
  await nextTick()
  const frame = mixcloudFrame.value
  if (!frame || !isCurrentMix(mixId)) return

  let api
  try {
    api = await loadMixcloudWidgetApi()
  } catch {
    if (!isCurrentMix(mixId)) return
    widgetError.value = "Le lecteur Mixcloud n'a pas pu être chargé."
    onUnreadable()
    return
  }
  if (!isCurrentMix(mixId)) return

  const created = api.PlayerWidget(frame)
  frame.src = mixcloudIframeSrc(key)

  // The timeout handle used to be module-level once, which meant concurrent runs shared
  // one slot: a run that finished first cleared whatever timer the run after it had just
  // armed, and that later run — the current one — then waited on a `ready` that would
  // never resolve, with nothing left to reject it. A dead cloudcast reported no error at
  // all, and the bar sat at 0:00 forever. `raceReady` keeps its timer local to each call.
  const ready = await raceReady(created.ready)
  if (!ready) {
    if (!isCurrentMix(mixId)) return
    widgetError.value = 'Ce mix est introuvable sur Mixcloud — il a peut-être été retiré.'
    onUnreadable()
    return
  }
  if (!isCurrentMix(mixId)) return

  widget = created
  created.events.progress.on(onWidgetProgress)
  created.events.play.on(onWidgetPlay)
  created.events.pause.on(onWidgetPause)
  created.events.ended.on(onEnded)
  created.events.error.on(onWidgetError)

  await awaitCloudcast(created)
}

function onSoundcloudRefusal() {
  widgetError.value =
    'Ce mix ne peut pas être lu ici — SoundCloud en interdit peut-être l’intégration.'
  onUnreadable()
}

/** Le pendant SoundCloud de `setupWidget`. Même forme, mêmes gardes. */
async function setupSoundcloud(mixId: string, pageUrl: string) {
  teardownWidget()
  widgetLoading.value = true

  await nextTick()
  const frame = soundcloudFrame.value
  if (!frame || !isCurrentMix(mixId)) return

  let api
  try {
    api = await loadSoundcloudWidgetApi()
  } catch {
    if (!isCurrentMix(mixId)) return
    widgetError.value = "Le lecteur SoundCloud n'a pas pu être chargé."
    onUnreadable()
    return
  }
  if (!isCurrentMix(mixId)) return

  // Ordre inverse de `setupWidget` : ici le `src` est assigné avant que le
  // widget ne soit construit. Le widget SoundCloud s'accroche à la frame par
  // référence DOM (`Widget(frame)`), pas à un message de handshake initial
  // qu'il faudrait intercepter avant qu'il ne passe — construire le widget
  // après avoir lancé le chargement du script ne rate donc aucun événement.
  frame.src = soundcloudIframeSrc(pageUrl)
  const created = createSoundcloudWidget(api, frame)

  const ready = await raceReady(created.ready)
  if (!ready) {
    if (!isCurrentMix(mixId)) return
    // Une piste dont l'ayant droit a désactivé l'intégration n'annonce jamais
    // `ready` : c'est le seul échec qui survient après un import réussi.
    onSoundcloudRefusal()
    return
  }
  // Un changement de mix pendant l'attente de `ready` a pu réveiller cette exécution
  // après coup : sans cette garde, `soundcloudWidget` serait réassigné au widget du
  // mix précédent, écrasant la durée affichée et pouvant relancer sa lecture.
  if (!isCurrentMix(mixId)) return

  soundcloudWidget = created
  widgetLoaded = true
  widgetLoading.value = false

  created.bindEnded(() => onEnded())
  created.bindError(onSoundcloudRefusal)
  created.bindProgress((position) => playerStore.setCurrentTime(position))
  // Éteint le chargement au départ effectif du son, y compris après une pause
  // puis une relance — `bindEnded`/`bindProgress` n'y suffisent pas seuls.
  created.bindPlay(onWidgetPlay)
  // Rien n'oblige à connaître la durée pour lancer la lecture demandée : ce
  // départ ne doit pas attendre `getDuration`, qui peut ne jamais rappeler.
  if (playWhenLoaded) void created.play()
  const total = await created.getDuration()
  // Même raison qu'au-dessus : `getDuration` est un autre point de suspension.
  // On écrit `duration` seulement après cette garde, pour qu'une exécution
  // périmée n'écrase pas la durée du mix courant.
  if (!isCurrentMix(mixId)) return
  duration.value = total
  playerStore.setDuration(total)
  applyPendingSeek()
}

// --- Shared transport -----------------------------------------------------

/**
 * On R2 the object is either there or it is not, so this never fired. With a
 * remote source, a file that has moved or gone is the ordinary case — and
 * without this the bar sits at 0:00 saying nothing, which is exactly what the
 * Mixcloud path takes such care to avoid.
 */
function onAudioError() {
  // A `src` cleared between mixes makes the element fire `error` on an empty
  // source; there is nothing broken to report in that case.
  if (!audioSrc.value) return

  audioError.value =
    playerStore.currentMix?.sourceType === 'remote'
      ? 'La source de ce mix ne répond plus — elle a peut-être été retirée.'
      : 'Ce fichier audio est illisible.'
  onUnreadable()
}

function applyPendingSeek() {
  const seconds = playerStore.pendingSeekSec
  if (seconds == null) return

  const engine = activeWidget()
  if (engine && widgetLoaded) {
    void Promise.resolve(engine.seek(seconds)).catch(() => {})
  } else if (audioEl.value) {
    audioEl.value.currentTime = seconds
  } else {
    return
  }

  playerStore.setCurrentTime(seconds)
  playerStore.clearPendingSeek()
}

watch(
  () => playerStore.currentMix?.id,
  () => {
    duration.value = 0
    widgetError.value = ''
    audioError.value = ''
    teardownWidget()

    clearTimeout(startTimer)
    clearTimeout(noticeTimer)
    if (playerStore.skipped.length) {
      noticeTimer = setTimeout(() => playerStore.clearSkipped(), SKIP_NOTICE_MS)
    }
    if (playerStore.chained) {
      startTimer = setTimeout(() => playerStore.pause(), CHAINED_START_TIMEOUT_MS)
    }

    if (playerStore.currentMix) {
      void playerStore.prepareNext()
      apiClient.post(`/mixes/${playerStore.currentMix.id}/play`).catch(() => {})
    }

    // Switching mixes while already playing never re-fires the `isPlaying` watcher, so the
    // gesture that asked for the new mix is recorded here instead. This watcher runs on the
    // scheduler tick that follows the click, well inside the browser's transient activation
    // window, so `hasUserActivation()` is still a truthful reading.
    playWhenLoaded = playerStore.isPlaying && mayStart()

    // First use of a Mixcloud-hosted mix is what pulls the widget script down.
    const mix = playerStore.currentMix
    if (mix?.sourceType === 'mixcloud' && mix.sourceRef) void setupWidget(mix.id, mix.sourceRef)
    if (mix?.sourceType === 'soundcloud' && mix.sourceRef)
      void setupSoundcloud(mix.id, mix.sourceRef)
    if (hasNoSource.value) onUnreadable()
  },
)

watch(
  () => playerStore.pendingSeekSec,
  (seconds) => {
    if (seconds == null) return
    // Seek right away when the backend is ready for it; otherwise `onLoadedMetadata`
    // (audio) or `awaitCloudcast` (Mixcloud) picks the pending seek up on arrival.
    const engine = activeWidget()
    if (engine && widgetLoaded) {
      applyPendingSeek()
    } else if (audioEl.value && audioEl.value.readyState >= 1) {
      applyPendingSeek()
    }
  },
)

watch(
  () => playerStore.isPlaying,
  (isPlaying) => {
    // Élargi à SoundCloud : sans ce `||`, ce watcher ne pilote plus jamais play/pause
    // pour ce moteur une fois le widget monté, faute de <audio> pour prendre le relais.
    if (mixcloudRef.value || soundcloudRef.value) {
      if (!isPlaying) {
        playWhenLoaded = false
        // Whatever was still coming up, the user has stopped asking for it. Dropping the
        // loading state here is also the escape hatch from a widget that never emits
        // `play`: the pause button always ends the claim that something is starting.
        widgetLoading.value = false
        const engine = activeWidget()
        if (engine) void Promise.resolve(engine.pause()).catch(() => {})
        return
      }
      // Only a real gesture, or the mix before this one, may record an intent to play. The
      // call this eventually leads to is not itself in-gesture — `awaitCloudcast` explains why it lands anyway.
      if (!mayStart()) return
      const engine = activeWidget()
      if (engine && widgetLoaded) void Promise.resolve(engine.play()).catch(() => {})
      else playWhenLoaded = true
      // Either way, sound has not started yet: the bar says "loading" until `play` arrives.
      widgetLoading.value = true
      return
    }

    if (!audioEl.value) return
    if (isPlaying) {
      audioEl.value.play().catch(() => {})
    } else {
      audioEl.value.pause()
    }
  },
  // Runs inside the call stack of the click that flipped the store, so the browser still
  // sees a live user activation. A `pre` flush would defer it to a scheduler microtask.
  { flush: 'sync' },
)

onBeforeUnmount(() => {
  clearTimeout(startTimer)
  clearTimeout(noticeTimer)
  teardownWidget()
})

function onTimeUpdate() {
  if (audioEl.value) playerStore.setCurrentTime(audioEl.value.currentTime)
}

function onLoadedMetadata() {
  if (!audioEl.value) return
  duration.value = audioEl.value.duration
  playerStore.setDuration(audioEl.value.duration)
  applyPendingSeek()
}

function onSeek(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  const engine = activeWidget()
  if (engine) {
    void Promise.resolve(engine.seek(value)).catch(() => {})
    playerStore.setCurrentTime(value)
  } else if (audioEl.value) {
    audioEl.value.currentTime = value
    playerStore.setCurrentTime(value)
  }
}

function onEnded() {
  void playerStore.advance()
}
</script>

<template>
  <!--
    Fixée sur le site, dans le flux à l'intérieur d'un cadre.

    Un cadre de deux cents pixels n'a pas de « bas de fenêtre » distinct du bas
    du contenu : la barre y est simplement le dernier élément de la colonne, et
    `App.vue` lui donne la place qu'il faut sans avoir à deviner sa hauteur.
  -->
  <div
    v-if="playerStore.currentMix"
    class="bg-black text-white"
    :class="enCadre ? 'shrink-0' : 'fixed inset-x-0 bottom-0 z-40'"
  >
    <!--
      Exactly one backend is mounted at a time. The Mixcloud widget is an iframe whose
      interior cannot be styled from here, so it is hidden and driven by the controls below.
    -->
    <!--
      Keyed on the mix id, not on the cloudcast key: two rows can carry the same key —
      nothing stops two users importing the same public cloudcast — and a shared key would
      leave Vue patching the existing iframe rather than replacing it, so the switch would
      depend on reassigning `src` re-navigating the frame. The id is unique, so every mix
      change hands `setupWidget` a fresh, blank element, which is what it expects.
    -->
    <iframe
      v-if="mixcloudRef"
      :key="playerStore.currentMix.id"
      ref="mixcloudFrame"
      title="Lecteur Mixcloud"
      aria-hidden="true"
      tabindex="-1"
      allow="autoplay"
      class="pointer-events-none absolute h-px w-px border-0 opacity-0"
    ></iframe>
    <iframe
      v-else-if="soundcloudRef"
      :key="playerStore.currentMix.id"
      ref="soundcloudFrame"
      title="Lecteur SoundCloud"
      aria-hidden="true"
      tabindex="-1"
      allow="autoplay"
      class="pointer-events-none absolute h-px w-px border-0 opacity-0"
    ></iframe>
    <!--
      `autoplay` LIÉ à l'état, et non posé en dur.

      C'est lui qui démarre la lecture au premier montage : le watcher sur
      `isPlaying` court avant que l'élément n'existe, il ne peut donc rien
      lancer ce coup-là. En dur, en revanche, il lançait AUSSI les cas où
      personne n'avait demandé à écouter — un lecteur intégré, qui pose son mix
      avec `load` sans le jouer, se mettait à sonner tout seul chez son hôte, et
      dans l'aperçu du menu de partage par-dessus le marché.

      Lié, le comportement du site est inchangé — `play()` passe `isPlaying` à
      vrai avant que l'élément ne se monte — et le silence de l'intégration est
      garanti par la même expression.
    -->
    <audio
      v-else-if="audioSrc"
      ref="audioEl"
      :src="audioSrc"
      :autoplay="playerStore.isPlaying"
      @timeupdate="onTimeUpdate"
      @loadedmetadata="onLoadedMetadata"
      @playing="onSound"
      @ended="onEnded"
      @error="onAudioError"
    />

    <p
      v-if="playbackError"
      role="alert"
      class="bg-tambouille-accent px-4 py-2 text-sm text-tambouille-ink-on-accent"
    >
      {{ playbackError }}
    </p>
    <p
      v-else-if="playerStore.skipped.length"
      role="status"
      class="bg-tambouille-accent px-4 py-2 text-sm text-tambouille-ink-on-accent"
    >
      Illisible, donc passé : {{ playerStore.skipped.join(', ') }}
    </p>

    <div class="mx-auto flex max-w-7xl items-center gap-5 px-4 py-3">
      <!-- Pas de vignette dans une intégration : le lecteur intégré montre déjà
           la pochette en grand juste au-dessus, et la répéter en 48 pixels ne
           ferait que prendre la largeur qui manque au titre. -->
      <template v-if="!enCadre">
        <img
          :src="coverSrc(playerStore.currentMix.coverUrl)"
          loading="lazy"
          decoding="async"
          class="h-12 w-12 shrink-0 rounded-none object-cover"
          alt=""
        />
      </template>

      <!--
        While the Mixcloud widget is still coming up, the button shows a spinner rather
        than a pause icon: the store says "playing" from the click onwards, but nothing is
        audible until the widget answers, and a pause icon over silence is a lie. It stays
        clickable throughout — pausing is how the user calls off a load that drags.
      -->
      <button
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-none bg-tambouille-accent text-tambouille-ink-on-accent hover:bg-tambouille-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="!canPlay"
        :aria-label="widgetLoading ? 'Chargement' : playerStore.isPlaying ? 'Pause' : 'Lecture'"
        @click="playerStore.toggle()"
      >
        <svg
          v-if="widgetLoading"
          viewBox="0 0 24 24"
          class="h-5 w-5 animate-spin"
          aria-hidden="true"
        >
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            opacity="0.3"
          />
          <path
            d="M21 12a9 9 0 0 0-9-9"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
          />
        </svg>
        <svg
          v-else-if="!playerStore.isPlaying"
          viewBox="0 0 24 24"
          class="ml-0.5 h-5 w-5 fill-current"
          aria-hidden="true"
        >
          <path d="M8 5v14l11-7z" />
        </svg>
        <svg v-else viewBox="0 0 24 24" class="h-5 w-5 fill-current" aria-hidden="true">
          <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
        </svg>
      </button>

      <button
        v-if="playerStore.nextMix"
        type="button"
        class="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center text-white hover:bg-white/15"
        :aria-label="`Mix suivant : ${playerStore.nextMix.title}`"
        title="Mix suivant"
        @click="playerStore.advance()"
      >
        <svg viewBox="0 0 24 24" class="h-6 w-6 fill-current" aria-hidden="true">
          <path d="M6 18l8.5-6L6 6zM16 6h2v12h-2z" />
        </svg>
      </button>

      <div class="min-w-0 flex-1">
        <div class="flex items-baseline justify-between gap-3">
          <RouterLink
            :to="mixRoute(playerStore.currentMix)"
            :target="cibleDesLiens"
            :rel="cibleDesLiens && 'noopener'"
            class="truncate font-display text-sm font-bold text-white hover:underline"
          >
            {{ playerStore.currentMix.title }}
          </RouterLink>
          <!-- "0:00 / 0:00" during the load reads as a stalled player; say what is happening. -->
          <span class="shrink-0 text-xs text-neutral-400 tabular-nums">
            <template v-if="widgetLoading">Chargement…</template>
            <template v-else>
              {{ formatTime(playerStore.currentTime) }} / {{ formatTime(duration) }}
            </template>
          </span>
        </div>

        <div class="flex items-baseline gap-1.5 truncate text-xs text-neutral-400">
          <span v-if="credit.secondary">{{ credit.primary }} — </span>
          <RouterLink
            :to="{ name: 'profile', params: { username: playerStore.currentMix.user.username } }"
            :target="cibleDesLiens"
            :rel="cibleDesLiens && 'noopener'"
            class="hover:underline"
          >
            {{ credit.secondary ?? credit.primary }}
          </RouterLink>
          <!-- Un morceau sans aucun des deux noms n'a rien à annoncer : la
               barre garde le titre du mix, sans point médian orphelin. -->
          <template v-if="currentTrack && (currentTrack.artist || currentTrack.title)">
            <span>·</span>
            <span class="truncate text-white">
              {{
                currentTrack.artist && currentTrack.title
                  ? `${currentTrack.artist} – ${currentTrack.title}`
                  : currentTrack.title || currentTrack.artist
              }}
            </span>
          </template>
        </div>

        <p
          v-if="playerStore.nextMix"
          class="hidden truncate text-xs text-neutral-400 sm:block"
          data-test="a-suivre"
        >
          À suivre : {{ playerStore.nextMix.title }}
        </p>

        <input
          type="range"
          class="player-seek mt-2 h-1 w-full cursor-pointer accent-white disabled:cursor-not-allowed disabled:opacity-40"
          min="0"
          :max="duration || 0"
          :value="playerStore.currentTime"
          :disabled="!canPlay || widgetLoading"
          @input="onSeek"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
/*
 * La barre de progression de la maquette est un filet de 4 px : piste grise,
 * partie lue en blanc, curseur carré. `accent-color` seul donne une piste
 * arrondie et un curseur rond, alors on redessine les deux.
 */
.player-seek {
  appearance: none;
  background: #555;
  height: 4px;
}

.player-seek::-webkit-slider-thumb {
  appearance: none;
  width: 4px;
  height: 14px;
  background: #fff;
  border: 0;
  border-radius: 0;
}

.player-seek::-moz-range-thumb {
  width: 4px;
  height: 14px;
  background: #fff;
  border: 0;
  border-radius: 0;
}

.player-seek::-moz-range-progress {
  background: #fff;
  height: 4px;
}
</style>
