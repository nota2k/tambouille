import { defineStore } from 'pinia'
import { apiClient } from '@/api/client'
import type { Mix } from '@/types'

/** La liste d'où vient un mix, pour que la lecture y continue. */
export interface MixList {
  mixes: Mix[]
  /**
   * La page suivante d'une liste paginée, ou null à la fin. `step` compte les
   * pages déjà demandées depuis le lancement : la même suite sert à plusieurs clics.
   */
  more?: (step: number) => Promise<Mix[] | null>
  /** Faux chez un hôte : rien ne s'y ajoute après le dernier mix. Vrai par défaut. */
  endless?: boolean
}

interface PlayerState {
  currentMix: Mix | null
  isPlaying: boolean
  /** Seconds to seek to once the audio element is ready; consumed and cleared by PlayerBar. */
  pendingSeekSec: number | null
  /** Live playback position in seconds, kept in sync by PlayerBar on every `timeupdate`. */
  currentTime: number
  /** Total duration in seconds, set by PlayerBar on `loadedmetadata`. */
  duration: number
  /** Les mix qui suivent. Le premier est celui que la barre annonce. */
  queue: Mix[]
  more: MixList['more'] | null
  step: number
  endless: boolean
  /** Ce qui a déjà joué depuis le dernier lancement : ni page décalée, ni hasard ne le resservent. */
  played: string[]
  /** Vrai quand le mix est parti seul : aucun clic récent ne l'accompagne. */
  chained: boolean
  /** Les titres des mix illisibles passés d'affilée pour arriver au mix en cours. */
  skipped: string[]
  /** Vrai pendant que le lecteur, arrivé au bout d'un mix, cherche le suivant. */
  awaitingNext: boolean
  /** Change à chaque lancement : une réponse tardive reconnaît qu'elle n'a plus d'objet. */
  launch: number
}

const RANDOM_DRAWS = 3
/** Passé ce délai, un serveur muet vaut une absence de suite : mieux vaut « Pause » qu'un silence. */
const NEXT_TIMEOUT_MS = 15000

let launches = 0
let pending: { launch: number; done: Promise<void> } | null = null

export const usePlayerStore = defineStore('player', {
  state: (): PlayerState => ({
    currentMix: null,
    isPlaying: false,
    pendingSeekSec: null,
    currentTime: 0,
    duration: 0,
    queue: [],
    more: null,
    step: 0,
    endless: true,
    played: [],
    chained: false,
    skipped: [],
    awaitingNext: false,
    launch: 0,
  }),

  getters: {
    nextMix: (state): Mix | null => state.queue[0] ?? null,
  },

  actions: {
    /** Pose un mix dans la barre, sans toucher à ce qui le suit. */
    setCurrent(mix: Mix) {
      this.currentMix = mix
      this.pendingSeekSec = null
      this.currentTime = 0
      this.duration = 0
      this.played.push(mix.id)
    },

    /** Un mix choisi par l'auditeur : la suite repart de la liste d'où il vient. */
    start(mix: Mix, list?: MixList) {
      const mixes = list?.mixes ?? []
      const index = mixes.findIndex(({ id }) => id === mix.id)
      this.launch = ++launches
      this.queue = index < 0 ? [] : mixes.slice(index + 1)
      this.more = list?.more ?? null
      this.step = 0
      this.endless = list?.endless ?? true
      this.played = []
      this.chained = false
      this.skipped = []
      this.awaitingNext = false
      this.setCurrent(mix)
    },

    /**
     * Met un mix dans la barre sans le lancer.
     *
     * Ce que fait un lecteur intégré à l'ouverture : il s'affiche, prêt, et
     * attend le clic. `play` ne conviendrait pas — il annoncerait une lecture
     * que ni le navigateur ni la politesse n'autorisent dans le cadre du site
     * de quelqu'un d'autre. Sans suite, la lecture s'y arrête à la fin du mix.
     */
    load(mix: Mix, list: MixList = { mixes: [], endless: false }) {
      if (this.currentMix?.id === mix.id) return
      this.start(mix, list)
      this.isPlaying = false
    },

    play(mix: Mix, list?: MixList) {
      if (this.currentMix?.id !== mix.id) this.start(mix, list)
      this.isPlaying = true
    },

    /** Plays the given mix starting at a specific timecode (used by tracklist entries and comments). */
    playAt(mix: Mix, seconds: number, list?: MixList) {
      if (this.currentMix?.id !== mix.id) this.start(mix, list)
      this.pendingSeekSec = seconds
      this.isPlaying = true
    },

    /**
     * Passe au mix suivant, et s'arrête s'il n'y en a pas. `skipped` nomme le
     * mix illisible que l'on quitte.
     */
    async advance(skipped: string | null = null) {
      if (this.awaitingNext) return
      const { launch } = this
      if (!this.queue.length) {
        this.awaitingNext = true
        await this.prepareNextInTime()
        // L'auditeur a lancé autre chose, ou s'est servi du bouton : c'est lui qui décide.
        if (launch !== this.launch || !this.awaitingNext) return
        this.awaitingNext = false
      }

      const mix = this.queue.shift()
      if (!mix) {
        this.pause()
        return
      }
      this.chained = true
      this.skipped = skipped === null ? [] : [...this.skipped, skipped]
      this.setCurrent(mix)
      this.isPlaying = true
    },

    /**
     * Trouve le mix suivant d'avance, dès que le dernier connu commence : à la
     * fin, il part sans attendre le réseau.
     */
    prepareNext(): Promise<void> {
      if (this.queue.length) return Promise.resolve()
      if (pending?.launch === this.launch) return pending.done

      const { launch } = this
      const done = this.findNext().finally(() => {
        if (pending?.launch === launch) pending = null
      })
      pending = { launch, done }
      return done
    },

    async prepareNextInTime() {
      let timer: ReturnType<typeof setTimeout> | undefined
      const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, NEXT_TIMEOUT_MS)))
      await Promise.race([this.prepareNext(), late])
      clearTimeout(timer)
    },

    /** La suite de la liste, puis le hasard. Un échec du réseau laisse la file vide. */
    async findNext() {
      const { launch } = this
      if (this.more) {
        const mixes = await this.more(this.step).catch(() => null)
        if (launch !== this.launch) return
        this.step += 1
        // Un ajout entre deux pages décale la liste : un mix déjà joué reviendrait.
        this.queue = (mixes ?? []).filter(({ id }) => !this.played.includes(id))
        if (this.queue.length) return
        // Une page sans rien de neuf vaut une fin : en redemander pourrait ne jamais finir.
        this.more = null
      }
      if (!this.endless) return

      let found: Mix | null = null
      for (let draw = 0; draw < RANDOM_DRAWS; draw++) {
        found = await apiClient
          .get<{ mix: Mix | null }>('/mixes/random')
          .then(({ data }) => data.mix)
          .catch(() => null)
        if (launch !== this.launch) return
        if (!found || !this.played.includes(found.id)) break
      }
      if (found && found.id !== this.currentMix?.id) this.queue = [found]
    },

    clearSkipped() {
      this.skipped = []
    },

    clearPendingSeek() {
      this.pendingSeekSec = null
    },

    setCurrentTime(seconds: number) {
      this.currentTime = seconds
    },

    setDuration(seconds: number) {
      this.duration = seconds
    },

    /** Le bouton de l'auditeur. Un widget, lui, passe par `pause` : il s'arrête souvent avant la fin. */
    toggle() {
      this.awaitingNext = false
      if (this.currentMix) {
        this.isPlaying = !this.isPlaying
      }
    },

    pause() {
      this.isPlaying = false
    },
  },
})
