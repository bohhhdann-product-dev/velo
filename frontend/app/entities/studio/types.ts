export type Mode = 'image' | 'video'

export type Aspect = '1:1' | '16:9' | '9:16'

export type ImageQuality = '1k' | '2k'
export type VideoQuality = '480p' | '720p'

export type TakeStatus = 'queued' | 'running' | 'done' | 'failed' | 'unknown'

export interface Draft {
  modelId: string
  trial: boolean
  mode: Mode
  prompt: string
  aspect: Aspect
  imageQuality: ImageQuality
  videoQuality: VideoQuality
  durationS: number
  /** Missing in older drafts means ModelArk's existing audio-on behavior. */
  sound?: boolean
  count: number
  referenceId: string | null
}

export interface Take {
  id: string
  generationId: string
  status: TakeStatus
  assetId?: string | null
  /** image URL (image mode) or video URL (video mode), set when done */
  url: string | null
  /** Small image copy for cards, pickers and the viewer's initial paint. */
  previewUrl?: string | null
  /** Lighter full-pixel image for viewing; url remains the original download. */
  viewUrl?: string | null
  /** poster frame for video takes */
  posterUrl: string | null
  favorite: boolean
  errorMessage?: string
  refusal?: 'reference' | 'moderation' | 'sound' | null
}

export interface GenerationInput {
  scene?: boolean
  nodeId: string
  assetId: string
  takeId?: string
  characterVersionId?: string
  slot?: 'start' | 'end'
  handle?: string
}

export interface Generation {
  referenceInputs?: GenerationInput[]
  id: string
  projectId: string
  createdAt: number
  draft: Draft
  priceCredits: number | null
  priceTokens?: number | null
  generatorId?: string
  characterReferences?: string[]
  takes: Take[]
}

/* ------------------------------- canvas ---------------------------------- */

export interface CanvasNodeBase {
  id: string
  scale?: number
  groupId?: string
  title?: string
  x: number
  y: number
}

/** the composer card on the board */
export interface GeneratorNode extends CanvasNodeBase {
  number?: number
  type: 'generator'
  draft: Draft
}

/** an image reference pinned to the board */
export interface ReferenceNode extends CanvasNodeBase {
  type: 'reference'
  assetId?: string
  assetKind?: 'character' | 'image' | 'video'
  durationS?: number
  posterUrl?: string | null
  characterVersionId?: string
  handle?: string
  url: string
  name: string
}

export interface TakePointer { takeId: string; generationId: string }

/** A result card keeps the shown take and, for new cards, all its generator’s takes. */
export interface TakeNode extends CanvasNodeBase {
  /** Stable names belong to individual takes, not the currently selected result. */
  mentionHandles?: { takeId: string; handle: string }[]
  type: 'take'
  takeId: string
  generationId: string
  takes?: TakePointer[]
}

export type CanvasNode = GeneratorNode | ReferenceNode | TakeNode

/** directed edge: reference → generator, generator → take */
export interface CanvasEdge {
  id: string
  from: string
  to: string
  slot?: 'start' | 'end'
  takeId?: string
  scene?: boolean
}

export interface Viewport {
  x: number
  y: number
  scale: number
}

export interface Project {
  revision?: number
  id: string
  title: string
  createdAt: number
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  viewport: Viewport
}

export interface LibraryItem {
  thumbnailUrl?: string
  durationS?: number
  favorite?: boolean
  id: string
  url: string
  name: string
  createdAt: number
  mediaType?: 'image' | 'video'
  posterUrl?: string | null
}
