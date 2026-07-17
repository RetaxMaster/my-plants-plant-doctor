export interface TimelineCareEvent { kind: 'care'; occurredOn: string; task: string; type: string; payload: unknown; }
export interface TimelineProgressEntry {
  // `entryId` is REQUIRED on every progress item (spec §4.5): `plant-edit progress --entry <entryId>` targets
  // an existing entry, and the doctor must be able to reference ANY entry — including one whose photos were
  // not sampled/downloaded (photos/index.json only carries the ids of sampled entries). Dropping it here
  // would make photo-less entries un-editable.
  kind: 'progress'; entryId: string; occurredOn: string; health: string; observations: string | null;
  sizeCm: number | null; tags: string[]; photoCount: number;
}
export type TimelineItem = TimelineCareEvent | TimelineProgressEntry;

export interface PlantContext {
  generatedAt: string;
  window: { months: number | null };
  plant: {
    id: string; nickname: string | null; speciesSlug: string; scientificName: string | null;
    profile: Record<string, unknown>; place: Record<string, unknown>; city: Record<string, unknown>;
  };
  species: { recordJson: unknown; blogBodyEn: string | null } | null;
  timeline: TimelineItem[];
}

// Render the JSON context as a human-skimmable Markdown "biography" the operator + subagents can read as a
// timeline. The timeline array is already chronological (queries ORDER BY occurred_on ASC).
export function buildContextMarkdown(ctx: PlantContext): string {
  const p = ctx.plant;
  const lines: string[] = [];
  lines.push(`# Plant context — ${p.scientificName ?? p.speciesSlug}`);
  if (p.nickname) lines.push(`**Nickname:** ${p.nickname}`);
  lines.push(`**Plant id:** ${p.id}  ·  **Species slug:** ${p.speciesSlug}`);
  lines.push(`**Window:** ${ctx.window.months === null ? 'full history' : `${ctx.window.months} months`}  ·  **Generated:** ${ctx.generatedAt}`);
  lines.push('');
  lines.push('## Place & profile');
  lines.push('```json');
  lines.push(JSON.stringify({ profile: p.profile, place: p.place, city: p.city }, null, 2));
  lines.push('```');
  lines.push('');
  lines.push('## Timeline (oldest → newest)');
  for (const item of ctx.timeline) {
    if (item.kind === 'care') {
      lines.push(`- \`${item.occurredOn}\` **care/${item.task}** ${item.type}${item.payload ? ` — ${JSON.stringify(item.payload)}` : ''}`);
    } else {
      // Surface the entryId so the operator can `plant-edit progress --entry <id>` straight from the timeline.
      const bits = [`entry=${item.entryId}`, `health=${item.health}`];
      if (item.sizeCm != null) bits.push(`size=${item.sizeCm}cm`);
      if (item.tags.length) bits.push(`tags=[${item.tags.join(', ')}]`);
      if (item.photoCount) bits.push(`${item.photoCount} photo(s)`);
      lines.push(`- \`${item.occurredOn}\` **progress** ${bits.join(' · ')}${item.observations ? ` — ${item.observations}` : ''}`);
    }
  }
  return lines.join('\n') + '\n';
}
