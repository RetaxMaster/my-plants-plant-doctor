import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveSessionWorkspace, WORKSPACE_ENV } from './workspace.js';

describe('resolveSessionWorkspace', () => {
  const saved = process.env[WORKSPACE_ENV];
  beforeEach(() => { delete process.env[WORKSPACE_ENV]; });
  afterEach(() => {
    if (saved === undefined) delete process.env[WORKSPACE_ENV];
    else process.env[WORKSPACE_ENV] = saved;
  });

  it('returns the absolute path from the env var', () => {
    process.env[WORKSPACE_ENV] = '/tmp/doctor/session-abc';
    expect(resolveSessionWorkspace()).toBe('/tmp/doctor/session-abc');
  });

  it('fails closed when the env var is unset', () => {
    expect(() => resolveSessionWorkspace()).toThrow(/PLANT_DOCTOR_SESSION_WORKSPACE/);
  });

  it('fails closed when the env var is not an absolute path', () => {
    process.env[WORKSPACE_ENV] = 'relative/dir';
    expect(() => resolveSessionWorkspace()).toThrow(/absolute/);
  });
});
