import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROPOSAL_OPERATION_TYPES } from '@retaxmaster/my-plants-species-schema';
import { mayPropose, omittedFieldsFor } from '@retaxmaster/my-plants-species-schema/agent-capabilities';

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

// The omitFields-are-real-fields invariant (the "no typo silently under-omits" guard) is validated once, in
// the repo that owns AGENT_CAPABILITIES and operationSchema — see
// @retaxmaster/my-plants-species-schema's own agent-capabilities.test.ts (`assertOmitFieldsAreRealFields`).
// This repo asserts only what its OWN generated doc promises (above); it does not re-derive a whole-map,
// all-scope check that includes a scope (`gardener`) this repo has no business asserting about.
// `generate-agent-tools.ts` still calls `assertOmitFieldsAreRealFields()` at generation time, so a typo in
// the map fails THIS repo's build loudly too — it just isn't a second implementation of the check.
