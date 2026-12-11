import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { filterHuntComment, filterHuntLongDescription } from '../server/services/comment-filter.service'
import { COMMENT_PAGE_SIZE, commentDepthNotice, commentIndentLevel, commentPageCount, buildThreadGuides, buildThreadRows, flattenThread, keepCompleteChains, normalizeCommentPage, rootRange } from '../utils/comment-thread'
import { MORE_STARTUPS_POOL_SIZE, pickMoreStartups, pickNextStartups } from '../utils/more-startups'
import { descriptionBlockState } from '../utils/description-block'
import { isStartupFounder, publicAuthorName } from '../utils/account'

const projectRoot = resolve(import.meta.dirname, '../../..')
const read = (path: string) => readFileSync(resolve(projectRoot, path), 'utf8')
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

// ── Paginación de comentarios raíz (20 en 20) ───────────────────────────────
test('root comments paginate 20 at a time with inclusive ranges and a minimum of one page', () => {
  assert.equal(COMMENT_PAGE_SIZE, 20)
  assert.deepEqual(rootRange(0), { from: 0, to: 19 })
  assert.deepEqual(rootRange(2), { from: 40, to: 59 })
  assert.equal(commentPageCount(0), 1)
  assert.equal(commentPageCount(20), 1)
  assert.equal(commentPageCount(21), 2)
  assert.equal(commentPageCount(45), 3)
})

test('page query is normalized: invalid, negative, fractional or huge values fall back to the first page', () => {
  assert.equal(normalizeCommentPage('3'), 3)
  assert.equal(normalizeCommentPage(['2', '9']), 2)
  for (const bad of [undefined, null, '', '-1', '1.5', 'abc', '99999999', NaN]) assert.equal(normalizeCommentPage(bad), 0)
})

test('pagination never delivers a child without its full chain of ancestors', () => {
  const node = (id: string, parentId: string | null, rootId: string, depth: number) => ({ id, parentId, rootId, depth, createdAt: `2026-11-20T00:00:${id.padStart(2, '0')}Z` })
  const nodes = [
    node('1', null, '1', 0), node('2', '1', '1', 1), node('3', '2', '1', 2),
    node('9', '8', '7', 1), // padre 8 ausente (oculto o truncado)
    node('10', '9', '7', 2), // hijo de un huérfano
    node('5', null, '5', 0), // raíz que no pertenece a esta página
    node('6', '5', '5', 1)
  ]
  const kept = keepCompleteChains(nodes, ['1'])
  assert.deepEqual(kept.map(n => n.id), ['1', '2', '3'])
  // Una raíz solo se entrega si está entre las raíces de la página.
  assert.deepEqual(keepCompleteChains(nodes, ['1', '5']).map(n => n.id), ['1', '2', '3', '5', '6'])
})

test('threads read depth-first: replies sit right under their parent and the founder root stays first', () => {
  const n = (id: string, parentId: string | null, depth: number, at: number) => ({ id, parentId, rootId: parentId ? 'F' : id, depth, createdAt: new Date(2026, 10, 20, 0, 0, at).toISOString() })
  const flat = flattenThread([n('F', null, 0, 5), n('a', 'F', 1, 10), n('b', 'F', 1, 20), n('a1', 'a', 2, 30), n('R', null, 0, 1)])
  assert.deepEqual(flat.map(x => x.id), ['F', 'a', 'a1', 'b', 'R'])
})

test('visual depth: indent up to level 4 and a depth notice for levels 5 to 8', () => {
  assert.equal(commentIndentLevel(0), 0)
  assert.equal(commentIndentLevel(4), 4)
  assert.equal(commentIndentLevel(8), 4)
  assert.equal(commentDepthNotice(4), null)
  assert.equal(commentDepthNotice(5), 5)
  assert.equal(commentDepthNotice(8), 8)
  assert.equal(commentDepthNotice(9), null)
})

// ── Calificación única por cuenta (upsert) ──────────────────────────────────
test('rating is an upsert per account and startup in the SQL contract', () => {
  const sql = read('modules/hunt/server/db/schema.sql')
  const migration = read('modules/hunt/server/db/migrations/20261120_hunt_accounts_long_description.sql')
  for (const text of [sql, migration]) {
    assert.match(text, /CREATE UNIQUE INDEX IF NOT EXISTS uq_hunt_ratings_account ON hunt_ratings \(saas_id, account_id\) WHERE account_id IS NOT NULL/)
    assert.match(text, /FUNCTION hunt_set_rating_account\(p_saas_id uuid, p_account_id uuid, p_actor_id uuid, p_rating smallint\)/)
    // Si la cuenta ya calificó: se actualiza la fila y el contador solo suma cuando no había calificación previa.
    assert.match(text, /UPDATE hunt_ratings r SET rating = p_rating, updated_at = now\(\) WHERE r\.saas_id = p_saas_id AND r\.account_id = p_account_id/)
    assert.match(text, /rating_count = he\.rating_count \+ CASE WHEN old_rating IS NULL THEN 1 ELSE 0 END/)
    assert.match(text, /rating_sum = he\.rating_sum - COALESCE\(old_rating, 0\) \+ p_rating/)
  }
  // Los datos anónimos existentes se conservan: columnas aditivas, sin DROP de tablas ni toques a hunt_votes.
  const migrationCode = migration.split('\n').filter(line => !line.trim().startsWith('--')).join('\n')
  assert.doesNotMatch(migrationCode, /DROP TABLE|TRUNCATE|DELETE FROM|hunt_votes/i)
  assert.match(migration, /ADD COLUMN IF NOT EXISTS account_id/)
  assert.match(migration, /ADD COLUMN IF NOT EXISTS long_description text/)
})

test('both rating entry points save through the account RPC', () => {
  for (const file of ['modules/hunt/server/api/hunt/entries/[id]/rating.put.ts', 'modules/hunt/server/api/hunt/entries/[id]/comments.post.ts']) {
    assert.match(read(file), /hunt_set_rating_account/)
    assert.doesNotMatch(read(file), /rpc\('hunt_set_rating'/)
  }
})

// ── Comentar y calificar requieren cuenta ───────────────────────────────────
test('comment and rating endpoints reject actors without an account before writing anything', () => {
  const service = read('modules/hunt/server/services/account.service.ts')
  assert.match(service, /statusCode: 401[^)]*code: 'account_required'/)
  for (const file of ['modules/hunt/server/api/hunt/entries/[id]/comments.post.ts', 'modules/hunt/server/api/hunt/entries/[id]/rating.put.ts']) {
    const source = read(file)
    const gate = source.indexOf('requireHuntAccount(event)')
    assert.ok(gate > -1, `${file} must require an account`)
    for (const write of ["rpc('hunt_create_comment'", "rpc('hunt_set_rating_account'", ".insert(", ".upsert("]) {
      const at = source.indexOf(write)
      assert.ok(at === -1 || at > gate, `${file}: ${write} must come after the account check`)
    }
  }
  // Votar sigue sin cuenta.
  assert.doesNotMatch(read('modules/hunt/server/api/hunt/entries/[id]/vote.put.ts'), /requireHuntAccount|getHuntAccount/)
})

test('startup founder is detected by founder_email or founder_id, and public names never expose the email', () => {
  const account = { email: 'ana@startup.com', founderId: 'f1' }
  assert.equal(isStartupFounder(account, { founder_email: ' Ana@Startup.com ' }), true)
  assert.equal(isStartupFounder(account, { founder_id: 'f1' }), true)
  assert.equal(isStartupFounder(account, { founder_id: 'f2', founder_email: 'otra@x.com' }), false)
  assert.equal(isStartupFounder(null, { founder_id: 'f1' }), false)
  assert.equal(publicAuthorName({ displayName: 'user-3fa9c1', founderName: null }), 'user-3fa9c1')
  assert.equal(publicAuthorName({ displayName: 'user-3fa9c1', founderName: '  Ana  ' }), 'Ana')
})

test('the founder thread is enforced in SQL: one founder root, other opinions default to replies', () => {
  const sql = read('modules/hunt/server/db/schema.sql')
  assert.match(sql, /uq_hunt_comments_founder_root ON hunt_comments \(entry_id\)\s+WHERE depth = 0 AND is_founder/)
  assert.match(sql, /IF effective_parent IS NULL THEN[\s\S]*c\.is_founder[\s\S]*effective_parent := founder_root/)
  // No hay campo de nombre: el autor sale de la cuenta, nunca del cuerpo de la petición.
  assert.doesNotMatch(read('modules/hunt/server/api/hunt/entries/[id]/comments.post.ts'), /body\??\.authorName|authorName\?:/)
})

// ── Escapado de HTML ────────────────────────────────────────────────────────
test('user text is rendered escaped: a <script> shows as literal text', async () => {
  const hostile = '<script>alert(1)</script> & <img src=x onerror=alert(2)>'
  assert.equal(filterHuntComment(hostile).decision, 'allow')
  assert.equal(filterHuntComment(hostile).normalizedBody, hostile) // se guarda tal cual, nunca se interpreta
  const html = await renderToString(createSSRApp({ render: () => h('p', hostile) }))
  assert.ok(!html.includes('<script>'))
  assert.ok(!html.includes('<img'))
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  // La UI de Hunt nunca usa v-html ni innerHTML.
  for (const file of walk(resolve(projectRoot, 'modules/hunt')).filter(f => /\.(vue|ts)$/.test(f) && !/[\\/]tests[\\/]/.test(f))) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /v-html|innerHTML/, file)
  }
  assert.match(read('modules/hunt/components/HuntCommentNode.vue'), /\{\{ comment\.body \}\}/)
  assert.match(read('modules/hunt/sections/HuntDescriptionSection.vue'), /\{\{ longDescription \}\}/)
})

// ── Descripción detallada ───────────────────────────────────────────────────
test('long description is plain text up to 2000 chars with at most two links', () => {
  assert.deepEqual(filterHuntLongDescription(undefined), { ok: true, value: null })
  assert.deepEqual(filterHuntLongDescription('   \n  '), { ok: true, value: null })
  assert.equal(filterHuntLongDescription('a'.repeat(2000)).ok, true)
  const long = filterHuntLongDescription('a'.repeat(2001))
  assert.equal(long.ok, false)
  assert.equal(long.reason, 'too_long')
  const links = filterHuntLongDescription('Mira https://a.com y https://b.com y también example.io')
  assert.equal(links.ok, false)
  assert.equal(links.reason, 'too_many_links')
  // Misma regla que los comentarios (countLinks): cada enlace cuenta una vez, con o sin esquema.
  assert.equal(filterHuntLongDescription('https://a.com y https://b.com').ok, true)
  assert.equal(filterHuntLongDescription('https://a.com, www.b.com y c.io').ok, false)
  assert.equal(filterHuntLongDescription('Mi sitio: https://a.com').ok, true)
  assert.equal(filterHuntLongDescription('a.com y b.com').ok, true)
  assert.equal(filterHuntLongDescription('a.com, b.com y c.com').ok, false)
  assert.equal(filterHuntLongDescription('<b>negrita</b>').value, '<b>negrita</b>') // literal, se escapa al renderizar
  assert.equal(filterHuntLongDescription('Uno\r\n\n\n\n\nDos').value, 'Uno\n\n\nDos')
  assert.equal(filterHuntLongDescription(42 as any).ok, false)
})

test('description block renders conditionally: content, skeleton while loading, hidden when empty', () => {
  assert.equal(descriptionBlockState({ longDescription: 'Texto', mediaCount: 0, pending: false, expected: true }), 'content')
  assert.equal(descriptionBlockState({ longDescription: null, mediaCount: 3, pending: false, expected: false }), 'content')
  assert.equal(descriptionBlockState({ longDescription: null, mediaCount: 0, pending: true, expected: true }), 'skeleton')
  assert.equal(descriptionBlockState({ longDescription: '  ', mediaCount: 0, pending: true, expected: false }), 'hidden')
  assert.equal(descriptionBlockState({ longDescription: null, mediaCount: 0, pending: false, expected: true }), 'hidden')
  // El bloque va debajo de la trayectoria financiera y y sigue: comentarios (dentro del mismo recuadro), propuesta y resto, repositorio, fundador y preguntas.
  const view = read('modules/visuals/views/SaasProfileView.vue')
  const order = ['<SaasRevenueChart', '<HuntDescriptionSection', '<HuntProfileSection', 'part="cards"', 'part="github"', 'part="founder"', 'part="faq"'].map(token => view.indexOf(token))
  assert.ok(order.every(i => i > -1), 'all sections present')
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'sections are in the Hunt order')
  assert.match(view, /<MoreStartupsSection/)
})

// ── "Mira más startups" ─────────────────────────────────────────────────────
test('next startups: the 3 after the current one in ranking order, wrapping to the start', () => {
  const ranked = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id }))
  assert.deepEqual(pickNextStartups(ranked, 'b').map(x => x.id), ['c', 'd', 'e'])
  assert.deepEqual(pickNextStartups(ranked, 'e').map(x => x.id), ['f', 'a', 'b'])
  assert.deepEqual(pickNextStartups(ranked, 'f').map(x => x.id), ['a', 'b', 'c'])
  assert.deepEqual(pickNextStartups(ranked, 'zzz').map(x => x.id), ['a', 'b', 'c'])
})

test('next startups never includes the current one or duplicates, and handles tiny rankings', () => {
  assert.deepEqual(pickNextStartups([{ id: 'a' }, { id: 'b' }], 'a').map(x => x.id), ['b'])
  assert.deepEqual(pickNextStartups([{ id: 'a' }], 'a'), [])
  assert.deepEqual(pickNextStartups([], 'a'), [])
  assert.deepEqual(pickNextStartups([{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: 'c' }], 'c').map(x => x.id), ['a', 'b'])
})

test('Mira más startups: 10 recommended in the right rail below the last ad AND 3 cards kept in the footer', () => {
  const rail = read('modules/ads/sections/AdsRightRailSection.vue')
  assert.ok(rail.indexOf('<MoreStartupsRailCard') > rail.indexOf('sideSlots[1]'))
  assert.match(read('modules/visuals/components/MoreStartupsRailCard.vue'), /v-if="slug && hasRichContent && items\.length"/)
  assert.match(read('modules/visuals/views/SaasProfileView.vue'), /facto_profile_rich_slug/)
  assert.match(read('modules/visuals/views/SaasProfileView.vue'), /<MoreStartupsSection :current-slug="huntSlug"/)
})

// ── Identidad, spec de UI y flag ────────────────────────────────────────────
test('comment UI: no counter, no name field, no stars under the title, full-width composer', () => {
  const section = read('modules/hunt/sections/HuntProfileSection.vue')
  const composer = read('modules/hunt/components/HuntCommentComposer.vue')
  assert.doesNotMatch(section, /t\?\.comments\b|commentsCount/)
  assert.doesNotMatch(composer, /authorName|name_placeholder/)
  assert.match(composer, /w-full/)
  assert.doesNotMatch(read('modules/visuals/sections/SaasHeaderSection.vue'), /HuntStarRating/)
  assert.match(section, /page \+ 1 >= pageCount/)
})

test('ES and EN keep the same Hunt keys after the new strings', () => {
  const es = JSON.parse(read('modules/hunt/locales/es.json'))
  const en = JSON.parse(read('modules/hunt/locales/en.json'))
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  const vEs = JSON.parse(read('modules/visuals/locales/es.json')).profile.bento
  const vEn = JSON.parse(read('modules/visuals/locales/en.json')).profile.bento
  assert.deepEqual(Object.keys(vEs).sort(), Object.keys(vEn).sort())
})

test('HUNT_ENABLED gates every new endpoint', () => {
  for (const file of ['[slug].get.ts', 'next.get.ts', 'entries/[id]/comments.get.ts', 'entries/[id]/comments.post.ts', 'entries/[id]/rating.put.ts', 'entries/[id].patch.ts']) {
    assert.match(read(`modules/hunt/server/api/hunt/${file}`), /requireHunt\(event\)/, file)
  }
  // El detalle Hunt es de solo lectura: no incrementa views ni daily_views.
  assert.doesNotMatch(read('modules/hunt/server/api/hunt/[slug].get.ts'), /\.update\(|\.insert\(|\.upsert\(|\.rpc\(/)
})

// ── Dashboard: activar Hunt con un único guardado explícito ──────────────────
test('settings card saves only on explicit save: no autosave, nothing uploaded on drop, one save() for everything', () => {
  const card = read('modules/hunt/components/HuntSettingsCard.vue')
  for (const gone of ['activate_hunt', 'save_tagline', 'save_long_description', 'upload_queue', 'AUTOSAVE_MS', 'setTimeout', 'scheduleAutosave', 'flushText', '@blur']) assert.ok(!card.includes(gone), gone)
  assert.match(card, /defineExpose\(\{ save, hasPendingChanges/)
  assert.match(card, /async function persistMedia/)
  // Elegir imágenes solo crea miniaturas locales: la subida ocurre dentro de persistMedia (al guardar).
  const addFiles = card.slice(card.indexOf('function addFiles'), card.indexOf('function onFileChange'))
  assert.ok(!addFiles.includes('$fetch') && !addFiles.includes('presign'), 'addFiles no debe tocar el servidor')
  assert.match(card, /await save\(\)[\s\S]*\/publish/)
  assert.match(card, /beforeunload/)
  assert.ok(!/shadow-\[0_0/.test(card), 'no glows in forms')
})

test('save() single-flight yields a turn so an empty save cannot stick', () => {
  const card = read('modules/hunt/components/HuntSettingsCard.vue')
  assert.match(card, /saving = \(async \(\) => \{\s*await Promise\.resolve\(\)/)
})

test('single-flight pattern: demonstrates the bug without the yield and the fix with it', async () => {
  const run = async (yieldFirst: boolean) => {
    let slot: Promise<void> | null = null
    const flush = () => {
      if (slot) return slot
      slot = (async () => {
        if (yieldFirst) await Promise.resolve()
        try { /* nada que guardar */ } finally { slot = null }
      })()
      return slot
    }
    await flush()
    await Promise.resolve()
    return slot
  }
  assert.notEqual(await run(false), null, 'sin ceder un turno la ranura queda atascada')
  assert.equal(await run(true), null, 'cediendo un turno la ranura se libera')
})

test('description is always visible and Hunt reads/saves degrade gracefully before the migration', () => {
  const card = read('modules/hunt/components/HuntSettingsCard.vue')
  assert.ok(!card.includes('descriptionOpen') && !card.includes('description_toggle'))
  for (const file of ['modules/hunt/server/api/hunt/entries.get.ts', 'modules/hunt/server/api/hunt/[slug].get.ts', 'server/api/saas/[slug].get.ts']) assert.match(read(file), /isMissingColumn/, file)
  assert.match(read('modules/hunt/server/api/hunt/entries/[id].patch.ts'), /'long_description' in updates \? 'id,status,tagline,long_description' : 'id,status,tagline'/)
  assert.match(read('modules/hunt/utils/error-message.ts'), /messages\.error_generic/)
})

test('dashboard "Guardar cambios" also saves Hunt', () => {
  const view = read('modules/dashboard/views/EditSaasView.vue')
  assert.match(view, /huntCard\.value\?\.save\(\)/)
  assert.match(view, /@save="saveAll"/)
})

test('PATCH accepts tagline and long description together; an unchanged tagline on a published entry is not an error', () => {
  const patch = read('modules/hunt/server/api/hunt/entries/[id].patch.ts')
  assert.match(patch, /tagline !== \(entry\.tagline \|\| ''\)/)
})

test('settings card locale keys exist in es and en and old keys are gone', () => {
  const es = JSON.parse(read('modules/hunt/locales/es.json'))
  const en = JSON.parse(read('modules/hunt/locales/en.json'))
  for (const key of ['autosave_saving', 'autosave_saved', 'unsaved_changes', 'save_changes', 'pending_upload_tag', 'partial_upload_error', 'error_generic', 'error_migration_pending', 'ready_title', 'ready_startup', 'ready_tagline', 'ready_media', 'publishing']) {
    assert.ok(es[key] && en[key], key)
  }
  for (const key of ['activate_hunt', 'save_tagline', 'upload_queue', 'queue_hint', 'save_long_description']) assert.ok(!(key in es) && !(key in en), key)
})

test('save() joined mid-flight re-runs so edits made during the save are not lost', () => {
  const src = readFileSync(new URL('../components/HuntSettingsCard.vue', import.meta.url), 'utf8')
  assert.match(src, /if \(saving\) return saving\.then\(ok => \(ok \? save\(\) : false\)\)/)
})

test('thread guides: line born under the parent avatar, elbow into each reply, line continues only while siblings follow', () => {
  const n = (id: string, parentId: string | null, depth: number, at: number) => ({ id, parentId, rootId: 'F', depth, createdAt: new Date(at).toISOString() })
  const nodes = flattenThread([n('F', null, 0, 1), n('a', 'F', 1, 10), n('a1', 'a', 2, 20), n('b', 'F', 1, 30)])
  const g = buildThreadGuides(nodes)
  assert.equal(g.get('F')?.hasChildren, true)
  assert.equal(g.get('F')?.elbow, false)
  assert.deepEqual(g.get('a'), { pass: [], elbow: true, continues: true, hasChildren: true })
  // a1 cuelga de a, y la línea del hilo de F pasa por a1 porque b (hermano posterior de a) aún viene.
  assert.deepEqual(g.get('a1'), { pass: [true], elbow: true, continues: false, hasChildren: false })
  assert.deepEqual(g.get('b'), { pass: [], elbow: true, continues: false, hasChildren: false })
})

test('thread rows: replies fold from level 3, inline depth stops at 5, focus re-bases a branch', () => {
  const chain = ['r', 'a', 'b', 'c', 'd', 'e', 'f']
  const nodes = chain.map((id, index) => ({ id, parentId: index ? chain[index - 1] : null, rootId: 'r', depth: index, authorName: id.toUpperCase(), createdAt: new Date(index).toISOString() }))
  const collapsed = buildThreadRows(nodes, { expanded: new Set(), focusId: null, cap: 4 })
  assert.deepEqual(collapsed.map(row => row.comment.id), ['r', 'a', 'b'])
  assert.equal(collapsed[2].hiddenReplies, 4)
  const open = buildThreadRows(nodes, { expanded: new Set(['b']), focusId: null, cap: 4 })
  assert.deepEqual(open.map(row => row.comment.id), ['r', 'a', 'b', 'c', 'd', 'e'])
  assert.equal(open[2].repliesOpen, true)
  assert.equal(open[5].canContinue, true)
  assert.equal(open[5].replyingTo, 'D')
  assert.equal(buildThreadRows(nodes, { expanded: new Set(['b']), focusId: null, cap: 2 })[3].replyingTo, 'B')
  const focus = buildThreadRows(nodes, { expanded: new Set(), focusId: 'e', cap: 4 })
  assert.deepEqual(focus.map(row => [row.comment.id, row.viewDepth]), [['e', 0], ['f', 1]])
  assert.equal(focus[0].replyingTo, '')
})

test('more startups: 10 for the rail + 3 different ones for the footer, seeded (stable) randomness', () => {
  const pool = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}` }))
  const a = pickMoreStartups(pool, 's5', 'slug-a:2026-11-20')
  assert.equal(a.rail.length, 10)
  assert.equal(a.footer.length, 3)
  const railIds = new Set(a.rail.map(x => x.id))
  assert.ok(a.footer.every(x => !railIds.has(x.id)), 'footer never repeats the rail')
  assert.ok(![...a.rail, ...a.footer].some(x => x.id === 's5'), 'never the current one')
  // Rail: solo las 24 que siguen a la actual en el ranking.
  const near = new Set(Array.from({ length: 24 }, (_, i) => `s${6 + i}`))
  assert.ok(a.rail.every(x => near.has(x.id)))
  // Misma semilla → mismo resultado (sin recalcular distinto por visita); otra startup/día → otro orden.
  assert.deepEqual(pickMoreStartups(pool, 's5', 'slug-a:2026-11-20'), a)
  assert.notDeepEqual(pickMoreStartups(pool, 's5', 'slug-a:2026-11-21').rail.map(x => x.id), a.rail.map(x => x.id))
  // Reserva pequeña: reparte lo que hay sin repetir ni inventar.
  const small = pickMoreStartups([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], 'a', 'x')
  assert.equal(small.rail.length + small.footer.length, 3)
  assert.deepEqual(pickMoreStartups([{ id: 'a' }], 'a', 'x'), { rail: [], footer: [] })
})

test('more startups cost control: one cached pool endpoint, no per-visit random, no slug-specific server query', () => {
  const endpoint = read('modules/hunt/server/api/hunt/next.get.ts')
  assert.match(endpoint, /s-maxage=600/)
  assert.match(endpoint, /\.limit\(MORE_STARTUPS_POOL_SIZE\)/)
  assert.match(endpoint, /getPublicLogoUrl\(saas\.logo_url\)/, 'huge inline data: logos must not bloat the cached pool')
  assert.doesNotMatch(endpoint, /getQuery|getHuntActor|getHuntAccount|getCookie/, 'response must be identical for every visitor (CDN-cacheable)')
  assert.ok(MORE_STARTUPS_POOL_SIZE <= 100)
  const composable = read('modules/visuals/composables/useMoreStartups.ts')
  assert.doesNotMatch(composable, /Math\.random/)
  assert.match(composable, /sharedLoad \?\?=/)
  assert.match(composable, /items\.length < MIN_POOL_SIZE/, 'a thin Hunt ranking is topped up from the catalog')
  assert.match(composable, /\$fetch<\{ items: MoreStartupItem\[\] \}>\('\/api\/hunt\/next'\)/, 'no per-slug query string')
  assert.match(read('modules/visuals/sections/MoreStartupsSection.vue'), /useMoreStartups[\s\S]*footer[\s\S]*SaasGemCard/)
  assert.match(read('modules/visuals/components/MoreStartupsRailCard.vue'), /rail: items/)
})

test('home latest launches: one cacheable endpoint identical for every visitor, rendered under a 10-row ranking', () => {
  const endpoint = read('modules/hunt/server/api/hunt/latest.get.ts')
  assert.match(endpoint, /s-maxage=60\b/)
  assert.match(endpoint, /\.limit\(LATEST_COUNT\)/)
  assert.match(endpoint, /getPublicLogoUrl\(saas\.logo_url\)/)
  assert.doesNotMatch(endpoint, /getQuery|getHuntActor|getHuntAccount|getCookie/, 'response must be identical for every visitor (CDN-cacheable)')
  const home = read('modules/visuals/views/VisualsView.vue')
  assert.match(home, /<RankingView :limit="10"[^>]*\/>\s*<HuntLatestSection \/>/)
  const latestSection = read('modules/hunt/sections/HuntLatestSection.vue')
  assert.match(latestSection, /\/api\/hunt\/latest/)
  assert.match(latestSection, /<HuntCard/)
})
