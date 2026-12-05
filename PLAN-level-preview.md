# Plan: level-preview

## Goal

Make each synth instrument's AV visuals part of a Studio level. Studio songs
played as Traversal levels render their synth visuals as the level's
background, and the Studio gets a Game Preview panel showing the level
(hero autoplaying through obstacles over the synth backdrop) in sync with
audition playback. The Studio's panels become a dockable layout so the
Arrangement, Rack, Clip Editor, Clip Library, and Game Preview can be
rearranged.

## Scope

In:

- Time-accurate synth visuals for scheduled (lookahead) song notes, one
  visual layer per synth instrument using that instrument's patch and
  controller-evaluated overrides, composited onto one stage.
- Synth stage as the Traversal background when playing a Studio song.
- A silent, autoplaying preview `GameSession` that follows the audition
  playhead on the **arrangement timeline** (full song, seeks, and placed-clip
  loops, which preview the game for that region).
- Dockview-based Studio layout: draggable panel tabs between regions,
  resizable splitters, layout persisted in `localStorage`, plus a reset.

Out:

- Making visuals affect gameplay (obstacles, platforms) — later work.
- Synth visuals for built-in Traversal levels (they have no synth lanes).
- Changing in-game call-and-response timing.

## Execution rules

- All work happens on the `level-preview` branch. One plan, one branch, one commit per phase.
- Prefix every commit message with `level-preview: `.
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

`pnpm test && pnpm lint && pnpm build` (build runs `tsc --noEmit`).

## Phases

### Phase 1: Extract the frame loop from JamSandbox

`src/app/JamSandbox.tsx` is ~1060 lines. Pure move, no behavior change: move
the 60fps step/render loop body (stage stepping, canvas sizing, per-mode
rendering, kit dock rendering) into `src/app/frameLoop.ts`, taking an explicit
context object (runtime, canvas refs, React setters). Done when the app
behaves identically and validation passes.

### Phase 2: Scheduled synth visual feed and multi-instrument stage

- `src/song/visualFeed.ts`: `SongVisualFeed` holding one `AvSynthVisualState`
  per synth instrument plus a queue of timed note-on/note-off visual events
  keyed by audio time. `step({ audioNowSec, dtSec })` releases due events into
  the right layer and steps each layer with that instrument's current
  (controller-evaluated) patch. `clear()` on stop/seek.
- `SongPlaybackEngine.scheduleSynthNote` enqueues visual events alongside
  audio for both audition and Traversal scheduling.
- `src/synth/visualRenderer.ts`: split `renderAvSynthStage` into a backdrop
  pass and a note-layer pass, and add `renderSongSynthStage` that draws one
  backdrop (from the loudest/first audible layer) and every instrument's note
  layer with its own patch.
- Unit tests: events fire at the right audio time, note-offs release, `clear()`
  empties layers.

### Phase 3: Synth stage as the Traversal background

- `renderTraversalWorld` accepts an optional backdrop renderer; when given, it
  draws the backdrop and a translucent sky instead of the opaque gradient so
  ground, obstacles, hero, and HUD stay readable.
- The frame loop steps the feed and passes the synth backdrop when
  `game.isCustomSongActive()`.
- Make the Traversal camera state per call site (passed in) instead of a
  module-level singleton, so the Phase 5 preview canvas doesn't fight the
  main canvas's smoothing.

### Phase 4: Silent autoplaying preview session

- `GameSession` takes a backing interface instead of the concrete engine;
  add a silent no-op backing for previews.
- `BeatTransport.startAtBeat(audioTimeSec, beat)` and a tracker seek so a
  session can start mid-song with earlier notes already resolved.
- `compileSongToPreviewChart(project, { startMeasure, lengthMeasures })`:
  arrangement-timed chart. Gaps between phases become empty interlude
  sections; call-and-response phases play once (boss present, hero echoes the
  phase's notes in place — see Open questions).
- `src/song/levelPreview.ts`: `LevelPreview` owning the preview session and an
  autoplayer that feeds perfect synthetic hits at expected times (no drum
  audio). `sync({ arrangementBeat, loop })` restarts on seek or loop wrap and
  otherwise runs freely on the shared clock.
- Unit tests for the preview chart (gaps, region slicing, call-response) and
  autoplay hitting every expected note.

### Phase 5: Dockview Studio layout

- Add `dockview`. Refactor `StudioView` into panel components: Clip Library,
  Arrangement, Rack, Clip Editor, and a placeholder Game Preview.
- Default layout: Library left, Arrangement and Rack as tabs in the center,
  Game Preview right, Clip Editor bottom. Drag tabs between groups, resize
  splitters; persist layout to `localStorage` with a "Reset layout" toolbar
  button.
- Dark theme to match the Studio; keep keyboard shortcuts and the toolbar.
  Replace the custom Arrangement/Rack tab bar with dockview tabs.

### Phase 6: Game Preview panel

- Preview canvas renders `LevelPreview` over the synth backdrop, scaled to
  the panel. Driven from the frame loop while auditioning (full arrangement,
  seek, and placed-clip loops); idle shows the level at the playhead.
- Library-clip (unplaced) loops show the synth stage only.

## Decisions

- The arrangement plays literally as a song; the preview follows it exactly
  (call-and-response phases play once, hero echoes in place). In-game, a
  section may run longer (call then echo, retries) — that stays as is.

## Obstacles

- When Studio is idle, the Game Preview panel shows only the synth stage instead of the level at the playhead. Rendering a paused level needs a session seek that doesn't exist yet; the level appears as soon as playback starts.

## Found bugs
