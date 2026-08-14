import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// `read-care-plan.ts` calls main() at import, so it cannot be imported by a test. Its BEHAVIOUR is tested
// where it lives — scripts/lib/care-plan-artifact.test.ts. What this file pins is the wiring: that the tool
// still goes through the shared seam and still hands the API's whole response to it.
const SRC = readFileSync(fileURLToPath(new URL('./read-care-plan.ts', import.meta.url)), 'utf8');

describe('read-care-plan.ts uses the shared seam', () => {
  it('writes the artifact through writeCarePlanArtifact, never a second inline write', () => {
    expect(SRC).toContain('writeCarePlanArtifact(sessionWorkspace(), plan)');
    expect(SRC).not.toContain('writeFileSync');
    expect(SRC).not.toContain('mkdirSync');
  });

  it('hands the WHOLE care response to the seam — no field picking in the tool', () => {
    expect(SRC).toContain('const plan = await client.getJson(`/plants/${ctx.plantId}/care`)');
    // The exact regression this guards: a "tidy" refactor that destructures the response and forwards a
    // subset would silently drop taskHistory (and every future block) before it ever reaches the agent.
    expect(SRC).not.toMatch(/const\s*\{[^}]*\}\s*=\s*plan/);
  });

  it('never reaches a write endpoint — the care-plan read is a read', () => {
    expect(SRC).not.toContain('postJson');
  });
});
