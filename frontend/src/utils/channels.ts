import { apiClient } from '@/api/client'
import type { Channel, ChannelListResponse, ChannelRef, MixListResponse } from '@/types'

interface Page {
  page?: number
  limit?: number
}

const MULTIPART = { headers: { 'Content-Type': 'multipart/form-data' } }

export async function fetchChannel(username: string, slug: string) {
  const { data } = await apiClient.get<Channel>(
    `/channels/by-slug/${encodeURIComponent(username)}/${encodeURIComponent(slug)}`,
  )
  return data
}

/** Ses épisodes, du plus récemment paru au plus ancien. */
export async function fetchChannelMixes(id: string, params: Page) {
  const { data } = await apiClient.get<MixListResponse>(`/channels/${id}/mixes`, { params })
  return data
}

/** Les chaînes du compte connecté, pour les menus. */
export async function fetchMyChannels() {
  const { data } = await apiClient.get<ChannelRef[]>('/channels/me')
  return data
}

export async function fetchUserChannels(username: string, params: Page) {
  const { data } = await apiClient.get<ChannelListResponse>(`/users/${username}/channels`, {
    params,
  })
  return data
}

export async function fetchFollowedChannels(username: string, params: Page) {
  const { data } = await apiClient.get<ChannelListResponse>(
    `/users/${username}/followed-channels`,
    { params },
  )
  return data
}

export interface ChannelInput {
  title: string
  description: string
  cover: File | null
}

function toFormData({ title, description, cover }: ChannelInput) {
  const formData = new FormData()
  formData.append('title', title)
  // Envoyée même vide : un champ absent n'effacerait pas l'ancienne.
  formData.append('description', description)
  if (cover) formData.append('cover', cover)
  return formData
}

export async function createChannel(input: ChannelInput) {
  const { data } = await apiClient.post<Channel>('/channels', toFormData(input), MULTIPART)
  return data
}

export async function updateChannel(id: string, input: ChannelInput) {
  await apiClient.patch(`/channels/${id}`, toFormData(input), MULTIPART)
}

export async function deleteChannel(id: string) {
  await apiClient.delete(`/channels/${id}`)
}

export async function linkChannelSource(id: string, url: string) {
  await apiClient.put(`/channels/${id}/source`, { url })
}

export async function unlinkChannelSource(id: string) {
  await apiClient.delete(`/channels/${id}/source`)
}

/** Suit ou cesse de suivre, sans attendre le serveur ; revient en arrière s'il refuse. */
export async function toggleChannelFollow(channel: Channel) {
  const wasFollowing = channel.isFollowing

  channel.isFollowing = !wasFollowing
  channel.followersCount += wasFollowing ? -1 : 1

  try {
    if (wasFollowing) await apiClient.delete(`/channels/${channel.id}/follow`)
    else await apiClient.post(`/channels/${channel.id}/follow`)
  } catch (err) {
    channel.isFollowing = wasFollowing
    channel.followersCount += wasFollowing ? 1 : -1
    throw err
  }
}
