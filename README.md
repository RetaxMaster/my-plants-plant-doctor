# my-plants-plant-doctor

A **Claude-driven diagnostic agent** for a single plant. Opened per plant from MyPlants, it lets the owner
describe what they see, then loads what it needs, reasons about the plant's biography against the species
guide and live web research, and returns a **diagnosis + which care habits contributed + a remedy plan**. It
can also help complete/correct the plant's record and adjust its care cadence.

This is not a service you "start". It is operated by an agent — Claude Code, or Codex (see "Codex parity" below): the
`CLAUDE.md`/`AGENTS.md` in this repo is the operator's playbook, driving five subagents (in `.claude/agents/`)
and a set of deterministic tools. It runs on the **same embedded agents-realtime engine** as the Knowledge
Engine, registered as a second cwd/role, with a **per-session isolated workspace** and a per-session scoped
API token (both provided by the platform — Spec 3).

## Where it fits

```
my-plants-species-schema   the shared record contract (dependency; imported, never forked)
        │
        ├── my-plants-knowledge-engine   curates species records → DB   (sibling agent workspace)
        ├── my-plants-api                 the deterministic care engine + endpoints this doctor wraps
        ├── my-plants-web                 the frontend that opens the diagnose view (Spec 3)
        │
        └── my-plants-plant-doctor        ← you are here (diagnoses ONE plant)
```

## Requirements
- Node.js 20+
- Access to the shared MariaDB the API uses (reads only)
- The `@retaxmaster/my-plants-species-schema` package (installed as a packed tarball)
- The embedded engine + a per-session workspace + `doctor-context.json` (provided by the platform)

## Install & configure

```bash
npm install
cp .env.example .env   # then edit DB_* to point at your MariaDB
```

| Var | Meaning |
|---|---|
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | MariaDB connection for the read tool (separate vars, never a connection string) |
| `PHOTOS_PER_ENTRY` | photos sampled per progress entry (default 2) |
| `PLANT_DOCTOR_SESSION_WORKSPACE` | **runtime-injected** absolute path to the session scratch dir (holds `doctor-context.json`) |

## Tools

```bash
npm run dump-context   # DB-direct context loader + photo sampling/download (read)
npm run care-plan      # fetch the computed care plan GET /plants/:id/care (read)
npm run move-cycles    # set/clear the per-plant cadence override PUT/DELETE /plants/:id/frequency (write)
npm run plant-edit     # correct/complete the profile or a progress entry via the API (write)
npm test               # vitest
npm run typecheck      # tsc --noEmit
```

Reads go **direct to the DB** (fast, cannot corrupt); writes go **through the API** (validation + recompute +
photo pipeline run). Every tool is pinned to ONE plant via the injected `doctor-context.json`. Full workflow:
`CLAUDE.md`.

## How it is developed
Standalone repo, committed to `main`, pushed to GitHub. Registering it as a workspace **submodule** and wiring
the platform (engine role, per-session workspace, scoped token, the diagnose web view) is **Spec 3**; the
Codex `.codex/` generation is **Spec 2**. This repo owns only its persona, tools, subagents, and tests.

## Codex parity (subagents on both Claude and Codex)

The five subagents are authored **once** as `.claude/agents/*.md` (the source of truth) and **generated**
to `.codex/agents/*.toml` via `npm run agents:generate`. Drift is caught by `npm test` (which runs
`agents:check` first), so the Codex projection can never silently diverge from the Claude source. Never
hand-edit a `.toml`.

- `.codex/config.toml` enables Codex's `multi_agent_v2` (typed `spawn_agent`/`wait_agent`).
- Codex loads that config + the roles **only if this checkout is TRUSTED**: add
  `[projects."<abs path to this checkout>"] trust_level = "trusted"` to `~/.codex/config.toml`
  (or `$CODEX_HOME`). Without it, Codex ignores the repo's `.codex/`.
- On Codex the operator delegates with the typed spawn contract documented in `CLAUDE.md`/`AGENTS.md`
  (`agent_type` selects the role; `task_name` is a unique execution label; `fork_turns="none"`).

`npm run agents:check-schema` is a **billable** live probe (never part of `npm test`) that certifies
`spawn_agent` is exposed AND this repo's five roles actually load; it is run at each deploy to (re)write
the per-engine verification record (`codex-roles-verified.json`, default-deny).
