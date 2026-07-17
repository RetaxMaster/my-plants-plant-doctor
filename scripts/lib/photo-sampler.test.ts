import { describe, expect, it } from 'vitest';
import { parsePhotosPerEntry, samplePhotos, seedFromWorkspace, type EntryPhotos } from './photo-sampler.js';

describe('parsePhotosPerEntry', () => {
  it('defaults to 2 when unset or empty', () => {
    expect(parsePhotosPerEntry(undefined)).toBe(2);
    expect(parsePhotosPerEntry('')).toBe(2);
  });
  it('accepts a valid non-negative integer override (including 0)', () => {
    expect(parsePhotosPerEntry('4')).toBe(4);
    expect(parsePhotosPerEntry('0')).toBe(0);
  });
  it('REJECTS a negative, a decimal, or a non-numeric value (never corrupts slice(0,count))', () => {
    expect(() => parsePhotosPerEntry('-1')).toThrow(/non-negative integer/);
    expect(() => parsePhotosPerEntry('2.5')).toThrow(/non-negative integer/);
    expect(() => parsePhotosPerEntry('abc')).toThrow(/non-negative integer/); // Number('abc') → NaN
    expect(() => parsePhotosPerEntry('NaN')).toThrow(/non-negative integer/);
  });
});

function entry(id: string, occurredOn: string, health: string, n: number, statuses?: string[]): EntryPhotos {
  return {
    entryId: id, occurredOn, health,
    photos: Array.from({ length: n }, (_, i) => ({
      imageUrl: `https://cdn/${id}-${i}.webp`, sortOrder: i, status: statuses?.[i] ?? 'READY',
    })),
  };
}

// Chronologically ordered entries (the caller supplies them in timeline order).
const entries: EntryPhotos[] = [
  entry('e1', '2026-05-01', 'GOOD', 8),
  entry('e2', '2026-05-08', 'POOR', 1),
  entry('e3', '2026-05-15', 'SICK', 4, ['READY', 'PENDING', 'FAILED', 'READY']),
];

describe('samplePhotos', () => {
  it('takes at most N per entry, fewer when the entry has fewer READY photos', () => {
    const out = samplePhotos(entries, 2, 123);
    expect(out.filter((p) => p.entryId === 'e1')).toHaveLength(2);
    expect(out.filter((p) => p.entryId === 'e2')).toHaveLength(1); // only 1 photo
    expect(out.filter((p) => p.entryId === 'e3')).toHaveLength(2); // only 2 are READY
  });

  it('excludes non-READY photos entirely', () => {
    const out = samplePhotos(entries, 8, 123);
    const e3Urls = out.filter((p) => p.entryId === 'e3').map((p) => p.imageUrl);
    expect(e3Urls).not.toContain('https://cdn/e3-1.webp'); // PENDING
    expect(e3Urls).not.toContain('https://cdn/e3-2.webp'); // FAILED
  });

  it('names files in chronological order: zero-padded NN across the window + the entry date', () => {
    const out = samplePhotos(entries, 2, 123);
    expect(out[0].fileName).toMatch(/^00__2026-05-01__\d\.webp$/);
    // NN increases monotonically and never repeats.
    const indices = out.map((p) => Number(p.fileName.slice(0, 2)));
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    expect(new Set(indices).size).toBe(indices.length);
  });

  it('is STABLE across re-runs within a session (same seed → identical output + index)', () => {
    expect(samplePhotos(entries, 2, 123)).toEqual(samplePhotos(entries, 2, 123));
  });

  it('varies the sample with the seed (a real random sample, not always the same frame)', () => {
    const a = samplePhotos(entries, 2, 1).filter((p) => p.entryId === 'e1').map((p) => p.imageUrl).sort();
    const b = samplePhotos(entries, 2, 999).filter((p) => p.entryId === 'e1').map((p) => p.imageUrl).sort();
    expect(a).not.toEqual(b);
  });

  it('seedFromWorkspace is deterministic per path and differs across sessions', () => {
    expect(seedFromWorkspace('/w/session-a')).toBe(seedFromWorkspace('/w/session-a'));
    expect(seedFromWorkspace('/w/session-a')).not.toBe(seedFromWorkspace('/w/session-b'));
  });
});
