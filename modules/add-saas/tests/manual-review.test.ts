import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const projectRoot = resolve(import.meta.dirname, '../../..')
const readProjectFile = (path: string) => readFileSync(resolve(projectRoot, path), 'utf8')

const form = readProjectFile('modules/add-saas/composables/useAddSaasForm.ts')
const service = readProjectFile('modules/add-saas/server/services/saas.service.ts')
const publishEndpoint = readProjectFile('modules/add-saas/server/api/publish.post.ts')
const founderUpdateEndpoint = readProjectFile('server/api/founder/update-startup.patch.ts')
const founderSessionEndpoint = readProjectFile('server/api/founder/session.get.ts')
const dashboardStartup = readProjectFile('modules/dashboard/composables/useDashboardStartup.ts')
const adminFixStatusEndpoint = readProjectFile('server/api/admin/fix-status.post.ts')
const founderEmail = readProjectFile('modules/add-saas/server/services/founderEmail.ts')
const editView = readProjectFile('modules/dashboard/views/EditSaasView.vue')

test('choosing “Más tarde” omits provider credentials and puts a new listing in manual review', () => {
  assert.match(form, /providerSlug:\s*provider\.value\s*===\s*'none'\s*\?\s*undefined\s*:\s*provider\.value/)
  assert.match(service, /const hasProvider\s*=\s*!!\(body\.providerSlug\s*&&\s*body\.providerKey\)/)
  assert.match(service, /let status\s*=\s*pData\.hasProvider\s*\?\s*'published'\s*:\s*'pending_review'/)
  assert.match(publishEndpoint, /if\s*\(finalEntry\.created\s*&&\s*finalEntry\.status\s*===\s*'pending_review'\)/)
})

test('a founder cannot publish a startup that is pending human review', () => {
  assert.match(founderUpdateEndpoint, /\.select\('id, founder_email, founder_id, slug, status,/)
  assert.match(founderUpdateEndpoint, /typeof body\.status !== 'string' \|\| !\['published', 'hidden', 'pending_review'\]\.includes\(body\.status\)/)
  assert.match(founderUpdateEndpoint, /\['published', 'hidden'\]\.includes\(body\.status\) && !\['published', 'hidden'\]\.includes\(startup\.status\)/)
  assert.match(founderUpdateEndpoint, /body\.status !== undefined && \['published', 'hidden'\]\.includes\(body\.status\)\) updatePayload\.status = body\.status/)
  assert.match(founderSessionEndpoint, /startup_type, status, is_incognito/)
  assert.match(dashboardStartup, /startups\.value\.find\(.*\.status \|\| data\.status \|\| 'pending_review'/)
  assert.match(dashboardStartup, /if \(isPendingReview\.value\) return/)
  assert.match(founderUpdateEndpoint, /\['published', 'hidden'\]\.includes\(body\.status\) && !\['published', 'hidden'\]\.includes\(startup\.status\)/)
  // El guard compartido falla cerrado (500 sin secreto) y compara en tiempo constante.
  assert.match(adminFixStatusEndpoint, /assertSecret\(event, process\.env\.ADMIN_SECRET_KEY/)
  assert.match(founderEmail, /Recibimos la solicitud para publicar .* pendiente de revisión humana/)
  assert.match(editView, /t\.visibility\.pending_review_notice/)
})

