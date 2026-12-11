import type { NotifierOrchestrator } from './notifier.orchestrator'

/**
 * Startups that entered through /hunt/submit already have a hunt_entries row when they are
 * approved; those are announced as `hunt_launch` when the Hunt entry is published, so the
 * generic `new_startup` notice is skipped to avoid a double announcement.
 */
export async function notifyNewStartupUnlessHunt(
  saasId: string,
  orchestrator?: Pick<NotifierOrchestrator, 'notifyNewStartupReactive'>,
  hasHuntEntry: (id: string) => Promise<boolean> = defaultHasHuntEntry
) {
  if (await hasHuntEntry(saasId)) {
    return { success: true, skipReason: 'Startup comes from Facto Hunt: announced as hunt_launch' }
  }
  if (!orchestrator) {
    const { NotifierOrchestrator: Orchestrator } = await import('./notifier.orchestrator')
    orchestrator = new Orchestrator()
  }
  return orchestrator.notifyNewStartupReactive(saasId)
}

async function defaultHasHuntEntry(saasId: string): Promise<boolean> {
  const { supabase } = await import('~/server/lib/supabase')
  const { data } = await supabase.from('hunt_entries').select('id').eq('saas_id', saasId).maybeSingle()
  return Boolean(data)
}
