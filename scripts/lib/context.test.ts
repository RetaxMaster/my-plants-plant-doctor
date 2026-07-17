import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadDoctorContext } from './context.js';
import { WORKSPACE_ENV } from './workspace.js';

const saved = process.env[WORKSPACE_ENV];
let dir: string;

function writeContext(obj: unknown): void {
  writeFileSync(join(dir, 'doctor-context.json'), JSON.stringify(obj), 'utf8');
}

describe('loadDoctorContext', () => {
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'doctor-ctx-')); process.env[WORKSPACE_ENV] = dir; });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    if (saved === undefined) delete process.env[WORKSPACE_ENV]; else process.env[WORKSPACE_ENV] = saved;
  });

  it('parses a well-formed context', () => {
    writeContext({ plantId: 'p1', ownerId: 'o1', apiBaseUrl: 'http://localhost:3457', apiToken: 'tok' });
    const ctx = loadDoctorContext();
    expect(ctx.plantId).toBe('p1');
    expect(ctx.apiBaseUrl).toBe('http://localhost:3457');
    expect(ctx.apiToken).toBe('tok');
    expect(ctx.months).toBeUndefined();
  });

  it('keeps an optional numeric months window', () => {
    writeContext({ plantId: 'p1', ownerId: 'o1', apiBaseUrl: 'http://x', apiToken: 't', months: 6 });
    expect(loadDoctorContext().months).toBe(6);
  });

  it('fails closed when the file is missing (never "all plants")', () => {
    expect(() => loadDoctorContext()).toThrow(/doctor-context\.json/);
  });

  it('fails closed on malformed JSON', () => {
    writeFileSync(join(dir, 'doctor-context.json'), '{ not json', 'utf8');
    expect(() => loadDoctorContext()).toThrow();
  });

  it('fails closed when plantId is missing', () => {
    writeContext({ ownerId: 'o1', apiBaseUrl: 'http://x', apiToken: 't' });
    expect(() => loadDoctorContext()).toThrow(/plantId/);
  });

  it('fails closed when apiToken is missing', () => {
    writeContext({ plantId: 'p1', ownerId: 'o1', apiBaseUrl: 'http://x' });
    expect(() => loadDoctorContext()).toThrow(/apiToken/);
  });
});
