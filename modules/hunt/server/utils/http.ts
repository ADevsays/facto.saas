import type { H3Event } from 'h3'
import { isHuntEnabled } from '../../const/config'

export function requireHunt(event: H3Event) {
  if (!isHuntEnabled()) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'hunt_disabled' } })
  setResponseHeaders(event, { 'Cache-Control': 'private, no-store, max-age=0', 'CDN-Cache-Control': 'no-store' })
}

export function requireUuid(value: string | undefined) {
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  }
  return value
}

/**
 * Lee el cuerpo cortando en cuanto se superan maxBytes (no acumula todo antes de comprobar).
 * Si h3 ya dejó el cuerpo en memoria (event._requestBody) se usa tal cual.
 */
async function readCappedRawBody(event: H3Event, maxBytes: number): Promise<Buffer | null> {
  const preset = (event as unknown as { _requestBody?: unknown })._requestBody
  if (Buffer.isBuffer(preset)) return preset.byteLength > maxBytes ? null : preset

  const presetStream = preset && typeof (preset as ReadableStream).getReader === 'function' ? preset as ReadableStream<Uint8Array> : null
  const webBody = (presetStream ?? event.web?.request?.body) as ReadableStream<Uint8Array> | null | undefined
  if (!presetStream && preset) {
    // Forma de cuerpo que h3 ya consumió o no conocemos: se lee como antes (sin tope en streaming).
    return readRawBody(event, false) as Promise<Buffer>
  }
  if (webBody && typeof webBody.getReader === 'function') {
    const reader = webBody.getReader()
    const chunks: Buffer[] = []
    let total = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(Buffer.from(value))
    }
    return Buffer.concat(chunks)
  }

  const req = event.node.req
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.byteLength
    if (total > maxBytes) return null
    chunks.push(buffer)
  }
  return Buffer.concat(chunks)
}

export async function readHuntBody<T = Record<string, unknown>>(event: H3Event, maxBytes = 32 * 1024): Promise<T> {
  const contentType = (getHeader(event, 'content-type') || '').split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    throw createError({ statusCode: 415, statusMessage: 'JSON request body required', data: { code: 'invalid_content_type' } })
  }

  const declaredLength = Number(getHeader(event, 'content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw createError({ statusCode: 413, statusMessage: 'Request body is too large', data: { code: 'payload_too_large' } })
  }

  const raw = await readCappedRawBody(event, maxBytes)
  if (!raw || raw.byteLength > maxBytes) {
    throw createError({ statusCode: 413, statusMessage: 'Request body is too large or empty', data: { code: 'payload_too_large' } })
  }
  let parsed: unknown
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) }
  catch { throw createError({ statusCode: 400, statusMessage: 'Invalid JSON request body', data: { code: 'invalid_request_body' } }) }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid JSON request body', data: { code: 'invalid_request_body' } })
  }
  return parsed as T
}
