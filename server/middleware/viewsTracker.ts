// Profile views are recorded by the profile endpoint, where the SaaS ID is
// known. Counting arbitrary SSR page requests here mixed home/catalog visits
// into the daily profile views series and made it disagree with profile totals.
export default defineEventHandler(() => {})
