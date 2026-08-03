import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toSpeciesSlug } from '@retaxmaster/my-plants-species-schema';
import { connectToDb } from '@retaxmaster/my-plants-species-schema/agent-kit/db';
import {
  buildSpeciesContext, type SpeciesContextRow,
} from '@retaxmaster/my-plants-species-schema/agent-kit/species-context';
import { loadDoctorContext, sessionWorkspace } from './lib/context.js';
import {
  loadCareEvents, loadClinicalRecords, loadPlantBundle, loadProgressEntries, loadProgressPhotos, loadSpecies,
  loadTrackingSummary,
} from './lib/queries.js';
import {
  buildContextMarkdown, buildTrackingSummary, toIsoDate, type ClinicalRecordItem, type PlantContext,
  type TimelineItem,
} from './lib/context-build.js';
import { parsePhotosPerEntry, samplePhotos, seedFromWorkspace, type EntryPhotos } from './lib/photo-sampler.js';
import { downloadPhotosAtomic } from './lib/photo-download.js';

// The context loader (spec §4.1/§4.2). Pinned to ONE plant: plantId comes from the injected context, never
// an argument. Window default 3 months; --months N overrides; --full = whole history.
async function main(): Promise<void> {
  const { values } = parseArgs({ options: { months: { type: 'string' }, full: { type: 'boolean' } } });
  const ctx = loadDoctorContext();
  const workspace = sessionWorkspace();
  const months: number | null = values.full ? null : Number(values.months ?? ctx.months ?? 3);
  if (months !== null && (!Number.isInteger(months) || months < 1)) {
    console.error('--months must be a positive integer'); process.exit(2);
  }
  // The per-entry photo cap (validated; a non-integer/negative override is rejected — see parsePhotosPerEntry).
  let photosPerEntry: number;
  try {
    photosPerEntry = parsePhotosPerEntry(process.env.PHOTOS_PER_ENTRY);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(2);
  }

  const conn = await connectToDb();
  try {
    const plant = await loadPlantBundle(conn, ctx.plantId);
    if (!plant) { console.error(`Plant ${ctx.plantId} not found`); process.exit(1); }
    const speciesSlug = String(plant.species_slug);
    const species = await loadSpecies(conn, speciesSlug);
    const careRows = await loadCareEvents(conn, ctx.plantId, months);
    const entryRows = await loadProgressEntries(conn, ctx.plantId, months);
    const entryIds = entryRows.map((e) => String(e.id));
    const photoRows = await loadProgressPhotos(conn, entryIds);
    // Whole-record, window-independent (spec §7.1).
    const trackingRow = await loadTrackingSummary(conn, ctx.plantId);
    // The same 3-month window as the event history: the doctor reads the recent case history the way a
    // physician opens the chart before the examination.
    const recordRows = await loadClinicalRecords(conn, ctx.plantId, months);

    // Build the chronological timeline (care events + progress entries merged by date).
    const timeline: TimelineItem[] = [
      ...careRows.map((r) => ({ kind: 'care' as const, occurredOn: toIsoDate(r.occurred_on), task: String(r.task), type: String(r.type), payload: r.payload ?? null })),
      ...entryRows.map((r) => ({
        // `health` is nullable: an imported progress entry (Task 18) carries none. Preserve null rather than
        // coercing it to the literal string "null" — see toDoctorHealth().
        kind: 'progress' as const, entryId: String(r.id), occurredOn: toIsoDate(r.occurred_on), health: toDoctorHealth(r.health),
        observations: r.observations ?? null, sizeCm: r.size_cm ?? null,
        tags: parseTags(r.tags), photoCount: photoRows.filter((p) => p.entry_id === r.id).length,
      })),
    ].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));

    const plantContext: PlantContext = {
      generatedAt: new Date().toISOString(),
      window: { months },
      plant: {
        id: ctx.plantId, nickname: plant.nickname ?? null, speciesSlug,
        scientificName: species ? String(species.scientific_name) : deriveScientific(speciesSlug),
        // Stored constants the queries already fetched and previously discarded (spec §4, §7.1).
        acquiredOn: plant.acquired_on == null ? null : toIsoDate(plant.acquired_on),
        coverImageUrl: plant.cover_image_url == null ? null : String(plant.cover_image_url),
        // Lifecycle: a MEMORIAL/GIFTED plant is frozen (record sealed, every write proposal rejected). The
        // doctor needs to know this at load time, so it flows into the context (and the rendered notice).
        lifecycleState: toLifecycleState(plant.lifecycle_state),
        lifecycleChangedOn: plant.lifecycle_changed_at == null ? null : toIsoDate(plant.lifecycle_changed_at),
        frozenPlaceLabel: plant.frozen_place_label == null ? null : String(plant.frozen_place_label),
        frozenCityLabel: plant.frozen_city_label == null ? null : String(plant.frozen_city_label),
        profile: pickProfile(plant), place: pickPlace(plant), city: pickCity(plant),
      },
      // `RowDataPacket`'s type is a bare index signature, so TS does not structurally see it as carrying the
      // named `record`/`research_brief`/`body_en`/`body_es` columns the SELECT actually returns (see
      // loadSpecies() in lib/queries.ts) — the same reason pickProfile()/pickPlace()/pickCity() below accept
      // `Record<string, unknown>` rather than a named row type. Narrow with the row's real runtime shape.
      species: buildSpeciesContext(species as unknown as SpeciesContextRow | null),
      tracking: buildTrackingSummary(trackingRow),
      timeline,
      clinicalRecords: recordRows.map((r): ClinicalRecordItem => ({
        recordedOn: toIsoDate(r.recorded_on),
        body: String(r.body),
      })),
    };

    // Write the JSON + Markdown context.
    const contextDir = join(workspace, 'context');
    mkdirSync(contextDir, { recursive: true });
    writeFileSync(join(contextDir, 'plant-context.json'), JSON.stringify(plantContext, null, 2) + '\n', 'utf8');
    writeFileSync(join(contextDir, 'plant-context.md'), buildContextMarkdown(plantContext), 'utf8');

    // Sample + download the photos, replacing context/photos ATOMICALLY via downloadPhotosAtomic (§4.2):
    // it builds a temp sibling dir, downloads + writes index.json into it, then RENAME-swaps it over
    // context/photos — so a reader/subagent only ever sees the PREVIOUS complete version or the NEW complete
    // version, never a partial dir, and a mid-download failure leaves the prior context/photos untouched.
    const entriesChrono: EntryPhotos[] = entryRows.map((e) => ({
      entryId: String(e.id), occurredOn: toIsoDate(e.occurred_on), health: toDoctorHealth(e.health),
      photos: photoRows.filter((p) => p.entry_id === e.id).map((p) => ({ imageUrl: String(p.image_url), sortOrder: Number(p.sort_order), status: String(p.status) })),
    }));
    const sampled = samplePhotos(entriesChrono, photosPerEntry, seedFromWorkspace(workspace));
    const photosDir = join(contextDir, 'photos');
    const downloaded = await downloadPhotosAtomic(photosDir, sampled);

    // Print the ABSOLUTE paths: cwd stays on the doctor checkout (so CLAUDE.md/.claude load), the workspace is
    // elsewhere, so a subagent/Read cannot resolve a bare `context/...`. Hand the operator the real paths to
    // read and to pass into every delegation.
    console.log(`Wrote context for ${plantContext.plant.scientificName} (${timeline.length} timeline items, ${plantContext.clinicalRecords.length} clinical records, ${downloaded} photos).`);
    console.log(`  ${join(contextDir, 'plant-context.json')}`);
    console.log(`  ${join(contextDir, 'plant-context.md')}`);
    console.log(`  ${join(contextDir, 'photos')}/  (index.json inside)`);
  } finally {
    await conn.end();
  }
}

function parseJson(v: unknown): unknown { return typeof v === 'string' ? JSON.parse(v) : v; }
function parseTags(v: unknown): string[] { const j = parseJson(v); return Array.isArray(j) ? j.map(String) : []; }
// A progress entry's `health` is nullable: an IMPORTED entry (Task 18) carries none. `String(null)` would
// coerce it to the literal string "null" — indistinguishable from a real value once spliced into the
// rendered context — so preserve null explicitly instead of stringifying it away.
function toDoctorHealth(v: unknown): string | null { return v == null ? null : String(v); }
// The lifecycle_state column is a closed enum. Default anything unexpected (or a null from an older row) to
// ACTIVE — the safe reading, since only MEMORIAL/GIFTED triggers the "frozen" notice and freezes writes.
function toLifecycleState(v: unknown): 'ACTIVE' | 'MEMORIAL' | 'GIFTED' {
  return v === 'MEMORIAL' || v === 'GIFTED' ? v : 'ACTIVE';
}
function deriveScientific(slug: string): string { void toSpeciesSlug; return slug.replace(/-/g, ' '); }
function pickProfile(r: Record<string, unknown>) {
  return { windowDistance: r.window_distance, growLight: r.grow_light, potType: r.pot_type, potSizeCm: r.pot_size_cm,
    hasDrainage: r.has_drainage, soilMix: r.soil_mix, growthHabit: r.growth_habit, ageMonths: r.age_months, nearHeater: r.near_heater };
}
function pickPlace(r: Record<string, unknown>) {
  return { name: r.place_name, indoor: r.indoor, lightType: r.light_type, climateControlled: r.climate_controlled,
    humidityCharacter: r.humidity_character, indoorTempMinC: r.indoor_temp_min_c, indoorTempMaxC: r.indoor_temp_max_c, airflow: r.airflow };
}
function pickCity(r: Record<string, unknown>) { return { name: r.city_name, latitude: r.latitude, longitude: r.longitude, timezone: r.timezone }; }

main().catch((err) => { console.error(err); process.exit(1); });
