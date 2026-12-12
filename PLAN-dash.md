# Plan: dash

## Goal

Add a new 3D rhythm-platformer gameplay mode called **Dash** where two Wamdags cooperate to survive a hazard-lined course driven by any `SongProject` containing drums and a monophonic instrument:

- **Drums → Runner Wamdag:** kicks down walls (`kick`), smashes nasties with a drumstick (`snare`), and dons a 3D hard hat to block falling nuisances (`hihat`).
- **Monophonic Melody → Builder Wamdag:** places springboards at `(runnerX, noteY)` on every note played. Right pitch on-beat matches the labeled dashed outline under the Runner's feet and bounces them safely; too high spawns an obstacle at the Runner's height (crash); too low spawns below their platform (misses the jump into a hazard); missed notes leave the outline empty.
- **Shared difficulty across modes:** `learn` (adaptive slowdown/simplification on flub) and `hardcore` (one flub restarts the current phrase).
- **Solo & co-op:** any instrument role without a human player is automatically played by the computer (audio + Wamdag animation).

## Scope

**In scope:**
- Shared `DifficultyMode` (`'learn' | 'hardcore'`) in `music-core` wired into `GameSession` (Traversal + Dash).
- `SongProject` eligibility filtering for Dash (any repo or user Studio song with drums + a monophonic synth track) plus 2 built-in Dash-ready `SongProject` songs added to `REPO_STUDIO_SONGS`.
- Deterministic Dash simulation engine (`src/game/dash/`) covering springboard `(runnerX, noteY)` placement, beat-locked arcs, drum encounters, AI auto-play for unstaffed roles, and `learn`/`hardcore` phrase handling.
- Parameterized pajama palette on `Wamdag3D` (mint Runner + contrasting Builder), 3D Runner props (kick pose, drumstick smash, 3D hard hat), and `DashStage3D` (`src/game/dash3d/`) built on the Three.js cel-shaded framework.
- `/dash` and `/dash/:songId` routing, dual-instrument MIDI + keyboard/dock input routing, Web Audio AI playback, and Dash HUD controls using `src/ui/` primitives.

**Out of scope:**
- Polyphonic/chord-based Dash blocks (Dash targets monophonic tracks only).
- Converting legacy `TRAVERSAL_SONGS` fixtures into `SongProject` (keep Traversal's existing songs working as-is; Dash filters `SongProject`s).
- Custom 3D level editor UI for Dash (Studio already edits `SongProject`s, which Dash picks up automatically).

## Execution rules

- All work happens on the `dash` branch. One plan, one branch, one commit per phase.
- Prefix every commit message with `dash: `.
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

Run before every commit:
- `pnpm lint`
- `pnpm build`
- `pnpm test`

## Phases

### Phase 1: Shared difficulty model and Dash song eligibility

- Add `DifficultyMode = 'learn' | 'hardcore'` in `src/music-core/policies.ts` (and export from `src/music-core/index.ts`).
- Wire `DifficultyMode` into `GameSession` (`src/game/gameSession.ts`): `learn` enables adaptive simplification/slowdown on flubs; `hardcore` restarts the current phrase on a single miss/flub.
- Create `src/song/dashEligibility.ts` to detect Dash-eligible `SongProject`s (at least one drum instrument with notes + at least one monophonic synth instrument with notes) and extract their drum + monophonic melody tracks and section slices.
- Add 2 built-in Dash-ready `SongProject` songs (escalating patterns with kick/snare/hi-hat + clear monophonic melodies) to `REPO_STUDIO_SONGS` in `src/song/library.ts` / `src/song/presets.ts`.
- Add unit tests for `DifficultyMode` behavior and `dashEligibility` filtering/extraction.
- **Done when:** `pnpm lint`, `pnpm build`, and `pnpm test` pass; both repo and user `SongProject`s with drums + monophonic synth are cleanly filtered and extracted.

### Phase 2: Dash simulation engine

- Create `src/game/dash/dashTypes.ts` and `src/game/dash/dashEngine.ts`:
  - Maps melody pitches to vertical elevation `Y`, computes beat-locked Runner trajectory arcs between prescribed melody notes, and generates corridor hazards (floor pits/spikes, ceiling spikes) around the safe path.
  - Manages upcoming dashed springboard outlines (with note labels like `C4`, `E4`, `G4`) and placed springboards.
  - Implements `(runnerX, noteY)` placement on every melody input:
    - Exact pitch in timing window → matches outline under Runner's feet, springs Runner onto safe arc.
    - Pitch too high → spawns block above Runner's Y → Runner crashes into block (flub).
    - Pitch too low → spawns block below Runner's Y → misses feet, Runner fails to jump into hazard (flub).
    - Missed prescribed note → Runner drops through empty outline (flub).
  - Implements drum encounters (`kick` → wall kick-down, `snare` → nasty drumstick smash, `hihat-closed`/`hihat-open` → falling nuisance hard-hat block) and Runner action/miss animations.
  - Supports role assignment (`drums: 'human' | 'ai'`, `melody: 'human' | 'ai'`) with AI auto-play firing on-beat events for any unstaffed role.
  - Applies `learn` (recoverable stumble + adaptive tempo/chunking) vs `hardcore` (immediate phrase restart on any flub).
- Add unit tests in `src/game/dash/dashEngine.test.ts` covering all springboard pitch cases, drum encounters, AI auto-play, and `hardcore` phrase restart.
- **Done when:** `pnpm lint`, `pnpm build`, and `pnpm test` pass with full simulation coverage.

### Phase 3: 3D Wamdag upgrades and Dash 3D stage

- Parameterize `Wamdag3D` (`src/game/traversal3d/wamdag3d.ts`) to accept an optional pajama palette (`WamdagPalette`) while preserving the default mint palette, plus add kick/smash/hard-hat animation hooks as needed.
- Create `src/game/dash3d/` (`dashRunner3d.ts`, `dashBuilder3d.ts`, `dashWorld3d.ts`, `dashStage3d.ts`, `index.ts`) built on `WebGLStageEngine`, `CelMaterialCache`, `TraversalCameraRig`, `SpriteLabelPool`, and `Wamdag3D`:
  - **Runner Wamdag** (mint) with kick animation, drumstick smash prop, and **3D hard hat** prop that snaps onto its head on hi-hat.
  - **Builder Wamdag** (contrasting coral/peach pajama palette) hovering ahead of the Runner and swooping in to slap springboards down on every note.
  - **3D Dash course:** floor/ceiling spikes, pits, kickable walls, smashable nasties, falling nuisances, labeled dashed springboard outlines, and solid springboards with bounce feedback.
- Add unit tests for `Wamdag3D` palette parameterization and Dash 3D coordinate mapping.
- **Done when:** `pnpm lint`, `pnpm build`, and `pnpm test` pass and `DashStage3D` renders the full 3D Dash scene cleanly.

### Phase 4: Routing, audio/input wiring, and Dash HUD

- Add `'dash'` to `ExperienceMode`, `/dash` and `/dash/:songId` to `src/app/routes.ts`, and `Dash` to the mode switcher in `src/app/JamSandbox.tsx`.
- Wire `DashSession` into `JamRuntime` (`src/app/jamRuntime.ts`) and `frameLoop.ts`:
  - Route MIDI + keyboard/on-screen drum and synth events to the human-assigned Dash role(s); auto-focus keyboard bindings on the active human role when playing solo.
  - Trigger Web Audio drum/synth sounds when AI plays an unstaffed role, alongside backing tracks and metronome.
  - Mount `DashStage3D` on the shared WebGL stage when in `dash` mode.
- Add Dash HUD controls using `src/ui/` primitives (`Select`, `SegmentedControl`, `Badge`):
  - Eligible song selector (populated from all repo + user `SongProject`s).
  - Role selectors for Drums (`Human` / `AI`) and Melody (`Human` / `AI`).
  - Shared Difficulty selector (`Learn` / `Hardcore`) surfaced in Dash and Traversal.
- Update route tests in `src/app/routes.test.ts`.
- **Done when:** `pnpm lint`, `pnpm build`, and `pnpm test` pass and Dash is playable end-to-end at `/dash` in solo (Drums or Melody), co-op, and Watch (AI+AI) modes.

## Obstacles

(None yet.)

## Found bugs

(None yet.)
