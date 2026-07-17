// Defence-in-depth mirror of the API endpoint's own guard (SetFrequencyDto: @IsEnum(Task) +
// @IsNotIn([PROGRESS]) + @IsInt @Min(1) @Max(3650); clear() rejects anything outside this set). The Task
// enum is NOT exported by the shared schema, so this allow-list is defined locally AS the mirror the spec
// (§4.4) prescribes — not a re-declaration of a shared contract.
export const FREQUENCY_BEARING_TASKS = ['WATER', 'FERTILIZE', 'REPOT', 'ROTATE', 'CLEAN_LEAVES', 'MIST'] as const;
export type FrequencyTask = (typeof FREQUENCY_BEARING_TASKS)[number];

export interface FrequencyArgs { task: string; intervalDays?: number; clear?: boolean; }
export type FrequencyRequest =
  | { method: 'PUT'; path: string; body: { task: FrequencyTask; intervalDays: number } }
  | { method: 'DELETE'; path: string };

function assertTask(task: string): asserts task is FrequencyTask {
  if (task === 'PROGRESS') throw new Error('PROGRESS has a fixed weekly cadence and cannot carry a frequency override.');
  if (!(FREQUENCY_BEARING_TASKS as readonly string[]).includes(task)) {
    throw new Error(`Unknown task "${task}". Expected one of: ${FREQUENCY_BEARING_TASKS.join(', ')}.`);
  }
}

// `plantId` is ALWAYS the pinned id (the caller passes ctx.plantId) — the tool never takes an id from the
// model, so a foreign id is structurally impossible here (spec §8).
export function buildFrequencyRequest(plantId: string, args: FrequencyArgs): FrequencyRequest {
  assertTask(args.task);
  if (args.clear) return { method: 'DELETE', path: `/plants/${plantId}/frequency/${args.task}` };
  const d = args.intervalDays;
  if (d === undefined || !Number.isInteger(d) || d < 1 || d > 3650) {
    throw new Error('intervalDays must be an integer in [1, 3650] (or pass --clear).');
  }
  return { method: 'PUT', path: `/plants/${plantId}/frequency`, body: { task: args.task, intervalDays: d } };
}
