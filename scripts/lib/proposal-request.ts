import { plantProfileUpdateSchema } from '@retaxmaster/my-plants-species-schema';
import {
  assertFrequencyTask, assertHealth, isProfileField,
  PROFILE_FIELDS, PROGRESS_TAG_KEYS, MAX_OBSERVATIONS, MAX_SIZE_CM,
} from './operation-fields.js';

// The closed operation union (spec §5.5.2). The server is the authority and re-validates everything in
// strict mode; this module is defence in depth, and — more usefully — it gives the agent an immediate,
// actionable error instead of a 400 round trip. It is deliberately CLOSED: an unknown type or an unknown
// property is an ERROR, never silently stripped, because a stripped property would make the banner the
// owner consents to disagree with what the agent meant (spec §5.4).
//
// MIRROR DISCIPLINE: every bound here was read off the SHIPPED schema
// (my-plants-api/src/plant-doctor/proposals/proposal-operations.schema.ts), not off a plan description.
// The two repos never compile together, so a bound this file omits does not fail a build — it surfaces as
// an opaque 400 mid-diagnosis. Where the server's own schema is importable (profile values), it is RUN
// here rather than restated.

// Health is the CLOSED Prisma enum, re-exported from operation-fields.ts — not an open string.
export type { Health } from './operation-fields.js';
import type { Health } from './operation-fields.js';

export type ProposalOperation =
  | ({ type: 'profile.update' } & Partial<Record<(typeof PROFILE_FIELDS)[number], string | number | boolean | null>>)
  | { type: 'plant.update'; nickname?: string | null; placeId?: string }
  | { type: 'progress.create'; health: Health; occurredOn?: string; observations?: string | null; sizeCm?: number | null; tags?: string[] }
  | { type: 'progress.update'; entryId: string; health?: Health; occurredOn?: string; observations?: string | null; sizeCm?: number | null; tags?: string[] }
  | { type: 'progress.delete'; entryId: string }
  | { type: 'frequency.set'; task: string; intervalDays: number }
  | { type: 'frequency.clear'; task: string }
  | { type: 'care.done'; task: string; occurredOn: string };

export interface ProposalInput { summary: string; operations: ProposalOperation[]; }
export interface ProposalRequest { path: string; body: { summary: string; operations: ProposalOperation[] }; }

const MAX_SUMMARY = 500;
const MAX_OPERATIONS = 10;
const MAX_NICKNAME = 120;
// The API's assertSerializedBound cap. Mirrored so an oversized proposal fails locally with a message the
// agent can act on, instead of as a 400 after the round trip.
const MAX_SERIALIZED_BYTES = 64 * 1024;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Which properties each operation type may carry, and which of them are required.
const SHAPES: Record<string, { required: readonly string[]; optional: readonly string[] }> = {
  'profile.update': { required: [], optional: PROFILE_FIELDS },
  'plant.update': { required: [], optional: ['nickname', 'placeId'] },
  'progress.create': { required: ['health'], optional: ['occurredOn', 'observations', 'sizeCm', 'tags'] },
  'progress.update': { required: ['entryId'], optional: ['health', 'occurredOn', 'observations', 'sizeCm', 'tags'] },
  'progress.delete': { required: ['entryId'], optional: [] },
  'frequency.set': { required: ['task', 'intervalDays'], optional: [] },
  'frequency.clear': { required: ['task'], optional: [] },
  'care.done': { required: ['task', 'occurredOn'], optional: [] },
};

// Clearing is `null`, and ONLY where the underlying column is nullable (spec §5.5.2 table). `tags` clears
// with `[]` so there is exactly one clear token for it, never two.
const NULLABLE = new Set(['nickname', 'observations', 'sizeCm']);
const NEVER_NULL = new Set(['health', 'occurredOn', 'entryId', 'task', 'intervalDays', 'placeId', 'tags']);

// Keys naming the TARGET of an operation rather than a value it writes — the API's IDENTITY_KEYS. An
// operation carrying nothing but its type and its target changes nothing and must not be proposable.
const IDENTITY_KEYS = new Set(['type', 'entryId', 'task']);
// The API's REQUIRES_A_FIELD: the three PATCH-shaped operations parse structurally while writing nothing.
const REQUIRES_A_FIELD = new Set(['profile.update', 'plant.update', 'progress.update']);

function fail(msg: string): never { throw new Error(msg); }

function assertDate(field: string, v: unknown): void {
  if (typeof v !== 'string' || !DATE_RE.test(v)) {
    fail(`"${field}" must be a calendar date in YYYY-MM-DD form (never an ISO instant), got ${JSON.stringify(v)}.`);
  }
}

function assertNonEmptyString(field: string, v: unknown, index: number): void {
  if (typeof v !== 'string' || v.length === 0) {
    fail(`"${field}" must be a non-empty string at operations[${index}].`);
  }
}

function validateOperation(op: unknown, index: number): ProposalOperation {
  if (typeof op !== 'object' || op === null || Array.isArray(op)) {
    fail(`operations[${index}] must be an object.`);
  }
  const rec = op as Record<string, unknown>;
  const type = rec.type;
  if (typeof type !== 'string' || !(type in SHAPES)) {
    fail(`Unknown operation type ${JSON.stringify(type)} at operations[${index}]. Allowed: ${Object.keys(SHAPES).join(', ')}.`);
  }
  const shape = SHAPES[type];
  const allowed = new Set<string>(['type', ...shape.required, ...shape.optional]);

  for (const key of Object.keys(rec)) {
    if (!allowed.has(key)) {
      fail(`Unknown property "${key}" on operation "${type}" at operations[${index}]. Unknown properties are rejected, not ignored.`);
    }
  }
  for (const key of shape.required) {
    if (rec[key] === undefined) fail(`Operation "${type}" at operations[${index}] is missing required property "${key}".`);
  }

  // Nullability, per field, per the spec's table.
  for (const [key, value] of Object.entries(rec)) {
    if (key === 'type' || value !== null) continue;
    if (NEVER_NULL.has(key)) fail(`"${key}" is not nullable — null is rejected (operations[${index}]).`);
    if (!NULLABLE.has(key) && !isProfileField(key)) fail(`"${key}" cannot be cleared with null (operations[${index}]).`);
  }

  // The API's REQUIRES_A_FIELD rule, applied to the same three types with the same identity-key exclusion.
  if (REQUIRES_A_FIELD.has(type) && Object.keys(rec).filter((k) => !IDENTITY_KEYS.has(k)).length === 0) {
    fail(`Operation "${type}" at operations[${index}] must carry at least one field to change.`);
  }

  switch (type) {
    case 'profile.update': {
      // Run the SHARED schema the API composes, rather than restating its four value enums here. This is
      // the only way the agent-side and server-side value vocabularies cannot drift.
      const { type: _t, ...values } = rec;
      const parsed = plantProfileUpdateSchema.safeParse(values);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        fail(`Invalid profile value for "${issue.path.join('.')}" at operations[${index}]: ${issue.message}`);
      }
      break;
    }
    case 'plant.update': {
      if (rec.nickname !== undefined && rec.nickname !== null) {
        if (typeof rec.nickname !== 'string') fail(`"nickname" must be a string or null at operations[${index}].`);
        if ((rec.nickname as string).length > MAX_NICKNAME) {
          fail(`"nickname" must be at most ${MAX_NICKNAME} characters at operations[${index}].`);
        }
      }
      if (rec.placeId !== undefined) assertNonEmptyString('placeId', rec.placeId, index);
      break;
    }
    case 'progress.create':
    case 'progress.update': {
      if (type === 'progress.update') assertNonEmptyString('entryId', rec.entryId, index);
      if (rec.occurredOn !== undefined) assertDate('occurredOn', rec.occurredOn);
      // health: required on create, optional on update, NEVER null (the column is non-nullable).
      if (type === 'progress.create' || rec.health !== undefined) assertHealth(rec.health, index);
      // tags: a CLOSED catalog. `[]` clears; `null` is rejected so there is ONE clear token, not two.
      if (rec.tags !== undefined) {
        if (!Array.isArray(rec.tags)) fail(`"tags" must be an array (clear it with []) at operations[${index}].`);
        const unknown = (rec.tags as unknown[]).filter((t) => !(PROGRESS_TAG_KEYS as readonly unknown[]).includes(t));
        if (unknown.length) fail(`Unknown progress tag(s) ${unknown.join(', ')} at operations[${index}]. Valid tags: ${PROGRESS_TAG_KEYS.join(', ')}.`);
        // Same cardinality cap the API's Zod union applies (`.max(PROGRESS_TAG_KEYS.length)`): there is
        // no meaningful array longer than the catalog itself, and matching the cap keeps this validator
        // from accepting a payload the server will reject.
        if ((rec.tags as unknown[]).length > PROGRESS_TAG_KEYS.length) {
          fail(`"tags" may not exceed ${PROGRESS_TAG_KEYS.length} entries at operations[${index}].`);
        }
      }
      if (rec.sizeCm !== undefined && rec.sizeCm !== null) {
        const n = rec.sizeCm;
        if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0 || n > MAX_SIZE_CM) {
          fail(`"sizeCm" must be a positive integer <= ${MAX_SIZE_CM}, or null to clear, at operations[${index}].`);
        }
      }
      if (rec.observations !== undefined && rec.observations !== null) {
        if (typeof rec.observations !== 'string') fail(`"observations" must be a string or null at operations[${index}].`);
        if ((rec.observations as string).length > MAX_OBSERVATIONS) fail(`"observations" must be <= ${MAX_OBSERVATIONS} characters at operations[${index}].`);
      }
      break;
    }
    case 'progress.delete': {
      assertNonEmptyString('entryId', rec.entryId, index);
      break;
    }
    case 'frequency.set': {
      assertFrequencyTask(String(rec.task));
      const d = rec.intervalDays;
      if (typeof d !== 'number' || !Number.isInteger(d) || d < 1 || d > 3650) {
        fail(`"intervalDays" must be an integer in [1, 3650] at operations[${index}].`);
      }
      break;
    }
    case 'frequency.clear': {
      assertFrequencyTask(String(rec.task));
      break;
    }
    case 'care.done': {
      assertDate('occurredOn', rec.occurredOn);
      // Same closed task vocabulary the API's union uses for care.done — not a free string.
      assertFrequencyTask(String(rec.task));
      break;
    }
  }

  return rec as ProposalOperation;
}

// The write-set key(s) an operation touches — the API's `writeSet`, key-for-key. Two operations whose keys
// intersect are rejected, because the stored `snapshot` (spec §5.2) must have exactly one well-defined
// "before" per target, and an overlapping pair would make the owner's banner dishonest. `progress.create`
// has NO key: a create has no pre-existing target, so it can never collide.
function writeSetKeys(op: ProposalOperation): string[] {
  const rec = op as Record<string, unknown>;
  switch (rec.type) {
    case 'profile.update':
      return Object.keys(rec).filter((k) => k !== 'type').map((k) => `profile:${k}`);
    case 'plant.update':
      return Object.keys(rec).filter((k) => k !== 'type').map((k) => `plant:${k}`);
    case 'progress.create':
      return [];
    case 'progress.update':
    case 'progress.delete':
      return [`entry:${String(rec.entryId)}`];
    case 'frequency.set':
    case 'frequency.clear':
      return [`frequency:${String(rec.task)}`];
    case 'care.done':
      return [`care:${String(rec.task)}:${String(rec.occurredOn)}`];
    default:
      return [];
  }
}

function assertNoOverlap(operations: ProposalOperation[]): void {
  const seen = new Map<string, number>();
  operations.forEach((op, i) => {
    for (const key of writeSetKeys(op)) {
      const prev = seen.get(key);
      if (prev !== undefined) {
        throw new Error(
          `operations[${i}] and operations[${prev}] overlap on "${key}". Express the intended end state with ONE operation per target.`,
        );
      }
      seen.set(key, i);
    }
  });
}

// Parse the operator-supplied JSON document. Kept separate from validation so the CLI can report
// "malformed JSON" differently from "valid JSON, invalid proposal".
export function parseProposalInput(raw: string): { summary: unknown; operations: unknown } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`The proposal input is not valid JSON: ${(err as Error).message}`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('The proposal input must be a JSON object with "summary" and "operations".');
  }
  const rec = parsed as Record<string, unknown>;
  return { summary: rec.summary, operations: rec.operations };
}

// Build the request. The body carries `summary` + `operations` and NOTHING else: plantId / sessionId /
// runId / ownerId are derived by the server from the TOKEN, and sending them would be an unknown top-level
// property and a 400 (spec §5.5.1, §9.2).
export function buildProposalRequest(
  plantId: string,
  sessionId: string,
  input: { summary: unknown; operations: unknown },
): ProposalRequest {
  const { summary, operations } = input;
  // Deliberately STRICTER than the server's `.min(1)`: a whitespace-only summary passes the server but is
  // useless as consent text, and the summary is what the owner reads. Being stricter locally can never
  // cause a surprise 400 — only the reverse can.
  if (typeof summary !== 'string' || summary.trim().length === 0) {
    fail('"summary" is required: one short sentence describing what you want to change.');
  }
  if (summary.length > MAX_SUMMARY) fail(`"summary" must be at most ${MAX_SUMMARY} characters (got ${summary.length}).`);
  if (!Array.isArray(operations)) fail('"operations" must be an array.');
  if (operations.length === 0) fail('A proposal must carry at least one operation.');
  if (operations.length > MAX_OPERATIONS) fail(`A proposal may carry at most ${MAX_OPERATIONS} operations (got ${operations.length}).`);

  const validated = operations.map((op, i) => validateOperation(op, i));
  assertNoOverlap(validated);

  // Bound `operations` — the SAME unit the API bounds. The API applies the 64 KiB limit to `operations`
  // and to `snapshot` SEPARATELY (`assertSerializedBound(operations, 'operations')`), not to the whole
  // request body, so measuring the body here would reject payloads the server accepts: a needless
  // divergence in the self-limiting direction, but a divergence with no reason to exist.
  assertSerializedBound(validated, 'operations');

  const body = { summary, operations: validated };
  return { path: `/plants/${plantId}/diagnose/sessions/${sessionId}/proposals`, body };
}

/**
 * Mirror of the API's `assertSerializedBound` (spec §5.5.1) — 64 KiB of SERIALIZED JSON.
 *
 * ⚠️ CORRECTED (tail review, round 2). An earlier version of this comment claimed the limit was
 * UNREACHABLE through the operation union, reasoning that every bulk field is individually capped
 * (`observations` ≤ 2000, `summary` ≤ 500, `nickname` ≤ 120, profile values are closed enums) so ten
 * maximal operations came to roughly 20 KB. **That reasoning counted CHARACTERS as BYTES and is wrong.**
 *
 * `String.length` is UTF-16 code units; `JSON.stringify` escapes control characters as `\uXXXX`, six
 * bytes each. A perfectly legal 2000-character `observations` made of control characters serializes to
 * 12,002 bytes — and ten of them to ~121 KB, nearly TWICE the cap. Non-ASCII text (any accented or CJK
 * content, which this app's Spanish-speaking owner will produce routinely) inflates it too, just less
 * dramatically. So the limit is reachable through the ordinary public builder, and this is a live guard
 * rather than a backstop.
 *
 * Exported so the boundary can be asserted directly as well as through the builder.
 */
export function assertSerializedBound(value: unknown, label: string): void {
  const bytes = Buffer.byteLength(JSON.stringify(value ?? null));
  if (bytes > MAX_SERIALIZED_BYTES) {
    fail(`The proposal's ${label} is ${bytes} bytes serialized, over the ${MAX_SERIALIZED_BYTES}-byte limit. Note that accented characters cost more than one byte and control characters cost six. Shorten the observations or split it across turns.`);
  }
}

export { MAX_SERIALIZED_BYTES };
