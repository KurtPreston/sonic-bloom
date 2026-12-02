# Plan: wave-4-dash

## Goal

Make Traversal feel like Geometry Dash. The player is an animated cartoon bunny, and every drum note is a threat in that drum's color, arriving at the hero exactly on its beat:

- **Kick**: jump a chasm.
- **Snare**: punch through a cracked wall or enemy.
- **Hi-hat**: open an umbrella against a falling raindrop.
- **Crash**: raise a shield that destroys a homing missile.

Hitting the drum plays the action. Missing it plays a visible failure such as falling, bonking, getting soaked or being knocked back. The run keeps going, and the phrase gate still decides pass or retry.

## Scope

In:
- An extensible encounter model, so toms and ride can get their own threats later.
- On-beat arrival geometry for each encounter, with tests.
- A procedural bunny hero with an idle run cycle, action animations and miss reactions.
- Obstacle art for kick, snare, hat and crash.
- A distinct drum color palette.
- A crash lesson in the First Groove curriculum.

Out:
- Harmony chords as platforms. Chasms only for now; chords stay as ground color.
- Tom and ride encounters.
- Hero selection, sprite or image art, and Boss Echo changes.

## Execution rules

- All work happens on the `wave-4-dash` branch. One plan, one branch, one commit per phase.
- Prefix every commit message with `wave-4-dash: `.
- For each phase: implement only its scope, run validation, fix failures, commit.
- Work around small obstacles and log them under Obstacles. Stop only if a fundamental assumption is wrong or a finding reshapes the effort.
- Log existing bugs found along the way under Found bugs. Fold in fixes that belong to this effort, save small unrelated fixes for their own branches, and leave nuanced ones unfixed for discussion.
- Keep expression separate from judgment. The hero acts immediately on input, and only judged outcomes (hit or miss) decide success or failure animations.
- After the last phase: update docs and commit, delete this file and commit. The repository has no remote yet, so instead of opening a pull request, report the branch for a fast-forward merge after the P4 playtest. Fix each small unrelated bug on its own branch from `main`, then report results with every obstacle and workaround, every bug found and how it was handled, and how the user can try the changes.

## Validation

`pnpm test && pnpm lint && pnpm build` (the build runs `tsc`). For rendering phases, also take a headless screenshot of Traversal mid-run and inspect it.

## Phases

### Phase 1: Split the Traversal renderer and runner state (pure move)

- Move `src/game/traversalRenderer.ts` into `src/game/traversal/`: background and grid, terrain and notes, section gate, runner, callouts and banner. Re-export from the original module paths so importers don't change.
- Move the runner animation fields (`runnerJumpAgeSec`, `snareSlashAgeSec`, `runnerShieldGlow`) and their tick logic out of `gameSession.ts` into `src/game/traversal/heroState.ts`. Keep behavior identical.
- Add Wave 4 nodes (D1–D5, P4) to `docs/dag.yaml`.
- Done when there is no behavior change and validation passes.

### Phase 2: Distinct drum palette

- Recolor `DRUM_VOICE_BY_ID` in `src/music-core/events.ts` so every voice has a clearly distinct hue. Today crash amber is close to snare yellow, and ride, open hat and closed hat are all cyan-ish.
- Kick, snare, closed hat and crash must read as four obviously different colors, since obstacles inherit them.
- Done when lane buttons, the monitor and the canvas all pick up the new colors, and validation passes.

### Phase 3: Encounter model with on-beat arrival

- Add `src/game/traversal/encounters.ts`, a table that maps each drum voice to an encounter kind (`chasm`, `wall`, `raindrop`, `missile`), with room for toms and ride later.
- Add `encounterPose({ kind, beatsUntil, ... })`, which returns position, scale and phase. At `beatsUntil = 0` each kind is exactly at its contact point:
  - Chasm edge under the hero's feet.
  - Wall face at the hero's fist.
  - Raindrop at the umbrella or head height.
  - Missile at the shield radius.
- Raindrops fall from the ceiling and missiles home in on a curve from off-screen.
- Add `heroState` reactions with timestamps, driven by judged hits and misses per voice: `jump`, `punch`, `umbrella`, `shield`, `fall`, `bonk`, `soaked`, `knockback`. Size the jump airtime so back-to-back kicks half a beat apart still land.
- Unit-test the contact pose at the beat for every kind, the approach direction before the beat, and the reaction triggering on hit and miss.

### Phase 4: Animated bunny hero

- Add `src/game/traversal/hero.ts`, which draws a procedural cartoon bunny. It has a round body, long ears with follow-through, eyes that blink, a mouth, a run cycle and squash-and-stretch. Its palette is neutral (cream or lavender) so it never clashes with drum colors.
- Actions: a jump arc tucked over the chasm, a punch with the fist forward, an umbrella opening above the head in the hat color, and a shield bubble in the crash color.
- Miss reactions: falling into the chasm and popping back up, bonking with dizzy stars, getting soaked (drip particles and a droopy-ear frown), and being knocked back with a blink.
- Replace the diamond runner. Done when the screenshot shows the bunny running and the reactions are visible in a scripted run.

### Phase 5: Obstacle art

- Replace kick pads, snare diamonds and hat orbs with encounters drawn through `encounterPose`:
  - Kick: a gap in the ground with a glowing edge in the kick color.
  - Snare: a cracked wall or blob enemy in the snare color that shatters on a hit.
  - Hi-hat: a raindrop in the hat color that falls and splashes off the umbrella on a hit.
  - Crash: a homing missile with a trail in the crash color that bursts on the shield.
- Keep the gate, banners, chord ground colors and preview slices.
- Done when the screenshot shows each obstacle type and validation passes.

### Phase 6: Crash lesson

- Add lesson 5 to First Groove:
  - 5a: crash alone on each downbeat.
  - 5b: crash with kick.
  - 5c: full groove with crash on 1.
  - 5d: a 4-bar finale with a crash at the top of each 4 bars.
- Keep the "at most one new voice per step" test passing, and extend it to cover crash.
- Confirm that crash input from the keyboard (Q) and MIDI is judged.

## Obstacles

- Extracting the gate renderer hit a slicing off-by-one; the gate now takes an explicit `width`.
- `heroState.ts` was lost mid-phase and had to be recreated.
- Early-but-good kicks clipped the chasm edge; narrowed the chasm from 0.3 to 0.22 beats.
- A missed kick is judged after the chasm passes, so the fall reaction drifts back with the scroll to land in the pit.
- Going from crash + kick straight to the full groove adds snare and hat at once, which breaks the one-new-voice rule. Added 5c Crash + Kick + Snare, so the lesson runs 5a to 5e.

## Found bugs
