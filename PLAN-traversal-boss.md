# Plan: traversal-boss

## Goal

End Traversal Level 1 with an integrated side-scrolling boss encounter — **Claus the Mouse**, a cartoon house-drumming mouse seated at a drum kit on a rolling wheeled rig moving backwards ahead of the bunny. As Claus plays each call phrase, his drum hits visibly summon the obstacles (kick cracks the earth, snare summons a wall, hi-hat summons a rain cloud) that reach the player during the response, preceded by hi-hat rain-cloud foreshadowing at the end of Level 1 and paired with clickable section jumping on the progress bar.

## Scope

**In scope:**
- Boss metadata on `SongSection` and Traversal `call-response` sections.
- Level 1 updates:
  - Add a short `Storm Clouds` hi-hat foreshadowing group right before Claus.
  - Append **Claus the Mouse** boss sections at the end of Level 1: 3 increasingly tricky 1-bar phrases, 3 2-bar phrases, and a 4-bar climax phrase (house-flavored 4-on-the-floor kick, snare backbeats, and hi-hat patterns).
- Clickable section segments on `SongProgressTrack` (`jumpToSection`) so players and playtesters can jump directly to Claus or any section.
- Distinct drum-kit audio for Claus (`scheduleBossDrum`) in `WebAudioBackingEngine` + Traversal call-hit tracking in `GameSession`.
- Cartoon **Claus the Mouse** renderer on a rolling wheeled drum rig (`src/game/traversal/bossRig.ts`) with animated drum hits, obstacle-summon bursts, beat-gated obstacle reveal (`rawBeat >= callBeat`), and `LISTEN` / `YOUR TURN` phase cue.
- Update `docs/sonic-bloom-project-brief.md` with the Traversal boss design.

**Out of scope:**
- Bosses for Level 2 and Level 3 (future levels can reuse the same boss rig framework).
- Changes to the standalone Boss Echo mode (`Echo Sentinel`).
- Layer isolation on boss sections (boss phrases stay clean call-response tests and retry on miss).

## Execution rules

- All work happens on the `traversal-boss` branch. One plan, one branch, one commit per phase.
- Prefix every commit message with `traversal-boss: `.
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

### Phase 1: Boss section model, Claus the Mouse chart & Level 1 foreshadowing

- Add optional `boss?: { readonly id: 'claus'; readonly name: string; readonly subtitle: string }` to `SongSection` in `src/music-core/songCharts.ts`.
- Update `LEVEL_1_KICK_SNARE_SONG` in `src/music-core/traversalLevels.ts`:
  - Keep Groups 1–4 strictly kick & snare.
  - Add Group `5 · Storm Clouds` (2 short groove sections foreshadowing basic closed hi-hat rain clouds).
  - Append Group `6 · Boss: Claus` (7 `call-response` sections: 3 × 1-bar, 3 × 2-bar, 1 × 4-bar climax house patterns).
- Update `src/music-core/progression.test.ts` to verify Groups 1–4 stay kick & snare only, Group 5 introduces hi-hat foreshadowing, and Claus's 7 boss sections have the exact 1/1/1/2/2/2/4-bar call-response structure with matching echo notes.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 2: Clickable section jump on the progress bar

- Add `jumpToSection(sectionIndex: number)` to `SectionTracker` (`src/music-core/progression.ts`) and `GameSession` (`src/game/gameSession.ts`).
- Wire `onSelectSection` through `src/app/JamSandbox.tsx`, `src/app/GameHud.tsx`, and `src/app/SongProgressTrack.tsx` (plus button styling in `src/styles.css`) so clicking any progress segment jumps directly to that section.
- Add unit tests in `src/music-core/progression.test.ts` verifying `jumpToSection` resets section state and starts cleanly at the chosen section.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 3: Traversal boss drum audio & call-response runtime wiring

- Add `scheduleBossDrum({ voice, timeSec })` in `src/audio/backingEngine.ts` synthesizing a distinct, punchy house drum kit (kick, snare, closed hi-hat, etc.) for Claus's call hits.
- Update `GameSession` (`src/game/gameSession.ts`) to schedule `scheduleBossDrum` for `role === 'boss'` notes during Traversal runs and record recent boss hits (`bossHits` with voice + beat) so the renderer can animate drum strikes and summon effects.
- Add unit tests in `src/game/gameSession.test.ts` confirming Traversal schedules `scheduleBossDrum` on boss call beats and does not enter layer isolation on boss sections.
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 4: Claus the Mouse on a wheeled drum rig & beat-synced obstacle summoning

- Create `src/game/traversal/bossRig.ts` to render Claus the Mouse (cartoon mouse with big round ears, headphones, animated drumsticks) seated at a drum kit on a rolling wheeled rig moving backwards ahead of the hero, plus per-voice summon bursts (ground crack shockwave for kick, barrier wave for snare, rising rain cloud for hi-hat).
- Update `src/game/traversal/world.ts` and `src/game/traversal/overlays.ts`:
  - Render Claus on the right side of the canvas during boss sections (rolling in on approach).
  - Gate boss-section player obstacles so each obstacle appears once Claus plays its corresponding call beat (`rawBeat >= callBeat`) and reaches the hero on its response beat (`callBeat + phraseBeats`).
  - Show a clear `CLAUS'S CALL · LISTEN` / `YOUR TURN · ECHO!` indicator during boss sections.
- Add focused tests in `src/game/traversal/encounters.test.ts` verifying boss obstacle reveal timing (`callBeat` → `responseBeat`).
- Done when `pnpm lint && pnpm test && pnpm build` passes.

### Phase 5: Update project brief

- Update `docs/sonic-bloom-project-brief.md` to record Traversal boss encounters (rolling drum-rig boss call-and-response, Claus the Mouse, and pre-boss foreshadowing).
- Done when `pnpm lint && pnpm test && pnpm build` passes.

## Obstacles

*(None yet)*

## Found bugs

*(None yet)*
