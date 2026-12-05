# Plan: perf

## Goal

Fix low framerate on low-powered tablets and lay the foundation for Sonic Bloom's long-term cel-shaded 3D visual direction by:

1. Eliminating the worst Canvas 2D / CSS / React bottlenecks across the app.
2. Migrating Traversal mode to a GPU-accelerated, cel-shaded **Three.js** WebGL renderer with a reusable camera rig supporting smooth 2D side-scroller ↔ 3/4 ↔ overhead transitions.
3. Moving Traversal's in-world labels to cached sprite textures and banners to a lightweight HTML overlay.

## Scope

**In scope:**

- React, CSS, and Canvas 2D perf fixes across the shared frame loop, `JamSandbox`, `styles.css`, `spatialCues.ts`, and `synth/visualRenderer.ts`.
- New `src/game/traversal3d/` Three.js cel-shaded 3D engine (renderer lifecycle, `MeshToonMaterial` + outline helpers, camera rig with smooth presets, cached sprite label pool).
- Full Traversal mode migration to Three.js: chord terrain, beat grid/ruler, section gate, bunny hero + drum props, all encounters (chasm, wall/blob, raindrop/cloud, missile, generic), Claus & Boots rolling boss rigs, defeat sequence, and judgment callouts.
- HTML overlay component for Traversal boss-phase and phrase-outcome banners.
- Demo camera transitions (boss entrance / victory tilt + HUD camera-angle toggle: `2D Side`, `3/4`, `Overhead`) and optional frame-time readout for tablet testing.

**Out of scope:**

- Migrating `Jam`, `Boss Echo`, `Synth Lab`, `Studio` preview, or the bottom `Spatial Kit` dock to Three.js (they receive the Phase 1 Canvas 2D / React / CSS optimizations and remain 2D for now).
- Web Workers or WASM (not bottlenecks).
- Changing gameplay mechanics, timing judgment, or audio synthesis.

## Execution rules

- All work happens on the `perf` branch. One plan, one branch, one commit per phase.
- Prefix every commit message with `perf: `.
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
pnpm test && pnpm lint && pnpm build
```

## Phases

### Phase 1: Quick React, CSS, & Canvas 2D perf wins

Eliminate immediate CPU/compositor bottlenecks across all modes and establish a clean frame-timing baseline.

- Remove `backdrop-filter: blur(...)` from overlays/pills in `src/styles.css`.
- Decouple `JamSandbox.tsx` from per-hit React re-renders (`setLastEvent` / `setHitCount` only trigger updates when needed, e.g., when the Setup drawer or dormant prompt is visible).
- Cache canvas sizes via `ResizeObserver` instead of per-frame `getBoundingClientRect()` in `src/app/frameLoop.ts`, and cap DPR sensibly for low-powered devices.
- Remove `ctx.shadowBlur` from `src/synth/visualRenderer.ts` (replace with cheap layered strokes/fills) and `src/game/traversal/obstacles.ts`.
- Cache the static pad layer of `src/game/spatialCues.ts` on an offscreen canvas so per-frame drawing only renders dynamic cue rings and hit pulses.
- Add a compact optional FPS/frame-time pill in the Setup drawer / HUD for tablet verification.
- **Done when:** All modes render cleanly with zero `shadowBlur` or `backdrop-filter` over live canvases, no per-frame `getBoundingClientRect()`, and `pnpm test && pnpm lint && pnpm build` pass.

### Phase 2: Three.js WebGL core, cel-shaded material kit, & camera rig

Install `three` and `@types/three`, and build the reusable Three.js foundation under `src/game/traversal3d/`.

- `src/game/traversal3d/celMaterial.ts`: Shared 3-step nearest-filtered `DataTexture` toon gradient map, `MeshToonMaterial` cache, and crisp cel-shaded ink outline helper (inverted-hull `BackSide` or `EdgesGeometry`).
- `src/game/traversal3d/cameraRig.ts`: Reusable camera rig supporting smooth damped transitions between `side` (2D side-scroller framing aligned with beat-to-world coordinates), `angled` (3/4 perspective), and `overhead` presets. Includes unit tests in `src/game/traversal3d/cameraRig.test.ts`.
- `src/game/traversal3d/spriteLabels.ts`: Cached offscreen-canvas texture & `THREE.Sprite` pool for crisp beat ruler digits, chord symbols, obstacle tags, and callouts without per-frame text rasterization.
- `src/game/traversal3d/engine.ts`: Managed `THREE.WebGLRenderer` wrapper (tablet-friendly DPR cap, `ResizeObserver` sizing, context-loss listener, clean disposal).
- **Done when:** Core modules and unit tests pass `pnpm test && pnpm lint && pnpm build`.

### Phase 3: Cel-shaded 3D Traversal world, hero, & stage wiring

Render Traversal's core scene in Three.js and wire it into `JamSandbox` + `frameLoop`.

- `src/game/traversal3d/world3d.ts`: Cel-shaded 3D chord-colored ground track, scrolling beat grid & illuminated downbeat pillars, cached beat ruler sprites, glowing Section Gate arch, and energy-reactive sky lighting (with custom-song synth energy modulation).
- `src/game/traversal3d/hero3d.ts`: Cel-shaded 3D bunny runner (ears, head, body, paws, tail, ink outlines) driven by `HeroState`, plus 3D props (boxing glove punch, scalloped umbrella canopy + stick for closed/open hi-hat, crash shield).
- `src/game/traversal3d/traversalStage3d.ts`: Top-level scene coordinator exposing `render({ session, rawBeat, dtSec, cameraPreset })` and `dispose()`.
- Wire `Traversal` mode in `src/app/JamSandbox.tsx` and `src/app/frameLoop.ts` to mount and render via the Three.js WebGL canvas (with automatic fallback to Canvas 2D if WebGL initialization fails).
- **Done when:** Traversal mode renders the 3D world, hero, props, and gate cleanly at 60fps, and validation passes.

### Phase 4: Cel-shaded 3D encounters, obstacles, & effects

Port every Traversal obstacle and feedback effect to pooled cel-shaded 3D meshes.

- `src/game/traversal3d/obstacles3d.ts`: Object-pooled cel-shaded 3D meshes for:
  - **Chasm** (kick): Recessed dark pit cut with glowing cel-shaded rim bars.
  - **Wall / Blob** (snare): Cracked 3D brick wall & bouncing angry 3D blob + pooled flying debris cubes on shatter/miss.
  - **Raindrop / Cloud** (hi-hat): Puffy 3D cloud arcing from boss hi-hat origin with wind streaks, falling 3D teardrop, and umbrella splash droplets.
  - **Missile** (crash): Homing 3D missile with exhaust trail puffs and shield-impact starburst.
  - **Generic note** (toms/ride): Floating cel-shaded orb.
  - Obstacle beat-tag sprites (`1`, `2+`, etc.) and floating judgment callout sprites (`PERFECT`, `GOOD`, `MISS`).
- **Done when:** All Traversal songs (Level 1, Level 2, custom Studio levels) render every encounter cleanly in 3D with zero per-frame geometry/material leaks, and validation passes.

### Phase 5: Cel-shaded 3D boss rigs, HTML banners, & camera transitions

Complete the Traversal 3D migration with bosses, crisp DOM banners, and interactive camera transitions.

- `src/game/traversal3d/bossRig3d.ts`: Rolling wheeled cel-shaded 3D rig with spinning spoked wheels, 3D house drum kit (`4/4` / `CATS` kick badge, snare, hi-hat synced to cloud launch origin, summon shockwave rings), cel-shaded 3D **Claus the Mouse** and **Boots the Cat** characters, nameplate sprite, and defeat starburst/flying-parts sequence.
- `src/app/TraversalBanners.tsx`: Lightweight HTML/CSS overlay for Traversal's boss-phase cue pill (`LISTEN` / `YOUR TURN`) and phrase-outcome banner (`PASS` / `RETRY` / `FOCUS MODE` / `SONG COMPLETE`).
- Wire `cameraRig` demo transitions: subtle automatic 3/4 tilt during boss entrance & victory cruise, plus a compact camera-angle selector (`Side`, `3/4`, `Overhead`) in `GameHud.tsx` for Traversal mode.
- **Done when:** Full Traversal gameplay (including Boots and Claus boss battles, banners, and camera transitions) works end-to-end in Three.js, and validation passes.

## Obstacles

(None yet.)

## Found bugs

(None yet.)
