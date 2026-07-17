import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveSessionWorkspace } from './workspace.js';

// The plant pin + API credentials the platform (Spec 3) injects per run. `apiToken` is a short-lived
// token scoped to (ownerId, plantId): it is the server-side enforcement of "only its own plant" for the
// write tools. Every tool reads the plant id from HERE, which is why no tool accepts an id from the model.
export interface DoctorContext {
  plantId: string;
  ownerId: string;
  apiBaseUrl: string;
  apiToken: string;
  months?: number;
}

export const CONTEXT_FILENAME = 'doctor-context.json';

function requireString(obj: Record<string, unknown>, key: keyof DoctorContext): string {
  const v = obj[key];
  if (typeof v !== 'string' || v.length === 0) {
    throw new Error(`doctor-context.json is missing a valid "${key}".`);
  }
  return v;
}

// FAIL CLOSED on every failure mode (unset workspace, missing/malformed file, missing field). A doctor
// with no pin must stop — it must NEVER default to reading every plant (spec §8).
export function loadDoctorContext(): DoctorContext {
  const path = join(resolveSessionWorkspace(), CONTEXT_FILENAME);
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`Cannot read ${path}. The platform must write doctor-context.json before a tool runs.`);
  }
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const ctx: DoctorContext = {
    plantId: requireString(parsed, 'plantId'),
    ownerId: requireString(parsed, 'ownerId'),
    apiBaseUrl: requireString(parsed, 'apiBaseUrl'),
    apiToken: requireString(parsed, 'apiToken'),
  };
  if (parsed.months !== undefined) {
    if (typeof parsed.months !== 'number' || !Number.isInteger(parsed.months) || parsed.months < 1) {
      throw new Error('doctor-context.json "months" must be a positive integer when present.');
    }
    ctx.months = parsed.months;
  }
  return ctx;
}
