export interface EntryPhoto { imageUrl: string; sortOrder: number; status: string; }
// `health` is nullable: an imported progress entry (Task 18) carries none.
export interface EntryPhotos { entryId: string; occurredOn: string; health: string | null; photos: EntryPhoto[]; }

export interface SampledPhoto {
  fileName: string;   // NN__<occurredOn>__<k>.webp — a plain sort IS the timeline
  imageUrl: string;
  entryId: string;
  occurredOn: string;
  health: string | null;
  sortOrder: number;
}

// The per-entry photo cap is a cost/coverage control (default 2). Parse + VALIDATE the env override: a
// non-integer or negative value would corrupt the sampler's `slice(0, count)` (e.g. -1 → slice(0,-1) selects
// almost EVERY photo, defeating the cap), so reject anything but a non-negative integer (spec §4.2). Pure, so
// it is directly unit-testable.
export function parsePhotosPerEntry(raw: string | undefined, fallback = 2): number {
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`PHOTOS_PER_ENTRY must be a non-negative integer; got "${raw}".`);
  }
  return n;
}

// A tiny deterministic PRNG (mulberry32). "At random" must be a real sample, but seeded so a re-run within
// a session is byte-stable and index.json never lies about which file is which (spec §4.2).
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Derive the per-session seed from the (unique-per-session) workspace path, so it is stable within a
// session and different across sessions.
export function seedFromWorkspace(workspacePath: string): number {
  let h = 2166136261;
  for (let i = 0; i < workspacePath.length; i++) {
    h ^= workspacePath.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededPick<T>(items: T[], count: number, rand: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  // Keep the picked photos in sortOrder so the per-entry <k> naming is stable and readable.
  return copy.slice(0, count).sort((a, b) => (a as EntryPhoto).sortOrder - (b as EntryPhoto).sortOrder);
}

// `entries` MUST arrive in chronological order. Returns a flat list with a global zero-padded chronological
// index (NN) so a plain directory sort reproduces the timeline.
export function samplePhotos(entries: EntryPhotos[], photosPerEntry: number, seed: number): SampledPhoto[] {
  const rand = mulberry32(seed);
  const out: SampledPhoto[] = [];
  const total = entries.reduce((n, e) => n + Math.min(photosPerEntry, e.photos.filter((p) => p.status === 'READY').length), 0);
  const pad = Math.max(2, String(Math.max(0, total - 1)).length);
  let nn = 0;
  for (const e of entries) {
    const ready = e.photos.filter((p) => p.status === 'READY');
    const picks = seededPick(ready, Math.min(photosPerEntry, ready.length), rand);
    picks.forEach((p, k) => {
      out.push({
        fileName: `${String(nn).padStart(pad, '0')}__${e.occurredOn}__${k}.webp`,
        imageUrl: p.imageUrl, entryId: e.entryId, occurredOn: e.occurredOn, health: e.health, sortOrder: p.sortOrder,
      });
      nn++;
    });
  }
  return out;
}
