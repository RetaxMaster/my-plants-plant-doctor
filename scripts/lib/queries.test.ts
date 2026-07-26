import { describe, expect, it, vi } from 'vitest';
import {
  buildCareEventsQuery, buildClinicalRecordsQuery, buildProgressEntriesQuery, buildTrackingSummaryQuery,
  loadCareEvents, loadClinicalRecords, loadPlantBundle, loadTrackingSummary,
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

  // The lifecycle columns must be part of the bundle: they drive the frozen-plant notice the doctor reads at
  // context load. A regression that dropped them would silently render every frozen plant as ACTIVE again.
  it('loadPlantBundle fetches the lifecycle state + frozen labels', async () => {
    const execute = vi.fn().mockResolvedValue([[{ id: 'plant-7', species_slug: 'monstera-deliciosa' }], []]);
    await loadPlantBundle({ execute } as never, 'plant-7');
    const sql = String(execute.mock.calls[0][0]);
    expect(sql).toContain('lifecycle_state');
    expect(sql).toContain('lifecycle_changed_at');
    expect(sql).toContain('frozen_place_label');
    expect(sql).toContain('frozen_city_label');
  });
});

describe('buildTrackingSummaryQuery', () => {
  it('covers the ENTIRE record — no window clause, no bound date', () => {
    const q = buildTrackingSummaryQuery('p1');
    expect(q.sql).not.toContain('DATE_SUB');
    expect(q.sql).not.toContain('INTERVAL');
    expect(q.params).toEqual(['p1', 'p1', 'p1', 'p1']);
  });

  it('reads the earliest occurredOn across BOTH care events and progress entries', () => {
    const q = buildTrackingSummaryQuery('p1');
    expect(q.sql).toContain('care_events');
    expect(q.sql).toContain('plant_progress_entries');
    expect(q.sql).toContain('MIN(');
    expect(q.sql).toContain('tracking_started_on');
    expect(q.sql).toContain('total_care_events');
    expect(q.sql).toContain('total_progress_entries');
  });

  it('does NOT derive tracking start from plants.created_at (row insert ≠ tracking start)', () => {
    expect(buildTrackingSummaryQuery('p1').sql).not.toContain('created_at');
  });

  it('binds no JS date — every param is the pinned plant id (project MariaDB date rule)', () => {
    const q = buildTrackingSummaryQuery('p1');
    expect(q.params.every((p) => p === 'p1')).toBe(true);
    expect(q.sql).not.toMatch(/toISOString|\dT\d\d:/);
  });
});

describe('buildClinicalRecordsQuery', () => {
  it('windows DB-side with DATE_SUB/CURDATE — never a bound JS date', () => {
    const q = buildClinicalRecordsQuery('p1', 3);
    expect(q.sql).toContain('DATE_SUB(CURDATE(), INTERVAL ? MONTH)');
    expect(q.sql).toContain('ORDER BY `recorded_on` ASC');
    expect(q.params).toEqual(['p1', 3]);
    // Two DIFFERENT guards, both restored per code review: no bound param is an object (catches a bound
    // `Date`), AND no ISO literal is ever baked into the SQL STRING itself (catches a `toISOString()` call
    // string-concatenated into the query) — the two failure modes are independent of each other.
    expect(q.params.every((p) => typeof p !== 'object')).toBe(true);
    expect(q.sql).not.toMatch(/toISOString|\dT\d\d:/);
  });
  it('omits the window clause for the full history', () => {
    expect(buildClinicalRecordsQuery('p1', null).sql).not.toContain('DATE_SUB');
  });
});

describe('loadClinicalRecords', () => {
  it('runs the built query against the injected connection and passes only the pinned id + window', async () => {
    const execute = vi.fn().mockResolvedValue([[
      { recorded_on: '2026-07-20', body: '# Diagnosis\n\nEarly root rot.', created_at: new Date(2026, 6, 20) },
    ], []]);
    const rows = await loadClinicalRecords({ execute } as never, 'plant-7', 3);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('`plant_clinical_records`'), ['plant-7', 3]);
    expect(rows).toEqual([
      { recorded_on: '2026-07-20', body: '# Diagnosis\n\nEarly root rot.', created_at: new Date(2026, 6, 20) },
    ]);
  });
});

describe('loadTrackingSummary', () => {
  it('returns the single summary row', async () => {
    const execute = vi.fn().mockResolvedValue([[{
      tracking_started_on: '2026-01-04', total_care_events: 41, total_progress_entries: 12,
    }], []]);
    const row = await loadTrackingSummary({ execute } as never, 'p1');
    expect(execute.mock.calls[0][1]).toEqual(['p1', 'p1', 'p1', 'p1']);
    expect(row).toEqual({ tracking_started_on: '2026-01-04', total_care_events: 41, total_progress_entries: 12 });
  });

  it('returns null when the query yields no row rather than throwing', async () => {
    const execute = vi.fn().mockResolvedValue([[], []]);
    expect(await loadTrackingSummary({ execute } as never, 'p1')).toBeNull();
  });
});
