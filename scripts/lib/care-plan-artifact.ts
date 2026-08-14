import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Persist the ALREADY-COMPUTED care plan (`GET /plants/:id/care`) into the session workspace.
 *
 * VERBATIM, and that is the contract — not an implementation detail. The API publishes the plan's blocks
 * (due tasks, the viability semaphore, `soilDrynessBeforeWatering`, crowding, and the per-task
 * last-done/done-today history) and this seam persists ALL of them without a whitelist, so a block the API
 * adds later reaches the agent with no edit here. A reshaping step would be a second, private copy of the
 * response contract — exactly the fork this project forbids.
 *
 * Returns the ABSOLUTE path written: the tool's cwd is the doctor checkout, never the session workspace,
 * so every path handed to the agent (or to a subagent) must be absolute.
 */
export function writeCarePlanArtifact(workspace: string, plan: unknown): string {
  const contextDir = join(workspace, 'context');
  mkdirSync(contextDir, { recursive: true });
  const outPath = join(contextDir, 'care-plan.json');
  writeFileSync(outPath, JSON.stringify(plan, null, 2) + '\n', 'utf8');
  return outPath;
}
