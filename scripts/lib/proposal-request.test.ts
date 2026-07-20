import { describe, expect, it } from 'vitest';
import { MAX_SERIALIZED_BYTES } from '@retaxmaster/my-plants-species-schema';
import { buildProposalRequest, parseProposalInput, type ProposalOperation } from './proposal-request.js';

// These tests pin the THIN builder's own behaviour: the JSON-parse seam, the stricter whitespace-summary
// rule, the actionable overlap/byte messages, and the request shape. The closed-union vocabulary itself
// (health enum, task enum, profile value enums, per-field caps) is owned and tested by the shared package's
// `createProposalSchema`; asserting it again here would be re-testing someone else's contract.

const ok: ProposalOperation[] = [{ type: 'profile.update', potType: 'terracotta' }];

describe('parseProposalInput', () => {
  it('parses a well-formed JSON document', () => {
    const parsed = parseProposalInput('{"summary":"s","operations":[{"type":"frequency.clear","task":"MIST"}]}');
    expect(parsed.summary).toBe('s');
    expect(parsed.operations).toHaveLength(1);
  });

  it('reports malformed JSON with a message DISTINCT from an invalid proposal', () => {
    expect(() => parseProposalInput('{nope')).toThrow(/not valid JSON/);
  });

  it('rejects a top-level array or a non-object', () => {
    expect(() => parseProposalInput('[]')).toThrow(/JSON object/);
    expect(() => parseProposalInput('"x"')).toThrow(/JSON object/);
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
      // deliberately smuggled in — the builder hands the schema only summary + operations, so these are
      // dropped before validation (the server 400s on unknown top-level props).
      summary: 'x', operations: ok, plantId: 'other', sessionId: 'other', runId: 'other',
    } as never);
    expect(req.body).not.toHaveProperty('plantId');
    expect(req.body).not.toHaveProperty('sessionId');
    expect(req.body).not.toHaveProperty('runId');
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
});

describe('summary rules', () => {
  it('rejects an empty summary', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: '', operations: ok })).toThrow(/summary/);
  });

  // The local nicety the server's `.min(1)` does NOT provide: a single space passes min(1) but is useless
  // consent text, so the builder rejects it with a purpose-built message.
  it('rejects a whitespace-only summary the server would accept', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: '   ', operations: ok })).toThrow(/summary/);
  });

  it('rejects a summary over 500 chars', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x'.repeat(501), operations: ok })).toThrow();
  });
});

describe('operation-count bounds (via the shared schema)', () => {
  it('rejects zero operations', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [] })).toThrow();
  });
  it('rejects more than 10 operations', () => {
    const many = Array.from({ length: 11 }, () => ({ type: 'frequency.clear', task: 'WATER' } as ProposalOperation));
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: many })).toThrow();
  });
});

describe('invalid operations surface an actionable error', () => {
  it('rejects an unknown operation type', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'plant.delete' } as never],
    })).toThrow();
  });

  it('rejects frequency.set carrying the PROGRESS task', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'frequency.set', task: 'PROGRESS', intervalDays: 7 } as never],
    })).toThrow();
  });

  it('rejects an unknown property inside an operation — the union is strict', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'profile.update', potType: 'terracotta', colour: 'blue' } as never],
    })).toThrow();
  });

  it('requires a PATCH-shaped operation to carry at least one field', () => {
    expect(() => buildProposalRequest('p1', 's1', {
      summary: 'x', operations: [{ type: 'profile.update' }],
    })).toThrow();
  });
});

describe('overlapping write-sets are rejected with the builder message (spec §5.2)', () => {
  it('rejects two profile.updates touching the same field', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'profile.update', potType: 'terracotta' },
      { type: 'profile.update', potType: 'plastic' },
    ] })).toThrow(/overlap/i);
  });

  it('rejects progress.update + progress.delete of the same entry', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.update', entryId: 'e1', observations: 'x' },
      { type: 'progress.delete', entryId: 'e1' },
    ] })).toThrow(/overlap/i);
  });

  it('allows two progress.creates (each creates a distinct row)', () => {
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: [
      { type: 'progress.create', health: 'GOOD', occurredOn: '2026-07-17' },
      { type: 'progress.create', health: 'POOR', occurredOn: '2026-07-18' },
    ] })).not.toThrow();
  });
});

describe('the serialized-byte cap (spec §5.5.1) — bytes, not characters', () => {
  // A payload every per-field LENGTH cap accepts, which the byte cap must still reject: a legal
  // 2000-character `observations` made of control characters serializes to ~12 KB (six bytes each), so ten
  // of them clear the 64 KiB limit through the ordinary public builder.
  it('rejects an over-cap proposal built entirely from LEGAL operations', () => {
    const wide = String.fromCharCode(0).repeat(2000); // 2000 chars — passes the length cap
    const many = Array.from({ length: 10 }, () => (
      { type: 'progress.create', health: 'GOOD', observations: wide } as ProposalOperation
    ));
    expect(() => buildProposalRequest('p1', 's1', { summary: 'x', operations: many })).toThrow(/over the .* limit/);
  });

  it('accepts a maximal ASCII proposal — plain text stays well under the byte limit', () => {
    const maxOp = { type: 'progress.create', health: 'GOOD', observations: 'x'.repeat(2000) } as ProposalOperation;
    const many = Array.from({ length: 10 }, () => maxOp);
    const req = buildProposalRequest('p1', 's1', { summary: 'x'.repeat(500), operations: many });
    expect(Buffer.byteLength(JSON.stringify(req.body.operations))).toBeLessThan(MAX_SERIALIZED_BYTES);
  });
});
