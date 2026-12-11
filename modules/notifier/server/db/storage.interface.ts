import type { NotificationEvent, SystemSnapshotState, EventStatus, EventType } from '../../types'

export interface StorageProvider {
  enqueueEvent<T = any>(event: Omit<NotificationEvent<T>, 'id' | 'createdAt' | 'updatedAt' | 'attempts'>): Promise<NotificationEvent<T> | null>
  getPendingEvents(limit?: number): Promise<NotificationEvent[]>
  updateEventStatus(
    id: string,
    update: {
      status: EventStatus
      attempts?: number
      lastError?: string | null
      skipReason?: string | null
      telegramMessageId?: number | null
      processedAt?: string
    }
  ): Promise<void>
  countSentMilestonesToday(todayDateStr: string): Promise<number>
  /** Events created at or after `sinceIso` (optional; used by the smart digest scheduler). */
  getEventsSince?(sinceIso: string): Promise<NotificationEvent[]>
  /** Events of a type created at or after `sinceIso` (any status). Optional for older providers. */
  getRecentEventsByType?(eventType: EventType, sinceIso: string): Promise<NotificationEvent[]>
  /** Reclamo atómico pending -> sending: true solo si esta llamada es la que cambió el estado. Opcional. */
  claimEvent?(id: string): Promise<boolean>
  /** Devuelve a pending los 'sending' cuyo updated_at es anterior a olderThanIso (reclamos abandonados). Opcional. */
  releaseStaleClaims?(olderThanIso: string): Promise<number>

  // Snapshot operations
  getLatestSnapshot(type?: string): Promise<{ id: string; state: SystemSnapshotState; createdAt: string } | null>
  saveSnapshot(state: SystemSnapshotState, type?: string): Promise<void>

  // Distributed Lock operations
  acquireLock(lockKey: string, owner: string, ttlSeconds: number): Promise<boolean>
  releaseLock(lockKey: string, owner: string): Promise<boolean>
}
