export const COMMENT_PAGE_SIZE = 20
export const COMMENT_MAX_DEPTH = 8
export const COMMENT_INDENT_MAX_LEVEL = 4
export const COMMENT_DEPTH_NOTICE_FROM = 5
export const COMMENT_REPLIES_LIMIT = 400

export interface ThreadNode { id: string; parentId: string | null; rootId: string; depth: number }

/** Página de raíces solicitada: entero >= 0 (0 = primera). Cualquier valor inválido cae en 0. */
export function normalizeCommentPage(raw: unknown): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw)
  return Number.isInteger(value) && value >= 0 && value < 10_000 ? value : 0
}

/** Rango inclusivo para `.range()` de Supabase. */
export function rootRange(page: number, size = COMMENT_PAGE_SIZE) {
  return { from: page * size, to: page * size + size - 1 }
}

export function commentPageCount(rootTotal: number, size = COMMENT_PAGE_SIZE) {
  return Math.max(1, Math.ceil(Math.max(0, rootTotal) / size))
}

/**
 * Nunca entrega un hijo sin su cadena completa de ancestros hasta la raíz de la página.
 * Descarta nodos huérfanos (padre oculto, truncado por límite o fuera de las raíces pedidas).
 */
export function keepCompleteChains<T extends ThreadNode>(nodes: T[], rootIds: string[]): T[] {
  const roots = new Set(rootIds)
  const byId = new Map(nodes.map(node => [node.id, node]))
  const verdict = new Map<string, boolean>()
  const complete = (node: T): boolean => {
    const cached = verdict.get(node.id)
    if (cached !== undefined) return cached
    verdict.set(node.id, false) // protege contra ciclos
    let ok: boolean
    if (node.parentId === null) ok = node.depth === 0 && roots.has(node.id)
    else {
      const parent = byId.get(node.parentId)
      ok = !!parent && node.rootId === parent.rootId && node.depth === parent.depth + 1 && complete(parent)
    }
    verdict.set(node.id, ok)
    return ok
  }
  return nodes.filter(complete)
}

/** Sangría visual: hasta `cap` niveles (4 en escritorio, 2 en móvil). */
export function commentIndentLevel(depth: number, cap = COMMENT_INDENT_MAX_LEVEL) {
  return Math.min(Math.max(0, depth), cap)
}

/** Niveles 5 a 8 no se indentan más: muestran un aviso de profundidad con el número de nivel. */
export function commentDepthNotice(depth: number): number | null {
  return depth >= COMMENT_DEPTH_NOTICE_FROM && depth <= COMMENT_MAX_DEPTH ? depth : null
}

/**
 * Orden de lectura en profundidad: cada hilo queda agrupado bajo su raíz y cada respuesta justo bajo su padre.
 * Las raíces conservan el orden recibido (el fundador primero); los hermanos van por fecha.
 * Ignora nodos cuya cadena de ancestros no esté presente.
 */
export function flattenThread<T extends ThreadNode & { createdAt: string }>(nodes: T[]): T[] {
  const children = new Map<string | null, T[]>()
  for (const node of nodes) {
    const key = node.parentId
    children.set(key, [...(children.get(key) || []), node])
  }
  for (const [key, list] of children) if (key !== null) list.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const out: T[] = []
  const visit = (node: T) => { out.push(node); for (const child of children.get(node.id) || []) visit(child) }
  for (const root of children.get(null) || []) visit(root)
  return out
}

/** Tope de sangría según el ancho: en móvil el hilo se aplana antes para no quedarse sin espacio. */
export const COMMENT_INDENT_CAP_DESKTOP = 4
export const COMMENT_INDENT_CAP_MOBILE = 2
/** Las respuestas del nivel 3 en adelante empiezan plegadas bajo «Ver N respuestas». */
export const COMMENT_COLLAPSE_FROM = 2
/** Último nivel que se pinta en línea; más abajo se continúa en una vista de la rama («Continuar este hilo»). */
export const COMMENT_INLINE_MAX = 5

export interface ThreadGuide {
  /** Columnas (0..) por las que pasa la línea de un hilo ancestro que continúa debajo de este comentario. */
  pass: boolean[]
  /** Codo que une este comentario con la línea de su padre (niveles 1 a 4). */
  elbow: boolean
  /** La línea del padre sigue hacia abajo después de este comentario (hay hermanos posteriores). */
  continues: boolean
  /** Tiene respuestas sangradas debajo: la línea nace bajo su avatar. */
  hasChildren: boolean
}

/**
 * Guías visuales del hilo (línea vertical bajo el avatar del padre + codo hacia cada respuesta).
 * Recibe los nodos en orden de lectura (`flattenThread`) y devuelve, por id, qué segmentos dibujar.
 */
export function buildThreadGuides<T extends ThreadNode & { createdAt: string }>(nodes: T[], cap = COMMENT_INDENT_MAX_LEVEL): Map<string, ThreadGuide> {
  const children = new Map<string | null, T[]>()
  for (const node of nodes) children.set(node.parentId, [...(children.get(node.parentId) || []), node])
  for (const [key, list] of children) if (key !== null) list.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const guides = new Map<string, ThreadGuide>()
  const visit = (node: T, chain: boolean[]) => {
    // chain[k] = el ancestro del nivel k (0 = raíz) NO es el último hijo de su padre.
    const siblings = children.get(node.parentId) || []
    const notLast = siblings[siblings.length - 1]?.id !== node.id
    const own = [...chain, notLast]
    const depth = node.depth
    const inIndent = depth >= 1 && depth <= cap
    const passCount = depth <= cap ? Math.max(0, depth - 1) : cap
    const kids = children.get(node.id) || []
    guides.set(node.id, {
      pass: chain.slice(1, 1 + passCount),
      elbow: inIndent,
      continues: inIndent && notLast,
      hasChildren: kids.some(child => child.depth <= cap)
    })
    for (const child of kids) visit(child, own)
  }
  for (const root of children.get(null) || []) visit(root, [])
  return guides
}

export interface ThreadRow<T> {
  comment: T
  /** Nivel visual (0 en la raíz de la vista; en «Continuar este hilo» la rama se re-basa a 0). */
  viewDepth: number
  /** Autor del comentario al que responde, solo cuando ya no hay más sangría que lo indique. */
  replyingTo: string
  /** Respuestas plegadas bajo este comentario (si están ocultas). */
  hiddenReplies: number
  /** Este comentario controla un grupo de respuestas desplegado (muestra «Ocultar respuestas»). */
  repliesOpen: boolean
  /** Hay más respuestas debajo del límite en línea: se abren en una vista de la rama. */
  canContinue: boolean
}

/**
 * Filas visibles del hilo: pliega las respuestas desde el nivel 3, corta en el nivel 5 con «Continuar este hilo»
 * y, con `focusId`, muestra solo esa rama re-basada a nivel 0.
 */
export function buildThreadRows<T extends ThreadNode & { createdAt: string; authorName: string }>(
  flat: T[], opts: { expanded: Set<string>; focusId: string | null; cap: number }
): ThreadRow<T>[] {
  const byId = new Map(flat.map(node => [node.id, node]))
  const kidsOf = new Map<string, T[]>()
  for (const node of flat) if (node.parentId) kidsOf.set(node.parentId, [...(kidsOf.get(node.parentId) || []), node])
  const countDescendants = (id: string): number => (kidsOf.get(id) || []).reduce((sum, child) => sum + 1 + countDescendants(child.id), 0)
  const focus = opts.focusId ? byId.get(opts.focusId) ?? null : null
  const base = focus ? focus.depth : 0
  const inFocus = (node: T) => {
    if (!focus) return true
    let current: T | undefined = node
    while (current) { if (current.id === focus.id) return true; current = current.parentId ? byId.get(current.parentId) : undefined }
    return false
  }
  const rows: ThreadRow<T>[] = []
  for (const node of flat) {
    if (!inFocus(node)) continue
    const viewDepth = node.depth - base
    if (viewDepth > COMMENT_INLINE_MAX) continue
    // El grupo plegado cuelga del ancestro de nivel visual COMMENT_COLLAPSE_FROM.
    if (viewDepth > COMMENT_COLLAPSE_FROM) {
      let anchor: T | undefined = node
      while (anchor && anchor.depth - base > COMMENT_COLLAPSE_FROM) anchor = anchor.parentId ? byId.get(anchor.parentId) : undefined
      if (anchor && !opts.expanded.has(anchor.id)) continue
    }
    const total = countDescendants(node.id)
    const parent = node.parentId && node.id !== focus?.id ? byId.get(node.parentId) : undefined
    rows.push({
      comment: node, viewDepth,
      replyingTo: viewDepth > opts.cap && parent ? parent.authorName : '',
      hiddenReplies: viewDepth === COMMENT_COLLAPSE_FROM && total > 0 && !opts.expanded.has(node.id) ? total : 0,
      repliesOpen: viewDepth === COMMENT_COLLAPSE_FROM && total > 0 && opts.expanded.has(node.id),
      canContinue: viewDepth === COMMENT_INLINE_MAX && total > 0
    })
  }
  return rows
}
