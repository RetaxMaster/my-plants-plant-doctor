import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDoctorContext } from './lib/context.js';
import { resolveSessionWorkspace } from './lib/workspace.js';
import { createApiClient } from './lib/api.js';

// Fetch the ALREADY-COMPUTED care plan for the pinned plant: due tasks, the viability semaphore + reasons,
// soilDrynessBeforeWatering, and crowding. This is what the system is actually doing now — the real output,
// not the theory (spec §4.3).
async function main(): Promise<void> {
  const ctx = loadDoctorContext();
  const workspace = resolveSessionWorkspace();
  const client = createApiClient(ctx);
  const plan = await client.getJson(`/plants/${ctx.plantId}/care`);
  const contextDir = join(workspace, 'context');
  mkdirSync(contextDir, { recursive: true });
  writeFileSync(join(contextDir, 'care-plan.json'), JSON.stringify(plan, null, 2) + '\n', 'utf8');
  console.log(`Wrote care-plan.json for plant ${ctx.plantId}.`);
}

main().catch((err) => { console.error(err); process.exit(1); });
