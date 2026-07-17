import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Mandatory swap-failure test (plan Task 8 note): make ONLY the tmp→photosDir rename throw and assert the
// prior complete context/photos is RESTORED from the .bak (the rename-in failure path). The mock is
// file-scoped (its own test file) so the happy-path tests keep the real renameSync. It throws only when the
// source is the freshly-built temp dir (`.photos-tmp-`), so the aside-move (photosDir→.bak) and the
// restore (.bak→photosDir) both use the real implementation.
vi.mock('node:fs', async (orig) => {
  const actual = await orig<typeof import('node:fs')>();
  return {
    ...actual,
    renameSync: vi.fn((from: string, to: string) => {
      if (String(from).includes('.photos-tmp-')) throw new Error('simulated swap failure');
      return actual.renameSync(from, to);
    }),
  };
});

// Import AFTER the mock is declared so the module under test picks up the mocked renameSync.
const { downloadPhotosAtomic } = await import('./photo-download.js');
import { type SampledPhoto } from './photo-sampler.js';

function photo(fileName: string, imageUrl: string): SampledPhoto {
  return { fileName, imageUrl, entryId: 'e', occurredOn: '2026-06-01', health: 'GOOD', sortOrder: 0 };
}
function okFetch(): typeof fetch {
  return vi.fn().mockImplementation(() =>
    Promise.resolve(new Response(new Uint8Array([9, 9, 9]), { status: 200 }))) as unknown as typeof fetch;
}

describe('downloadPhotosAtomic — swap failure restores the prior version', () => {
  let dir: string; let photosDir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'photos-swap-')); photosDir = join(dir, 'photos'); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('restores the previous complete context/photos when the tmp→photos rename fails', async () => {
    // Seed a complete prior version by hand (the mock would make downloadPhotosAtomic's own swap throw).
    mkdirSync(photosDir, { recursive: true });
    writeFileSync(join(photosDir, '00__2026-05-01__0.webp'), Buffer.from([1, 2, 3]));
    writeFileSync(join(photosDir, 'index.json'), JSON.stringify({ '00__2026-05-01__0.webp': { entryId: 'old' } }) + '\n', 'utf8');
    const before = readdirSync(photosDir).sort();
    const beforeIndex = readFileSync(join(photosDir, 'index.json'), 'utf8');

    await expect(
      downloadPhotosAtomic(photosDir, [photo('00__2026-06-01__0.webp', 'https://cdn/new')], okFetch()),
    ).rejects.toThrow(/swap failure/);

    // The prior complete version survives byte-for-byte; no partial dir, no .bak orphan takes its place.
    expect(readdirSync(photosDir).sort()).toEqual(before);
    expect(readFileSync(join(photosDir, 'index.json'), 'utf8')).toBe(beforeIndex);
  });
});
