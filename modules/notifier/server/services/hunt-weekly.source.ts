import { addDays } from '../../../hunt/utils/week'
import type { HuntWeeklySourceEntry } from './detectors/hunt-weekly.detector'

/** Data access for Facto Hunt used by the notifier (injectable for tests). */
export interface HuntDataSource {
  /** Published, non-incognito launches of the Monday–Sunday week starting at `weekStart`, ranked. */
  getWeekEntries(weekStart: string): Promise<HuntWeeklySourceEntry[]>
  /** Number of published launches with launch_date in [fromDate, toDate] (inclusive, YYYY-MM-DD). */
  countLaunches(fromDate: string, toDate: string): Promise<number>
}

export class SupabaseHuntDataSource implements HuntDataSource {
  private async client() {
    const { supabase } = await import('~/server/lib/supabase')
    return supabase
  }

  async getWeekEntries(weekStart: string): Promise<HuntWeeklySourceEntry[]> {
    const supabase = await this.client()
    const { data, error } = await supabase.from('hunt_entries')
      .select('upvotes_count,downvotes_count,vote_score,comments_count,saas_entries!inner(name,slug,status,is_incognito)')
      .eq('status', 'published')
      .eq('saas_entries.status', 'published')
      .eq('saas_entries.is_incognito', false)
      .gte('launch_date', weekStart)
      .lte('launch_date', addDays(weekStart, 6))
      .order('vote_score', { ascending: false })
      .order('upvotes_count', { ascending: false })
      .order('rating_average', { ascending: false, nullsFirst: false })
      .order('launched_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(200)
    if (error) throw new Error(`Hunt weekly query failed: ${error.message}`)
    return ((data as any[]) || []).map((row) => {
      const saas = Array.isArray(row.saas_entries) ? row.saas_entries[0] : row.saas_entries
      return {
        name: saas?.name || 'Startup',
        slug: saas?.slug || '',
        voteScore: Number(row.vote_score) || 0,
        upvotes: Number(row.upvotes_count) || 0,
        downvotes: Number(row.downvotes_count) || 0,
        comments: Number(row.comments_count) || 0
      }
    })
  }

  async countLaunches(fromDate: string, toDate: string): Promise<number> {
    const supabase = await this.client()
    const { count, error } = await supabase.from('hunt_entries')
      .select('id,saas_entries!inner(id)', { count: 'exact', head: true })
      .eq('status', 'published')
      .eq('saas_entries.status', 'published')
      .gte('launch_date', fromDate)
      .lte('launch_date', toDate)
    if (error) return 0
    return count || 0
  }
}
