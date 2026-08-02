import { type Connection, type RowDataPacket } from 'mysql2/promise';

export interface SqlQuery { sql: string; params: (string | number)[]; }

// `months` = the window in months (DB-side math), or null for the whole history (--full). The date filter
// is ALWAYS evaluated by MariaDB (DATE_SUB(CURDATE(), INTERVAL ? MONTH)) so we never bind a JS Date or an
// ISO string that MariaDB might reparse in the session timezone (project MariaDB date rule, spec §8).
function windowClause(column: string, months: number | null): { clause: string; params: number[] } {
  if (months === null) return { clause: '', params: [] };
  return { clause: ` AND ${column} >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)`, params: [months] };
}

export function buildCareEventsQuery(plantId: string, months: number | null): SqlQuery {
  const w = windowClause('`occurred_on`', months);
  return {
    sql:
      'SELECT `task`, `type`, `occurred_on`, `payload`, `created_at` FROM `care_events` ' +
      'WHERE `plant_id` = ?' + w.clause + ' ORDER BY `occurred_on` ASC, `created_at` ASC',
    params: [plantId, ...w.params],
  };
}

export function buildProgressEntriesQuery(plantId: string, months: number | null): SqlQuery {
  const w = windowClause('`occurred_on`', months);
  return {
    sql:
      'SELECT `id`, `occurred_on`, `health`, `observations`, `size_cm`, `tags`, `created_at` ' +
      'FROM `plant_progress_entries` WHERE `plant_id` = ?' + w.clause +
      ' ORDER BY `occurred_on` ASC, `created_at` ASC',
    params: [plantId, ...w.params],
  };
}

// READY-only photos for a set of entries, in chronological (entry) then sortOrder order. `image_url` is a
// full public URL, populated ONLY when status = 'READY' (spec §4.2 / API contract), so we filter on it.
export function buildProgressPhotosQuery(entryIds: string[]): SqlQuery {
  const placeholders = entryIds.map(() => '?').join(', ');
  return {
    sql:
      'SELECT `entry_id`, `image_url`, `sort_order`, `status` FROM `plant_progress_photos` ' +
      `WHERE \`entry_id\` IN (${placeholders}) AND \`status\` = 'READY' AND \`image_url\` IS NOT NULL ` +
      'ORDER BY `sort_order` ASC',
    params: [...entryIds],
  };
}

// The doctor's own case history. Same DB-side windowing rule as every other query here: the date filter is
// evaluated by MariaDB so no JS Date or ISO string is ever bound (project MariaDB date rule).
//
// Deliberately NOT selecting `id`/`updated_at`: `clinical_record.update` addresses the plant's CURRENT-day
// record by day (§3.2/§4 of the clinical-records spec), never by id, so the row id is never consumed
// downstream — and `updated_at` has no reader either. `created_at` stays: it is the ORDER BY tiebreak for
// same-day records, same convention as every other windowed query in this file.
export function buildClinicalRecordsQuery(plantId: string, months: number | null): SqlQuery {
  const w = windowClause('`recorded_on`', months);
  return {
    sql:
      'SELECT `recorded_on`, `body`, `created_at` FROM `plant_clinical_records` ' +
      'WHERE `plant_id` = ?' + w.clause + ' ORDER BY `recorded_on` ASC, `created_at` ASC',
    params: [plantId, ...w.params],
  };
}

export async function loadClinicalRecords(conn: Pick<Connection, 'execute'>, plantId: string, months: number | null) {
  return run(conn, buildClinicalRecordsQuery(plantId, months));
}

async function run(conn: Pick<Connection, 'execute'>, q: SqlQuery): Promise<RowDataPacket[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(q.sql, q.params);
  return rows;
}

export async function loadCareEvents(conn: Pick<Connection, 'execute'>, plantId: string, months: number | null) {
  return run(conn, buildCareEventsQuery(plantId, months));
}

export async function loadProgressEntries(conn: Pick<Connection, 'execute'>, plantId: string, months: number | null) {
  return run(conn, buildProgressEntriesQuery(plantId, months));
}

export async function loadProgressPhotos(conn: Pick<Connection, 'execute'>, entryIds: string[]) {
  if (entryIds.length === 0) return [];
  return run(conn, buildProgressPhotosQuery(entryIds));
}

// The plant + its profile + place + city, by the pinned id only. LEFT JOINs so a plant with no profile
// still returns one row.
export async function loadPlantBundle(conn: Pick<Connection, 'execute'>, plantId: string): Promise<RowDataPacket | null> {
  const rows = await run(conn, {
    sql:
      'SELECT p.`id`, p.`nickname`, p.`species_slug`, p.`acquired_on`, p.`cover_image_url`, ' +
      'p.`lifecycle_state`, p.`lifecycle_changed_at`, p.`frozen_place_label`, p.`frozen_city_label`, ' +
      'pr.`window_distance`, pr.`grow_light`, pr.`pot_type`, pr.`pot_size_cm`, pr.`has_drainage`, ' +
      'pr.`soil_mix`, pr.`growth_habit`, pr.`age_months`, pr.`near_heater`, ' +
      'pl.`name` AS place_name, pl.`indoor`, pl.`light_type`, pl.`climate_controlled`, ' +
      'pl.`humidity_character`, pl.`indoor_temp_min_c`, pl.`indoor_temp_max_c`, pl.`airflow`, ' +
      'c.`name` AS city_name, c.`latitude`, c.`longitude`, c.`timezone` ' +
      'FROM `plants` p ' +
      'LEFT JOIN `plant_profiles` pr ON pr.`plant_id` = p.`id` ' +
      'LEFT JOIN `places` pl ON pl.`id` = p.`place_id` ' +
      'LEFT JOIN `cities` c ON c.`id` = pl.`city_id` ' +
      'WHERE p.`id` = ? LIMIT 1',
    params: [plantId],
  });
  return rows[0] ?? null;
}

// The tracking-window notice (spec §7.1). ALWAYS whole-record: the 3-month window applies ONLY to the
// event history the timeline renders, never to these three values — their entire purpose is to tell the
// agent how much history it is NOT currently seeing. `tracking_started_on` is the earliest occurred_on
// across BOTH event tables and is deliberately NOT plants.created_at (row insert time ≠ tracking start).
// All aggregation is DB-side and every param is the plant id, so no JS date is ever bound.
export function buildTrackingSummaryQuery(plantId: string): SqlQuery {
  return {
    sql:
      'SELECT (SELECT MIN(x.d) FROM (' +
      'SELECT MIN(`occurred_on`) AS d FROM `care_events` WHERE `plant_id` = ? ' +
      'UNION ALL ' +
      'SELECT MIN(`occurred_on`) AS d FROM `plant_progress_entries` WHERE `plant_id` = ?' +
      ') x) AS `tracking_started_on`, ' +
      '(SELECT COUNT(*) FROM `care_events` WHERE `plant_id` = ?) AS `total_care_events`, ' +
      '(SELECT COUNT(*) FROM `plant_progress_entries` WHERE `plant_id` = ?) AS `total_progress_entries`',
    params: [plantId, plantId, plantId, plantId],
  };
}

export async function loadTrackingSummary(
  conn: Pick<Connection, 'execute'>,
  plantId: string,
): Promise<RowDataPacket | null> {
  const rows = await run(conn, buildTrackingSummaryQuery(plantId));
  return rows[0] ?? null;
}

// The species record (JSON) + its curated blogpost body, by the plant's speciesSlug.
export async function loadSpecies(conn: Pick<Connection, 'execute'>, speciesSlug: string): Promise<RowDataPacket | null> {
  const rows = await run(conn, {
    sql:
      'SELECT s.`slug`, s.`scientific_name`, s.`record`, s.`research_brief`, ' +
      'b.`body_es`, b.`body_en`, b.`status` AS blog_status ' +
      'FROM `species` s LEFT JOIN `blogposts` b ON b.`species_slug` = s.`slug` ' +
      'WHERE s.`slug` = ? LIMIT 1',
    params: [speciesSlug],
  });
  return rows[0] ?? null;
}
