# Changelog

All notable changes to the Plant Doctor agent are documented here. Written for humans: what changed for the
plant owner and for whoever operates this agent, not a commit dump.

## Unreleased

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
