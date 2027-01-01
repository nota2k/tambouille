import { apiClient } from '@/api/client'
import type { MixList } from '@/stores/player'
import type {
  Mix,
  MixListResponse,
  Playlist,
  PlaylistListResponse,
  PlaylistOrder,
  PlaylistSummary,
} from '@/types'

/** The caller's playlists. Pass a mixId to have each one report `containsMix`. */
export async function fetchMyPlaylists(mixId?: string) {
  const { data } = await apiClient.get<PlaylistSummary[]>('/playlists/me', {
    params: mixId ? { mixId } : undefined,
  })
  return data
}

export async function fetchPlaylist(id: string) {
  const { data } = await apiClient.get<Playlist>(`/playlists/${id}`)
  return data
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Par son adresse. Un identifiant y tient lieu de slug, voir `playlistEditRoute`. */
export async function fetchPlaylistAt(username: string, slug: string) {
  if (UUID.test(slug)) return fetchPlaylist(slug)
  const { data } = await apiClient.get<Playlist>(
    `/playlists/by-slug/${encodeURIComponent(username)}/${encodeURIComponent(slug)}`,
  )
  return data
}

interface Page {
  page?: number
  limit?: number
}

/** Le plus que l'API rende en une page. */
export const MIX_PAR_REQUETE = 50

/** Ses mix, dans son ordre à elle. */
export async function fetchPlaylistMixes(id: string, params: Page) {
  const { data } = await apiClient.get<MixListResponse>(`/playlists/${id}/mixes`, { params })
  return data
}

/** De quoi continuer la lecture après les mix affichés, page après page. */
export function playlistAsList(id: string, mixes: Mix[], page: number, limit: number): MixList {
  return {
    mixes,
    more: async (step) => {
      const { items } = await fetchPlaylistMixes(id, { page: page + step + 1, limit })
      return items.length ? items : null
    },
  }
}

/** Tous ses mix, pour en changer l'ordre : la place d'un mix se dit parmi tous les autres. */
export async function fetchAllPlaylistMixes(id: string) {
  const mixes: Mix[] = []
  for (let page = 1; ; page++) {
    const data = await fetchPlaylistMixes(id, { page, limit: MIX_PAR_REQUETE })
    mixes.push(...data.items)
    if (page >= data.totalPages) return mixes
  }
}

/** Place un mix devant un autre, ou en dernier si `before` est nul. */
export async function moveMixInPlaylist(id: string, mixId: string, before: string | null) {
  await apiClient.put(`/playlists/${id}/mixes/${mixId}/position`, { before })
}

export async function fetchUserPlaylists(username: string, params?: Page) {
  const { data } = await apiClient.get<PlaylistListResponse>(`/users/${username}/playlists`, {
    params,
  })
  return data
}

export async function fetchFollowedPlaylists(username: string, params?: Page) {
  const { data } = await apiClient.get<PlaylistListResponse>(
    `/users/${username}/followed-playlists`,
    { params },
  )
  return data
}

export interface PlaylistInput {
  title: string
  description?: string
  order?: PlaylistOrder
  cover?: File | null
}

/** Du JSON, ou un formulaire quand une pochette l'accompagne. */
function body({ cover, ...fields }: PlaylistInput) {
  if (!cover) return fields
  const formData = new FormData()
  for (const [name, value] of Object.entries(fields)) {
    if (value !== undefined) formData.append(name, value)
  }
  formData.append('cover', cover)
  return formData
}

function headers({ cover }: PlaylistInput) {
  return cover ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined
}

export async function createPlaylist(input: PlaylistInput) {
  const { data } = await apiClient.post<PlaylistSummary>('/playlists', body(input), headers(input))
  return data
}

export async function updatePlaylist(id: string, input: PlaylistInput) {
  await apiClient.patch(`/playlists/${id}`, body(input), headers(input))
}

export async function linkPlaylistSource(id: string, url: string) {
  await apiClient.put(`/playlists/${id}/source`, { url })
}

export async function unlinkPlaylistSource(id: string) {
  await apiClient.delete(`/playlists/${id}/source`)
}

/** Suit ou cesse de suivre, sans attendre le serveur ; revient en arrière s'il refuse. */
export async function togglePlaylistFollow(playlist: Playlist) {
  const wasFollowing = playlist.isFollowing

  playlist.isFollowing = !wasFollowing
  playlist.followersCount += wasFollowing ? -1 : 1

  try {
    if (wasFollowing) await apiClient.delete(`/playlists/${playlist.id}/follow`)
    else await apiClient.post(`/playlists/${playlist.id}/follow`)
  } catch (err) {
    playlist.isFollowing = wasFollowing
    playlist.followersCount += wasFollowing ? 1 : -1
    throw err
  }
}

export async function deletePlaylist(id: string) {
  await apiClient.delete(`/playlists/${id}`)
}

export async function addMixToPlaylist(playlistId: string, mixId: string) {
  await apiClient.post(`/playlists/${playlistId}/mixes`, { mixId })
}

export async function removeMixFromPlaylist(playlistId: string, mixId: string) {
  await apiClient.delete(`/playlists/${playlistId}/mixes/${mixId}`)
}

/**
 * Adds or removes a mix depending on the playlist's current `containsMix`, updating
 * that flag and the count in place. Reverts both on failure, like toggleMixFavorite.
 */
export async function toggleMixInPlaylist(playlist: PlaylistSummary, mixId: string) {
  const wasIn = playlist.containsMix === true

  playlist.containsMix = !wasIn
  playlist.mixesCount += wasIn ? -1 : 1

  try {
    if (wasIn) {
      await removeMixFromPlaylist(playlist.id, mixId)
    } else {
      await addMixToPlaylist(playlist.id, mixId)
    }
  } catch (err) {
    playlist.containsMix = wasIn
    playlist.mixesCount += wasIn ? 1 : -1
    throw err
  }
}
