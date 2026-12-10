export interface MentionAsset {
  characterVersionId?: string
  id: string
  kind: 'character' | 'image' | 'video'
  name: string
  handle: string
  url: string
  mediaType?: 'image' | 'video'
  posterUrl?: string | null
  durationS?: number
}
export interface MentionOption {
  nodeId?: string
  takeId?: string
  id: string
  kind: 'canvas' | 'character' | 'image' | 'video'
  name: string
  handle: string
  url: string
  connected: boolean
  disabled: string
  mediaType?: 'image' | 'video'
  posterUrl?: string | null
  asset?: MentionAsset
}
