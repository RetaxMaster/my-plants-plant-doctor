import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROPOSAL_OPERATION_TYPES } from '@retaxmaster/my-plants-species-schema';
import { mayPropose, omittedFieldsFor, requiredFieldsFor } from '@retaxmaster/my-plants-species-schema/agent-capabilities';

const doc = readFileSync(join(process.cwd(), 'AGENT-TOOLS.md'), 'utf8');

/** A backtick-quoted token, built without embedding a backtick in a template literal. */
const backtick = (s: string) => String.fromCharCode(96) + s + String.fromCharCode(96);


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

  // The mirror of the omitFields check above. Today the map requires NOTHING of the doctor, and that is
  // the correct state, not an oversight: the doctor's token pins its plant, so `plantId` is WITHHELD from
  // it (asserted above) rather than demanded of it — the exact inverse of the gardener's rule. Both halves
  // are asserted here, so this can never pass vacuously: if a future entry ever requires a field of the
  // doctor, the first assertion fails and forces this test to be looked at rather than silently skipped.
  it('requires nothing of the doctor — and would demand the doc say so if that ever changed', () => {
    const withRequirements = PROPOSAL_OPERATION_TYPES.filter(
      (type) => mayPropose('doctor', type) && requiredFieldsFor('doctor', type).length > 0,
    );
    expect(withRequirements, 'the doctor gained a required field — document it and update this test').toEqual([]);
    for (const type of withRequirements) {
      for (const field of requiredFieldsFor('doctor', type)) {
        const section = doc.split('### ' + backtick(type))[1]?.split('\n### ')[0] ?? '';
        expect(section, type + '.' + field + ' must be documented as required').toMatch(
          new RegExp('^\\| ' + backtick(field) + ' \\|[^|]*\\| required \\|', 'm'),
        );
      }
    }
  });
});

// The omitFields-are-real-fields invariant (the "no typo silently under-omits" guard) is validated once, in
// the repo that owns AGENT_CAPABILITIES and operationSchema — see
// @retaxmaster/my-plants-species-schema's own agent-capabilities.test.ts (`assertOmitFieldsAreRealFields`).
// This repo asserts only what its OWN generated doc promises (above); it does not re-derive a whole-map,
// all-scope check that includes a scope (`gardener`) this repo has no business asserting about.
// `generate-agent-tools.ts` still calls `assertOmitFieldsAreRealFields()` at generation time, so a typo in
// the map fails THIS repo's build loudly too — it just isn't a second implementation of the check.
