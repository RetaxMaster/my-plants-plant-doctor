import { loadDoctorContext, sessionWorkspace } from './lib/context.js';
import { writeCarePlanArtifact } from './lib/care-plan-artifact.js';
import { createApiClient } from '@retaxmaster/my-plants-species-schema/agent-kit/api';

// Fetch the ALREADY-COMPUTED care plan for the pinned plant: due tasks, the viability semaphore + reasons,
// soilDrynessBeforeWatering, crowding, and the per-task last-done/done-today history. This is what the
// system is actually doing now — the real output, not the theory (spec §4.3).
//
// The response is persisted VERBATIM by `writeCarePlanArtifact` — never filtered here. `taskHistory` is the
// unwindowed, unpaginated answer to "was this task done today, and when was it last done" for all six
// tasks, and it reaches the agent only because this tool does not reshape what the API sent.
async function main(): Promise<void> {
  const ctx = loadDoctorContext();
  const client = createApiClient(ctx);
  const plan = await client.getJson(`/plants/${ctx.plantId}/care`);
  const outPath = writeCarePlanArtifact(sessionWorkspace(), plan);
  // ABSOLUTE path: cwd is the doctor checkout, not the session workspace — read/pass this exact path.
  console.log(`Wrote the care plan for plant ${ctx.plantId} to:\n  ${outPath}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
