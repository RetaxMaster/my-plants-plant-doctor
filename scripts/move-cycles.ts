import { parseArgs } from 'node:util';
import { loadDoctorContext } from './lib/context.js';
import { createApiClient } from './lib/api.js';
import { buildFrequencyRequest } from './lib/frequency-request.js';

// Adjust the per-plant care cadence via the reserved PlantTaskFrequency hook (spec §4.4). The API recomputes
// ONLY this plant and refreshes its DueCache; learned multipliers keep riding on top. Prints the resulting
// frequency list so the operator can confirm the new cadence took.
async function main(): Promise<void> {
  const { values } = parseArgs({ options: {
    task: { type: 'string' }, 'interval-days': { type: 'string' }, clear: { type: 'boolean' },
  } });
  if (!values.task) { console.error('Usage: npm run move-cycles -- --task WATER --interval-days 7   (or --clear --task WATER)'); process.exit(2); }

  const ctx = loadDoctorContext();
  const client = createApiClient(ctx);
  const req = buildFrequencyRequest(ctx.plantId, {
    task: values.task, clear: values.clear,
    intervalDays: values['interval-days'] === undefined ? undefined : Number(values['interval-days']),
  });

  const result = req.method === 'PUT' ? await client.putJson(req.path, req.body) : await client.del(req.path);
  console.log(`OK ${req.method} ${req.path}. Current frequencies:`);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => { console.error(err.message ?? err); process.exit(1); });
