# Plan: adaptive-difficulty

## Goal

Make Traversal's difficulty curve gentle, encouraging, and self-adjusting based on playtest feedback: introduce instruments one level at a time (Level 1 Kick & Snare, Level 2 +Hi-Hat, Level 3 +Crash) and automatically isolate drum layers with soft automated backing when a player struggles on a multi-voice section.

## Scope

**In scope:**
- Record the non-punishing adaptive difficulty philosophy and instrument-pacing rules in `docs/sonic-bloom-project-brief.md`.
- Replace `FIRST_GROOVE_SONG` with three progressive Traversal levels — Level 1 (Kick & Snare), Level 2 (+Hi-Hat), Level 3 (+Crash) — while keeping `HORIZON_BLOOM_SONG` and `STEADY_SPARK_SONG` available after them.
- Implement deterministic automatic layer isolation in `music-core` (`SectionTracker`):
  - 2 consecutive fails on a multi-voice section enters isolation (`kick` → `kick+snare` → `hat` → `hat+kick` → full weave, adapted to whichever voices the section contains).
  - After climbing back to the full section, 4 consecutive fails re-enters isolation.
  - Expose dropped voices as backing notes and surface isolation state + backoff count in snapshots/outcomes.
- Play dropped voices softly as automated backing drums in `WebAudioBackingEngine` / `GameSession` during isolation.
- Show encouraging, non-punishing isolation status in the HUD and canvas outcome banner.

**Out of scope:**
- Automatic tempo reduction (covered separately in the brief's future adaptive-practice controller).
- Boss Echo mode changes or MIDI song import (`midi-songs` branch).
- New drum voices beyond existing kick, snare, hi-hat, and crash.

## Execution rules

- All work happens on the `adaptive-difficulty` branch. One plan, one branch, one commit per phase.
- Prefix every commit message with `adaptive-difficulty: `.
- For each phase: implement only its scope, run validation, fix failures, commit.
- Work around small obstacles and log them under Obstacles. Stop only if a
  fundamental assumption is wrong or a finding reshapes the effort.
- Log existing bugs found along the way under Found bugs. Fold in fixes that
  belong to this effort, save small unrelated fixes for their own branches,
  and leave nuanced ones unfixed for discussion.
- After the last phase: update docs and commit, delete this file and commit,
  open a pull request (ask first only if the repository is public; open
  it as a draft where supported unless the user approved it first), fix
  each small unrelated bug on its own branch from the base branch with its
  own pull request, then report results
  with every obstacle and workaround, every bug found and how it was handled,
  and how the user can try the changes.

## Validation

```sh
pnpm lint && pnpm test && pnpm build
```

## Phases

### Phase 1: Record adaptive difficulty philosophy in the project brief

- Update `docs/sonic-bloom-project-brief.md` to document:
  - Non-punishing difficulty philosophy (dial into the edge of the player's ability; repeated misses should simplify rather than punish, and repeated backoffs flag unintended difficulty spikes in level design).
  - Gradual instrument introduction across Traversal levels (Level 1 kick & snare patterns, Level 2 adds hi-hat, Level 3 adds crash).
  - Automatic layer isolation on multi-voice sections (2 fails → isolate layers with soft automated backing; 4 fails after weaving back → simplify again).
- Done when the brief captures these principles clearly and `pnpm lint && pnpm test && pnpm build` passes.

### Phase 2: Split First Groove into Level 1 (Kick & Snare), Level 2 (+Hi-Hat), and Level 3 (+Crash)

- Replace `src/music-core/firstGroove.ts` (or refactor into modular level definitions under `src/music-core/`) with three Traversal songs:
  - **Level 1 — Kick & Snare**: Kick and snare only, progressing from 1-bar basic beat through push beat, double-kick, syncopated accents, and 2/4/8-bar combinations and fills.
  - **Level 2 — Hi-Hat Groove**: Introduces hi-hat (quarter-note pulse, then 8th-note grooves) layered over kick & snare, scaling from 1 to 4 bars.
  - **Level 3 — Crash & Dynamics**: Introduces crash accents on downbeats and turnarounds over the full kick/snare/hat groove.
- Update `TRAVERSAL_SONGS` in `src/music-core/songCharts.ts` and exports in `src/music-core/index.ts` so Level 1, Level 2, and Level 3 lead the list, followed by `HORIZON_BLOOM_SONG` and `STEADY_SPARK_SONG`.
- Update any existing tests that reference `first-groove` or `TRAVERSAL_SONGS[0]`, and add focused tests asserting Level 1 contains only kick & snare and Level 2 introduces hi-hat without crash.
- Done when all three levels load in Traversal and `pnpm lint && pnpm test && pnpm build` passes.

### Phase 3: Automatic layer isolation in `SectionTracker`

- Add `src/music-core/layerIsolation.ts` with a pure ladder builder that takes a multi-voice `SongSection` and produces ordered isolation steps (e.g. `kick` → `kick + snare` → `hi-hat` → `hi-hat + kick` → full weave; generalized cleanly for 2-, 3-, and 4-voice sections), splitting each step into player `expectedDrums` and dropped `backingDrums`.
- Update `SectionTracker` in `src/music-core/progression.ts`:
  - Track consecutive failures on the full section and whether the player has already woven back from isolation (`2` fails to enter isolation initially; `4` fails to re-simplify after weaving back).
  - Step through isolation layers one pass at a time until returning to the full section; track `backoffCount` per section.
  - Keep `getProjectedNextSection()` aligned with the upcoming isolation or weave-back step so Traversal previews the right obstacles before the gate.
  - Surface isolation state (`active`, `stepIndex`, `totalSteps`, `label`, `backingDrums`, `backoffCount`) on `SectionRun`, `SectionOutcome`, and `SectionProgressSnapshot`.
- Add focused unit tests in `src/music-core/progression.test.ts` (and/or `layerIsolation.test.ts`) covering the ladder order, 2-fail initial backoff, climbing back to full, 4-fail re-simplification, and single-voice sections skipping isolation.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 4: Soft automated backing drums & non-punishing HUD / canvas feedback

- Add a soft backing-drum scheduling method (e.g. `scheduleBackingDrum`) in `src/audio/backingEngine.ts` using low-volume synthesized drum hits on the Web Audio clock.
- Wire `GameSession.scheduleUpcomingAudio` in `src/game/gameSession.ts` to schedule `backingDrums` from the active run during layer isolation (and clear scheduled backing drum keys on pause/reset).
- Update `src/game/traversal/overlays.ts` (`renderPhraseOutcomeBanner`) and `src/app/GameHud.tsx` (plus `src/styles.css` if needed) to display clear, encouraging isolation banners and badges (e.g. `SIMPLIFYING · KICK ONLY (1/4)` and `WEAVING BACK · FULL GROOVE`) instead of punishing retry copy.
- Add focused tests covering `GameSession` isolation state / backing scheduling and ensure `pnpm lint && pnpm test && pnpm build` passes.

## Obstacles

*(None yet)*

## Found bugs

*(None yet)*
