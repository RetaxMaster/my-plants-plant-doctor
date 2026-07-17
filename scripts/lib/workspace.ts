import { isAbsolute } from 'node:path';

// The engine (Spec 3) sets this to the session's scratch dir ABSOLUTE path. It is deliberately NOT the
// process cwd (cwd stays on the doctor checkout so CLAUDE.md/.claude/agents load); the workspace arrives
// only through this variable. Resolving it anywhere else would break per-session isolation (spec §6).
export const WORKSPACE_ENV = 'PLANT_DOCTOR_SESSION_WORKSPACE';

// Resolve the per-session scratch dir. FAIL CLOSED: a tool with no workspace must stop, never guess a
// directory or fall back to cwd — the whole point of the pin is that the platform chose the location.
export function resolveSessionWorkspace(): string {
  const dir = process.env[WORKSPACE_ENV];
  if (!dir) {
    throw new Error(
      `Missing ${WORKSPACE_ENV}. The platform must inject the absolute session-workspace path before a tool runs.`,
    );
  }
  if (!isAbsolute(dir)) {
    throw new Error(`${WORKSPACE_ENV} must be an absolute path; got "${dir}".`);
  }
  return dir;
}
