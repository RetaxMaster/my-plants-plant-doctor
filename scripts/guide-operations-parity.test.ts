import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { permittedTypesFor } from '@retaxmaster/my-plants-species-schema/agent-capabilities';

// `AGENT-TOOLS.md` is GENERATED from the capability map and checked by `tools:check`
// (agent-tools.capability.test.ts), so it cannot silently drift from the schema. The prose operations
// table in CLAUDE.md ("The ten operations you may propose, and nothing else") is hand-maintained —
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

  it('the extraction itself is sound: it found more than zero rows', () => {
    // A guard against the parser silently matching nothing (e.g. after a table reformat) and the test
    // above passing vacuously on two empty sets.
    const guide = readFileSync(CLAUDE_MD_PATH, 'utf8');
    expect(operationsInGuide(guide).length).toBeGreaterThan(0);
  });
});
