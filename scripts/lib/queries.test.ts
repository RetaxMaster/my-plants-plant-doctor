import { describe, expect, it, vi } from 'vitest';
import {
  buildCareEventsQuery, buildProgressEntriesQuery, loadCareEvents, loadPlantBundle,
} from './queries.js';

describe('read query builders — one plant, DB-side date window', () => {
  it('windows care events in the DB (DATE_SUB/INTERVAL) and binds [plantId, months]', () => {
    const q = buildCareEventsQuery('plant-7', 3);
    expect(q.sql).toContain('DATE_SUB(CURDATE(), INTERVAL ? MONTH)');
    expect(q.sql).not.toMatch(/toISOString|\dT\d\d:/); // no JS/ISO date literal ever
    expect(q.params).toEqual(['plant-7', 3]);
  });

  it('omits the window entirely for a full-history read and binds only [plantId]', () => {
    const q = buildCareEventsQuery('plant-7', null);
    expect(q.sql).not.toContain('INTERVAL');
    expect(q.params).toEqual(['plant-7']);
  });

  it('progress entries also window in the DB and bind [plantId, months]', () => {
    const q = buildProgressEntriesQuery('plant-7', 3);
    expect(q.sql).toContain('DATE_SUB(CURDATE(), INTERVAL ? MONTH)');
    expect(q.params).toEqual(['plant-7', 3]);
  });

  it('loadCareEvents runs the built query against the injected connection and passes only the pinned id', async () => {
    const execute = vi.fn().mockResolvedValue([[{ task: 'WATER' }], []]);
    const rows = await loadCareEvents({ execute } as never, 'plant-7', 3);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('`care_events`'), ['plant-7', 3]);
    expect(rows).toEqual([{ task: 'WATER' }]);
  });

  it('loadPlantBundle selects the plant by the pinned id only', async () => {
    const execute = vi.fn().mockResolvedValue([[{ id: 'plant-7', species_slug: 'monstera-deliciosa' }], []]);
    await loadPlantBundle({ execute } as never, 'plant-7');
    expect(execute.mock.calls[0][1]).toEqual(['plant-7']);
  });
});
