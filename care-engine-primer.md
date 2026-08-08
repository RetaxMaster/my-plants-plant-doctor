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
  (`overdue` / `today` / `upcoming`). "Today" is judged in the plant's place-city timezone. The `REPOT`
  entry also carries **`pendingEvaluation`** — `null` when the owner has no open repot check, or
  `{ id, verdict, reevaluateOn }` when one is unresolved: `verdict: 'REPOT'` means the owner's last
  inspection found repotting warranted and is waiting on the Done action; `verdict: 'RE-EVALUATE'` means the
  inspection found it too early and set a `reevaluateOn` date to check again. It is `null` on every other
  task. This is state you can read, not a question you answer — you never propose or resolve an evaluation
  yourself.
- **`viability` `{ level, reasons[] }`** — the semaphore: `good` / `caution` / `poor`. It compares the
  place's effective conditions against the species' **survival** bounds and minimums; `reasons` are
  human-readable English strings (e.g. "seasonal low X °C is below the Y °C survival minimum", "light is
  below the species minimum", "humidity N% is below the M% minimum"). It answers *does this spot suit this
  species*, separately from scheduling.
- **`soilDrynessBeforeWatering`** — the species' target dryness before watering (`keep-moist` → `top-inch-dry`
  → `half-dry` → `mostly-dry` → `fully-dry`). It shapes the watering rhythm.
- **`crowding` `{ index, usedByEngine }`** — a habit-normalized pot-fullness estimate: `index` (or `null`
  when it is not computable from the plant's own measurements) and whether the engine is CURRENTLY reading
  it (`usedByEngine` — a fresh-enough height measurement carries real authority; a stale one no longer does,
  even though `index` still holds a number). **This block no longer carries a repot-signs checklist.** The
  species' observable repotting signs (roots at the drainage holes, water running straight through, a
  circling root mass, …) live behind a separate, OWNER-FACING questionnaire the owner answers directly in
  the app (`GET /plants/:id/repot-signs`) — your token is refused by that route, and the owner's answers are
  not exposed to you as data at all. When repot timing matters to your diagnosis, reason from `crowding`,
  `substrate` (below), the plant's growth history, and the species guide's `repotting` guidance — never
  invent or guess what the owner's own signs questionnaire would have answered.
- **`juvenile` `{ isJuvenile, juvenilePeriodMonths, ageMonths }`** — whether the engine currently treats this
  plant as JUVENILE (still establishing), and the two figures behind that call.
  - **`ageMonths`** is the plant's own EFFECTIVE age — the owner-entered `profile.ageMonths` aged FORWARD
    from `profile.ageReferenceOn` (the calendar date on which that figure was true) to today, the same
    number `dump-context` reports. **It comes from `profile.ageMonths` + `profile.ageReferenceOn` — never
    from `plant.acquiredOn`**, which is a different fact entirely (when the OWNER got the plant, not how old
    it is). Never re-derive it from tracking history. **`null` whenever EITHER `profile.ageMonths` or
    `profile.ageReferenceOn` is unset** — age is UNKNOWN, not zero.
  - **`juvenilePeriodMonths`** is the species-cured age threshold below which the species counts as
    juvenile. **`null` when the species has not been curated with a juvenile-period figure** — not every
    species carries one.
  - **`isJuvenile`** is `true` only when BOTH figures above are known AND `ageMonths < juvenilePeriodMonths`.
    **`false` does NOT mean "adult."** It is also exactly what you get when either figure is `null` — the
    engine reports conservatively rather than asserting a maturity it has no evidence for. Never read
    `isJuvenile: false` as proof the plant has established; check `ageMonths` and `juvenilePeriodMonths`
    yourself before concluding anything about maturity — a plant with unknown age and a `false` here is, for
    all you know, exactly as unestablished as one that is verifiably juvenile.
  - While juvenile, REPOT is scheduled on the species' own **juvenile repot interval**
    (`juvenileRepotIntervalMonths` in the species record) when the species has one, falling back to its
    adult interval otherwise — a SEPARATE, researched figure. **This is unrelated to `substrate.chargeDays`
    below**, which is the medium's NUTRIENT clock (how long its fertilizer charge lasts), not a repot
    cadence — do not conflate the two. Weigh a juvenile plant's crowding/repot signals against
    establishment, not against maturity. Present even on a FROZEN plant, because it describes the plant
    itself, not its schedule.
- **`substrate` `{ refreshedOn, soilMix, charged, chargeDays, chargeEndsOn, fertilizeFloorOn,
  structuralLifeEndsOn, repotDriver, repotDriverReason, repotOverrideBinding, repotOverrideOrigin }`** —
  explains WHY the REPOT date and the fertilizing floor are what they are, instead of only stating them:
  - `refreshedOn` — the last calendar date the medium was renewed (a repot, or a standalone
    `substrate.refresh`), or `null` if never recorded.
  - `soilMix` — the declared potting mix (a profile field), or `null` if unset.
  - `charged` — whether the CURRENT medium is believed to still hold nutrient charge from its last refresh;
    `null` when unknown. With genuinely no evidence either way, the engine's doubt default is to ASSUME
    charge remains and WITHHOLD the next feeding — a delayed feed self-corrects once the charge window
    expires, an early one does not. So `null`/unknown here means "don't recommend fertilizing yet," never a
    gap you should fill in with a guess.
  - `chargeDays` — always a resolved number, never null: how many days of charge the engine currently
    attributes to this pot. A young, never-repotted plant on the nursery/propagation floor resolves to `0`
    (a genuine, evidence-based zero); with no mix, no override and no such evidence, it resolves to the
    engine's unknown-mix constant (currently 45 days) — assuming more charge, never less.
  - `chargeEndsOn` — `refreshedOn` plus `chargeDays`, or `null` when `refreshedOn` is null.
  - `fertilizeFloorOn` — the earliest date the engine will schedule the next feeding, or `null` when no
    floor is currently in effect.
  - `structuralLifeEndsOn` — the date the mix's PHYSICAL structure (drainage, aeration) is expected to
    degrade, independent of nutrient charge — a second, separate reason a repot can become due.
  - `repotDriver` — `'SUBSTRATE' | 'EVIDENCE' | 'SPECIES_DEFAULT' | null`: which **class of reasoning** the
    engine's OWN current REPOT-date estimate rests on, read straight off the last computed plan (never
    re-derived here). It names a class, not an estimator, because the optional channel is a **blend** of up
    to three weighted estimators — no single name could be honest about it.
    - `'SUBSTRATE'` — the medium's structural-life deadline was the earlier date, so it set the REPOT date.
    - `'EVIDENCE'` — at least one growth/crowding estimator carried meaningful weight, so the date reflects
      something measured about **this** plant.
    - `'SPECIES_DEFAULT'` — no estimator carried meaningful weight, so **no MEASUREMENT of this plant
      informed the date**; it fell back to the plant's base cadence. ⚠️ Be precise about this when you talk
      to the owner, because two things make "the species' generic interval" the wrong words for it. First,
      a repot adjustment this plant learned earlier — from the owner's own justified "not needed yet"
      postponements — still multiplies that cadence, and it survives the estimators going to zero weight
      (a height that has gone stale, for instance). Second, the base cadence itself is not always the
      species': an owner- or doctor-set REPOT frequency wins over it, and a juvenile plant uses its
      juvenile interval. So say "the app fell back to this plant's base repotting interval because it has
      no usable measurement of the plant", never "nothing about this plant informed it" and never "this is
      just the species' number". The care payload also reports WHY in
      `substrate.repotDriverReason` (`{ kind, missing }`, `null` for every `repotDriver` value other than
      `'SPECIES_DEFAULT'`), computed at read time: `kind` is `NOT_APPLICABLE` (this growth habit has no
      crowding reference at all — permanent, nothing to fix), `MISSING` (a height, the pot diameter or the
      growth habit is absent; `missing` is an array naming which of `heightCm` / `potSizeCm` / `growthHabit`
      are absent — **actionable**), or `STALE` (a height exists but is too old to carry weight —
      **actionable**). Read the reported `missing` list and act on the field(s) it actually names: getting a
      fresh height recorded in `sizeCm` on a progress entry is the single most useful thing you can do on
      `STALE`, and on `MISSING` specifically when `heightCm` is among the `missing` fields — a `MISSING`
      driven by `potSizeCm` or `growthHabit` alone calls for that profile field instead, not a height.
    - `null` — no driver was computed for this plant right now. A frozen plant has no REPOT task at all; an
      ACTIVE plant's row can also predate the current vocabulary. `null` means **unknown**, never "no
      evidence".

    **`'CROWDING'` no longer exists — if you remember it, forget it.** It used to be the else-branch of a
    two-way choice, so it meant only "not substrate": it never asserted that a crowding index had been
    computed, and it was published for plants with no crowding signal at all (no height recorded, a stale
    height, no pot diameter, a trailing habit, or no substrate refresh date). Rows carrying it were migrated
    to `null` rather than guessed at — the engine does not publish a guess about its own past.
  - `repotOverrideBinding` — a plain boolean (never null), true only when a task override happens to land
    on the exact date currently shown for REPOT. It is a coincidence-of-dates fact, never a claim about WHY
    the date is what it is, and it is independent of `repotDriver` — both can be true at the same time, and
    neither one "wins" over the other.
  - `repotOverrideOrigin` — `'OWNER' | 'EVALUATION' | null`: WHO moved the date, when something did. A
    REPOT override has two possible authors and they mean very different things — `'OWNER'` is the owner
    pressing Postpone (a decision they made), `'EVALUATION'` is the repot questionnaire coming back "not
    yet", which writes no care event and involves no owner decision at all. `null` exactly when
    `repotOverrideBinding` is false: with nothing binding there is no author to name. **Never tell the
    owner they postponed something on the strength of `repotOverrideBinding` alone** — that exact reading
    was a user-visible defect in the app (QA round 5) before this field existed.
- **`fertilize` `{ overrideOn, overrideMovedBy }`** — which rule, if any, moved the owner's OWN FERTILIZE
  date. A TOP-LEVEL sibling of `substrate`, not one of its sub-fields — present on a FROZEN plant too, as
  `{ overrideOn: null, overrideMovedBy: [] }`. `overrideMovedBy` names the CAUSES, as a list: `'FLOOR'` (the
  substrate still carries food, so the owner's postpone was held back to the safe floor) and/or `'SNAP'` (it
  was moved onto a watering day, because fertilizer is applied dissolved in water). **Both can be true at
  once.** A postponed fertilize date that reads LATER than the owner chose is **not** a defect to report —
  it is the engine enforcing a physical floor and a fertigation rule, not a bug in the owner's own request.
- **`measurement`** — another TOP-LEVEL sibling of `substrate` and `fertilize`, folding in whatever the owner
  has actually MEASURED with a soil instrument (a galvanic moisture probe or a kitchen scale — those two and
  no others; a capacitive meter and a tensiometer are reserved rows that are NOT built), as opposed to everything
  above, which is inferred from the profile and the schedule alone. `null` on a FROZEN plant — there is no
  live schedule left to compare a measured rate against.
  - **`dryingRate`** — `{ measuredDaysToTarget, confidence, readingsUsed, spanDays }` when the engine could
    fit a rate from the owner's own readings, or `null` when it could not. `measuredDaysToTarget` is how many
    days THIS pot takes to go from freshly watered to the species' target dryness, fitted from the owner's
    own reading history — a measured fact about this specific plant, not a species average.
  - **`reason`** — why there is no `dryingRate`. `null` when `dryingRate` is present; otherwise one of
    `'TOO_FEW_READINGS'`, `'SPAN_TOO_SHORT'`, `'FLAT_SERIES'`, or `'NOT_DRYING'` — a closed set, never a
    free-text explanation.
  - **`tooSlowDrying`** — a boolean, and its semantics are exactly where you are most likely to over-read it.
    **`false` means "no finding," never "the pot dries fine."** It is also `false` when the baseline could
    not be evaluated at all (e.g. no `dryingRate` yet). Only `true` carries information here — read `false`
    as "nothing to report," not as reassurance. When it IS `true`, it is a **substrate/pot** finding
    (oversized pot, poor aeration, a degraded substrate) that points at the REPOT flow — **never** at the
    watering cadence. Do not propose `frequency.set` on `WATER` from this field.
  - **`flatSeries`** — a boolean: the owner's reading series is not moving. This is a finding about the
    **INSTRUMENT** (salts on the probe, poor contact, an inconsistent insertion depth) — **never** about the
    soil. The right response is to suggest the owner check how the reading is being taken (contact, depth,
    consistency), never to conclude "this pot is slow" from it.
  - **`suggestMeasuring`** — a boolean: whether taking a reading right now would actually change the answer
    (the owner has an instrument selected, there is no usable `dryingRate` yet, and the engine's own
    profile-only confidence is still low). `true` only where a measurement would be genuinely informative,
    never as a blanket nudge to measure.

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
