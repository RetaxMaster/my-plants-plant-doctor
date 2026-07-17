import { parseArgs } from 'node:util';
import { loadDoctorContext } from './lib/context.js';
import { createApiClient } from './lib/api.js';
import {
  buildProfilePatch, buildProgressForm, PROFILE_FIELDS, type ProfilePatch, type ProgressEdit,
} from './lib/plant-edit-request.js';

// Complete/correct the pinned plant's record through the API (spec §4.5). Two sub-commands:
//   profile:  npm run plant-edit -- profile --potType terracotta --hasDrainage true --potSizeCm null
//   progress: npm run plant-edit -- progress --entry <entryId> --health POOR --observations "browning" --tags YELLOWING_LEAVES,PESTS
// Every write goes through the API so validation + recompute + the photo pipeline run. Typed API errors pass
// through verbatim (ApiRequestError is thrown from the client and printed here).
async function main(): Promise<void> {
  const sub = process.argv[2];
  const ctx = loadDoctorContext();
  const client = createApiClient(ctx);

  if (sub === 'profile') {
    const opts = Object.fromEntries(PROFILE_FIELDS.map((f) => [f, { type: 'string' as const }]));
    const { values } = parseArgs({ args: process.argv.slice(3), options: opts });
    const patch: ProfilePatch = {};
    for (const f of PROFILE_FIELDS) {
      const raw = (values as Record<string, string | undefined>)[f];
      if (raw !== undefined) patch[f] = coerce(raw) as never;
    }
    const req = buildProfilePatch(ctx.plantId, patch);
    const res = await client.patchJson(req.path, req.body);
    console.log('Updated profile:'); console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (sub === 'progress') {
    const { values } = parseArgs({ args: process.argv.slice(3), options: {
      entry: { type: 'string' }, health: { type: 'string' }, occurredOn: { type: 'string' },
      observations: { type: 'string' }, sizeCm: { type: 'string' }, tags: { type: 'string' },
    } });
    if (!values.entry) { console.error('progress needs --entry <entryId>'); process.exit(2); }
    const edit: ProgressEdit = {};
    if (values.health !== undefined) edit.health = values.health;
    if (values.occurredOn !== undefined) edit.occurredOn = values.occurredOn;
    if (values.observations !== undefined) edit.observations = values.observations;
    if (values.sizeCm !== undefined) edit.sizeCm = values.sizeCm;
    if (values.tags !== undefined) edit.tags = values.tags === '' ? [] : values.tags.split(',').map((t) => t.trim());
    const req = buildProgressForm(ctx.plantId, values.entry, edit);
    const res = await client.patchForm(req.path, req.form);
    console.log('Updated progress entry:'); console.log(JSON.stringify(res, null, 2));
    return;
  }

  console.error('Usage: npm run plant-edit -- profile|progress …'); process.exit(2);
}

function coerce(v: string): string | number | boolean | null {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  return v;
}

main().catch((err) => { console.error(err.message ?? err); process.exit(1); });
