import { describe, expect, it } from 'vitest';
import { buildContextMarkdown, type PlantContext } from './context-build.js';

const ctx: PlantContext = {
  generatedAt: '2026-07-16T00:00:00.000Z',
  window: { months: 3 },
  plant: { id: 'p1', nickname: 'Randy', speciesSlug: 'nephrolepis-biserrata', scientificName: 'Nephrolepis biserrata',
    profile: { potType: 'plastic', hasDrainage: true }, place: { name: 'Study', indoor: true }, city: { name: 'CDMX', timezone: 'America/Mexico_City' } },
  species: { recordJson: { watering: { soilDrynessBeforeWatering: 'top-inch-dry' } }, blogBodyEn: '# Boston fern\nCare.' },
  timeline: [
    { kind: 'care', occurredOn: '2026-05-01', task: 'WATER', type: 'DONE', payload: null },
    { kind: 'progress', entryId: 'entry-2', occurredOn: '2026-05-08', health: 'POOR', observations: 'lower fronds browning', sizeCm: 30, tags: ['YELLOWING_LEAVES'], photoCount: 2 },
  ],
};

describe('buildContextMarkdown', () => {
  it('renders a chronological, skimmable biography with the header fields', () => {
    const md = buildContextMarkdown(ctx);
    expect(md).toContain('Nephrolepis biserrata');
    expect(md).toContain('Randy');
    // Timeline is in order: the WATER care event before the POOR progress entry.
    expect(md.indexOf('2026-05-01')).toBeLessThan(md.indexOf('2026-05-08'));
    expect(md).toContain('lower fronds browning');
    expect(md).toContain('YELLOWING_LEAVES');
    // The entry id must be reachable from the timeline so a photo-less entry is still editable (spec §4.5).
    expect(md).toContain('entry-2');
  });
});
