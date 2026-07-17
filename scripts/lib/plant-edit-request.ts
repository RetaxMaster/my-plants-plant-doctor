// PATCH /plants/:id/profile — Zod plantProfileUpdateSchema: all 9 fields optional + nullable (null clears).
export const PROFILE_FIELDS = [
  'windowDistance', 'growLight', 'potType', 'potSizeCm', 'hasDrainage', 'soilMix', 'growthHabit', 'ageMonths', 'nearHeater',
] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];
export type ProfilePatch = Partial<Record<ProfileField, string | number | boolean | null>>;

export interface ProfileRequest { path: string; body: ProfilePatch; }

// `plantId` is ALWAYS the pinned id. Forwards only known profile keys (an unknown key would fail the Zod
// pipe with a 422 anyway; we drop it up front). An explicit null is preserved (it clears the field).
export function buildProfilePatch(plantId: string, patch: ProfilePatch): ProfileRequest {
  const body: ProfilePatch = {};
  for (const k of PROFILE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(patch, k)) body[k] = patch[k] as never;
  }
  if (Object.keys(body).length === 0) throw new Error('No profile field to update.');
  return { path: `/plants/${plantId}/profile`, body };
}

// PATCH /plants/:id/progress/:entryId — a multipart FilesInterceptor route. The doctor edits TEXTUAL fields
// only (never uploads images): health, occurredOn, observations, sizeCm, tags. Present-but-empty = clear
// (observations/sizeCm/tags); absent = leave unchanged. `tags` is ONE JSON-encoded array (the DTO parses it).
export interface ProgressEdit {
  health?: string; occurredOn?: string; observations?: string; sizeCm?: number | string; tags?: string[];
}
export interface ProgressRequest { path: string; form: FormData; }

export function buildProgressForm(plantId: string, entryId: string, edit: ProgressEdit): ProgressRequest {
  const form = new FormData();
  let any = false;
  const set = (k: string, v: string) => { form.set(k, v); any = true; };
  if (edit.health !== undefined) set('health', edit.health);
  if (edit.occurredOn !== undefined) set('occurredOn', edit.occurredOn);
  if (edit.observations !== undefined) set('observations', edit.observations);
  if (edit.sizeCm !== undefined) set('sizeCm', String(edit.sizeCm));
  if (edit.tags !== undefined) set('tags', JSON.stringify(edit.tags));
  if (!any) throw new Error('No progress field to update.');
  return { path: `/plants/${plantId}/progress/${entryId}`, form };
}
