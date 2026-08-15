import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { permittedTypesFor, omittedFieldsFor } from '@retaxmaster/my-plants-species-schema/agent-capabilities';
import { operationSchema, discriminatedUnionMembers, type ProposalOperationType } from '@retaxmaster/my-plants-species-schema';

// Same guarded-accessor pattern `generate-agent-tools.ts` uses to reflect into `operationSchema`'s
// members — never a raw `_def` walk here. Returns, per operation type, the set of field keys its own
// member schema declares (BEFORE any scope's `omitFields`/`requireFields` narrowing).
function operationFieldKeys(): ReadonlyMap<ProposalOperationType, ReadonlySet<string>> {
  const members = discriminatedUnionMembers(operationSchema) as unknown as import('zod').ZodObject<import('zod').ZodRawShape>[];
  const entries = members.map((m) => {
    const shape = m.shape as Record<string, { _def: { value: string } }>;
    const type = shape.type._def.value as ProposalOperationType;
    return [type, new Set(Object.keys(shape))] as const;
  });
  return new Map(entries);
}

// `AGENT-TOOLS.md` is GENERATED from the capability map and checked by `tools:check`
// (agent-tools.capability.test.ts), so it cannot silently drift from the schema. The prose operations
// table in CLAUDE.md ("The fifteen operations you may propose, and nothing else") is hand-maintained —
// nothing ties it to the schema, which is exactly how it went stale during this feature's own
// documentation pass (it said "eight" after the union grew to ten, and nobody noticed until a reviewer
// read it by eye). guide-pair.test.ts already proves AGENTS.md is byte-identical to CLAUDE.md, so
// asserting against CLAUDE.md alone covers both files — per this project's own stated preference,
// parity a test can fail on beats parity a reviewer has to notice.
const CLAUDE_MD_PATH = fileURLToPath(new URL('../CLAUDE.md', import.meta.url));

/**
 * Extracts the operation identifiers from the guide's own operations table: a Markdown table row whose
 * FIRST cell is a single backtick-quoted `word.word` token, e.g. `| \`profile.update\` | ... | ... |`.
 * Anchored to the start of the line so a dotted, backtick-quoted mention elsewhere in the file (there is
 * none today — verified) could never be mistaken for a table row.
 */
function operationsInGuide(markdown: string): string[] {
  const rowPattern = /^\|\s*`([a-z_]+\.[a-z_]+)`\s*\|/gm;
  const found: string[] = [];
  for (const match of markdown.matchAll(rowPattern)) {
    found.push(match[1]);
  }
  return found;
}

describe("CLAUDE.md's operations table matches the shared proposal-operations union", () => {
  it('lists exactly the operation types the doctor scope may propose — no fewer, no more', () => {
    const guide = readFileSync(CLAUDE_MD_PATH, 'utf8');
    // Both sides of this membership test are plain strings — `documented` is scraped text and `permitted`
    // is a literal-union type at compile time but a set of strings at runtime. Widening the SET's type to
    // `ReadonlySet<string>` (rather than narrowing the scraped string to the union) is deliberate: the whole
    // point of this test is to catch a string in the guide that is NOT a member of the union, so asserting
    // it into the union would defeat the check it exists to run.
    const documented: ReadonlySet<string> = new Set(operationsInGuide(guide));
    const permitted: ReadonlySet<string> = new Set(permittedTypesFor('doctor'));

    const missing = [...permitted].filter((t) => !documented.has(t));
    const extra = [...documented].filter((t) => !permitted.has(t));

    expect(missing, `CLAUDE.md is missing: ${missing.join(', ') || '(none)'}`).toEqual([]);
    expect(extra, `CLAUDE.md documents an operation the doctor may not propose: ${extra.join(', ') || '(none)'}`).toEqual([]);
  });

  // The prose sentence that INTRODUCES the table names a count in words ("The fifteen operations you may
  // propose, and nothing else"). The set-comparison above cannot see it: it reads table ROWS, so the table
  // can gain an operation while the sentence keeps the old number and every gate stays green. That is
  // exactly what happened when `care.postpone` landed — the table went to 15 rows while the sentence still
  // said "fourteen", and no test read a word. An agent reading "fourteen" and counting fifteen has no way
  // to tell which one the API believes, which is the same doc-vs-reality confusion the capability map
  // exists to prevent, arriving through prose instead of a field.
  it('the prose count that introduces the table matches the number of permitted operations', () => {
    const guide = readFileSync(CLAUDE_MD_PATH, 'utf8');
    const WORDS = [
      'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
      'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
      'nineteen', 'twenty', 'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four', 'twenty-five',
    ];
    const expected = permittedTypesFor('doctor').length;
    const match = guide.match(/The ([a-z-]+) operations you may propose/i);
    expect(match, 'the sentence introducing the operations table was not found — did its wording change?').not.toBeNull();
    expect(
      match![1].toLowerCase(),
      `the guide says "${match![1]}" but the doctor may propose ${expected} operations`,
    ).toBe(WORDS[expected]);
  });

  it('the extraction itself is sound: it found more than zero rows', () => {
    // A guard against the parser silently matching nothing (e.g. after a table reformat) and the test
    // above passing vacuously on two empty sets.
    const guide = readFileSync(CLAUDE_MD_PATH, 'utf8');
    expect(operationsInGuide(guide).length).toBeGreaterThan(0);
  });
});

// ===================================================================================================
// PER-FIELD parity — ported from the gardener's sibling file
// (`repos/my-plants-gardener/scripts/guide-operations-parity.test.ts`), per the project constitution's
// own instruction to copy that shape: "parity a test can fail on beats parity a reviewer has to notice."
// That file's header documents the live defect that motivated it: `AGENT-TOOLS.md` marked `plantId`
// optional on eleven operations while the gardener's CLAUDE.md called it obligatory, and every gate
// stayed green because no test read a field table.
//
// The doctor has NO capability-map-driven required field — every doctor op OMITS `plantId` (the token is
// pinned to one plant), never requires one — so a byte-for-byte copy of the gardener's `plantId` checks
// would be vacuous here. This is "adapted to the doctor's capability map", not a verbatim copy, in two
// ways:
//   1. `plantId` is OMITTED from all three artifacts, on exactly the doctor's plant-scoped operations —
//      the doctor's mirror image of the gardener's "plantId is required everywhere" invariant.
//   2. The REPOT `care.done` CROSS-FIELD invariant (`potSizeCm`, `soilMix`, `charged` required, and all
//      four of those plus `refreshedOn` forbidden on every other task) is stated, by field name, in BOTH
//      CLAUDE.md's prose AND AGENT-TOOLS.md's "Rules enforced outside the schema" section. This is the
//      doctor's OWN known regression (AF-9/AF-10, 2026-08-14): `potSizeCm`/`soilMix`/`charged`/`refreshedOn`
//      are unconditionally `optional` in the generated field table (the requirement is cross-field, so no
//      per-operation Required column can ever carry it — see `generate-agent-tools.ts`'s own comment on
//      why the invariant lives in prose instead), which is exactly why a hand-written prose sentence is
//      the ONLY place either document can state it, and exactly why nothing tied the two prose sentences
//      to each other until this test existed. `CLAUDE.md` omitted the whole invariant for months with the
//      operations-table test above green throughout, because that test only reads WHICH operations are
//      listed, never their fields.
// `guide-pair.test.ts` proves `AGENTS.md` is byte-identical to `CLAUDE.md`, so asserting against
// CLAUDE.md alone covers the pair.
// ===================================================================================================
const AGENT_TOOLS_PATH = fileURLToPath(new URL('../AGENT-TOOLS.md', import.meta.url));

/**
 * A Markdown table row's cells.
 *
 * ⚠️ SPLIT ON UNESCAPED PIPES ONLY. The generated doc renders an enum type as `` `A` \| `B` \| `C` `` —
 * escaped pipes, inside a cell. A naive `[^|]*` column pattern silently fails to match any row for an
 * enum-typed field, and the test then reports that field as ABSENT rather than as disagreeing. That is a
 * false negative in the direction that matters: the check quietly stops covering exactly the rows it
 * cannot parse.
 */
function cells(line: string): string[] {
  if (!line.startsWith('|')) return [];
  return line.slice(1).split(/(?<!\\)\|/).map((c) => c.trim());
}

/**
 * The Payload cell of each operation row, keyed by operation. Row shape:
 * `| \`op.name\` | <payload cell> | <notes cell> |`.
 */
function payloadCellsInGuide(markdown: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of markdown.split('\n')) {
    const c = cells(line);
    const m = c.length >= 2 ? /^`([a-z_]+\.[a-z_]+)`$/.exec(c[0]) : null;
    if (m) out.set(m[1], c[1]);
  }
  return out;
}

/** Field names the guide's own Payload cell explicitly marks as required: `` `field` (required…) ``. */
function fieldsGuideCallsRequired(payloadCell: string): string[] {
  return [...payloadCell.matchAll(/`([A-Za-z][A-Za-z0-9_]*)`\s*\((?:required)\b[^)]*\)/g)].map((m) => m[1]);
}

/**
 * The generated doc's own `Required` verdict per field, per operation. Sections are `### \`op.name\``;
 * rows are `| \`field\` | <type> | required|optional |…`. Returns operation → field → true(required).
 */
function requiredByOperationInToolDoc(markdown: string): Map<string, Map<string, boolean>> {
  const out = new Map<string, Map<string, boolean>>();
  let current: Map<string, boolean> | null = null;
  for (const line of markdown.split('\n')) {
    const heading = /^### `([a-z_]+\.[a-z_]+)`\s*$/.exec(line);
    if (heading) {
      current = new Map();
      out.set(heading[1], current);
      continue;
    }
    // A `#### \`field\`` sub-table documents a NESTED object's members, whose names can collide with a
    // top-level field name. Stop collecting at the first sub-table so a nested row can never overwrite the
    // top-level verdict this test is about.
    if (line.startsWith('#### ')) current = null;
    if (!current) continue;
    // Columns are always `Field | Type | Required` (+ an optional `Description`), so the verdict is index
    // 2 — after splitting on UNESCAPED pipes, since the Type column legitimately contains `\|`.
    const c = cells(line);
    const name = c.length >= 3 ? /^`([A-Za-z][A-Za-z0-9_]*)`$/.exec(c[0]) : null;
    if (name && (c[2] === 'required' || c[2] === 'optional')) current.set(name[1], c[2] === 'required');
  }
  return out;
}

describe("per-field required-ness agrees across the map, AGENT-TOOLS.md and CLAUDE.md's table", () => {
  const guide = readFileSync(CLAUDE_MD_PATH, 'utf8');
  const toolDoc = readFileSync(AGENT_TOOLS_PATH, 'utf8');
  const payloads = payloadCellsInGuide(guide);
  const docRequired = requiredByOperationInToolDoc(toolDoc);

  // `plant.memorialize`/`plant.gift` are the doctor's only two operations with genuinely NO payload beyond
  // `type`: their only would-be field is `plantId`, which `AGENT_CAPABILITIES` omits for the doctor on
  // every plant-scoped op — so their rendered field table has zero rows BY DESIGN, unlike every other
  // operation, where an empty table means the parser missed something. Computed dynamically off the shared
  // schema (never a hand-typed exception list, which would itself go stale).
  const fieldKeys = operationFieldKeys();
  const opsWithNoDoctorPayload = new Set(
    permittedTypesFor('doctor').filter((op) => {
      const keys = [...(fieldKeys.get(op) ?? [])].filter((k) => k !== 'type' && k !== 'plantId');
      return keys.length === 0;
    }),
  );

  it('the extraction is sound: every permitted operation with a real payload has a parsed field table with fields in it', () => {
    // Without this, every assertion below could pass vacuously on empty maps after a doc reformat — the
    // same vacuous-green trap the operations-table test above guards against.
    for (const op of permittedTypesFor('doctor')) {
      const fields = docRequired.get(op);
      expect(fields, `AGENT-TOOLS.md has no parsed field table for ${op}`).toBeDefined();
      if (!opsWithNoDoctorPayload.has(op)) {
        expect(fields!.size, `AGENT-TOOLS.md parsed zero fields for ${op}`).toBeGreaterThan(0);
      }
      expect(payloads.has(op), `CLAUDE.md has no payload cell for ${op}`).toBe(true);
    }
  });

  it('every field the guide calls "(required)" is `required` in the generated doc too', () => {
    // Direction: guide → doc. This generalizes the gardener's reported defect (guide said obligatory, doc
    // said optional) past `plantId` to every field either document names — e.g. `health` on
    // `progress.create`.
    const disagreements: string[] = [];
    for (const op of permittedTypesFor('doctor')) {
      const fields = docRequired.get(op) ?? new Map<string, boolean>();
      for (const field of fieldsGuideCallsRequired(payloads.get(op) ?? '')) {
        if (fields.get(field) !== true) {
          disagreements.push(
            `${op}.${field}: CLAUDE.md says required, AGENT-TOOLS.md says ` +
              `${fields.has(field) ? 'optional' : 'NOTHING (field absent from the generated doc)'}`,
          );
        }
      }
    }
    expect(disagreements, disagreements.join('\n') || '(none)').toEqual([]);
  });
});

describe('`plantId` is OMITTED from all three artifacts, on exactly the doctor\'s plant-scoped operations', () => {
  const guide = readFileSync(CLAUDE_MD_PATH, 'utf8');
  const toolDoc = readFileSync(AGENT_TOOLS_PATH, 'utf8');
  const payloads = payloadCellsInGuide(guide);

  // The doctor's own analogue of the gardener's `plantId`-required check: instead of "required
  // everywhere", the doctor's invariant is "omitted everywhere it could otherwise appear" — a real
  // privilege boundary (the doctor's token is pinned to one plant; a `plantId` an agent could set would
  // let a doctor proposal name another of the owner's plants).
  const fieldKeys = operationFieldKeys();
  const plantScopedFromMap = permittedTypesFor('doctor').filter((op) => fieldKeys.get(op)?.has('plantId') ?? false);

  it('the capability map omits `plantId` on all twelve of the doctor\'s plant-scoped operations — no fewer, no more', () => {
    for (const op of plantScopedFromMap) {
      expect(omittedFieldsFor('doctor', op), `${op} does not omit plantId in the capability map`).toContain('plantId');
    }
    expect(plantScopedFromMap.length, "the doctor has twelve operations whose schema carries plantId").toBe(12);
  });

  it('AGENT-TOOLS.md never renders a `plantId` row for any doctor operation', () => {
    // Deliberately redundant with the assertion above, and deliberately literal: it reads the rendered
    // text the agent actually sees, mirroring the gardener's own literal-regression test.
    expect(toolDoc).not.toMatch(/^\| `plantId` \|/m);
  });

  it("CLAUDE.md never names `plantId` as a field on any operation's payload cell", () => {
    for (const [op, cell] of payloads) {
      expect(cell, `${op}'s payload cell mentions plantId`).not.toMatch(/`plantId`/);
    }
  });
});

describe('the REPOT `care.done` cross-field field requirement is documented consistently (AF-9/AF-10)', () => {
  const guide = readFileSync(CLAUDE_MD_PATH, 'utf8');
  const toolDoc = readFileSync(AGENT_TOOLS_PATH, 'utf8');

  const REPOT_REQUIRED_FIELDS = ['potSizeCm', 'soilMix', 'charged'] as const;
  const REPOT_ONLY_FIELDS = [...REPOT_REQUIRED_FIELDS, 'refreshedOn'] as const;

  it('AGENT-TOOLS.md\'s "Rules enforced outside the schema" section names all three required fields, plus `refreshedOn`', () => {
    const section = toolDoc.slice(toolDoc.indexOf('Rules enforced outside the schema'));
    expect(section.length, 'AGENT-TOOLS.md has no "Rules enforced outside the schema" section').toBeGreaterThan(0);
    const careDoneRule = section.split('\n').find((l) => l.includes('`care.done`') && l.includes('REPOT'));
    expect(careDoneRule, 'no `care.done` + REPOT cross-field rule found in AGENT-TOOLS.md').toBeDefined();
    for (const field of REPOT_ONLY_FIELDS) {
      expect(careDoneRule, `AGENT-TOOLS.md's care.done/REPOT rule does not name ${field}`).toMatch(new RegExp('`' + field + '`'));
    }
  });

  it('CLAUDE.md states the same REPOT requirement, by field name, near SOME `care.done` mention', () => {
    // The guide is free to phrase this in its own prose (unlike the structured field table above), and the
    // guide mentions `care.done` more than once (the table row, the explanatory paragraphs, the
    // care.postpone asymmetry note) — so this checks EVERY occurrence's neighbourhood, not just the
    // first, and requires at least one to carry REPOT plus all four field names together. Never silently,
    // which is exactly AF-9's defect: `potSizeCm`/`soilMix`/`charged` were never stated as required
    // anywhere in CLAUDE.md, so an agent following its own guide got a 400 it was told nothing about.
    const careDoneIdxs = [...guide.matchAll(/`care\.done`/g)].map((m) => m.index ?? -1).filter((i) => i >= 0);
    expect(careDoneIdxs.length, 'CLAUDE.md never mentions `care.done`').toBeGreaterThan(0);
    const satisfying = careDoneIdxs.some((idx) => {
      const neighbourhood = guide.slice(Math.max(0, idx - 500), idx + 2500);
      return /REPOT/.test(neighbourhood) && REPOT_ONLY_FIELDS.every((f) => neighbourhood.includes(`\`${f}\``));
    });
    expect(
      satisfying,
      'no mention of `care.done` in CLAUDE.md has REPOT and all four fields (potSizeCm, soilMix, charged, refreshedOn) in its neighbourhood',
    ).toBe(true);
  });

  it('CLAUDE.md and AGENT-TOOLS.md both flag `substrate.refresh` (and a REPOT completion) as destructive', () => {
    // AF-9c: neither "calibrat" nor "wetness" appeared anywhere across all four guide files or either
    // AGENT-TOOLS.md before this fix — an agent with no reason to expect a `substrate.refresh` or a REPOT
    // `care.done` to retract sensor history would propose it casually.
    expect(guide.toLowerCase(), 'CLAUDE.md never mentions calibration').toMatch(/calibrat/);
    expect(guide.toLowerCase(), 'CLAUDE.md never mentions wetness').toMatch(/wetness/);
    expect(toolDoc.toLowerCase(), 'AGENT-TOOLS.md never mentions calibration').toMatch(/calibrat/);
    expect(toolDoc.toLowerCase(), 'AGENT-TOOLS.md never mentions wetness').toMatch(/wetness/);
  });
});
