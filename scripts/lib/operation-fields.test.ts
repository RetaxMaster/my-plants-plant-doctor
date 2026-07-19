import { describe, expect, it } from 'vitest';
import { plantProfileUpdateSchema } from '@retaxmaster/my-plants-species-schema';
import {
  FREQUENCY_BEARING_TASKS, PROFILE_FIELDS, PROGRESS_TAG_KEYS, HEALTH_VALUES,
  MAX_OBSERVATIONS, MAX_SIZE_CM, assertFrequencyTask, assertHealth, isProfileField,
} from './operation-fields.js';

describe('operation field vocabulary', () => {
  it('names exactly the 9 profile fields (spec §7.1)', () => {
    expect([...PROFILE_FIELDS].sort()).toEqual([
      'ageMonths', 'growLight', 'growthHabit', 'hasDrainage', 'nearHeater',
      'potSizeCm', 'potType', 'soilMix', 'windowDistance',
    ]);
  });

  // DERIVED, not duplicated. The API composes `plantProfileUpdateSchema` (its Task-8 union does
  // `plantProfileUpdateSchema.extend({ type })`), so taking our field list from the SAME shape is what
  // makes agent-side and server-side validation structurally incapable of disagreeing. If the shared
  // package gains or loses a profile field, both sides move together in one change.
  it('DERIVES the field list from the shared schema rather than re-declaring it', () => {
    expect([...PROFILE_FIELDS].sort()).toEqual(Object.keys(plantProfileUpdateSchema.shape).sort());
  });

  // Deliberate tripwire: the 9 fields are also written out in the operator guide's operation table and in
  // the README. If the shared package adds a tenth, this fails so the guide is updated in the same change
  // instead of silently describing a stale vocabulary to the agent.
  it('still has exactly 9 fields — a change here must also update the operator guide table', () => {
    expect(PROFILE_FIELDS).toHaveLength(9);
  });

  it('recognizes a profile field and rejects a non-field', () => {
    expect(isProfileField('potType')).toBe(true);
    expect(isProfileField('colour')).toBe(false);
    expect(isProfileField('type')).toBe(false);
  });

  it('names the frequency-bearing tasks and excludes PROGRESS', () => {
    expect([...FREQUENCY_BEARING_TASKS]).toEqual(['WATER', 'FERTILIZE', 'REPOT', 'ROTATE', 'CLEAN_LEAVES', 'MIST']);
    expect(FREQUENCY_BEARING_TASKS as readonly string[]).not.toContain('PROGRESS');
  });

  it('rejects PROGRESS with its own explanatory message', () => {
    expect(() => assertFrequencyTask('PROGRESS')).toThrow(/fixed weekly cadence/);
  });

  it('rejects an unknown task', () => {
    expect(() => assertFrequencyTask('DANCE')).toThrow(/Unknown task "DANCE"/);
  });

  it('accepts a valid task', () => {
    expect(() => assertFrequencyTask('WATER')).not.toThrow();
  });

  // ─── Parity with the API's authority (API plan Task 8) ────────────────────────────────────────
  // These vocabularies exist in TWO places by necessity (the agent has no Prisma client, and the Task /
  // ProgressHealth enums are NOT exported by the shared package), which makes drift the default failure
  // mode. Assert the literals explicitly so a change on either side is caught here rather than by a 400
  // in production.
  it('mirrors the Prisma ProgressHealth enum exactly', () => {
    expect([...HEALTH_VALUES]).toEqual(['SICK', 'POOR', 'GOOD', 'EXCELLENT']);
    expect(() => assertHealth('THRIVING', 0)).toThrow();
    expect(() => assertHealth(null, 0)).toThrow();
    expect(() => assertHealth(undefined, 0)).toThrow();
    expect(() => assertHealth('good', 0)).toThrow();  // the enum is upper-case; no case-folding
    expect(() => assertHealth('GOOD', 0)).not.toThrow();
  });

  it('names the operation index in a health error so a multi-operation proposal is debuggable', () => {
    expect(() => assertHealth('THRIVING', 3)).toThrow(/operations\[3\]/);
  });

  it('takes the progress-tag vocabulary from the shared package, not a local copy', () => {
    expect(PROGRESS_TAG_KEYS.length).toBeGreaterThan(0);
    expect(PROGRESS_TAG_KEYS).toContain('YELLOWING_LEAVES');
  });

  it('mirrors the API field bounds', () => {
    expect(MAX_OBSERVATIONS).toBe(2000);
    expect(MAX_SIZE_CM).toBe(2_147_483_647);
  });
});
