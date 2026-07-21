import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROPOSAL_OPERATION_TYPES, operationSchema, discriminatedUnionMembers } from '@retaxmaster/my-plants-species-schema';
import { AGENT_SCOPES, mayPropose, omittedFieldsFor } from '@retaxmaster/my-plants-species-schema/agent-capabilities';

const doc = readFileSync(join(process.cwd(), 'AGENT-TOOLS.md'), 'utf8');

describe('AGENT-TOOLS.md is derived from the capability map', () => {
  it('documents exactly the operation types the doctor scope permits', () => {
    for (const type of PROPOSAL_OPERATION_TYPES) {
      const heading = `### \`${type}\``;
      expect(doc.includes(heading), `${type}`).toBe(mayPropose('doctor', type));
    }
  });

  it('never mentions a field the map withholds — not in a table row, not in a JSON example', () => {
    for (const type of PROPOSAL_OPERATION_TYPES) {
      for (const field of omittedFieldsFor('doctor', type)) {
        expect(doc, `${type}.${field} must not be documented`).not.toContain(field);
      }
    }
  });

  it('concretely: the doctor is never told about placeId', () => {
    expect(doc).not.toContain('placeId');
  });
});

// The trap this closes: nothing validates that an `omitFields` entry in the capability map actually names a
// field that exists on that operation's schema. A typo (`placeID` for `placeId`) would omit NOTHING — the
// field it meant to withhold stays fully documented, with no error anywhere. That is the exact doc↔API
// divergence the capability map exists to prevent, arriving through a typo instead of a missing filter.
describe("the capability map's omitFields are real schema fields", () => {
  const shapeKeysByType = new Map<string, string[]>(
    (discriminatedUnionMembers(operationSchema) as unknown as import('zod').ZodObject<import('zod').ZodRawShape>[]).map(
      (m) => [(m.shape as Record<string, { _def: { value: string } }>).type._def.value, Object.keys(m.shape)],
    ),
  );

  it('every omitFields entry, for every scope, is an actual key on that operation\'s schema', () => {
    for (const scope of AGENT_SCOPES) {
      for (const type of PROPOSAL_OPERATION_TYPES) {
        const shapeKeys = shapeKeysByType.get(type) ?? [];
        for (const field of omittedFieldsFor(scope, type)) {
          expect(shapeKeys, `${scope}.${type}.omitFields lists "${field}", which is not a field on ${type}`).toContain(field);
        }
      }
    }
  });
});
