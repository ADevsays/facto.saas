import { supabase } from '~/server/lib/supabase'
import type { HuntCommentNode, HuntCommentsPage } from '../../types'
import { COMMENT_PAGE_SIZE, COMMENT_REPLIES_LIMIT, commentPageCount, keepCompleteChains, rootRange } from '../../utils/comment-thread'

export interface CommentViewer { actorId: string | null; accountId: string | null }
interface StartupRef { founder_id?: string | null }

const COLUMNS = 'id,parent_id,root_id,depth,actor_id,account_id,founder_id,is_founder,author_name,body,status,created_at,updated_at'

/** Un comentario `pending_review` solo lo ve su autor (por actor o por cuenta). */
function visibilityFilter(viewer: CommentViewer) {
  const own = [viewer.actorId && `actor_id.eq.${viewer.actorId}`, viewer.accountId && `account_id.eq.${viewer.accountId}`].filter(Boolean)
  return own.length ? `status.in.(published,deleted),${own.join(',')}` : null
}

/** Foto de perfil del autor cuando su cuenta o comentario está vinculado a un fundador; si no hay, el cliente pinta iniciales. */
async function loadAvatars(rows: Array<{ id: string; account_id: string | null; founder_id: string | null }>) {
  const avatars = new Map<string, string | null>()
  try {
    const accountIds = [...new Set(rows.map(row => row.account_id).filter(Boolean))] as string[]
    const accounts = accountIds.length ? (await supabase.from('hunt_accounts').select('id,founder_id').in('id', accountIds)).data || [] : []
    const accountFounder = new Map(accounts.map(account => [account.id as string, account.founder_id as string | null]))
    const founderOf = (row: { account_id: string | null; founder_id: string | null }) => row.founder_id || (row.account_id ? accountFounder.get(row.account_id) ?? null : null)
    const founderIds = [...new Set(rows.map(founderOf).filter(Boolean))] as string[]
    if (!founderIds.length) return avatars
    const founders = (await supabase.from('founders').select('id,avatar_url').in('id', founderIds)).data || []
    const byFounder = new Map(founders.map(founder => [founder.id as string, (founder.avatar_url as string | null) || null]))
    for (const row of rows) { const id = founderOf(row); if (id) avatars.set(row.id, byFounder.get(id) ?? null) }
  } catch { /* sin foto: se muestran iniciales */ }
  return avatars
}

function isVisible(row: { status: string; actor_id: string; account_id: string | null }, viewer: CommentViewer) {
  return row.status !== 'pending_review' || row.actor_id === viewer.actorId || (!!viewer.accountId && row.account_id === viewer.accountId)
}

function toNode(row: any, saas: StartupRef | null, viewer: CommentViewer, avatars: Map<string, string | null> = new Map()): HuntCommentNode {
  const deleted = row.status === 'deleted'
  return {
    id: row.id, parentId: row.parent_id, rootId: row.root_id, depth: row.depth,
    authorName: deleted ? '' : row.author_name,
    avatarUrl: deleted ? null : (avatars.get(row.id) ?? null),
    isVerifiedFounder: !!row.is_founder || (!!saas?.founder_id && row.founder_id === saas.founder_id),
    body: deleted ? '' : row.body, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
    canEdit: !!viewer.actorId && row.actor_id === viewer.actorId && row.status === 'published' && Date.now() - new Date(row.created_at).getTime() <= 15 * 60_000,
    canDelete: !!viewer.actorId && row.actor_id === viewer.actorId && row.status === 'published'
  }
}

export async function findFounderRootId(entryId: string): Promise<string | null> {
  const { data } = await supabase.from('hunt_comments').select('id').eq('entry_id', entryId).eq('depth', 0).eq('is_founder', true)
    .in('status', ['published', 'deleted']).order('created_at', { ascending: true }).limit(1).maybeSingle()
  return data?.id ?? null
}

/**
 * Una página de 20 comentarios raíz con todos sus descendientes (cadena de ancestros siempre completa).
 * El comentario raíz del fundador verificado va primero; el resto en orden cronológico.
 */
export async function loadCommentsPage(entryId: string, saas: StartupRef | null, viewer: CommentViewer, page: number): Promise<HuntCommentsPage> {
  const filter = visibilityFilter(viewer)
  let rootsQuery = supabase.from('hunt_comments').select('id,actor_id,account_id,status', { count: 'exact' }).eq('entry_id', entryId).is('parent_id', null)
  rootsQuery = filter ? rootsQuery.or(filter) : rootsQuery.in('status', ['published', 'deleted'])
  const { from, to } = rootRange(page)
  const roots = await rootsQuery.order('is_founder', { ascending: false }).order('created_at', { ascending: true }).range(from, to)
  if (roots.error) throw createError({ statusCode: 503, statusMessage: 'Comments unavailable' })
  const rootTotal = roots.count ?? 0
  const rootIds = (roots.data || []).filter(row => isVisible(row, viewer)).map(row => row.id as string)
  const founderRootId = await findFounderRootId(entryId)
  const base = { page, pageCount: commentPageCount(rootTotal), rootTotal, founderRootId }
  if (!rootIds.length) return { ...base, comments: [], truncatedRootIds: [] }

  let nodesQuery = supabase.from('hunt_comments').select(COLUMNS).eq('entry_id', entryId).in('root_id', rootIds)
  nodesQuery = filter ? nodesQuery.or(filter) : nodesQuery.in('status', ['published', 'deleted'])
  const nodes = await nodesQuery.order('created_at', { ascending: true }).limit(COMMENT_REPLIES_LIMIT)
  if (nodes.error) throw createError({ statusCode: 503, statusMessage: 'Comments unavailable' })
  const shown = (nodes.data || []).filter(row => isVisible(row, viewer))
  const avatars = await loadAvatars(shown)
  const visible = shown.map(row => toNode(row, saas, viewer, avatars))
  const rootOrder = new Map(rootIds.map((id, index) => [id, index]))
  // Mantiene el orden de raíces (fundador primero) y, dentro de cada hilo, el orden cronológico.
  const complete = keepCompleteChains(visible, rootIds).sort((a, b) => (rootOrder.get(a.rootId)! - rootOrder.get(b.rootId)!) || a.createdAt.localeCompare(b.createdAt))
  const truncated = (nodes.data?.length || 0) >= COMMENT_REPLIES_LIMIT ? rootIds : []
  return { ...base, comments: complete, truncatedRootIds: truncated }
}

export { COMMENT_PAGE_SIZE }
