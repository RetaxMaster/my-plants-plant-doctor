<!-- GENERATED FILE — do not edit. Run: npm run tools:generate -->
# Plant Doctor — tool reference

Your one write tool is `npm run propose`. It records a proposal: `{ "summary": "…", "operations": [ … ] }`. Each operation is one of the objects below — copy the example, change the values, keep the `type` key.

### `profile.update`

| Field | Type | Required | Description |
|---|---|---|---|
| `windowDistance` | `on-sill` \| `within-1m` \| `1-to-2m` \| `2-to-3m` \| `over-3m` \| `outdoors` \| null | optional |  |
| `growLight` | boolean \| null | optional |  |
| `potType` | `terracotta` \| `unglazed-ceramic` \| `glazed-ceramic` \| `plastic` \| `porcelain` \| `metal` \| `concrete` \| `fabric` \| `other` \| null | optional |  |
| `potSizeCm` | integer (0, ∞] \| null | optional | Pot RIM DIAMETER in centimetres — rim-to-rim across the top, never the radius and never the height. The engine’s crowding index is height ÷ this diameter. |
| `hasDrainage` | boolean \| null | optional |  |
| `soilMix` | `aroid` \| `all-purpose` \| `all-purpose-perlite` \| `cactus-succulent` \| `orchid-bark` \| `peat-based` \| `coco-coir` \| `semi-hydro` \| `other` \| null | optional |  |
| `growthHabit` | `upright` \| `climber` \| `trailing` \| `clumping` \| `rosette` \| `tree` \| `shrub` \| `other` \| null | optional |  |
| `ageMonths` | integer [0, ∞] \| null | optional | The plant’s AGE in months (not its height, and not how long it has been tracked). |
| `nearHeater` | boolean \| null | optional |  |

```json
{
  "type": "profile.update",
  "potType": "terracotta"
}
```

### `plant.update`

| Field | Type | Required |
|---|---|---|
| `nickname` | string \| null | optional |

```json
{
  "type": "plant.update",
  "nickname": "Randy"
}
```

### `progress.create`

| Field | Type | Required | Description |
|---|---|---|---|
| `health` | `SICK` \| `POOR` \| `GOOD` \| `EXCELLENT` | required |  |
| `occurredOn` | string | optional |  |
| `observations` | string \| null | optional |  |
| `sizeCm` | integer (0, 2147483647] \| null | optional | The plant’s HEIGHT in centimetres at the time of this entry. This is the ONLY height the care engine reads — a height written into `observations` is invisible to it and will not affect any schedule. Record it here whenever you know it. |
| `tags` | array of `NEW_LEAF` \| `FLOWERING` \| `SEEDLING` \| `LARGE_LEAVES` \| `NEW_SHOOTS` \| `BLOOM_COMPLETED` \| `FALLEN_LEAF` \| `DROOPING` \| `DRY_LEAVES` \| `YELLOWING_LEAVES` \| `NOT_GROWING` \| `STUNTED_GROWTH` \| `LEANING` \| `PESTS` \| `FUNGUS` \| `SPOTS` \| `DISCOLORATION` | optional |  |

```json
{
  "type": "progress.create",
  "health": "GOOD",
  "occurredOn": "2026-07-16",
  "observations": "New leaf unfurling.",
  "tags": [
    "NEW_LEAF"
  ]
}
```

### `progress.update`

| Field | Type | Required | Description |
|---|---|---|---|
| `entryId` | string | required |  |
| `health` | `SICK` \| `POOR` \| `GOOD` \| `EXCELLENT` | optional |  |
| `occurredOn` | string | optional |  |
| `observations` | string \| null | optional |  |
| `sizeCm` | integer (0, 2147483647] \| null | optional | The plant’s HEIGHT in centimetres at the time of this entry. This is the ONLY height the care engine reads — a height written into `observations` is invisible to it and will not affect any schedule. Record it here whenever you know it. |
| `tags` | array of `NEW_LEAF` \| `FLOWERING` \| `SEEDLING` \| `LARGE_LEAVES` \| `NEW_SHOOTS` \| `BLOOM_COMPLETED` \| `FALLEN_LEAF` \| `DROOPING` \| `DRY_LEAVES` \| `YELLOWING_LEAVES` \| `NOT_GROWING` \| `STUNTED_GROWTH` \| `LEANING` \| `PESTS` \| `FUNGUS` \| `SPOTS` \| `DISCOLORATION` | optional |  |

```json
{
  "type": "progress.update",
  "entryId": "ENTRY_ID",
  "health": "EXCELLENT"
}
```

### `progress.delete`

| Field | Type | Required |
|---|---|---|
| `entryId` | string | required |

```json
{
  "type": "progress.delete",
  "entryId": "ENTRY_ID"
}
```

### `frequency.set`

| Field | Type | Required | Description |
|---|---|---|---|
| `task` | `WATER` \| `FERTILIZE` \| `REPOT` \| `ROTATE` \| `CLEAN_LEAVES` \| `MIST` | required |  |
| `intervalDays` | integer [1, 3650] | required | The number of DAYS between consecutive occurrences of this task — a cadence, never a date. Setting it overrides the engine’s computed interval for this plant until `frequency.clear`. |

```json
{
  "type": "frequency.set",
  "task": "WATER",
  "intervalDays": 9
}
```

### `frequency.clear`

| Field | Type | Required |
|---|---|---|
| `task` | `WATER` \| `FERTILIZE` \| `REPOT` \| `ROTATE` \| `CLEAN_LEAVES` \| `MIST` | required |

```json
{
  "type": "frequency.clear",
  "task": "WATER"
}
```

### `care.done`

| Field | Type | Required |
|---|---|---|
| `task` | `WATER` \| `FERTILIZE` \| `REPOT` \| `ROTATE` \| `CLEAN_LEAVES` \| `MIST` | required |
| `occurredOn` | string | required |
| `potSizeCm` | integer (0, 500] | optional |
| `soilMix` | `aroid` \| `all-purpose` \| `all-purpose-perlite` \| `cactus-succulent` \| `orchid-bark` \| `peat-based` \| `coco-coir` \| `semi-hydro` \| `other` | optional |
| `charged` | boolean | optional |
| `refreshedOn` | string | optional |

```json
{
  "type": "care.done",
  "task": "WATER",
  "occurredOn": "2026-07-16"
}
```

### `care.postpone`

| Field | Type | Required |
|---|---|---|
| `task` | `WATER` \| `FERTILIZE` \| `REPOT` \| `ROTATE` \| `CLEAN_LEAVES` \| `MIST` | required |
| `occurredOn` | string | required |
| `postponeToOn` | string | optional |
| `reason` | `not-needed-yet` \| `needed-cannot-now` \| `could-not-check` | optional |

```json
{
  "type": "care.postpone",
  "task": "WATER",
  "occurredOn": "2026-07-16",
  "postponeToOn": "2026-07-23"
}
```

### `note.create`

| Field | Type | Required |
|---|---|---|
| `body` | string | required |

```json
{
  "type": "note.create",
  "body": "Today I moved her into brighter light near the window."
}
```

### `clinical_record.create`

| Field | Type | Required |
|---|---|---|
| `body` | string | required |
| `recordedOn` | string | optional |

```json
{
  "type": "clinical_record.create",
  "body": "# Diagnosis\n\nEarly root rot; repotted into a drier mix.\n\n## Expect\n\nNo new fronds for ~3 weeks."
}
```

### `clinical_record.update`

| Field | Type | Required |
|---|---|---|
| `body` | string | required |

```json
{
  "type": "clinical_record.update",
  "body": "# Diagnosis (revised)\n\nAlso showing spider-mite stippling on the undersides."
}
```

### `plant.memorialize`

| Field | Type | Required |
|---|---|---|


```json
{
  "type": "plant.memorialize"
}
```

### `plant.gift`

| Field | Type | Required |
|---|---|---|


```json
{
  "type": "plant.gift"
}
```

### `substrate.refresh`

| Field | Type | Required |
|---|---|---|
| `refreshedOn` | string | required |
| `charged` | boolean | optional |

```json
{
  "type": "substrate.refresh",
  "refreshedOn": "2026-07-16"
}
```

### Cross-field invariants

- **proposal:** profile.update / plant.update / progress.update must each change at least one field (an op carrying only its type + target is rejected).

### Rules enforced outside the schema

- One operation per target — two ops touching the same field, entry, or task are rejected.
- `care.done`: `potSizeCm`, `soilMix` and `charged` are REQUIRED when `task` is `REPOT`, and forbids all three, plus `refreshedOn`, on every other task (enforced by a cross-field check, not the field table above).
- A REPOT `care.done` (and `substrate.refresh`) is DESTRUCTIVE, not additive: it clears the pot's stored calibration anchors and retracts every derived soil-wetness reading from the refreshed date forward, because a reading computed against the old fill describes a pot that no longer exists. Propose either only when the medium genuinely changed.
- Omitting `charged` on `substrate.refresh` does NOT preserve whatever charge state was recorded earlier — it clears it to NULL ("derive from the mix"). Set it explicitly only when you actually know the medium's nutrient state.
- A `care.done` for a one-per-day task (`WATER`, `FERTILIZE`, `REPOT`, `ROTATE`, `CLEAN_LEAVES` — never `MIST`) still succeeds on a repeat, but its result is `already-recorded-on-day` naming the day the submission itself named (day-scoped, never "today" specifically) instead of `applied` — read it so you do not re-propose a no-op. On REPOT, that result's `otherEffectsApplied: true` means the profile, substrate and schedule still updated even though no new care event was written.
- `care.postpone` has TWO shapes, and each forbids the other's field: every task EXCEPT `REPOT` needs `postponeToOn` (a date strictly after `occurredOn`) and no `reason`; `REPOT` needs a `reason` (`not-needed-yet` | `needed-cannot-now` | `could-not-check`) and NO `postponeToOn`.
- Why the asymmetry: a repot is an INSPECTION here, not a scheduled chore, so putting one off means saying WHY and the app derives the wait itself — a date would be silently thrown away. (`care.done` DOES take `REPOT`: finishing a repot is a fact you can report.)
- If the plant has an unanswered repot questionnaire open in the app, ONLY the owner can settle it: your `care.postpone` on `REPOT` will be refused. Say so and let them answer it — you cannot answer it for them.
- Dates are calendar dates `YYYY-MM-DD`, never ISO instants.
- `null` clears a nullable field; `[]` clears `tags`; a proposal carries 1–10 operations.
- A clinical record is DAY-SCOPED: one per plant per day. `clinical_record.update` targets TODAY's record and is refused once the day turns. Omit `recordedOn` — the server dates the record.
- `body` is Markdown, max 20,000 characters.
