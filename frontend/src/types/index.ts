import type { FourneeLayout } from '@/utils/fournee'

export interface AuthorSummary {
  id: string
  username: string
  displayName: string
  avatarUrl: string | null
}

export interface TracklistEntry {
  id: string
  artist: string
  title: string
  timecodeSec: number
}

export interface CommentReply {
  id: string
  body: string
  createdAt: string
  userId: string
  user: AuthorSummary
}

export interface Comment {
  id: string
  body: string
  timecodeSec: number
  createdAt: string
  userId: string
  user: AuthorSummary
  replies: CommentReply[]
}

export interface Mix {
  id: string
  title: string
  /** Le titre rendu passable dans une URL. Figé à la création : un titre corrigé ne casse pas les liens. */
  slug: string
  description: string | null
  /** Le nom de l'artiste. Null sur les mix déposés à la main et sur les anciens. */
  artist: string | null
  /** R2 object key. Null when the audio lives elsewhere. */
  audioUrl: string | null
  /** `'mixcloud' | 'remote'`. Null when the audio is on R2. */
  sourceType: string | null
  /** Cloudcast key, or a directly playable audio URL. Null when the audio is on R2. */
  sourceRef: string | null
  /** La page où la source publie ce mix — l'émission, l'épisode. Distincte de
   *  `sourceRef`, qui ne désigne que le fichier : d'un mp3 nu on ne remonte pas
   *  toujours à sa page. Null quand elle n'a pas pu être retrouvée. */
  sourcePageUrl: string | null
  coverUrl: string | null
  durationSec: number | null
  playsCount: number
  favoritesCount: number
  commentsCount: number
  isFavorited: boolean
  /** Écouté par le compte connecté depuis moins de 24 heures. Toujours faux pour un visiteur. */
  isListened: boolean
  tags: string[]
  tracklist: TracklistEntry[]
  createdAt: string
  /** Le jour où l'épisode est paru chez sa source, ou celui du dépôt. */
  publishedAt: string
  /** La playlist par date où son titulaire l'a rangé : l'émission dont il est un épisode. */
  playlist: PlaylistRef | null
  updatedAt: string
  userId: string
  user: AuthorSummary
}

export interface MixListResponse {
  items: Mix[]
  total: number
  page: number
  limit: number
  totalPages: number
}

/** Un dépôt : les mix d'un même jour, d'un même compte et d'une même émission. */
export interface Arrival {
  count: number
  /** Le plus récent du groupe. */
  mix: Mix
}

export interface UserListResponse {
  items: AuthorSummary[]
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface UserProfile {
  id: string
  username: string
  displayName: string
  bio: string | null
  avatarUrl: string | null
  coverUrl: string | null
  createdAt: string
  mixesCount: number
  /** Somme des durées connues de tous ses mix, en secondes — pas seulement ceux affichés. */
  totalDurationSec: number
  /** Ses deux tags les plus portés, calculés sur tout son catalogue. */
  topTags: string[]
  followersCount: number
  followingCount: number
  isFollowing: boolean
}

/** De quoi désigner une playlist dans un menu, ou sous un mix. */
export interface PlaylistRef {
  id: string
  title: string
  slug: string
}

/** `manual` : l'ordre choisi par le titulaire. `date` : du plus récemment paru au plus ancien. */
export type PlaylistOrder = 'manual' | 'date'

export interface PlaylistSummary extends PlaylistRef {
  description: string | null
  /** Sa pochette à elle, si elle en a une. Pour l'afficher, voir `coverUrls`. */
  coverUrl: string | null
  /** Sa pochette seule, ou celles de ses premiers mix pour la mosaïque. Peut être vide. */
  coverUrls: string[]
  order: PlaylistOrder
  createdAt: string
  updatedAt: string
  userId: string
  user: AuthorSummary
  mixesCount: number
  followersCount: number
  /** Only present on GET /playlists/me?mixId=. */
  containsMix?: boolean
}

/** Une playlist sur sa page. Ses mix se demandent à part, page par page. */
export interface Playlist extends PlaylistSummary {
  isFollowing: boolean
  source: PlaylistSource | null
}

/** L'endroit d'où viennent les épisodes importés automatiquement. */
export interface PlaylistSource {
  label: string
  url: string
  /** Les deux suivants ne sont rendus qu'au titulaire. */
  fetchedAt?: string
  lastError?: string | null
}

export interface PlaylistListResponse {
  items: PlaylistSummary[]
  total: number
  page: number
  limit: number
  totalPages: number
}

/** La playlist suivie qui amène un mix dans « Chez tes abonnements ». */
export type PlaylistVia = PlaylistRef & { user: Pick<AuthorSummary, 'username'> }

/** Un mix du fil des abonnements. `via` est nul quand c'est son compte qu'on suit. */
export type FollowedMix = Mix & { via: PlaylistVia | null }

export interface AuthUser {
  id: string
  email: string
  username: string | null
  displayName: string
  bio: string | null
  avatarUrl: string | null
  createdAt: string
  hasPassword: boolean
  /** Whether a Google account is attached. The identifier itself is never sent. */
  hasGoogle: boolean
  /** Idem pour la carte de membre du club : jamais le sujet, seulement s'il y en a une. */
  hasKeycloak: boolean
  /** Le droit de gérer les fournées. Le site masque seulement : c'est l'API qui protège. */
  isAdmin: boolean
  /**
   * Le pseudo forum lié, vu du titulaire lui-même. Absent de `UserProfile`
   * (rendu par `getPublicProfile`) : ce champ-là part vers n'importe quel
   * visiteur du profil, alors que ce paquet-ci ne part que vers le titulaire
   * de la session.
   */
  incongruesUsername: string | null
  /**
   * Le jeton en attente de vérification, à recopier dans un message du
   * forum. Absent (`undefined`) tant qu'aucune demande n'a été faite ; remis
   * à `null` par le serveur une fois la preuve trouvée, pour qu'un jeton
   * déjà consommé ne reste pas affiché comme s'il attendait toujours d'être
   * publié.
   */
  incongruesToken?: string | null
  /**
   * Distinct de la simple présence d'un pseudo : seule cette valeur dit si
   * la preuve de possession a été apportée, et donc si la synchronisation
   * publie déjà les mix du titulaire.
   */
  incongruesVerified?: boolean
}

export interface AuthResponse {
  accessToken: string
  user: AuthUser
}

/** Une entrée d'une collection — compte Mixcloud, item Archive.org, flux RSS —
 *  parmi lesquelles il reste à choisir. `ref` est opaque et repart telle quelle. */
export interface SourceItem {
  ref: string
  title: string
  durationSec?: number
  coverUrl?: string
  publishedAt?: string
}

/** De quoi préremplir le formulaire à partir d'une entrée de source. */
export interface MixImport {
  title: string
  description: string
  tags: string[]
  artist?: string
  coverSourceUrl?: string
  durationSec?: number
  tracklist: { artist: string; title: string; timecodeSec: number }[]
  sourceType: 'mixcloud' | 'remote' | 'soundcloud'
  sourceRef: string
  sourceLabel: string
  sourcePageUrl?: string
  /** L'adresse ci-dessus est celle d'une liste, un flux par exemple : elle ne désigne pas ce mix. */
  sourcePageIsList?: boolean
  /** La date de parution, quand la source la donne. */
  publishedAt?: string
}

/** Un corps JSON ne se filtre pas comme une union TypeScript : les deux issues
 *  de `POST /imports/resolve` sont donc discriminées explicitement. */
export type ResolveResponse =
  { kind: 'mix'; mix: MixImport } | { kind: 'list'; items: SourceItem[] }

/**
 * Une fournée : la sélection éditoriale mise en avant sur la home. Le gabarit
 * (maquette 3e) impose ce qui ne change jamais — un numéro, une période, un
 * titre de trois mots, trois phrases, une durée cumulée et le nom de qui a
 * choisi. Le reste est laissé libre.
 *
 * L'API ne rend que ce que le bandeau affiche, et jamais moins de trois mix.
 * L'aperçu de l'éditeur, lui, peut n'en avoir encore aucun.
 */
export interface Fournee {
  /** Le gabarit de mise en page. */
  layout: FourneeLayout
  /** Affiché « LA FOURNÉE N°18 ». */
  number: number
  /** Période libre, rendue en capitales : « TOUT L'HIVER ». */
  period: string
  /** Trois mots au maximum. */
  title: string
  /** Trois phrases, pas quatre. */
  intro: string
  /**
   * La couleur de saison, en hexadécimal (`#2D5FA8`). Le bandeau est le seul
   * endroit du site où une couleur hors palette maison est autorisée : elle ne
   * doit déborder sur aucun autre bloc de la page.
   */
  color: string
  /**
   * Bascule le bandeau en fond noir, la couleur ne servant plus que d'accent —
   * la variante 3c du gabarit. C'est un choix éditorial et non un repli
   * technique : sur l'aplat de saison, l'encre est choisie automatiquement et
   * tient toujours le seuil de 4,5:1.
   */
  inverted?: boolean
  /** Qui a choisi — un pseudo, ou « la rédaction ». */
  curator: string
  /**
   * Les mix retenus, dans l'ordre d'affichage. Le gabarit en fixe le nombre
   * (`MIXES_BY_LAYOUT`) ; un mix supprimé depuis la publication manque ici.
   */
  mixes: Mix[]
}

export type FourneeStatus = 'draft' | 'published' | 'paused'

/** La fournée telle que l'administration la lit. Un brouillon peut être incomplet. */
export interface AdminFournee extends Fournee {
  id: string
  status: FourneeStatus
  /** Des jours sans heure, `AAAA-MM-JJ`. */
  startsOn: string | null
  endsOn: string | null
}

export interface VeilleItem {
  title: string
  pageUrl: string
  coverUrl?: string
  publishedAt?: string
  sourceLabel: string
}

export interface VeilleSource {
  id: string
  label: string
  url: string
  /** Présent seulement pour le titulaire du profil : un visiteur ne voit jamais les erreurs des autres. */
  lastError?: string
}

export interface VeilleFeed {
  sources: VeilleSource[]
  items: VeilleItem[]
}
