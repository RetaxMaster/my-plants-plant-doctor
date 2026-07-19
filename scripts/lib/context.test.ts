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

// Every field the platform actually injects. The seal (`sessionId` + `runId`) is REQUIRED, so a fixture
// omitting it no longer represents a loadable context.
const BASE = {
  plantId: 'p1', ownerId: 'o1', apiBaseUrl: 'http://localhost:3457', apiToken: 'tok',
  sessionId: 's1', runId: 'r1',
};

describe('loadDoctorContext', () => {
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'doctor-ctx-')); process.env[WORKSPACE_ENV] = dir; });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    if (saved === undefined) delete process.env[WORKSPACE_ENV]; else process.env[WORKSPACE_ENV] = saved;
  });

  it('parses a well-formed context', () => {
    writeContext(BASE);
    const ctx = loadDoctorContext();
    expect(ctx.plantId).toBe('p1');
    expect(ctx.apiBaseUrl).toBe('http://localhost:3457');
    expect(ctx.apiToken).toBe('tok');
    expect(ctx.months).toBeUndefined();
  });

  it('keeps an optional numeric months window', () => {
    writeContext({ ...BASE, apiBaseUrl: 'http://x', apiToken: 't', months: 6 });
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
    const { plantId: _omitted, ...without } = BASE;
    writeContext(without);
    expect(() => loadDoctorContext()).toThrow(/plantId/);
  });

  it('fails closed when apiToken is missing', () => {
    const { apiToken: _omitted, ...without } = BASE;
    writeContext(without);
    expect(() => loadDoctorContext()).toThrow(/apiToken/);
  });

  // Cross-repo contract pin. This is the EXACT payload my-plants-api's DoctorRunContextService.prepareRun
  // writes (mirrored from that shipped code, not from the plan). If the API ever changes the shape, this
  // fails here rather than at runtime inside a live diagnosis — where the only symptom would be a tool
  // refusing to start with no obvious cause.
  it('loads the exact payload the platform writes', () => {
    writeContext({
      plantId: 'p1', ownerId: 'o1', sessionId: 's1', runId: 'r1',
      apiBaseUrl: 'http://127.0.0.1:3000', apiToken: 'jwt', months: 3, skipPermissions: false,
    });
    const ctx = loadDoctorContext();
    expect(ctx).toEqual({
      plantId: 'p1', ownerId: 'o1', sessionId: 's1', runId: 'r1',
      apiBaseUrl: 'http://127.0.0.1:3000', apiToken: 'jwt', months: 3, skipPermissions: false,
    });
  });
});

describe('loadDoctorContext — session/run sealing (spec §5.2)', () => {
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'doctor-ctx-')); process.env[WORKSPACE_ENV] = dir; });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    if (saved === undefined) delete process.env[WORKSPACE_ENV]; else process.env[WORKSPACE_ENV] = saved;
  });

  const load = (obj: unknown) => { writeContext(obj); return loadDoctorContext(); };

  it('loads sessionId and runId', () => {
    const ctx = load(BASE);
    expect(ctx.sessionId).toBe('s1');
    expect(ctx.runId).toBe('r1');
  });

  it('FAILS CLOSED when sessionId is missing', () => {
    const { sessionId: _omitted, ...without } = BASE;
    expect(() => load(without)).toThrow(/sessionId/);
  });

  it('FAILS CLOSED when runId is missing', () => {
    const { runId: _omitted, ...without } = BASE;
    expect(() => load(without)).toThrow(/runId/);
  });

  it('FAILS CLOSED on an empty-string seal rather than addressing a URL with a hole in it', () => {
    expect(() => load({ ...BASE, sessionId: '' })).toThrow(/sessionId/);
    expect(() => load({ ...BASE, runId: '' })).toThrow(/runId/);
  });

  it('reads skipPermissions when stamped, and defaults it to false when absent', () => {
    expect(load({ ...BASE, skipPermissions: true }).skipPermissions).toBe(true);
    expect(load(BASE).skipPermissions).toBe(false);
  });

  // Fail CLOSED, never coerce: a truthy non-boolean ("no", "false", 0) must not decide whether the
  // owner's approval gate is bypassed. Rejecting is the only safe reading of an unexpected value.
  it('rejects a non-boolean skipPermissions rather than coercing it', () => {
    expect(() => load({ ...BASE, skipPermissions: 'yes' })).toThrow(/skipPermissions/);
    expect(() => load({ ...BASE, skipPermissions: 'false' })).toThrow(/skipPermissions/);
    expect(() => load({ ...BASE, skipPermissions: 1 })).toThrow(/skipPermissions/);
    expect(() => load({ ...BASE, skipPermissions: null })).toThrow(/skipPermissions/);
  });
});
