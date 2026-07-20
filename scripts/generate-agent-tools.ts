#!/usr/bin/env tsx
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { operationSchema } from '@retaxmaster/my-plants-species-schema';
import { renderToolDoc, assertInvariantsCover, syncToolDoc, type InvariantMap } from '@retaxmaster/my-plants-species-schema/tool-doc';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(REPO_ROOT, 'AGENT-TOOLS.md');

const members = (operationSchema as any)._def.schema.options as import('zod').ZodObject<never>[];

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

const invariants: InvariantMap = {
  schemaAttached: { proposal: 'profile.update / plant.update / progress.update must each change at least one field (an op carrying only its type + target is rejected).' },
  external: [
    'One operation per target — two ops touching the same field, entry, or task are rejected.',
    'Dates are calendar dates `YYYY-MM-DD`, never ISO instants.',
    '`null` clears a nullable field; `[]` clears `tags`; a proposal carries 1–10 operations.',
  ],
};

assertInvariantsCover({ proposal: operationSchema }, invariants);

const tools = members.map((m) => {
  const name = (m.shape as any).type._def.value as string;
  return { name, schema: m, example: example[name] };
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
