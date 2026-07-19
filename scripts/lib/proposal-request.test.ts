import { describe, expect, it } from 'vitest';
import { assertSerializedBound, buildProposalRequest, MAX_SERIALIZED_BYTES, parseProposalInput, type ProposalOperation } from './proposal-request.js';
import { MAX_OBSERVATIONS, PROGRESS_TAG_KEYS } from './operation-fields.js';

const ok: ProposalOperation[] = [{ type: 'profile.update', potType: 'terracotta' }];

// ─── Vocabulary parity with the API's Zod union (API plan Task 8) ──────────────────────────────
// These vocabularies necessarily exist twice (the agent cannot import the server's schema), so drift is
// the default failure mode. Boundary-test the caps explicitly.
describe('closed vocabularies mirror the API contract', () => {
  const build = (ops: unknown[]) => buildProposalRequest('p1', 's1', { summary: 's', operations: ops as ProposalOperation[] });
  const progress = (over: Record<string, unknown>) => [{ type: 'progress.create', health: 'GOOD', ...over }];

  it('accepts exactly PROGRESS_TAG_KEYS.length tags and rejects one more', () => {
    expect(() => build(progress({ tags: [...PROGRESS_TAG_KEYS] }))).not.toThrow();
    expect(() => build(progress({ tags: [...PROGRESS_TAG_KEYS, PROGRESS_TAG_KEYS[0]] }))).toThrow(/may not exceed/);
  });

  it('rejects an unknown tag key', () => {
    expect(() => build(progress({ tags: ['NOT_A_REAL_TAG'] }))).toThrow(/Unknown progress tag/);
  });

  it('closes health to the Prisma enum', () => {
    expect(() => build(progress({ health: 'THRIVING' }))).toThrow();
    expect(() => build([{ type: 'progress.create', health: null }])).toThrow();
  });

  it('enforces the observations and sizeCm bounds', () => {
    expect(() => build(progress({ observations: 'x'.repeat(2001) }))).toThrow(/2000/);
    expect(() => build(progress({ sizeCm: 2_147_483_648 }))).toThrow(/sizeCm/);
    expect(() => build(progress({ sizeCm: 0 }))).toThrow(/sizeCm/);
  });

  it('closes care.done to the frequency-bearing tasks', () => {
    expect(() => build([{ type: 'care.done', task: 'DANCE', occurredOn: '2026-07-18' }])).toThrow(/Unknown task/);
    expect(() => build([{ type: 'care.done', task: 'PROGRESS', occurredOn: '2026-07-18' }])).toThrow(/fixed weekly cadence/);
  });

  // The API validates profile VALUES with the shared package's own plantProfileUpdateSchema. This builder
  // runs that same schema rather than restating four enum lists, so the value vocabularies cannot drift.
  it('validates profile VALUES through the shared schema, not a local copy of the enums', () => {
    expect(() => build([{ type: 'profile.update', potType: 'terracotta' }])).not.toThrow();
    expect(() => build([{ type: 'profile.update', potType: 'PLASTIC' }])).toThrow(/potType/);
    expect(() => build([{ type: 'profile.update', windowDistance: 'NEAR' }])).toThrow(/windowDistance/);
    expect(() => build([{ type: 'profile.update', growthHabit: 'UPRIGHT' }])).toThrow(/growthHabit/);
    expect(() => build([{ type: 'profile.update', hasDrainage: 'yes' }])).toThrow(/hasDrainage/);
    // …and accepts the real lower-kebab vocabulary.
    expect(() => build([{ type: 'profile.update', windowDistance: 'on-sill', growthHabit: 'upright' }])).not.toThrow();
  });

  it('allows null on any profile field (null clears it)', () => {
    expect(() => build([{ type: 'profile.update', potSizeCm: null, soilMix: null }])).not.toThrow();
  });
});

describe('buildProposalRequest', () => {
  it('addresses the session-scoped propose endpoint', () => {
    const req = buildProposalRequest('p1', 's1', { summary: 'Fix the pot type.', operations: ok });
    expect(req.path).toBe('/plants/p1/diagnose/sessions/s1/proposals');
  });

  it('sends summary + operations and NOTHING else (spec §5.5.1)', () => {
    const req = buildProposalRequest('p1', 's1', { summary: 'Fix the pot type.', operations: ok });
    expect(Object.keys(req.body).sort()).toEqual(['operations', 'summary']);
  });

  it('never leaks the identities the token owns, even if the caller supplies them', () => {
    const req = buildProposalRequest('p1', 's1', {
      summary: 'x', operations: ok,
      // deliberately smuggled in — the builder must drop them, because the server 400s on unknown props
      plantId: 'other', sessionId: 'other', runId: 'other',
    } as never);
    expect(req.body).not.toHaveProperty('plantId');
    expect(req.body).not.toHaveProperty('sessionId');
    expect(req.body).not.toHaveProperty('runId');
  });
});

describe('size bounds (spec §5.5.1)', () => {
  it('rejects an empty summary', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: '', operations: ok })).toThrow(/summary/);
  });
  it('rejects a summary over 500 chars', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x'.repeat(501), operations: ok })).toThrow(/500/);
  });
  it('rejects zero operations', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [] })).toThrow(/at least one operation/);
  });
  it('rejects more than 10 operations', () => {
    const many = Array.from({ length: 11 }, () => ({ type: 'frequency.clear', task: 'WATER' } as ProposalOperation));
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: many })).toThrow(/at most 10/);
  });

  // ⚠️ TWO ROUNDS OF THIS TEST WERE WRONG, IN DIFFERENT WAYS. Round 1 of the tail review found it
  // titled "rejects a body over the cap" while containing only `not.toThrow` assertions — deleting the
  // check left it green. The replacement then asserted the cap was UNREACHABLE through the builder,
  // reasoning that ten maximal operations came to ~20 KB. That reasoning counted CHARACTERS as BYTES.
  //
  // `JSON.stringify` escapes a control character as `\uXXXX` — SIX bytes for one `String.length` unit.
  // A legal 2000-character `observations` of control characters serializes to 12,002 bytes, so ten of
  // them are ~121 KB: nearly twice the cap, through the ordinary public builder. The guard is live.
  it('accepts a maximal ASCII proposal — plain text stays well under the byte limit', () => {
    const maxOp = { type: 'progress.create', health: 'GOOD', observations: 'x'.repeat(MAX_OBSERVATIONS) } as ProposalOperation;
    const many = Array.from({ length: 10 }, () => maxOp);
    const req = buildProposalRequest('p1', 's1', { summary: 'x'.repeat(500), operations: many });
    expect(Buffer.byteLength(JSON.stringify(req.body.operations))).toBeLessThan(MAX_SERIALIZED_BYTES);
  });

  // The property that actually matters: a payload every per-field check ACCEPTS, which the byte cap must
  // still reject. This is the case the old tests could not construct.
  it('rejects an over-cap proposal built entirely from LEGAL operations (bytes != characters)', () => {
    const wide = String.fromCharCode(0).repeat(MAX_OBSERVATIONS); // 2000 chars — passes the length cap
    expect(wide.length).toBe(MAX_OBSERVATIONS);
    expect(Buffer.byteLength(JSON.stringify(wide))).toBeGreaterThan(12_000); // …but 6 bytes per char
    const many = Array.from({ length: 10 }, () => (
      { type: 'progress.create', health: 'GOOD', observations: wide } as ProposalOperation
    ));
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: many })).toThrow(/over the .* limit/);
  });

  // Multi-byte text is the everyday version of the same hazard — this app's owner writes Spanish.
  it('counts accented text in BYTES, not characters', () => {
    const accented = 'á'.repeat(MAX_OBSERVATIONS);
    expect(accented.length).toBe(MAX_OBSERVATIONS);
    expect(Buffer.byteLength(JSON.stringify(accented))).toBeGreaterThan(MAX_OBSERVATIONS);
  });

  it('bounds the cap at the exact boundary, on the same unit the API bounds', () => {
    // `JSON.stringify({ a: '<n chars>' })` is `{"a":"…"}` — an 8-byte envelope — so the padding is
    // target - 8. The fixture's size is PROVEN, not assumed: an approximate fixture cannot distinguish
    // `>` from `>=`, and an off-by-one there rejects a legal proposal at exactly the size real payloads
    // are most likely to land on.
    const sized = (target: number) => {
      const value = { a: 'x'.repeat(target - 8) };
      expect(Buffer.byteLength(JSON.stringify(value))).toBe(target);
      return value;
    };
    expect(() => assertSerializedBound(sized(MAX_SERIALIZED_BYTES), 'operations')).not.toThrow();
    expect(() => assertSerializedBound(sized(MAX_SERIALIZED_BYTES + 1), 'operations')).toThrow(/operations/);
  });
});

describe('the closed union (spec §5.5.2)', () => {
  it('rejects an unknown operation type', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'plant.delete' } as never],
    })).toThrow(/Unknown operation type "plant.delete"/);
  });

  it('rejects an unknown property inside an operation — never strips it', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'profile.update', potType: 'terracotta', colour: 'blue' } as never],
    })).toThrow(/Unknown property "colour"/);
  });

  it('requires profile.update to carry at least one field', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'profile.update' }],
    })).toThrow(/at least one/);
  });

  // The API's REQUIRES_A_FIELD covers THREE types, and treats entryId/task as identity, not a write.
  it('requires plant.update and progress.update to carry a field too', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'plant.update' }],
    })).toThrow(/at least one/);
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'progress.update', entryId: 'e1' }],
    })).toThrow(/at least one/);
  });

  it('accepts every one of the eight operation types', () => {
    const all: ProposalOperation[] = [
      { type: 'profile.update', potSizeCm: 18 },
      { type: 'plant.update', nickname: 'Randy' },
      { type: 'progress.create', health: 'POOR', occurredOn: '2026-07-18' },
      { type: 'progress.update', entryId: 'e1', observations: 'browning' },
      { type: 'progress.delete', entryId: 'e2' },
      { type: 'frequency.set', task: 'WATER', intervalDays: 7 },
      { type: 'frequency.clear', task: 'MIST' },
      { type: 'care.done', task: 'FERTILIZE', occurredOn: '2026-07-18' },
    ];
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: all })).not.toThrow();
  });

  it('rejects PROGRESS as a frequency task', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'frequency.set', task: 'PROGRESS', intervalDays: 7 } as never],
    })).toThrow(/fixed weekly cadence/);
  });

  it('bounds intervalDays to [1, 3650]', () => {
    for (const d of [0, 3651, 1.5]) {
      expect(() => buildProposalRequest('p1', 's1', {
        summary: 'x', operations: [{ type: 'frequency.set', task: 'WATER', intervalDays: d } as never],
      })).toThrow(/intervalDays/);
    }
  });

  it('requires calendar dates, never ISO instants', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'care.done', task: 'WATER', occurredOn: '2026-07-18T00:00:00.000Z' }],
    })).toThrow(/YYYY-MM-DD/);
  });

  // Bounds the API enforces that an earlier draft of this builder did not, each of which would otherwise
  // surface as an opaque 400 the agent cannot act on.
  it('caps nickname at the API 120-char limit', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'plant.update', nickname: 'n'.repeat(121) }],
    })).toThrow(/nickname/);
  });

  it('requires the identity fields to be non-empty strings', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'progress.delete', entryId: '' }],
    })).toThrow(/entryId/);
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'plant.update', placeId: '' }],
    })).toThrow(/placeId/);
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'progress.update', entryId: 5, observations: 'x' } as never],
    })).toThrow(/entryId/);
  });
});

describe('clear semantics (spec §5.5.2 table)', () => {
  it('accepts null for the nullable fields', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.update', entryId: 'e1', observations: null, sizeCm: null },
    ] })).not.toThrow();
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'plant.update', nickname: null },
    ] })).not.toThrow();
  });

  it('clears tags with [] and REJECTS tags: null (one clear token, not two)', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.update', entryId: 'e1', tags: [] },
    ] })).not.toThrow();
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.update', entryId: 'e1', tags: null } as never,
    ] })).toThrow(/tags/);
  });

  it('rejects null on the non-nullable fields', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.update', entryId: 'e1', health: null } as never,
    ] })).toThrow(/health/);
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.update', entryId: 'e1', occurredOn: null } as never,
    ] })).toThrow(/occurredOn/);
  });

  it("treats '' as a value, NOT as a clear token", () => {
    const req = buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.update', entryId: 'e1', observations: '' },
    ] });
    expect((req.body.operations[0] as Record<string, unknown>).observations).toBe('');
  });
});

describe('overlapping write-sets are rejected at propose time (spec §5.2)', () => {
  it('rejects two profile.updates touching the same field', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'profile.update', potType: 'terracotta' },
      { type: 'profile.update', potType: 'plastic' },
    ] })).toThrow(/overlap/i);
  });

  it('allows two profile.updates touching DIFFERENT fields', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'profile.update', potType: 'terracotta' },
      { type: 'profile.update', hasDrainage: true },
    ] })).not.toThrow();
  });

  it('rejects progress.update + progress.delete of the same entry', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.update', entryId: 'e1', observations: 'x' },
      { type: 'progress.delete', entryId: 'e1' },
    ] })).toThrow(/overlap/i);
  });

  it('rejects frequency.set + frequency.clear of the same task', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'frequency.set', task: 'WATER', intervalDays: 7 },
      { type: 'frequency.clear', task: 'WATER' },
    ] })).toThrow(/overlap/i);
  });

  it('allows two progress.creates (each creates a distinct row)', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.create', health: 'GOOD', occurredOn: '2026-07-17' },
      { type: 'progress.create', health: 'POOR', occurredOn: '2026-07-18' },
    ] })).not.toThrow();
  });

  // The API keys care.done by task AND date, so the same task on two different days is legal.
  it('allows the same care task marked done on DIFFERENT days', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'care.done', task: 'WATER', occurredOn: '2026-07-17' },
      { type: 'care.done', task: 'WATER', occurredOn: '2026-07-18' },
    ] })).not.toThrow();
  });

  it('rejects the same care task marked done twice on the SAME day', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'care.done', task: 'WATER', occurredOn: '2026-07-18' },
      { type: 'care.done', task: 'WATER', occurredOn: '2026-07-18' },
    ] })).toThrow(/overlap/i);
  });
});

describe('parseProposalInput', () => {
  it('parses a well-formed JSON document', () => {
    const parsed = parseProposalInput('{"summary":"s","operations":[{"type":"frequency.clear","task":"MIST"}]}');
    expect(parsed.summary).toBe('s');
    expect(parsed.operations).toHaveLength(1);
  });

  it('reports malformed JSON with an actionable message', () => {
    expect(() => parseProposalInput('{nope')).toThrow(/not valid JSON/);
  });

  it('rejects a top-level array or a non-object', () => {
    expect(() => parseProposalInput('[]')).toThrow(/JSON object/);
    expect(() => parseProposalInput('"x"')).toThrow(/JSON object/);
  });
});
