# Plan: playtest-v2

## Goal

Incorporate all 7 findings from the 4-player MIDI drum set playtest: data-driven difficulty telemetry & chart versioning, anti-thrashing accuracy with frustration-triggered simplification, boss layer isolation, clearer beat-seeking visual cues (`1 + 2 + 3 + 4 +` ruler + obstacle beat tags + illuminated downbeats), louder and more readable Claus the Mouse drumming with animated foot-pedal kicks, and a boss-defeat celebration with end-of-level score summary.

## Scope

**In scope:**
- Per-voice **hit shadow** anti-thrashing: each chart declares `minBeatSpacing` (e.g. `1` for quarter notes, `0.5` for eighth notes, `0.25` for sixteenth notes); any hit on a voice places a judgment shadow of `minBeatSpacing / 2` beats on that voice so rapid out-of-time hammering cannot brute-force a pass, while live audio stays immediate and skilled drummers can still embellish musically without penalty. Ultra-low accuracy (`< 35%`) or heavy shadowing triggers immediate backoff into layer isolation.
- Extending `buildIsolationLadder` to `call-response` boss sections so Claus breaks down patterns drum-by-drum when players struggle.
- Chart `version` field on all `SongChart` definitions + playtest telemetry (`localStorage`, JSON/CSV export, Vite dev middleware appending to `playtest-logs/attempts.jsonl`, and an in-app Telemetry drawer showing per-section pass rates and difficulty spikes).
- Beat-seeking visual language: illuminated downbeat pillars, `1 + 2 + 3 + 4 +` ground ruler, and compact beat tags (`1`, `2+`, etc.) on obstacles.
- Louder `scheduleBossDrum` audio + animated Claus legs/foot kick pedal + stronger per-drum hit flashes and callout rings.
- Boss defeat celebration animation + end-of-level Score Summary card (with Next Level / Replay / Keep Grooving actions).
- Updating `docs/sonic-bloom-project-brief.md`.

**Out of scope:**
- Cloud telemetry backend or user accounts (local browser + local Vite JSONL disk log only).
- Rebalancing Level 1–3 charts before gathering telemetry data.
- New bosses beyond Claus the Mouse.

## Execution rules

- All work happens on the `playtest-v2` branch. One plan, one branch, one commit per phase.
- Prefix every commit message with `playtest-v2: `.
- For each phase: implement only its scope, run validation, fix failures, commit.
- Work around small obstacles and log them under Obstacles. Stop only if a fundamental assumption is wrong or a finding reshapes the effort.
- Log existing bugs found along the way under Found bugs. Fold in fixes that belong to this effort, save small unrelated fixes for their own branches, and leave nuanced ones unfixed for discussion.
- After the last phase: update docs and commit, delete this file and commit, ask before pushing/merging (public repo), then report results with every obstacle and workaround, every bug found and how it was handled, and how the user can try the changes.

## Validation

```sh
pnpm lint && pnpm test && pnpm build
```

## Phases

### Phase 1: Per-voice hit shadow anti-thrashing & boss layer isolation

- Add `minBeatSpacing: number` (in beats, e.g. `0.5` for 8th-note charts, `0.25` for 16th-note charts) to `SongChart` in `src/music-core/songCharts.ts` and all built-in charts.
- Add a per-voice judgment **hit shadow** in `SectionTracker` (`src/music-core/progression.ts`): each performed hit on a voice sets a shadow cooldown of `minBeatSpacing / 2` beats on that voice; subsequent hits arriving inside the shadow are ignored for scoring (returning `grade: 'extra'`) and counted as `shadowedHits`, preventing rapid thrashing from brute-forcing a pass while leaving musical embellishments unpunished and live drum audio immediate.
- Trigger immediate layer isolation on the next attempt when a full-section failure has ultra-low accuracy (`< 0.35`), treating thrashing/overwhelm as a frustration signal.
- Extend `buildIsolationLadder` in `src/music-core/layerIsolation.ts` to support `call-response` boss sections, filtering both `boss` and `player` notes to the active voice subset so Claus breaks down call/response phrases drum-by-drum.
- Update and add focused tests in `src/music-core/layerIsolation.test.ts`, `src/music-core/progression.test.ts`, and `src/game/gameSession.test.ts`.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 2: Chart versioning & playtest telemetry

- Add `version: string` to `SongChart` in `src/music-core/songCharts.ts` and all built-in charts.
- Create `src/telemetry/playtestTelemetry.ts` to record every section attempt (`SectionAttemptRecord`), persist to `localStorage`, compute per-section pass rates & post-pass transition pass rates (flagging difficulty spikes below 60%), export JSON/CSV, and POST to `/__telemetry` during Vite dev.
- Add a Vite dev middleware in `vite.config.ts` appending POSTed JSON records to `playtest-logs/attempts.jsonl`, and add `playtest-logs/` to `.gitignore`.
- Wire `GameSession` (`src/game/gameSession.ts`) to emit section outcomes to the telemetry recorder, and add a compact `TelemetryDrawer` (`src/app/TelemetryDrawer.tsx`) accessible from the top bar.
- Add unit tests in `src/telemetry/playtestTelemetry.test.ts`.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 3: Beat-seeking visual language

- Add `formatBeatSubdivision(beatInMeasure)` in `src/game/traversal/encounters.ts` (`1`, `+`, `2`, `+`, `3`, `+`, `4`, `+`, etc.) and `formatObstacleBeatTag(beatInMeasure)` (`1`, `1+`, `2`, `2+`, etc.).
- Update `src/game/traversal/world.ts` to illuminate measure downbeats with taller glowing beat pillars, draw a `1 + 2 + 3 + 4 +` rhythmic ruler along the ground, and display a crisp beat tag beneath each approaching obstacle.
- Add unit tests in `src/game/traversal/encounters.test.ts`.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 4: Louder Claus call, animated foot kick & bolder hit visuals

- Boost `scheduleBossDrum` in `src/audio/backingEngine.ts` so Claus's kick, snare/clap, and hi-hat call hits cut loudly and unmistakably through the mix.
- Upgrade `src/game/traversal/bossRig.ts`:
  - Add Claus's legs, feet, and an animated bass-drum pedal that stomps on every kick call hit.
  - Amplify per-drum hit portrayal with bright impact rings, stronger drumhead bounce/glow, and floating voice call tags (`KICK`, `SNARE`, `HAT`) on Claus's call beats.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 5: Boss defeat explosion & end-of-level score summary

- Animate Claus the Mouse's cartoon defeat in `src/game/traversal/bossRig.ts` when `progress.songCompleted` is true: a brief shocked/defeated grimace with rig shake, followed by a classic cartoon explosion (starburst flash, smoke clouds, flying drum pieces, and spinning wheels).
- Create `src/app/LevelCompleteModal.tsx` and wire it into `src/app/JamSandbox.tsx` to display an encouraging level completion card (accuracy %, hits/extras, boss defeated badge, rank, and Next Level / Replay / Keep Grooving buttons) whenever a Traversal level is completed.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 6: Update project brief

- Update `docs/sonic-bloom-project-brief.md` to capture data-driven difficulty telemetry/versioning, anti-thrashing accuracy, beat-counting cues, boss layer isolation, and level completion scoring.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

## Obstacles

*(None yet)*

## Found bugs

*(None yet)*
