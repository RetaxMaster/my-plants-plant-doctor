import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type SampledPhoto } from './photo-sampler.js';

export type FetchImpl = typeof fetch;

// Replace context/photos ATOMICALLY (spec §4.2): download every sampled photo + write index.json into a
// TEMP sibling dir, then a single renameSync swaps it over the real photos dir. A reader only ever sees the
// previous complete version or the new complete version — never a half-written dir. A network/IO failure
// throws BEFORE the swap, so the prior context/photos is left untouched (the temp dir is discarded).
// A per-image non-2xx / fetch rejection for a SINGLE url is skipped (logged) — that photo is simply absent
// from the new set; only a caller-level abort (here: propagated so tests can assert atomicity) rolls back.
export async function downloadPhotosAtomic(
  photosDir: string,
  sampled: SampledPhoto[],
  fetchImpl: FetchImpl = fetch,
): Promise<number> {
  const parent = dirname(photosDir);
  mkdirSync(parent, { recursive: true });
  const tmp = mkdtempSync(join(parent, '.photos-tmp-'));
  try {
    const index: Record<string, unknown> = {};
    for (const s of sampled) {
      const res = await fetchImpl(s.imageUrl);        // a thrown fetch here aborts the whole swap (atomic)
      if (!res.ok) { console.error(`skip ${s.imageUrl}: HTTP ${res.status}`); continue; }
      writeFileSync(join(tmp, s.fileName), Buffer.from(await res.arrayBuffer()));
      index[s.fileName] = { entryId: s.entryId, occurredOn: s.occurredOn, health: s.health, sortOrder: s.sortOrder };
    }
    writeFileSync(join(tmp, 'index.json'), JSON.stringify(index, null, 2) + '\n', 'utf8');
    // Swap WITHOUT a data-loss window: move any existing version ASIDE first, then rename the fully-built
    // temp into place, then drop the backup. A directory rename cannot atomically overwrite a non-empty
    // dir on POSIX, so this two-rename dance is the safe form — and if the rename-IN fails, we RESTORE the
    // backup, so the prior complete version is never lost (Codex round-2 hardening).
    const backup = existsSync(photosDir) ? `${photosDir}.bak-${process.pid}-${Date.now()}` : null;
    if (backup) renameSync(photosDir, backup);
    try {
      renameSync(tmp, photosDir);
    } catch (swapErr) {
      if (backup) renameSync(backup, photosDir); // put the previous complete version back
      throw swapErr;
    }
    if (backup) rmSync(backup, { recursive: true, force: true });
    return Object.keys(index).length;
  } catch (err) {
    rmSync(tmp, { recursive: true, force: true });       // discard the partial temp; prior photosDir intact
    throw err;
  }
}
