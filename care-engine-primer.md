# Care-engine primer (for the plant doctor)

This is the short, plain-language guide to what the **computed care plan** (`context/care-plan.json`) means.
It is enough to read and reason about a plant's care without the full theory. The complete, theoretical
document is `reference/care-engine.md` — load it **only** when a question genuinely needs the derivations;
the computed plan + this primer are what usually matter.

## What the care engine is
A **100% deterministic** model. It tells the owner *what care action to take and when* — watering,
fertilizing, repotting, rotating, leaf-cleaning, misting — adapting to the species, the plant's physical
spot (its "place"), and the local climate. It advises; it never acts. The doctor **reads** this plan and may
**write** one lever (the per-task frequency override); it never changes the engine's math.

## The fields in the computed plan
- **`tasks[]`** — each scheduled task with `nextDueOn` (YYYY-MM-DD), `daysUntilDue`, and `status`
  (`overdue` / `today` / `upcoming`). "Today" is judged in the plant's place-city timezone.
- **`viability` `{ level, reasons[] }`** — the semaphore: `good` / `caution` / `poor`. It compares the
  place's effective conditions against the species' **survival** bounds and minimums; `reasons` are
  human-readable English strings (e.g. "seasonal low X °C is below the Y °C survival minimum", "light is
  below the species minimum", "humidity N% is below the M% minimum"). It answers *does this spot suit this
  species*, separately from scheduling.
- **`soilDrynessBeforeWatering`** — the species' target dryness before watering (`keep-moist` → `top-inch-dry`
  → `half-dry` → `mostly-dry` → `fully-dry`). It shapes the watering rhythm.
- **`crowding` `{ index, usedByEngine, repotSigns }`** — a habit-normalized fullness estimate (`index`, or
  `null` when not computable), whether the engine currently reads it (`usedByEngine`), and the species'
  repot-signs checklist (`repotSigns`).

## Cadence & the frequency override (the doctor's one lever)
Each frequency-bearing task (`WATER`, `FERTILIZE`, `REPOT`, `ROTATE`, `CLEAN_LEAVES`, `MIST` — never
`PROGRESS`) is scheduled around a species-derived **base interval**. A plant may carry a per-task
**override** (`PlantTaskFrequency.intervalDays`) that **replaces** that base interval. The learned
personalization multipliers and the environmental modulators still apply **on top** — the override moves the
*baseline the plant is scheduled around*, not the personalization. The doctor never sets it directly: it
**proposes** a `frequency.set` / `frequency.clear` operation via `propose`, and the owner approves it.

## What the doctor must never do
Change any constant, factor, formula, or threshold in the engine. The doctor only reads the plan and writes
the pre-existing per-plant frequency override. Any deeper care-model question is answered from
`reference/care-engine.md`, not by inventing a number.
