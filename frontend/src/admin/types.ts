import type { AuthorSummary, Mix } from '@/types'

/** Ce que rendent les routes `/admin/*`. Les dates y sont des textes ISO. */

export interface Page<T> {
  items: T[]
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface AdminUserRow {
  id: string
  /** `null` tant que l'inscription n'est pas achevée. */
  username: string | null
  displayName: string
  email: string
  avatarUrl: string | null
  isAdmin: boolean
  createdAt: string
  mixesCount: number
}

export interface AdminUser extends AdminUserRow {
  bio: string | null
  coverUrl: string | null
  signIn: ('password' | 'google' | 'member-card')[]
  playlistsCount: number
  commentsCount: number
  /** Ce qui partirait avec le compte. */
  deletion: {
    mixes: number
    playlists: number
    /** Ceux des autres sur ses mix compris. */
    comments: number
    /** Les numéros des fournées qui citent un de ses mix. */
    fournees: number[]
  }
}

export interface AdminUserChanges {
  displayName?: string
  bio?: string
  removeAvatar?: true
  removeCover?: true
}

export interface AdminMixRow {
  id: string
  title: string
  slug: string
  artist: string | null
  coverUrl: string | null
  /** La plateforme d'où le mix est lu ; `null` pour un fichier de Tambouille. */
  sourceType: string | null
  playsCount: number
  createdAt: string
  user: { id: string; username: string | null; displayName: string }
}

/** La fiche d'un mix : celle du site, et les fournées qui le citent. */
export interface AdminMix extends Omit<Mix, 'user'> {
  /** `username` : `null` tant que l'inscription n'est pas achevée. */
  user: Omit<AuthorSummary, 'username'> & { username: string | null }
  fournees: number[]
}

interface Count {
  total: number
  /** Les ajouts des 30 derniers jours. */
  recent: number
}

export interface AdminStats {
  asOf: string
  totals: {
    users: Count
    mixes: Count
    playlists: Count
    comments: Count
    favorites: Count
    plays: number
    recentListeners: number
    mixesWithoutCover: number
  }
  /** Douze mois (`AAAA-MM`), du plus ancien au mois en cours. */
  months: { month: string; mixes: number; users: number }[]
  topMixes: AdminMixRow[]
  topUsers: {
    id: string
    username: string | null
    displayName: string
    avatarUrl: string | null
    mixesCount: number
    plays: number
  }[]
}
