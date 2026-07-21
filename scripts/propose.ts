import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { loadDoctorContext } from './lib/context.js';
import { createApiClient, ApiRequestError } from '@retaxmaster/my-plants-species-schema/agent-kit/api';
import { buildProposalRequest, parseProposalInput } from './lib/proposal-request.js';
import { describeProposalOutcome } from './lib/proposal-outcome.js';

// The doctor's ONLY write tool (spec §5.1). It never mutates the plant: it records a WRITE PROPOSAL that
// the owner approves in the app. The API — never this tool, never the agent — performs the write.
//
//   npm run propose -- --json '{"summary":"…","operations":[…]}'
//   npm run propose -- --file /abs/path/to/proposal.json
//
// The body carries summary + operations ONLY. plantId / sessionId / runId / ownerId come from the scoped
// token; sending them is an unknown property and a 400.
async function main(): Promise<void> {
  const { values } = parseArgs({ options: { json: { type: 'string' }, file: { type: 'string' } } });
  if ((values.json === undefined) === (values.file === undefined)) {
    console.error('Usage: npm run propose -- --json \'{"summary":"…","operations":[…]}\'   (or --file <path>)');
    process.exit(2);
  }

  const raw = values.file !== undefined ? readFileSync(values.file, 'utf8') : String(values.json);
  const ctx = loadDoctorContext();
  const client = createApiClient(ctx);

  const parsed = parseProposalInput(raw);
  const req = buildProposalRequest(ctx.plantId, ctx.sessionId, parsed);

  const result = (await client.postJson<Record<string, unknown>>(req.path, req.body)) ?? {};

  console.log(JSON.stringify(result, null, 2));
  console.log('');
  for (const line of describeProposalOutcome(result)) console.log(line);
}

main().catch((err) => {
  // Typed API errors pass through VERBATIM — never mask what the server said.
  if (err instanceof ApiRequestError) console.error(err.message);
  else console.error(err?.message ?? err);
  console.error('\nNo proposal was recorded. Report this to the owner and end your turn — do NOT edit the tooling.');
  process.exit(1);
});
