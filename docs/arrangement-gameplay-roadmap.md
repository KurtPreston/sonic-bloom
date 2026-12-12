# Arrangement-Driven Gameplay & Multi-Instrument Roadmap

**Status:** Living design roadmap  
**Related:** [`docs/sonic-bloom-project-brief.md`](sonic-bloom-project-brief.md), [`docs/best-practices.md`](best-practices.md)

This document captures the design direction for evolving Sonic Bloom from a drum-focused prototype into a multi-instrument, arrangement-driven game and practice engine—where **the visual expression, gameplay mechanics, and music played by every instrument derive from the same arrangement**.

---

## 1. Product Horizons & Playtest North Stars

### Near-Term Goals
1. **Polyphonic Practice & Sheet Music Mode**
   - Support reading sheet music directly (grand staff / treble + bass clef) as a first-class play mode.
   - Help players genuinely master a piece through a **dynamic adaptive mastery engine** that adjusts difficulty on the fly (see §5): isolate left hand → right hand → both hands; slow tempo and/or split phrases into shorter chunks (e.g., 1 measure) when struggling; progressively restore phrase length, tempo, and combined hands.
   - Trial this mode on **two real imported pieces** (one for parent, one for child), stored in a dedicated **`levels` data store** separate from Studio’s built-in song presets.
2. **Android Tablet Level Designer**
   - Make level creation fun, responsive, and accessible enough on an Android tablet that a kid chooses Sonic Bloom’s level designer over Geometry Dash’s.
3. **Magnetic Drum Level**
   - Craft a drum level fun enough that a kid actively asks to play it.

### Shortly After
4. **Parent + Kid Co-op Level**
   - A playable level built for two players together—combining **solo spotlight sections** (e.g., drum solo, keyboard solo) with **cooperative sections** where both players work toward a shared goal.

### Longer-Term Horizon
5. **Live Band Rehearsal (Audio-to-MIDI)**
   - Practice charts together with a live band by mic’ing instruments and converting live audio streams into MIDI / `PerformanceEvent` input. Because `PerformanceEventBus` decouples input sources from judgment and rendering, audio-to-MIDI can eventually plug in as another input adapter without changing gameplay or scoring.

---

## 2. Core Architectural Principle: One Arrangement → Many Projections

Today, `SongProject` (`src/song/types.ts`) already models multi-instrument arrangements (drums, synths, chord lane, phase lane, controller automation), while `compileSongToChart` (`src/song/compiler.ts`) currently discards everything except player drum notes.

The target architecture treats the arrangement as the single source of truth for **four projections**:
1. **Audio playback** (backing + live instrument synthesis)
2. **Ambient visual expression** (`SongVisualFeed`, driven by non-playing instruments and patch/LFO automation)
3. **Sheet music / notation view** (direct reading & practice mode)
4. **Gameplay entities** (obstacles, enemies, platforms, missiles, bosses)

### Path to Bidirectional Authoring (Level ↔ Arrangement)
Right now, arrangements are authored musically and compiled into levels. To eventually support the reverse—**designing a game level that precisely maps to a musical arrangement**—every gameplay entity should be a **lossless projection of musical coordinates**:

| Musical Property | Gameplay Projection |
| --- | --- |
| `beat` | Scroll X-position, descent arrival time, or strike window |
| `voice` / `midiNote` (or scale degree) | Action type, vertical belt lane, elevation, or X-axis aim |
| `durationBeats` | Platform length, shield/armor hold, or sustained beam/grapple |
| `velocity` / `accent` | Entity size, knockback, elite status, or luminosity |
| `AvSynthPatch` + controller clips | Material, color palette, and visual motif |

When a level entity *is* a view over `(beat, voice/midiNote, durationBeats, velocity, instrumentId)` rather than a disconnected copy, dragging a platform up literally transposes a note, stretching a barrier extends `durationBeats`, and placing a synchronized enemy formation writes a chord.

---

## 3. Three Instrument Performance Classes

Different instruments afford different mechanics and judgment rules. Instruments should declare a **performance class**:

| Class | Examples | Musical Characteristics | Natural Gameplay Affordances |
| --- | --- | --- | --- |
| `drums` | Electronic kit, pads | Unpitched discrete voices; simultaneous limb hits; rhythmic subdivisions | Impulses, locomotion (jump/dash/smash), parries, brawler combos, AoE shockwaves |
| `monophonic` | Bass, lead synth, melody | Single-line pitch contour, onset, and sustain duration | Lane targeting, elevation surfing, shield/barrier cutters, turret aiming, dash attacks |
| `polyphonic` | Piano, keys, pads | Simultaneous voicings/chords, arpeggios, sustained holds, left/right hand parts | Multi-node structures/bridges, enemy formations, wide-area shields, grand-staff reading |

Polyphonic instruments should also support optional **hand / part tagging** (e.g., `hand: 'left' | 'right'` or named sub-parts) on notes so practice modes can cleanly isolate hands without fragile runtime heuristics.

---

## 4. Per-Phase Casting & Mode System

Rather than a global `role: 'player' | 'backing'` on each instrument, each `PhaseBlock` in the arrangement’s phase lane should declare:
- **Gameplay mode** (e.g., `sheet-music`, `platformer`, `call-response`, `beat-em-up`, `missile-defense`).
- **Casting** (which tracks are **Active Players** in a mode role, and which are **Ambient / World**).

Any track not cast as an active player in a phase automatically plays as backing audio and drives background visuals via `SongVisualFeed`. This lets a single arrangement flow naturally through:
- *Drums Solo* (Platformer) → *Piano Solo* (Sheet Music or Constellation) → *Full Ensemble Duet* (Beat ’Em Up or Missile Defense).

---

## 5. Unified 3-Axis Adaptive Mastery Engine

Traversal currently implements a 1-axis scaffold in `src/music-core/layerIsolation.ts` and `src/music-core/progression.ts` (isolating drum voice subsets after repeated failures). Generalizing this into a **3-axis adaptive mastery loop** improves Traversal and directly powers Sheet Music / polyphonic practice:

1. **Part / Layer Isolation**
   - *Drums:* voice subsets (`kick` → `kick + snare` → `hi-hat` → full kit).
   - *Polyphonic / Piano:* hands/parts (`left hand` → `right hand` → `both hands`).
2. **Phrase Chunking**
   - If a player still struggles on an isolated part, split a multi-measure phrase (e.g., 2 measures) into smaller chunks (e.g., measure 1 → measure 2 → full phrase).
3. **Tempo Scaling**
   - Step BPM down between attempts (preserving internal pulse inside each phrase) until the player succeeds, then ramp tempo back up toward target BPM as each step passes.

**Progression rule:** Verify mastery of the simplified step before reintroducing one variable at a time (longer phrase, faster tempo, or combined hands/limbs).

---

## 6. Genre-Disguised Gameplay Modes & Co-op Patterns

Sonic Bloom is a rhythm game at heart, but disguising rhythm mechanics as other genres keeps performance playful and readable:

### Sheet Music / Practice Mode
- Direct grand-staff reading with real-time visual feedback on performed notes, timing/pitch accuracy, and automatic 3-axis adaptive scaffolding.

### Platformer / Traversal (Drums, or Asymmetric Co-op)
- **Drums:** Kick = jump/boost, snare = smash/dash, toms/cymbals = aerials/stunts.
- **Co-op extensions:** Keys materialize platforms (`durationBeats` = platform length); bass clears terrain barriers.
- **Avoiding unfair co-op failure:** Use the *dormant vs. awakened* metaphor—a missed platform or barrier leaves a flickering/weak hazard that costs shared bloom/energy (or causes a recoverable stumble) rather than unfairly instant-killing another player, reserving strict failure for Challenge mode.

### Side-Scrolling Beat ’Em Up (Solo or Co-op)
- Classic 2.5D belt-scrolling street with depth lanes, wave locks (`GO! →`), combos, and boss duels.
- **Beat** = enemy strike/counter window; **duration** = armored brute / shield hold; **accent** = heavy finisher; **phases** = street waves.
- **Hero archetypes:**
  - *Drums (Brawler):* kick = lunge/slam, snare = punch/parry, hi-hat = jabs, toms = combo chains, crash = AoE finisher.
  - *Monophonic (Bass = Bruiser, Lead = Dash-Blade):* pitch maps to vertical belt lane; melodic runs become dashing multi-lane slashes; sustained notes grapple or break guards.
  - *Polyphonic (Keys = Mage / Tactician):* chords spawn synchronized enemy formations cleared by playing the voicing; arpeggios fire chain-lightning; sustained chords raise party shields.
- **Co-op clarity:** Every player controls their own hero on the same street against color-coded enemies, plus team-up bosses (e.g., bass breaks guard → keys shatter barrier → drums land the finisher).

### Missile Command / Turret Defense (Solo or Co-op)
- **X-axis maps to pitch** (low notes left → high notes right, mirroring a keyboard).
- Incoming threats descend on exact beats toward the base; each player’s instrument owns color-coded threats (e.g., bass = heavy low meteors, lead/keys = high prisms or chord salvos, drums = shockwaves/bunker shields).
- Any missed threat damages the shared city/bloom bar, making per-player accountability immediate and unambiguous.

### Call-and-Response / Boss Duels
- Spotlight relay and back-and-forth duels where the boss calls a phrase (drum groove, melodic riff, or chord motif) and the player(s) echo it back.

---

## 7. Open Design Questions to Playtest

- **Pitch-to-space mapping:** An 88-key range is too many visual lanes. Playtest mapping strategies—active song pitch range, octave-folded scale degrees relative to `chordLane`, or register zones—so modes feel great on both a 1-octave controller and a full piano.
- **Sustain / duration grading:** Decide when to grade note-off / hold duration vs. onset-only (especially with sustain pedal CC64).
- **Chord-roll tolerance:** Tune the simultaneous onset window (~40–60ms) so natural, slightly rolled chords register cleanly.
- **Adaptive pacing:** Tune failure/success thresholds across parts, chunking, and tempo so scaffolding feels encouraging rather than intrusive.
- **Levels data store & import format:** Choose the clean import pipeline (MIDI and/or MusicXML) and schema for the dedicated `levels` store holding the two trial pieces.

---

## 8. Phased Technical Roadmap

### Phase 1 — Foundation *(Landed)*
Make the core contracts multi-instrument-ready without over-building premature UI or modes:
1. **Instrument Class, Hand/Part Tagging & Phase Casting (`src/song/types.ts`, `src/song/compiler.ts`):**
   - `performanceClass` (`drums | monophonic | polyphonic`) on `SongInstrument`, optional `part` tags on pitched notes, per-phase casting on `PhaseBlock`, and lossless `instrumentStreams` on `SongSection`.
2. **Pitched & Polyphonic Judgment (`src/music-core/pitchedJudgment.ts`):**
   - Headless monophonic pitched and polyphonic chord-cluster matchers alongside `OnsetJudge`, with chord-roll tolerance and hand/part filtering.
3. **3-Axis Adaptive Scaffolding (`src/music-core/layerIsolation.ts`, `src/music-core/progression.ts`):**
   - Part/hand isolation, phrase chunking, and tempo scaling across drums and pitched instruments, unified under shared `DifficultyMode` (`learn` | `hardcore`) in `src/music-core/policies.ts`.

### Phase 2 — Polyphonic Sheet-Music Practice, `levels` Plugin Store & Dash Co-op *(Landed — Playtesting)*
- **Plugin `levels` registry (`src/levels/`):** Built-in original packs (Sheet Music + Studio/Gameplay arrangements), MusicXML/MXL importer, and external level-pack registration so private/copyrighted scores stay out of the main repo.
- **Sheet Music Practice (`/practice`):** Grand-staff notation renderer (`src/visual/grandStaff/`), headless `SheetMusicSession`, 3-axis adaptive mastery + shared `Learn` / `Hardcore` difficulty, and Web MIDI + keyboard input.
- **Dash 3D Co-op Platformer (`/dash`):** Drums (Runner Wamdag) + monophonic melody (Builder Wamdag springboards) built on the shared Three.js cel-shaded framework (`src/game/traversal3d/`, `src/game/dash3d/`), with AI auto-play for any unstaffed role and capability-filtered `SongProject` loading from `src/levels/`.

### Phase 3 — Massager Tools, Magnetic Drum Level & Android Tablet Level Designer
- Add in-app Sheet Music massaging tools (phase splits, LH voicing choices, hand-split overrides) based on playtest findings.
- Polish a standout drum level and iterate on `StudioTabletWorkspace` touch workflows until creating levels on an Android tablet feels effortless and fun.

### Phase 4 — Shared `GameplayMode` Contract & Mid-Song Mode Switching
- Formalize a shared `GameplayMode` contract across Traversal, Dash, and Practice so `PhaseBlock`s can switch modes and active instruments mid-song on the unified 3D/HUD runtime.

### Phase 5 — Multi-Device Co-op MIDI Routing & Bidirectional Authoring
- Per-device / per-channel MIDI assignment when two pitched controllers or multiple players share one machine (extending Dash's out-of-the-box drum + keyboard co-op).
- Level-view editing that writes back directly to `SongProject` clips.
- Long-term exploration: Audio-to-MIDI input adapter for live band rehearsal.
