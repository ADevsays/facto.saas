import assert from 'node:assert/strict'
import test from 'node:test'

const insertedEntries = []
const originalFetch = globalThis.fetch

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'content-range': '0-0/1'
    }
  })
}

test('the built backend saves a no-provider submission as pending_review', async () => {
  process.env.SUPABASE_URL = 'http://supabase.test'
  process.env.SUPABASE_SERVICE_KEY = 'test-service-key'

  globalThis.fetch = async (input, init = {}) => {
    const requestUrl = new URL(input.toString())
    const table = requestUrl.pathname.split('/').at(-1)
    const method = (init.method || input.method || 'GET').toUpperCase()

    if (table === 'saas_entries' && method === 'GET') {
      if (insertedEntries.length) {
        const finalEntry = {
          ...insertedEntries[0],
          categories: [{ name: 'Software', slug: 'software' }],
          countries: [{ name: 'Global', slug: 'global', flag: '🌐' }],
          payment_providers: null
        }
        return json(finalEntry)
      }
      return json([])
    }

    if (table === 'saas_entries' && method === 'POST') {
      const entry = JSON.parse(init.body)
      insertedEntries.push({ ...entry, id: 'e2e-manual-review', published_at: null })
      return json(insertedEntries[0])
    }

    if (table === 'saas_categories' || table === 'saas_countries') return json([])
    throw new Error(`Unexpected Supabase request: ${method} ${requestUrl}`)
  }

  try {
    const { u: upsertSaasEntry } = await import('../../../.output/server/chunks/_/saas.service.mjs')
    const result = await upsertSaasEntry(
      {
        name: 'E2E Manual Review',
        websiteUrl: 'https://manual-review.example',
        founderEmail: 'review@example.test',
        startupType: 'Test startup',
        categorySlugs: ['software'],
        countrySlug: 'global',
        isIncognito: false
      },
      'https://manual-review.example',
      { providerId: null, providerKeyEncrypted: null, mrr: null, currency: 'USD', hasProvider: false },
      [{ id: 'category-id', name: 'Software', slug: 'software' }],
      { id: 1, name: 'Global', slug: 'global', flag: '🌐' }
    )

    assert.equal(insertedEntries.length, 1)
    assert.equal(insertedEntries[0].status, 'pending_review')
    assert.equal(insertedEntries[0].provider_id, undefined)
    assert.equal(result.status, 'pending_review')
  } finally {
    globalThis.fetch = originalFetch
  }
})
