export type HuntPeriod = 'today' | 'week' | 'all'
export type HuntVoteValue = -1 | 1
export type HuntRatingValue = 1 | 2 | 3 | 4 | 5

export interface HuntListItem {
  entryId: string
  position: number
  saasId: string
  slug: string
  name: string
  logoUrl: string | null
  websiteUrl: string | null
  tagline: string
  category: string
  categorySlug: string
  launchDate: string
  score: number
  upvotes: number
  downvotes: number
  viewerVote: -1 | 0 | 1
  ratingAverage: number | null
  ratingCount: number
  commentsCount: number
  founderName?: string | null
  founderAvatarUrl?: string | null
  verified?: boolean
}

/** Ganador de un día de lanzamiento cerrado (GET /api/hunt/winners). */
export interface HuntWinnerItem {
  entryId: string
  slug: string
  name: string
  logoUrl: string | null
  websiteUrl: string | null
  launchDate: string
  score: number
}

export interface HuntListResponse {
  items: HuntListItem[]
  period: HuntPeriod
  rankingDate: string | null
  isFallbackDate: boolean
  nextCursor: string | null
  firstLaunchDate?: string | null
}

export interface HuntVoteResponse {
  viewerVote: -1 | 0 | 1
  score: number
  upvotes: number
  downvotes: number
  position: number
}

export interface HuntRatingResponse {
  viewerRating: HuntRatingValue
  ratingAverage: number
  ratingCount: number
}


export interface HuntMediaItem {
  id: string
  sortOrder?: number
  avifUrl: string
  webpUrl: string
  thumbnailUrl: string
  width: number
  height: number
  altText: string
}

export interface HuntEntrySummary {
  entryId: string
  tagline: string
  score: number
  upvotes: number
  downvotes: number
  viewerVote: -1 | 0 | 1
  ratingAverage: number | null
  ratingCount: number
  commentsCount: number
}

export interface HuntCommentNode {
  id: string
  parentId: string | null
  rootId: string
  depth: number
  authorName: string
  /** Foto de perfil del autor (fundador vinculado); null → iniciales. */
  avatarUrl: string | null
  /** True si es el creador de la startup. */
  isVerifiedFounder: boolean
  body: string
  status: 'published' | 'pending_review' | 'hidden' | 'deleted'
  createdAt: string
  updatedAt: string
  canEdit: boolean
  canDelete: boolean
}

export interface HuntCommentsPage {
  comments: HuntCommentNode[]
  /** Página de raíces (0-based) y total de páginas de 20 raíces. */
  page: number
  pageCount: number
  rootTotal: number
  /** Raíces cuyo hilo superó el límite de nodos y se entregó recortado. */
  truncatedRootIds: string[]
  /** Raíz del comentario del fundador verificado, si ya existe. Las demás opiniones se publican como respuesta suya. */
  founderRootId: string | null
}

export interface HuntViewerState {
  authenticated: boolean
  /** True solo si la cuenta autenticada es la fundadora verificada de esta startup. */
  isFounder: boolean
}

export interface HuntEntryDetailResponse {
  entry: HuntEntrySummary
  /** Descripción detallada del autor: texto plano, máx. 2000 caracteres. */
  longDescription: string | null
  /** Fecha de lanzamiento (AAAA-MM-DD, zona Bogotá). */
  launchDate: string | null
  viewerRating: HuntRatingValue | null
  viewer: HuntViewerState
  media: HuntMediaItem[]
  comments: HuntCommentsPage
}

export interface HuntCommentCreatedResponse {
  id: string
  status: HuntCommentNode['status']
  body: string
  authorName: string
  parentId: string | null
  rootId: string
  depth: number
  createdAt: string
  rating: HuntRatingResponse | null
}
