#!/usr/bin/env tsx
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  operationSchema,
  PROPOSAL_OPERATION_TYPES,
  discriminatedUnionMembers,
  type ProposalOperationType,
} from '@retaxmaster/my-plants-species-schema';
import { mayPropose, omittedFieldsFor, type AgentScope } from '@retaxmaster/my-plants-species-schema/agent-capabilities';
import { renderToolDoc, assertInvariantsCover, syncToolDoc, type InvariantMap } from '@retaxmaster/my-plants-species-schema/tool-doc';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(REPO_ROOT, 'AGENT-TOOLS.md');

// This generator serves ONE scope: the doctor. §4.3's capability map is the single source of truth for
// which operations (and which fields on them) that scope may propose — the doc lists exactly what the API
// will accept from a doctor token, and nothing more.
const SCOPE: AgentScope = 'doctor';

// Each example MUST be valid against its member schema (the renderer safeParse-gates them). Values are
// drawn from the shared vocabulary: potType from POT_TYPES (plant-profile-constants), tags from
// PROGRESS_TAG_KEYS (progress-tag-constants), health from PROGRESS_HEALTH_VALUES, tasks from
// FREQUENCY_BEARING_TASKS, dates as YYYY-MM-DD calendar dates.
const example: Record<string, unknown> = {
  'profile.update': { type: 'profile.update', potType: 'terracotta' },
  'plant.update': { type: 'plant.update', nickname: 'Randy' },
  'progress.create': { type: 'progress.create', health: 'GOOD', occurredOn: '2026-07-16', observations: 'New leaf unfurling.', tags: ['NEW_LEAF'] },
  'progress.update': { type: 'progress.update', entryId: 'ENTRY_ID', health: 'EXCELLENT' },
  'progress.delete': { type: 'progress.delete', entryId: 'ENTRY_ID' },
  'frequency.set': { type: 'frequency.set', task: 'WATER', intervalDays: 9 },
  'frequency.clear': { type: 'frequency.clear', task: 'WATER' },
  'care.done': { type: 'care.done', task: 'WATER', occurredOn: '2026-07-16' },
};

// The hand-authored example map is not automatable from a Zod schema and is not optional (spec §4.3): every
// operation type this scope is PERMITTED to propose needs an entry here, or a future operation lands
// undocumented instead of failing the build.
for (const type of PROPOSAL_OPERATION_TYPES) {
  if (mayPropose(SCOPE, type) && !(type in example)) {
    throw new Error(`generate-agent-tools: no example authored for "${type}", which the ${SCOPE} scope may propose.`);
  }
}

const invariants: InvariantMap = {
  schemaAttached: { proposal: 'profile.update / plant.update / progress.update must each change at least one field (an op carrying only its type + target is rejected).' },
  external: [
    'One operation per target — two ops touching the same field, entry, or task are rejected.',
    'Dates are calendar dates `YYYY-MM-DD`, never ISO instants.',
    '`null` clears a nullable field; `[]` clears `tags`; a proposal carries 1–10 operations.',
  ],
};

assertInvariantsCover({ proposal: operationSchema }, invariants);

// Reflects into operationSchema's members through the shared package's OWN guarded accessor — never a raw
// `_def` walk here. `discriminatedUnionMembers` validates the shape before dereferencing it, so a zod
// internals change fails with a named, descriptive error instead of a bare "Cannot read properties of
// undefined" at module load.
const members = discriminatedUnionMembers(operationSchema) as unknown as import('zod').ZodObject<import('zod').ZodRawShape>[];

const tools = members
  .map((m) => ({ name: (m.shape as Record<string, { _def: { value: string } }>).type._def.value as ProposalOperationType, schema: m }))
  // The map is the ONLY source: the doc lists exactly what the API will accept from this scope.
  .filter((t) => mayPropose(SCOPE, t.name))
  .map((t) => {
    const omitFields = omittedFieldsFor(SCOPE, t.name);
    // The trap this closes: nothing upstream validates that an `omitFields` entry actually names a field
    // on this tool's schema. A typo (`placeID` for `placeId`) would omit NOTHING, and the field it meant to
    // withhold would still be documented — the exact doc↔API divergence the capability map exists to
    // prevent, arriving through a typo instead of a missing filter. Fail the build loudly instead.
    const shapeKeys = new Set(Object.keys(t.schema.shape));
    const unknownOmits = omitFields.filter((field) => !shapeKeys.has(field));
    if (unknownOmits.length > 0) {
      throw new Error(
        `generate-agent-tools: omitFields for "${t.name}" (${SCOPE} scope) names field(s) that do not exist ` +
          `on its schema: ${unknownOmits.join(', ')}. Check the capability map for a typo.`,
      );
    }
    return { ...t, example: example[t.name], omitFields };
  });

const body = renderToolDoc({
  title: 'Plant Doctor — tool reference',
  intro: 'Your one write tool is `npm run propose`. It records a proposal: `{ "summary": "…", "operations": [ … ] }`. Each operation is one of the objects below — copy the example, change the values, keep the `type` key.',
  tools,
  invariants,
});

const mode = process.argv.includes('--check') ? 'check' : 'write';
const r = syncToolDoc({ path: OUT, content: body, mode, currentReader: () => (existsSync(OUT) ? readFileSync(OUT, 'utf8') : null), writer: (c) => writeFileSync(OUT, c) });
if (r.problems.length) { console.error(r.problems.join('\n')); process.exit(1); }
console.log(r.wrote ? `wrote ${OUT}` : 'AGENT-TOOLS.md OK');
