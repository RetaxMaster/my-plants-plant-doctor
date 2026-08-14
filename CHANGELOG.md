# Changelog

All notable changes to the Plant Doctor agent are documented here. Written for humans: what changed for the
plant owner and for whoever operates this agent, not a commit dump.

## Unreleased

### Added

- **The doctor can now propose postponing a care task**, not only marking one done. It uses the owner's own
  Postpone path, so a postponement it proposes teaches the schedule exactly as the owner's would. A repot is
  the one task postponed by a reason rather than a date — a repot is an inspection here, so the app derives
  the wait from the reason — and if the plant has an unanswered repot checklist open, only the owner can
  settle it; the doctor's proposal is refused and it must say so. Both the playbook and the tool reference
  spell this out, including why the rule differs from marking a repot done.

### Fixed

- **The generated tool reference now states required-ness for the doctor's own role, not for the shared
  contract.** The doctor's reference is unchanged by this — it never listed the field the fix is about,
  because the doctor is tied to one plant and never names it — but the machinery that produces the
  reference was blind to which agent it was writing for, and its sibling agent's reference was wrong as a
  result. The generator now feeds that machinery the role's own required-field list, and refuses to build
  if the capability table names a field that does not exist or marks one both withheld and required.

### Changed

- **The doctor no longer changes your plant on its own.** Every correction it wants to make — a profile
  detail, a progress entry, the watering cadence, marking a task done — now arrives as a **proposal** you
  approve or decline in the app. You see each change rendered as `before → after` before you decide, and
  until you approve, nothing is written. This is enforced by the platform, not by the agent's good manners:
  its credentials are refused by every endpoint that could alter your plant.
- **The doctor now sees your plant's complete record.** Its acquisition date, cover photo and all nine
  profile fields (pot type and size, drainage, soil mix, window distance, grow light, growth habit, age,
  near-heater) now reach the agent, so a diagnosis stops turning on details it could not see. These are
  stored facts, always available — they are no longer affected by how far back the history window reaches.
- **Every context load now states how much history it is showing you** — when tracking started, and the
  all-time counts of care events and progress entries — so the doctor knows when it is looking at a
  three-month slice and should ask for the full record instead of guessing from it.
- **Proposals are now validated against the shared species-schema package** instead of a copy of the
  operation shapes kept inside the doctor, and that duplicate has been removed. The rules the doctor is held
  to are now exactly the ones the API enforces, so the two can never fall out of step. Nothing changes about
  what you can propose or how you approve it.
- **The doctor can no longer move a plant between places.** `plant.update` still lets it rename or clear
  the nickname, but relocating a plant to a different place is now the gardener's job alone — the API
  refuses `placeId` on a doctor-filed proposal outright. This is an intentional reduction in the doctor's
  autonomy, not a bug: it diagnoses, the gardener places. If more light would help, the doctor now says so
  in its report instead of proposing the move itself.
- **The doctor's session-workspace resolver, its API client, and its Codex/Claude subagent-parity tooling
  now come from the shared species-schema package's `agent-kit`** instead of the doctor's own copies. Two of
  those copies had already drifted from the Knowledge Engine's — reconciling them into one shared
  implementation is what closes that gap for good. Nothing about how the doctor behaves changes; this is
  purely where its own plumbing comes from.
- **The doctor now reads the species' research brief instead of the published guide.** The brief is the
  raw primary research from which the species was curated — it is the authoritative source the doctor reasons
  from. The published guide is an editorial reinterpretation written for humans and is illustrative, not
  authoritative. During the one-time re-curation, species with no saved brief yet will fall back to the guide;
  once the re-curation completes, every species will have its research brief and the fallback will not be
  needed.
- **Completing a REPOT now requires three additional fields.** `care.done` with `task: 'REPOT'` now also
  requires `potSizeCm` (the new pot's rim diameter), `soilMix`, and `charged` (whether the medium is
  fresh) — every other `care.done` still takes only `task` and `occurredOn`, and rejects the three REPOT
  fields outright. `AGENT-TOOLS.md` documents the conditional requirement.
- **The doctor's tool reference now documents what each measurement field means and that a height in prose is
  invisible to the care engine.** The reference (`AGENT-TOOLS.md`) is generated from the species-schema's
  capability map and operation definitions, kept in sync by a build check that fails if it drifts. The
  reference explicitly states: `sizeCm` on a progress entry holds the measured height in centimetres and is
  what the scheduler reads to detect crowding; `potSizeCm` on the profile holds the pot's rim diameter; a
  height mentioned only in prose (`observations`) does not affect any care schedule and is invisible to the
  engine — it is only for the record.
- **The care-model primer now explains the repot date's three honest classes.** A repot date is driven by
  one of three sources: the structural deadline of the substrate itself, real evidence from this plant's own
  measurements (height, pot size, and the watering-feedback residual), or the species' generic cadence when
  none of those signals carried meaningful weight. The `repot-driver` field records which one won, and when the driver is the
  species' default, the care payload also reports what is missing and whether you can do anything about it
  (an age you haven't recorded, a height too stale to count, or a species with no crowding reference). The
  old "crowding" label is retired: it was an else-branch that claimed a signal the engine had not computed,
  and honest accounting replaces it now.

### Added

- **The `propose` command: the doctor's only write path.** It submits a summary plus a structured list of
  operations, and reports back that the proposal is pending your decision. The agent then ends its turn —
  no run ever sits waiting on a human. If you decline, or if the proposal expires because you wrote to the
  doctor before deciding, the agent is told so at the start of its next turn.
- **A "Dangerously Skip Permissions" mode you control per session.** While it is on, proposals apply
  immediately and the agent's end-of-turn report is your record of what happened. The agent can see that
  the setting is on, but has no way to turn it on and is instructed never to ask you to.
- **Conduct rules the agent must always follow:** it never repairs its own tooling (it reports the problem
  and stops), it recognizes a platform-authored system notice — delivered on its own structural channel,
  separate from anything you typed, and never glued onto the front of your message — as something you did
  not write, it never reads a plant's *age* out of tracking data, and it must close every turn by reporting
  what it changed.
- **The doctor now tells your progress photos apart from a photo you just handed it.** It learns about
  images from two separate channels: the plant's own timeline (the progress photos it pulls itself, each
  with a date and a health rating) and an attachment (an image you send it in the moment, with none of
  that). It will not misfile one as the other, and it will not treat a photo from your history as something
  you are showing it right now.
- **A generated tool reference, `AGENT-TOOLS.md`.** The doctor's playbook now ships a complete,
  always-current field reference for its one write tool — every proposal operation, each field's type and
  accepted values, and one valid JSON example per operation — generated straight from the authoritative
  shared schema and kept honest by a check that fails the build if the reference ever drifts from it. The
  doctor is pointed at this file before it proposes, so it copies a known-valid shape instead of guessing.
  It is now derived from the same **capability map** the API enforces, so it lists exactly the operations
  and fields the doctor may actually propose — `placeId` no longer appears on `plant.update` here either,
  which is what keeps this file from ever advertising a field the API would reject.
- **The doctor now keeps a case history.** It can write a dated, Markdown clinical note on the plant — a
  diagnosis, the reasoning, what was done, what to expect — via the new `clinical_record.create` operation,
  and refine today's note with `clinical_record.update` before the plant's calendar day turns. It is a
  document, not an instruction: nothing in it changes what the scheduler computes.
- **Every consultation now opens with the case file.** The doctor's context includes the plant's last three
  months of clinical records, read oldest to newest, so a diagnosis starts from what a previous session
  already concluded instead of from zero — while still treating an old note as context to weigh, never as
  authority over what it observes today.
- **The doctor can now leave a free-text note on the plant's timeline**, via the new `note.create`
  operation — a quick "watered by hand today" alongside its clinical records, distinct from a clinical
  note: a note is just a line on the record, not a diagnosis. Like every proposal, it is applied only once
  you approve it.
- **The doctor can now ask to move a plant to the pantheon or mark it as gifted**, via the new
  `plant.memorialize`/`plant.gift` operations — for a plant that has died or that you've decided to give
  away. Because a memorial can't be undone, the doctor is instructed to ask you to say so explicitly, in
  words, before it ever sends either request — over and above the approval you'd give it in the app anyway.
  It cannot bring a plant back on its own: reviving one from gifted is something only you can do.
- **The doctor's context now tolerates a plant with no health rating on its most recent entry** — the case
  where a plant was just registered as a memorial or a gift with photos still being added. It reads this as
  simply "not yet rated" rather than misreading it as anything else.
- **The doctor now always knows when each care task was last done and whether it was done today.** This
  information is read directly from the care plan it already loads (`npm run care-plan` →
  `context/care-plan.json`), so it is guaranteed — unlike the plant's event history, which is cut to a time
  window, this answer never depends on how far back the doctor happened to load the history. Its playbook now
  states this explicitly, and the tool persists the care plan verbatim, so anything the app publishes on that
  endpoint reaches the doctor without needing a code change here.

### Fixed

- **Dates in the doctor's view of your plant could be off by one day.** Dates stored in the database were
  being read back from their UTC parts, which happens to be correct only in timezones at or behind UTC. For
  a plant in a European or Asian city — or whenever the server itself runs on UTC ahead of the stored day —
  every date the agent saw shifted one day earlier: watering dates, journal entries, the acquisition date.
  A diagnosis that reasons about *when* things happened was reading a subtly wrong timeline. Now fixed and
  covered by tests that specifically run in ahead-of-UTC timezones, where the bug is visible.

### Removed

- **The `move-cycles` and `plant-edit` commands.** Both wrote to your plant directly; both are replaced by
  the single `propose` command. Everything they could do, the doctor can still ask for — you now approve it
  first.
