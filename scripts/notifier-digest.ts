import 'dotenv/config'
import { NotifierOrchestrator } from '../modules/notifier/server/services/notifier.orchestrator'

async function main() {
  console.log('--- [Facto Notifier] Running Smart Digest Cycle ---')
  const orchestrator = new NotifierOrchestrator()

  try {
    const force = process.argv.includes('--force')
    const dryRun = process.argv.includes('--dry-run')
    const result = await orchestrator.runSmartDigestCycle({ force, dryRun })
    console.log('Result:', JSON.stringify(result, null, 2))
    process.exit(0)
  } catch (err: any) {
    console.error('[Facto Notifier] Fatal Error:', err)
    process.exit(1)
  }
}

main()
