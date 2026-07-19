// Real MariaDB. The tracking notice's ENTIRE claim is that its three values are WHOLE-RECORD while the
// timeline the agent reads is WINDOWED (default 3 months). That claim lives in SQL — `loadTrackingSummary`
// deliberately has no window clause, `loadCareEvents`/`loadProgressEntries` do — so only a database can
// check it. The unit tests next door exercise the pure builder with fixtures; they cannot see the queries.
//
// ⚠️ THE PRECONDITION THAT MAKES OR BREAKS THIS FILE (ledger, 2026-07-18):
// the plant MUST have history OLDER than the window. On a plant whose every event falls inside it, the
// whole-record counts and the windowed counts are NUMERICALLY IDENTICAL — so the test passes whether the
// query is windowed or not, and proves nothing. Measured on this workspace's real data: EVERY local plant
// is in that vacuous state (earliest event 2026-06-01, all within three months), which is exactly why the
// fixture below is SEEDED rather than borrowed, and why the test asserts the fixture distinguishes before
// it asserts anything about the code.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createConnection, type Connection } from 'mysql2/promise';
import { loadTrackingSummary, loadCareEvents, loadProgressEntries } from './queries.js';
import { buildTrackingSummary } from './context-build.js';

const WINDOW_MONTHS = 3;

/**
 * DB settings come from the sibling API's `.env` — the doctor has none of its own (at runtime the API
 * injects them into the child process). A MISSING file is a hard failure, never a skip: a silently
 * skipped integration test is indistinguishable from a passing one, which is the failure mode this whole
 * review has been hunting.
 */
function apiEnv(): Record<string, string> {
  const path = new URL('../../../my-plants-api/.env', import.meta.url).pathname;
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new Error(
      `Cannot read ${path}. This integration test needs the workspace's local MariaDB settings; ` +
        'run it from the workspace checkout with the API configured.',
    );
  }
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

let conn: Connection;
let plantId: string;
let ownerId: string;
let cityId: string;
let placeId: string;
const tag = `track-int-${randomUUID().slice(0, 8)}`;

/** `YYYY-MM-DD`, N days back from today, in LOCAL calendar terms (these are DATE columns, not instants). */
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

beforeAll(async () => {
  const env = apiEnv();
  conn = await createConnection({
    host: env.DB_HOST, port: Number(env.DB_PORT ?? 3306),
    user: env.DB_USER, password: env.DB_PASSWORD ?? '', database: env.DB_NAME,
  });

  const [species] = await conn.execute<never[]>('SELECT `slug` FROM `species` LIMIT 1');
  const slug = (species as unknown as Array<{ slug: string }>)[0]?.slug;
  if (!slug) throw new Error('no seeded species — cannot build the tracking fixture');

  ownerId = randomUUID();
  cityId = randomUUID();
  placeId = randomUUID();
  plantId = randomUUID();
  // Columns taken from the shipped Prisma schema, not assumed: `owners` has no timestamps, `plants`
  // requires `acquired_on`, and only some tables carry `created_at`.
  await conn.execute('INSERT INTO `owners` (`id`,`name`) VALUES (?,?)', [ownerId, tag]);
  await conn.execute(
    'INSERT INTO `cities` (`id`,`owner_id`,`name`,`latitude`,`longitude`,`timezone`,`is_primary`) VALUES (?,?,?,?,?,?,?)',
    [cityId, ownerId, `${tag}-city`, 19.43, -99.13, 'America/Mexico_City', 1],
  );
  await conn.execute(
    'INSERT INTO `places` (`id`,`owner_id`,`city_id`,`name`,`indoor`,`light_type`) VALUES (?,?,?,?,?,?)',
    [placeId, ownerId, cityId, `${tag}-place`, 1, 'BRIGHT_INDIRECT'],
  );
  await conn.execute(
    'INSERT INTO `plants` (`id`,`owner_id`,`place_id`,`species_slug`,`nickname`,`acquired_on`,`created_at`) VALUES (?,?,?,?,?,?,NOW())',
    [plantId, ownerId, placeId, slug, tag, daysAgo(500)],
  );

  // ── The fixture: events on BOTH sides of the window boundary. ──
  // OUTSIDE (older than 3 months): 3 care events + 2 progress entries.
  // INSIDE  (recent):              2 care events + 1 progress entry.
  // Whole-record = 5 care / 3 progress; windowed = 2 care / 1 progress. Nothing is equal, so a windowed
  // implementation of the notice cannot produce the whole-record numbers by accident.
  const old1 = daysAgo(400), old2 = daysAgo(300), old3 = daysAgo(200);
  const recent1 = daysAgo(20), recent2 = daysAgo(5);
  for (const [d, task] of [[old1, 'WATER'], [old2, 'WATER'], [old3, 'FERTILIZE'], [recent1, 'WATER'], [recent2, 'WATER']] as const) {
    await conn.execute(
      'INSERT INTO `care_events` (`id`,`plant_id`,`task`,`type`,`occurred_on`,`created_at`) VALUES (?,?,?,?,?,NOW())',
      [randomUUID(), plantId, task, 'DONE', d],
    );
  }
  for (const d of [old1, old2, recent2]) {
    await conn.execute(
      'INSERT INTO `plant_progress_entries` (`id`,`plant_id`,`occurred_on`,`health`,`created_at`) VALUES (?,?,?,?,NOW())',
      [randomUUID(), plantId, d, 'GOOD'],
    );
  }
}, 60_000);

afterAll(async () => {
  if (!conn) return;
  await conn.execute('DELETE FROM `care_events` WHERE `plant_id` = ?', [plantId]).catch(() => {});
  await conn.execute('DELETE FROM `plant_progress_entries` WHERE `plant_id` = ?', [plantId]).catch(() => {});
  await conn.execute('DELETE FROM `plants` WHERE `id` = ?', [plantId]).catch(() => {});
  await conn.execute('DELETE FROM `places` WHERE `id` = ?', [placeId]).catch(() => {});
  await conn.execute('DELETE FROM `cities` WHERE `id` = ?', [cityId]).catch(() => {});
  await conn.execute('DELETE FROM `owners` WHERE `id` = ?', [ownerId]).catch(() => {});
  await conn.end();
}, 30_000);

describe('the tracking notice is WHOLE-RECORD while the timeline is WINDOWED (real MariaDB)', () => {
  it('has a fixture that can actually tell the two apart', async () => {
    // ⚠️ ASSERTED FIRST, ON PURPOSE. Every claim below is meaningless if the windowed and whole-record
    // counts happen to be equal — the test would pass against a windowed notice. This is the guard the
    // ledger demands, and it is why the fixture is seeded rather than taken from local data.
    const windowedCare = await loadCareEvents(conn, plantId, WINDOW_MONTHS);
    const windowedProgress = await loadProgressEntries(conn, plantId, WINDOW_MONTHS);
    expect(windowedCare.length, 'the window must EXCLUDE some care events').toBe(2);
    expect(windowedProgress.length, 'the window must EXCLUDE some progress entries').toBe(1);

    const allCare = await loadCareEvents(conn, plantId, null);
    const allProgress = await loadProgressEntries(conn, plantId, null);
    expect(allCare.length).toBe(5);
    expect(allProgress.length).toBe(3);

    expect(windowedCare.length, 'fixture is vacuous — windowed equals whole-record').not.toBe(allCare.length);
    expect(windowedProgress.length, 'fixture is vacuous — windowed equals whole-record').not.toBe(allProgress.length);
  });

  it('counts EVERY event, not just the ones inside the window', async () => {
    const row = await loadTrackingSummary(conn, plantId);
    expect(row).not.toBeNull();
    const tracking = buildTrackingSummary(row as never);
    // 5 and 3 are the whole-record totals. A windowed query would yield 2 and 1.
    expect(tracking.totalCareEvents).toBe(5);
    expect(tracking.totalProgressEntries).toBe(3);
  });

  it('reports the EARLIEST event ever recorded — far outside the window', async () => {
    const row = await loadTrackingSummary(conn, plantId);
    const tracking = buildTrackingSummary(row as never);
    // 400 days back: the notice exists precisely to tell the agent how much history it is NOT seeing.
    expect(tracking.trackingStartedOn).toBe(daysAgo(400));

    // And it must be strictly older than the window boundary, or the notice conveys nothing.
    const boundary = daysAgo(WINDOW_MONTHS * 30);
    expect(String(tracking.trackingStartedOn) < boundary).toBe(true);
  });

  it('does not read trackingStartedOn off the row-insert time', async () => {
    // The plant row was created NOW; the earliest EVENT is 400 days old. Using `plants.created_at` would
    // report today and quietly tell the agent this plant has no history — the opposite of the truth.
    const row = await loadTrackingSummary(conn, plantId);
    const tracking = buildTrackingSummary(row as never);
    expect(tracking.trackingStartedOn).not.toBe(daysAgo(0));
  });
});
