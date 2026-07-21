import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveSessionWorkspace } from '@retaxmaster/my-plants-species-schema/agent-kit/workspace';

/** The engine sets this to the session's scratch dir ABSOLUTE path. Deliberately NOT the process cwd:
 * cwd stays on the doctor checkout so CLAUDE.md/.claude/agents load, and the workspace arrives ONLY
 * through this variable. */
export const WORKSPACE_ENV = 'PLANT_DOCTOR_SESSION_WORKSPACE';

export const sessionWorkspace = () => resolveSessionWorkspace(WORKSPACE_ENV);

// The plant pin + API credentials the platform (Spec 3) injects per run. `apiToken` is a short-lived
// token scoped to (ownerId, plantId): it is the server-side enforcement of "only its own plant" for the
// write tools. Every tool reads the plant id from HERE, which is why no tool accepts an id from the model.
export interface DoctorContext {
  plantId: string;
  ownerId: string;
  apiBaseUrl: string;
  apiToken: string;
  // The proposal is SEALED to its session + run (spec §5.2). The propose endpoint derives every identity
  // from the TOKEN, never from the body — these are mirrored here only so the tool can address the right
  // session URL and print an honest, verifiable identity. Required: a doctor with no seal must stop.
  sessionId: string;
  runId: string;
  // Read-only mirror of the owner's per-session Skip Permissions setting (spec §6.4). The agent has NO
  // path that writes it.
  skipPermissions: boolean;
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
  const path = join(sessionWorkspace(), CONTEXT_FILENAME);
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
    sessionId: requireString(parsed, 'sessionId'),
    runId: requireString(parsed, 'runId'),
    skipPermissions: false,
  };
  // Fail CLOSED on anything that is not a real boolean. Coercing here would let a stray "false" or 0
  // decide whether the owner's approval gate is bypassed — the one setting that must never be guessed.
  if (parsed.skipPermissions !== undefined) {
    if (typeof parsed.skipPermissions !== 'boolean') {
      throw new Error('doctor-context.json "skipPermissions" must be a boolean when present.');
    }
    ctx.skipPermissions = parsed.skipPermissions;
  }
  if (parsed.months !== undefined) {
    if (typeof parsed.months !== 'number' || !Number.isInteger(parsed.months) || parsed.months < 1) {
      throw new Error('doctor-context.json "months" must be a positive integer when present.');
    }
    ctx.months = parsed.months;
  }
  return ctx;
}
