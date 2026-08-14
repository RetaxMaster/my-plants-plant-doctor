import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeCarePlanArtifact } from './care-plan-artifact.js';

// A realistic slice of GET /plants/:id/care, plus §4.1's per-task history block, plus a key this seam has
// never heard of. The unknown key is the POINT: the doctor's care-plan artifact must be a VERBATIM
// persistence of the API's response, so a block the API adds tomorrow reaches the agent by construction and
// never needs a second edit here. A whitelist would silently drop it and every test naming only today's
// fields would stay green.
const PLAN = {
  plantId: 'p1',
  tasks: [{ task: 'WATER', nextDueOn: '2026-08-16', daysUntilDue: 2, status: 'upcoming' }],
  taskHistory: {
    WATER: { lastDoneOn: '2026-08-14', doneToday: true },
    FERTILIZE: { lastDoneOn: '2026-07-02', doneToday: false },
    REPOT: { lastDoneOn: null, doneToday: false },
    ROTATE: { lastDoneOn: null, doneToday: false },
    CLEAN_LEAVES: { lastDoneOn: '2026-06-30', doneToday: false },
    MIST: { lastDoneOn: null, doneToday: false },
  },
  aBlockThisSeamHasNeverHeardOf: { nested: [1, 2, 3], flag: false },
};

describe('writeCarePlanArtifact', () => {
  it('writes context/care-plan.json under the session workspace and returns its absolute path', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'doctor-ws-'));
    try {
      const outPath = writeCarePlanArtifact(workspace, PLAN);
      expect(outPath).toBe(join(workspace, 'context', 'care-plan.json'));
      expect(JSON.parse(readFileSync(outPath, 'utf8'))).toEqual(PLAN);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it('persists the response VERBATIM — no whitelist, no reshaping, unknown blocks survive', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'doctor-ws-'));
    try {
      const raw = readFileSync(writeCarePlanArtifact(workspace, PLAN), 'utf8');
      // Deep equality already proves nothing was dropped; these two assert the two facts the agent guide
      // now promises by name, so a future "tidy up the artifact" edit fails here instead of in production.
      expect(JSON.parse(raw).taskHistory).toEqual(PLAN.taskHistory);
      expect(JSON.parse(raw).aBlockThisSeamHasNeverHeardOf).toEqual(PLAN.aBlockThisSeamHasNeverHeardOf);
      expect(raw.endsWith('\n')).toBe(true);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it('creates the context directory when it does not exist yet', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'doctor-ws-'));
    try {
      expect(() => writeCarePlanArtifact(workspace, { plantId: 'p1' })).not.toThrow();
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});
