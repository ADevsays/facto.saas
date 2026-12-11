import 'dotenv/config'
import { describe, it } from 'node:test'
import assert from 'node:assert'
import { NotifierOrchestrator } from '../server/services/notifier.orchestrator'
import { MemoryStorageProvider } from '../server/db/memory.storage'
import { TelegramClient } from '../server/services/telegram.client'
import { AntiSpamService } from '../server/services/anti-spam.service'
import { OutboxService } from '../server/services/outbox.service'
import { renderAdSlotTakenMessage } from '../server/services/formatters/message.templates'
import type { TelegramSendMessageOptions, TelegramMessageResult } from '../types'

// Never hits the real Telegram API: dryRun + captured sends.
class CapturingClient extends TelegramClient {
  public sent: TelegramSendMessageOptions[] = []
  constructor() { super({ dryRun: true }) }
  async sendMessage(options: TelegramSendMessageOptions): Promise<TelegramMessageResult> {
    this.sent.push(options)
    return { message_id: this.sent.length, date: 0, chat: { id: 1, type: 'channel' } }
  }
  getDefaultChannelId(): string { return '@test' }
}

class NoSilence extends AntiSpamService {
  isSilenceHour(): boolean { return false }
}

function setup(antiSpam: AntiSpamService = new NoSilence()) {
  const storage = new MemoryStorageProvider()
  const client = new CapturingClient()
  const orchestrator = new NotifierOrchestrator({ storage, telegramClient: client, antiSpam, visitsProvider: {} as any })
  return { storage, client, orchestrator }
}

describe('ad_slot_taken template', () => {
  it('renders a free slot purchase with CTA to buy_ad and Telegram UTM', () => {
    const r = renderAdSlotTakenMessage({ kind: 'single', adId: 'a1', position: 3, price: 5, nextPrice: 6, wasOutbid: false, adName: null })
    assert.ok(r.valid)
    assert.match(r.text, /Puesto #3 ocupado<\/b>/)
    assert.match(r.text, /Alguien lo tomó por \$5 y ya aparece en el riel izquierdo/)
    assert.match(r.text, /pujar desde <b>\$6<\/b>/)
    assert.match(r.text, /Ver puestos y precios →/)
    assert.doesNotMatch(r.text, /banda/)
    assert.match(r.text, /\/\?action=buy_ad&utm_source=telegram&utm_medium=channel&utm_campaign=ad_slot_taken/)
  })

  it('renders an outbid with the price to take it back and the public name escaped', () => {
    const r = renderAdSlotTakenMessage({ kind: 'single', adId: 'a2', position: 1, price: 11, nextPrice: 12, wasOutbid: true, adName: 'Acme <b>' })
    assert.ok(r.valid)
    assert.match(r.text, /Acme &lt;b&gt;<\/b>? ?/)
    assert.match(r.text, /Puesto #1 superado<\/b>/)
    assert.match(r.text, /destacado dentro de la lista de Facto Hunt/)
    assert.match(r.text, /Recuperarlo cuesta desde <b>\$12<\/b>/)
    assert.doesNotMatch(r.text, /\$1\b/)
  })

  it('places slots 11-12 in the right column and computes the real next price when missing', () => {
    const r = renderAdSlotTakenMessage({ kind: 'single', adId: 'a3', position: 11, price: 5, wasOutbid: false, adName: 'Beta' })
    assert.ok(r.valid)
    assert.match(r.text, /la columna derecha/)
    assert.match(r.text, /pujar desde <b>\$6<\/b>/)
  })

  it('renders the hourly summary and rejects invalid payloads', () => {
    const s = renderAdSlotTakenMessage({ kind: 'summary', count: 4, positions: [5, 2, 2, 9] })
    assert.ok(s.valid)
    assert.match(s.text, /<b>4 puestos<\/b> de anuncio cambiaron de manos/)
    assert.match(s.text, /Hay 12 puestos fijos en los laterales/)
    assert.doesNotMatch(s.text, /banda|por \$1/)
    assert.match(s.text, /\(#2, #5, #9\)/)
    assert.strictEqual(renderAdSlotTakenMessage({ kind: 'single', position: 0, price: 1 } as any).valid, false)
  })
})

describe('notifyAdSlotTakenReactive', () => {
  it('sends immediately, never includes email, and dedupes by ad_slot:<adId>', async () => {
    const { storage, client, orchestrator } = setup()
    const res = await orchestrator.notifyAdSlotTakenReactive({ adId: 'ad-1', position: 4, price: 1, adName: 'Acme', isPublic: true, email: 'x@y.com' } as any)
    assert.strictEqual(res.mode, 'sent')
    assert.strictEqual(client.sent.length, 1)
    assert.ok(!client.sent[0].text.includes('x@y.com'))
    assert.match(client.sent[0].text, /Acme/)

    const evts = await storage.getRecentEventsByType('ad_slot_taken', '1970-01-01')
    assert.strictEqual(evts[0].dedupeKey, 'ad_slot:ad-1')
    assert.strictEqual(evts[0].status, 'sent')

    const again = await orchestrator.notifyAdSlotTakenReactive({ adId: 'ad-1', position: 4, price: 1 })
    assert.strictEqual(again.mode, 'duplicate')
    assert.strictEqual(client.sent.length, 1)
  })

  it('hides the ad name when it is not public yet', async () => {
    const { client, orchestrator } = setup()
    await orchestrator.notifyAdSlotTakenReactive({ adId: 'ad-h', position: 2, price: 1, adName: 'Secret', isPublic: false })
    assert.ok(!client.sent[0].text.includes('Secret'))
    assert.match(client.sent[0].text, /Alguien/)
  })

  it('applies cooldown: a second purchase within the cooldown is scheduled, not sent', async () => {
    const { client, orchestrator } = setup()
    await orchestrator.notifyAdSlotTakenReactive({ adId: 'ad-1', position: 1, price: 11, wasOutbid: true })
    const second = await orchestrator.notifyAdSlotTakenReactive({ adId: 'ad-2', position: 2, price: 1 })
    assert.strictEqual(second.mode, 'scheduled')
    assert.strictEqual(client.sent.length, 1)
    assert.ok(new Date(second.scheduledFor!).getTime() > Date.now() + 8 * 60_000)
  })

  it('groups into one hourly summary after 3 purchases in the last hour', async () => {
    const { storage, client, orchestrator } = setup()
    for (let i = 1; i <= 3; i++) {
      await orchestrator.notifyAdSlotTakenReactive({ adId: `ad-${i}`, position: i, price: 1 })
    }
    const fourth = await orchestrator.notifyAdSlotTakenReactive({ adId: 'ad-4', position: 4, price: 1 })
    const fifth = await orchestrator.notifyAdSlotTakenReactive({ adId: 'ad-5', position: 5, price: 1 })
    assert.strictEqual(fourth.mode, 'grouped')
    assert.ok(fourth.summaryEventId)
    assert.strictEqual(fifth.mode, 'grouped')
    assert.strictEqual(client.sent.length, 1) // only the first one immediately (cooldown for 2 and 3)

    const evts = await storage.getRecentEventsByType('ad_slot_taken', '1970-01-01')
    const summaries = evts.filter(e => e.payload.kind === 'summary')
    assert.strictEqual(summaries.length, 1)
    assert.strictEqual(summaries[0].payload.count, 4)
    assert.deepStrictEqual(summaries[0].payload.positions, [1, 2, 3, 4])
    assert.strictEqual(evts.find(e => e.dedupeKey === 'ad_slot:ad-5')!.skipReason, 'grouped_into_hourly_summary')
  })

  it('respects quiet hours by scheduling for 07:00 local time', async () => {
    const { client, orchestrator } = setup(new AntiSpamService())
    // 08:00 UTC = 03:00 America/Bogota (default timezone)
    const res = await orchestrator.notifyAdSlotTakenReactive({ adId: 'ad-n', position: 6, price: 1, now: new Date('2026-11-25T08:00:00.000Z') })
    assert.strictEqual(res.mode, 'scheduled')
    assert.strictEqual(res.scheduledFor, '2026-11-25T12:00:00.000Z')
    assert.strictEqual(client.sent.length, 0)
  })

  it('outbox delivers scheduled ad_slot_taken events once due', async () => {
    const { storage, client } = setup()
    await storage.enqueueEvent({
      eventType: 'ad_slot_taken',
      dedupeKey: 'ad_slot:due',
      payload: { kind: 'single', adId: 'due', position: 7, price: 3, nextPrice: 4, wasOutbid: true },
      priority: 'high',
      status: 'pending',
      maxAttempts: 3,
      scheduledFor: new Date(Date.now() - 1000).toISOString()
    })
    const outbox = new OutboxService(storage, client, new NoSilence())
    const r = await outbox.processOutbox()
    assert.strictEqual(r.sent, 1)
    assert.match(client.sent[0].text, /Puesto #7 superado<\/b>/)
  })

  it('rejects invalid input without throwing', async () => {
    const { orchestrator } = setup()
    const res = await orchestrator.notifyAdSlotTakenReactive({ adId: '', position: 1, price: 1 })
    assert.strictEqual(res.success, false)
  })
})
