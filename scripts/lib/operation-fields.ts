import { plantProfileUpdateSchema } from '@retaxmaster/my-plants-species-schema';

// The field/task vocabulary the propose tool validates against, in ONE place (moved here from the deleted
// direct-write request builders — never copied). These mirror the API's own contracts as defence in depth:
// the server re-validates everything, so this only gives the agent an immediate, actionable error instead
// of an opaque 400 after a round trip.
//
// Where a canonical source exists, this file DERIVES from it rather than restating it (see PROFILE_FIELDS).
// Where none is reachable, it mirrors the literals and a parity test pins them.

/**
 * The 9 profile fields, DERIVED from the shared package's own update schema — the exact schema the API's
 * operations union composes (`plantProfileUpdateSchema.extend({ type })`). Deriving rather than
 * hand-listing is what makes agent-side and server-side validation structurally unable to disagree: a
 * field added to the shared contract appears on both sides in the same change.
 *
 * NOTE the value vocabularies are lower-kebab ('plastic', 'on-sill', 'upright'), not upper-case. This
 * module intentionally validates only which KEYS may appear; the server owns the per-field value enums,
 * so an invalid value returns the shared schema's own message rather than one this file would have to
 * keep in sync.
 */
export const PROFILE_FIELDS = Object.keys(plantProfileUpdateSchema.shape) as readonly ProfileField[];
export type ProfileField = keyof typeof plantProfileUpdateSchema.shape;

/**
 * Frequency-bearing tasks. Mirrors the API's `SetFrequencyDto` guard (@IsEnum(Task) +
 * @IsNotIn([PROGRESS])) and its union's `FREQUENCY_BEARING_TASKS`. The Prisma `Task` enum is NOT exported
 * by the shared package and the agent has no Prisma client, so this allow-list is defined locally AS the
 * prescribed mirror (spec §4.4) — not a re-declaration of something importable. The parity test pins it.
 */
export const FREQUENCY_BEARING_TASKS = ['WATER', 'FERTILIZE', 'REPOT', 'ROTATE', 'CLEAN_LEAVES', 'MIST'] as const;
export type FrequencyTask = (typeof FREQUENCY_BEARING_TASKS)[number];

// ─── The vocabularies the API validates against — mirrored EXACTLY, never widened ────────────────
// Leaving any of them open here (e.g. `type Health = string`) does not make the agent more permissive —
// the server still rejects it — it just moves the error from an instant, actionable local message to an
// opaque 400 after a round trip, which is the entire reason this client-side validator exists.

/** The Prisma `ProgressHealth` enum. NOT an open string, and NOT case-folded. */
export const HEALTH_VALUES = ['SICK', 'POOR', 'GOOD', 'EXCELLENT'] as const;
export type Health = (typeof HEALTH_VALUES)[number];

/** The CLOSED progress-tag catalog, imported from the shared package — never retyped here. */
export { PROGRESS_TAG_KEYS } from '@retaxmaster/my-plants-species-schema/progress-tag-constants';

/** Field bounds mirroring the API's CreateProgressDto / UpdateProgressDto. */
export const MAX_OBSERVATIONS = 2000;
export const MAX_SIZE_CM = 2_147_483_647; // the MariaDB signed-INT ceiling the API caps at

export function assertHealth(value: unknown, index: number): asserts value is Health {
  if (!(HEALTH_VALUES as readonly unknown[]).includes(value)) {
    throw new Error(`"health" must be one of: ${HEALTH_VALUES.join(', ')} at operations[${index}].`);
  }
}

export function assertFrequencyTask(task: string): asserts task is FrequencyTask {
  if (task === 'PROGRESS') {
    throw new Error('PROGRESS has a fixed weekly cadence and cannot carry a frequency override.');
  }
  if (!(FREQUENCY_BEARING_TASKS as readonly string[]).includes(task)) {
    throw new Error(`Unknown task "${task}". Expected one of: ${FREQUENCY_BEARING_TASKS.join(', ')}.`);
  }
}

export function isProfileField(k: string): k is ProfileField {
  return (PROFILE_FIELDS as readonly string[]).includes(k);
}
