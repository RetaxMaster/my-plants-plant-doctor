import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { downloadPhotosAtomic } from './photo-download.js';
import { type SampledPhoto } from './photo-sampler.js';

function photo(fileName: string, imageUrl: string): SampledPhoto {
  return { fileName, imageUrl, entryId: 'e', occurredOn: '2026-05-01', health: 'GOOD', sortOrder: 0 };
}
function okFetch(): typeof fetch {
  return vi.fn().mockImplementation(() =>
    Promise.resolve(new Response(new Uint8Array([1, 2, 3]), { status: 200 }))) as unknown as typeof fetch;
}

describe('downloadPhotosAtomic', () => {
  let dir: string; let photosDir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'photos-')); photosDir = join(dir, 'photos'); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('writes exactly the sampled files + a matching index.json (a plain dir sort is the timeline)', async () => {
    const n = await downloadPhotosAtomic(photosDir, [photo('00__2026-05-01__0.webp', 'https://cdn/a')], okFetch());
    expect(n).toBe(1);
    expect(readdirSync(photosDir).sort()).toEqual(['00__2026-05-01__0.webp', 'index.json']);
    expect(JSON.parse(readFileSync(join(photosDir, 'index.json'), 'utf8'))).toHaveProperty('00__2026-05-01__0.webp');
  });

  it('leaves NO stale file from a prior run (dir + index rewritten together)', async () => {
    await downloadPhotosAtomic(photosDir, [photo('00__2026-05-01__0.webp', 'https://cdn/a'), photo('01__2026-05-01__1.webp', 'https://cdn/b')], okFetch());
    await downloadPhotosAtomic(photosDir, [photo('00__2026-06-01__0.webp', 'https://cdn/c')], okFetch());
    expect(readdirSync(photosDir).sort()).toEqual(['00__2026-06-01__0.webp', 'index.json']); // no 01__… survivor
  });

  it('is ATOMIC: a failed run leaves the PREVIOUS complete context/photos untouched', async () => {
    await downloadPhotosAtomic(photosDir, [photo('00__2026-05-01__0.webp', 'https://cdn/a')], okFetch());
    const before = readdirSync(photosDir).sort();
    const boom = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch;
    await expect(downloadPhotosAtomic(photosDir, [photo('00__2026-06-01__0.webp', 'https://cdn/x')], boom)).rejects.toThrow();
    expect(readdirSync(photosDir).sort()).toEqual(before); // prior version intact; no partial swap
  });
});
