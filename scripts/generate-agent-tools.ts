#!/usr/bin/env tsx
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  operationSchema,
  discriminatedUnionMembers,
  type ProposalOperationType,
} from '@retaxmaster/my-plants-species-schema';
import {
  permittedTypesFor,
  omittedFieldsFor,
  requiredFieldsFor,
  assertOmitFieldsAreRealFields,
  assertRequireFieldsAreRealFields,
  type AgentScope,
} from '@retaxmaster/my-plants-species-schema/agent-capabilities';
import { renderToolDoc, assertInvariantsCover, syncToolDoc, type InvariantMap } from '@retaxmaster/my-plants-species-schema/tool-doc';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(REPO_ROOT, 'AGENT-TOOLS.md');

// This generator serves ONE scope: the doctor. §4.3's capability map is the single source of truth for
// which operations (and which fields on them) that scope may propose — the doc lists exactly what the API
// will accept from a doctor token, and nothing more.
const SCOPE: AgentScope = 'doctor';

// The shared package owns AGENT_CAPABILITIES and operationSchema, so it owns the invariant that every
// `omitFields` entry actually names a real field — one implementation, validated here at generation time
// (so a typo fails THIS build loudly) and by the shared package's own test suite (so every
// ./scripts/test-all.sh run validates the whole map, in the repo that owns it).
assertOmitFieldsAreRealFields();
// The mirror guard, for the mirror mechanism (`requireFields`, read below). A typo there would REQUIRE
// nothing — leaving the field it meant to mark obligatory documented as "optional", which is the exact
// doc-lies-to-the-agent defect the whole mechanism exists to close, arriving through a typo instead of a
// missing entry. It also refuses a field that is both withheld from and required of the same scope.
assertRequireFieldsAreRealFields();

// Each example MUST be valid against its member schema (the renderer safeParse-gates them). Values are
// drawn from the shared vocabulary: potType from POT_TYPES (plant-profile-constants), tags from
// PROGRESS_TAG_KEYS (progress-tag-constants), health from PROGRESS_HEALTH_VALUES, tasks from
// FREQUENCY_BEARING_TASKS, dates as YYYY-MM-DD calendar dates.
const example: Record<string, unknown> = {
  'profile.update': { type: 'profile.update', potType: 'terracotta' },
  'plant.update': { type: 'plant.update', nickname: 'Randy' },
  'progress.create': { type: 'progress.create', health: 'GOOD', occurredOn: '2026-07-16', observations: 'New leaf unfurling.', tags: ['NEW_LEAF'] },
  'note.create': { type: 'note.create', body: 'Today I moved her into brighter light near the window.' },
  'progress.update': { type: 'progress.update', entryId: 'ENTRY_ID', health: 'EXCELLENT' },
  'progress.delete': { type: 'progress.delete', entryId: 'ENTRY_ID' },
  'frequency.set': { type: 'frequency.set', task: 'WATER', intervalDays: 9 },
  'frequency.clear': { type: 'frequency.clear', task: 'WATER' },
  'care.done': { type: 'care.done', task: 'WATER', occurredOn: '2026-07-16' },
  // The DATE branch is the one an agent reaches for almost always, so it is the one shown. The REPOT
  // branch is different in kind (a reason, never a date) and is spelled out in the invariants below.
  'care.postpone': { type: 'care.postpone', task: 'WATER', occurredOn: '2026-07-16', postponeToOn: '2026-07-23' },
  'clinical_record.create': { type: 'clinical_record.create', body: '# Diagnosis\n\nEarly root rot; repotted into a drier mix.\n\n## Expect\n\nNo new fronds for ~3 weeks.' },
  'clinical_record.update': { type: 'clinical_record.update', body: '# Diagnosis (revised)\n\nAlso showing spider-mite stippling on the undersides.' },
  // No `plantId` in the doctor's example: AGENT_CAPABILITIES withholds it for every plant-scoped op (the
  // doctor is pinned to one plant), and these two carry no other fields.
  'plant.memorialize': { type: 'plant.memorialize' },
  'plant.gift': { type: 'plant.gift' },
  // Same `plantId`-withheld pattern as above — the doctor's token is already pinned to one plant.
  // `refreshedOn` is a calendar date (never an ISO instant); `charged` is optional (omitted here means
  // "derive from the mix", per src/feedback/substrate.write-core.ts).
  'substrate.refresh': { type: 'substrate.refresh', refreshedOn: '2026-07-16' },
};

// The hand-authored example map is not automatable from a Zod schema and is not optional (spec §4.3): every
// operation type this scope is PERMITTED to propose needs an entry here, or a future operation lands
// undocumented instead of failing the build. `permittedTypesFor` is the map's own denominator — never a
// hand-rolled `mayPropose` loop re-deriving the same subset.
for (const type of permittedTypesFor(SCOPE)) {
  if (!(type in example)) {
    throw new Error(`generate-agent-tools: no example authored for "${type}", which the ${SCOPE} scope may propose.`);
  }
}

const invariants: InvariantMap = {
  schemaAttached: { proposal: 'profile.update / plant.update / progress.update must each change at least one field (an op carrying only its type + target is rejected).' },
  external: [
    'One operation per target — two ops touching the same field, entry, or task are rejected.',
    '`care.done`: `potSizeCm`, `soilMix` and `charged` are REQUIRED when `task` is `REPOT`, and forbids all three, plus `refreshedOn`, on every other task (enforced by a cross-field check, not the field table above).',
    'A REPOT `care.done` (and `substrate.refresh`) is DESTRUCTIVE, not additive: it clears the pot\'s stored calibration anchors and retracts every derived soil-wetness reading from the refreshed date forward, because a reading computed against the old fill describes a pot that no longer exists. Propose either only when the medium genuinely changed.',
    'Omitting `charged` on `substrate.refresh` does NOT preserve whatever charge state was recorded earlier — it clears it to NULL ("derive from the mix"). Set it explicitly only when you actually know the medium\'s nutrient state.',
    'A `care.done` for a one-per-day task (`WATER`, `FERTILIZE`, `REPOT`, `ROTATE`, `CLEAN_LEAVES` — never `MIST`) still succeeds on a repeat, but its result is `already-recorded-on-day` naming the day the submission itself named (day-scoped, never "today" specifically) instead of `applied` — read it so you do not re-propose a no-op. On REPOT, that result\'s `otherEffectsApplied: true` means the profile, substrate and schedule still updated even though no new care event was written.',
    '`care.postpone` has TWO shapes, and each forbids the other\'s field: every task EXCEPT `REPOT` needs `postponeToOn` (a date strictly after `occurredOn`) and no `reason`; `REPOT` needs a `reason` (`not-needed-yet` | `needed-cannot-now` | `could-not-check`) and NO `postponeToOn`.',
    'Why the asymmetry: a repot is an INSPECTION here, not a scheduled chore, so putting one off means saying WHY and the app derives the wait itself — a date would be silently thrown away. (`care.done` DOES take `REPOT`: finishing a repot is a fact you can report.)',
    'If the plant has an unanswered repot questionnaire open in the app, ONLY the owner can settle it: your `care.postpone` on `REPOT` will be refused. Say so and let them answer it — you cannot answer it for them.',
    'Dates are calendar dates `YYYY-MM-DD`, never ISO instants.',
    '`null` clears a nullable field; `[]` clears `tags`; a proposal carries 1–10 operations.',
    'A clinical record is DAY-SCOPED: one per plant per day. `clinical_record.update` targets TODAY\'s record and is refused once the day turns. Omit `recordedOn` — the server dates the record.',
    '`body` is Markdown, max 20,000 characters.',
  ],
};

assertInvariantsCover({ proposal: operationSchema }, invariants);

// Reflects into operationSchema's members through the shared package's OWN guarded accessor — never a raw
// `_def` walk here. `discriminatedUnionMembers` validates the shape before dereferencing it, so a zod
// internals change fails with a named, descriptive error instead of a bare "Cannot read properties of
// undefined" at module load.
const members = discriminatedUnionMembers(operationSchema) as unknown as import('zod').ZodObject<import('zod').ZodRawShape>[];

const permitted = new Set(permittedTypesFor(SCOPE));

const tools = members
  .map((m) => ({ name: (m.shape as Record<string, { _def: { value: string } }>).type._def.value as ProposalOperationType, schema: m }))
  // The map is the ONLY source: the doc lists exactly what the API will accept from this scope.
  .filter((t) => permitted.has(t.name))
  // `requireFields` is fed from the SAME map as `omitFields`, and for the mirror reason. The `Required`
  // column used to be computed from the Zod schema alone — which is structurally unable to be right here,
  // because ONE operation union serves BOTH scopes while this doc serves exactly one. A field a scope must
  // always supply is `.optional()` in the union precisely so the OTHER scope can omit it.
  .map((t) => ({
    ...t,
    example: example[t.name],
    omitFields: omittedFieldsFor(SCOPE, t.name),
    requireFields: requiredFieldsFor(SCOPE, t.name),
  }));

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
