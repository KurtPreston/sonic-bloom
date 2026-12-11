# Sonic Bloom

> **You build worlds. Music brings them to life.**
>
> The creator designs a dormant world, and playing an instrument brings it to life.

**Status:** Working title / pre-prototype design brief  
**Audience:** Developer and coding agents  
**Related:** [`docs/arrangement-gameplay-roadmap.md`](arrangement-gameplay-roadmap.md) — multi-instrument gameplay modes, 3-axis adaptive mastery, and phased roadmap  
**Purpose:** Preserve the product vision, design hypotheses, technical direction, and proposed development DAG. This is a living brief, not a frozen implementation specification.

## 1. Product vision

Sonic Bloom is a game engine for playable musical compositions, initially focused on electronic drums and eventually piano and other instruments. It combines the mastery, creative ownership, and community of Geometry Dash with real instrumental performance and music composition.

The north star is to make playing and practicing an instrument as intrinsically compelling as playing Geometry Dash. The objective is not to make prescribed practice more tolerable with badges and points. It is to create a game that people would choose to play for entertainment, in which the skills acquired through focused repetition transfer to actual musicianship.

The first audience is a child who enjoys Geometry Dash, especially its level editor and community, and who plays drums and piano. The parent also plays piano and would like to use the game for practicing real compositions and eventually playing cooperatively with the child. The eventual audience can extend from beginning musicians to advanced players and composers.

### Goals

- Teach real drum fundamentals: pulse, subdivisions, basic grooves, fills, accents, syncopation, and limb independence.
- Make level creation a first-class activity, itself teaching composition, arrangement, and musical form.
- Accept real MIDI instruments; support alternative inputs for previews, accessibility, and experimentation.
- Present prompts in a way that maps to the physical layout of the intended instrument, rather than forcing all instruments into generic note lanes.
- Make the world visually engaging, reactive, and tightly coupled to sound.
- Make authoring a level equivalent to authoring or arranging a piece of music.
- Support imported MIDI compositions as playable levels and adaptive practice material.
- Eventually support cooperative ensemble performance, with complementary musical and gameplay roles.
- Eventually support sharing, remixing, discovery, and instrument-specific verification of community levels.

### Principles

1. **The level is the score; the score is the level.** The music is the authoritative source for the generated world and its performance requirements.
2. **Every note should do something; correct notes should do something particularly useful.** Expression and judgment are separate concerns.
3. **The physical instrument is the richest gameplay experience.** Touch and computer-keyboard playtesting are useful, but should not displace real musical performance.
4. **Every meaningful investment of effort in the game should have a meaningful musical counterpart.** Not every moment must be educational; spectacle, humor, decoration, and exploration have value too.
5. **Music brings dormant worlds to life.** This is the central metaphor, not merely a visual theme.
6. **Test fun before scaling features.** Prioritize playtests and disposable experiments over building elaborate systems around unvalidated gameplay.
7. **Web-first, not web-only.** Preserve the ability to move to native wrappers or additional platforms when justified.
8. **Challenge at the edge of ability, never punish.** Missing everything or failing repeatedly is not fun. Automatically simplify to keep the player in a productive flow state and making progress, and treat repeated backoffs in playtesting as a signal of an unintended difficulty spike in level design.

## 2. Core experience and motivational loops

Geometry Dash offers a useful model: immediate retries, visible progress through a fixed challenge, precise timing, a high skill ceiling, difficulty as prestige, aesthetic payoff, creative ownership, and an active level-building community. The analogous musical skills include timing, memorization, motor coordination, expressive control, composition, and arrangement.

| Loop | Typical activity | Musical counterpart |
| --- | --- | --- |
| Mastery | Attempt, fail, retry, improve, succeed | Deliberate instrumental practice |
| Creation | Compose/build, preview, revise, verify | Composition and arrangement |
| Community | Share, discover, remix, challenge, collaborate | Musical taste, identity, and ensemble skills |

A player might spend substantial time rehearsing a short passage because they want to beat a level, or create a complex arrangement because they want others to experience it. Prefer voluntary engagement and satisfying musical feedback over artificial streaks, compulsory daily goals, or manipulative retention mechanics. The desired outcome is that players choose to return to their instruments, not that they maximize screen time.

### Experience modes (proposed, not all needed for V1)

| Mode | Behavior |
| --- | --- |
| Jam / free play | Unrestricted audiovisual instrument; no prescribed notes or failure conditions |
| Flow / performance | Continuous playthrough with graded consequences and recoverable mistakes |
| Challenge | Fixed, repeatable level with meaningful failure conditions, quick retries, and progress records |
| Practice / rehearse | Checkpoints, short loops, adaptive tempo, optional assistance |
| Mastery | Full composition at target/original tempo, without assistance, under defined verification rules |
| Blueprint preview | Functional editor playthrough with restrained visuals and effects |

These can be policies over a common runtime rather than distinct engines. Do not assume that forgiving continuous playback is always more fun: experiment with failure/restart versus recovery. Preserve the pulse during a phrase where practical, and make retries fast and predictable.

## 3. Musical world and audiovisual design

### Sound as physical material

A sound's musical and acoustic characteristics should have an intuitively related visual and physical manifestation. Ideally, watching the game muted would still convey something about the music being performed.

| Instrument / sound | Candidate manifestation |
| --- | --- |
| Ambient synth pad | Long, soft, wavy platforms; gradual emergence and dissolution |
| Plucked synth / arpeggio | Crystalline stepping stones, small sharp structures, rapid appearance |
| Bass | Massive terrain, foundations, gravity wells, moving landmasses |
| Kick | Shockwaves, propulsion, terrain displacement, gravity pulses |
| Snare | Sharp impacts, fractures, projectiles, abrupt direction changes |
| Toms | Directional effects, attacks, movement through a spatial pattern |
| Hi-hat / cymbals | Particles, shimmering fields, energy, trails, bursts |
| Piano | Pitch-dependent forms, sustained structures, polyphonic layers, melodic trajectories |

Candidate mappings:

| Musical parameter | Visual / physical parameter |
| --- | --- |
| Pitch / register | Elevation, spatial position, scale |
| Note duration | Length, persistence |
| Velocity / dynamics | Intensity, force, luminosity |
| Attack | Sharpness or speed of emergence |
| Release | Dissolution, lingering effects |
| Timbre | Material, geometry, texture, color palette |
| Harmony / polyphony | Layered or interacting structures |
| Tempo | Rate of world movement and animation |
| Reverb | Trails and spatial echoes |
| Stereo position | Spatial origin |

Instrument presets should be audiovisual materials, not merely sound swaps. Changing the drum kit or harmony instrument can change the world's appearance and behavior without changing the score. Start with manually designed presets; procedural derivation from synthesis parameters or acoustic features is a later possibility.

The important tension is between musical expressiveness and predictable gameplay. A preset should not silently make the same challenge impossible. Separate visual geometry from collision geometry and use preset-dependent physical behavior only when explicitly supported and validated.

### Dormant versus awakened worlds

- In the workshop, worlds can look muted, unfinished, outlined, or blueprint-like.
- During real musical performance, structures materialize, colors bloom, scenery animates, and the environment resonates with the player.
- A missed note might leave a structure incomplete; a well-played phrase might cause the landscape to bloom.
- Practice can awaken previously dormant sections as the player masters them.
- Co-op can awaken different layers of the same world through different instruments.

This metaphor can inform terminology: world, workshop, blueprint, awaken, rehearse, fully realized. These names are candidates, not final UI decisions.

### Immediate expression versus performance judgment

A live hit should always produce immediate instrument audio and an appropriate visual response, including wrong or early/late notes. The judgment engine separately evaluates whether the hit satisfies a target in the score. Accuracy can improve the usefulness, stability, or effectiveness of the response.

Example: a kick produces a shockwave regardless of timing. A well-timed kick produces effective propulsion; a mistimed kick produces less useful propulsion or a recoverable consequence. Do not delay audio or the basic visual response while waiting for a judgment window to close.

Potential judgment dimensions: pitch/instrument correctness, onset timing, missed and extra notes, chord completeness, note duration, velocity/dynamics, articulation, rhythmic consistency, and ensemble synchronization. Initially emphasize onset timing and note identity; not all MIDI performances provide reliable data for the other dimensions.

Candidate consequences: score, energy, damage, incomplete geometry, loss of momentum, reduced audiovisual richness, death/restart in challenge mode. Maintain musical continuity where appropriate. Avoid an arbitrary or opaque relationship between a player's action and its effect.

## 4. Gameplay hypotheses

Do not commit to a Geometry Dash-style constant-speed platformer before testing alternatives. A side-scroller is a strong first candidate because horizontal distance can represent musical time, the upcoming sequence is easy to anticipate, and spatial editing is intuitive.

### Traversal prototype

- Kick: jump or propel a character.
- Snare: break a barrier or attack.
- Closed hi-hat: maintain energy, momentum, or a shield.
- Open hi-hat: release stored energy.
- Toms: directional effects or attacks.
- Crash: powerful area effect.
- Simultaneous hits: combined abilities.

These are starting hypotheses, not permanent instrument bindings. Avoid requiring one obstacle per note. A steady hi-hat can sustain an energy field rather than producing eight contrived jumps per measure. Repeated notes, rests, and simultaneous actions must make musical and mechanical sense.

A basic rock groove (kick on 1 and 3, snare on 2 and 4, eighth-note hi-hats) should be a genuinely enjoyable sequence, not just a tutorial chart. Start slowly enough for a beginner; increase tempo and complexity later.

**Current direction (Wave 4, playtest-driven):** a Geometry Dash-style run with a cartoon Wamdag hero in pajamas. Kick jumps a chasm, snare punches a cracked wall or enemy, hi-hat opens an umbrella against a falling raindrop, and crash raises a shield against a homing missile. Design rules:

- Every threat reaches the hero exactly on its beat, so watching the world is as reliable as watching a note lane.
- Each threat and the hero's matching prop use that drum's palette color. Future toms and ride threats follow the same rule, so the colors stay coherent.
- A miss shows a visible mishap, such as a stumble, bonk, or soaking, and the run keeps going. The phrase gate alone decides whether a section is retried.
- Introduce new instruments gradually across levels rather than packing the whole kit into one level: Level 1 focuses on kick and snare with increasingly tricky patterns, foreshadows hi-hat rain clouds near the end, and culminates in the first boss; Level 2 builds out full hi-hat grooves; Level 3 adds crash accents.
- When a player struggles on a multi-layer groove section — including boss call-and-response sections — automatically isolate layers (for example: kick → kick + snare → hi-hat → hi-hat + kick → full groove) while dropped voices play softly as automated backing so the musical groove stays intact.
- Anti-thrashing without punishing musical embellishment: each chart declares a `minBeatSpacing` (e.g. `0.5` beats for eighth-note grooves), and each drum voice enforces a per-voice judgment **hit shadow** of `minBeatSpacing / 2`. Live drum audio is never throttled, so skilled drummers can embellish freely, while rapid out-of-time hammering is shadowed rather than brute-forcing a pass and immediately triggers layer simplification.
- Clear beat-seeking cues: illuminate measure downbeats in the world, show a scrolling `1 + 2 + 3 + 4 +` ground beat ruler, and stamp compact beat tags (`1`, `2+`, etc.) on obstacles so players can read timing at a glance.
- Each Traversal level ends with an integrated cartoon boss seated at a drum kit on a wheeled rig rolling backwards ahead of the walking hero. The boss plays a loud, clearly visualized call phrase on their kit (animated foot-pedal kicks, bright hit rings, and call flashes) — each hit visibly summons the matching obstacle (kick cracks the earth, snare raises a wall, hi-hat summons a rain cloud) that reaches the hero on the response phrase. Level 1's boss is **Boots the Cat** (tuxedo cat in big yellow stomping boots and shades playing classic boots-and-cats kick, backbeat snare, and upbeat hi-hat rain clouds), and Level 2's boss is **Claus the House Mouse** (evil house-mouse drummer driving eighth-note hi-hat grooves), escalating through 1-bar, 2-bar, and 4-bar phrases before grimacing and exploding in classic cartoon fashion when defeated.
- Finishing a level awards a completion score card (rank, accuracy, score, best streak) while allowing progression as long as the player finishes.
- Data-driven difficulty tuning: every chart carries a semantic `version`, and every section attempt (including every raw hit timestamp, judgment, and shadow state) is recorded to local telemetry and dev JSONL logs so playtests can flag difficulty spikes where pass rates drop below ~60–70%.
- Later: harmony shapes become platforms that kicks jump onto.

### Combat prototype

A boss can play a rhythmic attack pattern in one measure or phrase; the player echoes it in the next to block, dodge, counterattack, or weaken the boss. This is a natural vehicle for ear training and call-and-response.

Progress from quarter notes and individual drums to eighth notes, simultaneous hits, syncopation, fills, accents, and limb independence. Gradually reduce visual assistance. Eventually accept more than one musically valid response for improvisational encounters.

### Other forms worth experimenting with later

- Musical flight: notes control thrust, direction, or energy; continuous movement may be more forgiving than jumps.
- World cultivation: the performance grows structures or ecosystems without requiring combat.
- Hybrid sections: traversal, arena combat, and flight can correspond to musical sections in one composition.

An intro may gradually materialize the world, a verse may establish a traversal groove, a chorus may expand the environment, a drum break may become a percussion challenge, a solo a boss fight, and an outro a gradual dissolution. These are authorable patterns, not fixed rules for all music.

### Instrument-shaped cues

Avoid a generic four-lane drum display as the only visual representation. Provide a configurable, top-down/spatial kit representation: hi-hat, snare, toms, floor tom, cymbals, kick, etc., matching the player's actual kit arrangement. Upcoming events should be visible early enough to prepare for them, including simultaneous hits. For piano, consider a piano-key-aligned roll or spatial cue layer. For DDR pads, show a corresponding directional layout. Distinguish the world presentation from the input cue presentation, and test whether cues can be integrated into the world without sacrificing legibility.

## 5. Composition model and world compiler

### Initial authoring model

Start with two broad musical layers:

- **Rhythm:** drums, rhythmic patterns, fills, accents; initially drives movement and transient events.
- **Harmony:** sustained chords, melody, bass, arpeggios; initially drives terrain and atmosphere, with computer playback in the drum-focused prototype.

Support multiple tracks in the underlying model from the beginning, even if only two are exposed. Later, add explicit gameplay annotations and decoration layers. These should not replace the score as the primary source of musical requirements.

A composition needs a versioned, portable representation of musical timing, tracks, instrument presets, notes, and optional gameplay annotations. Preserve the difference between an intended score and actual performed events. Avoid requiring screen coordinates to define musical meaning.

### Compiler approach

Instead of drawing a level and then trying to determine if it is possible, start from the score and generate a world that accommodates it.

1. Interpret the score, track roles, and instrument/material presets.
2. Derive required performance events and relevant musical units (notes, chords, motifs, measures, phrases, sections).
3. For traversal, compute a feasible trajectory under ideal performance using the modeled movement mechanics.
4. Generate supporting terrain and challenges around that trajectory; derive materials and expressive geometry from the harmony and other tracks.
5. Validate timing, reachability, and collisions; produce a deterministic playable result or a clear diagnostic/fallback.

The compiler should distinguish:

- **Required performance:** target notes, timing, optional expressive requirements.
- **Gameplay geometry/events:** collision-relevant shapes, actions, and challenges.
- **Expressive geometry:** decorative or reactive forms that can be much freer without affecting solvability.

For early authoring, constrain the palette and parameter ranges enough that users cannot easily create impossible worlds. Prefer automatically fitting the world to a score over requiring creators to manually solve geometry. If a composition is outside the supported envelope, provide a conservative playable fallback or identify the unsupported passage rather than claim universal playability.

**Mechanical playability is not the same as human playability.** A perfect-input simulation can validate the world under its rules but cannot prove that a person can perform a dense sequence. Later checks may flag simultaneous drum combinations, excessive note density, hand span, or other physically demanding requirements. Advanced creators may intentionally exceed beginner limits.

### Musical hierarchy

A piano piece can contain many notes per second. Do not map every note to an obstacle.

| Unit | Candidate gameplay scale |
| --- | --- |
| Individual note | Local audiovisual reaction |
| Chord | Structural event |
| Motif | Movement pattern |
| Measure | Gameplay challenge |
| Phrase | Environmental transition |
| Section | Biome, encounter, or movement mode |
| Composition | Entire world |

Compiler test fixtures should include a basic rock groove plus sustained chords, sparse rhythms and rests, dense fills, syncopation, sustained pads, staccato arpeggios, drum-only and harmony-only scores, and later polyphonic piano pieces and variable tempo. Use the same score with different presets to test whether sound meaningfully changes the world without invalidating it.

## 6. Creation, mobile preview, and sharing

The editor is a core product pillar, not a bolt-on chart editor. However, its full UX depends on the validated musical/gameplay grammar.

Three complementary authoring methods should eventually edit the same underlying composition:

- **Build:** place meaningful game objects/materials on a musically quantized timeline; placing or moving them modifies musical events.
- **Compose:** use a step sequencer, piano roll, chord editor, and track/preset controls; the world is generated from the music.
- **Perform:** record a real instrument, optionally quantize it, then generate a world and challenge someone to play it. Retain unquantized performances when useful.

The spatial view and music view should remain consistent: edits affect the same score/annotations, not two independently drifting data models. Use musical snapping, instant audio preview, rapid playtesting, and simple undo/redo eventually. Let children make interesting things without requiring formal notation or music theory. Later support more expressive control for experienced musicians.

### Mobile is a creative tool, not a competing couch game

Short-term requirement: design levels on Android (phone/tablet) and play the full game on macOS. Preserve a useful playthrough on mobile, analogous to Geometry Dash's editor playtest, but make it less sensorially exciting than physical instrument performance.

| Capability | Touch / computer-keyboard preview | Real instrument performance |
| --- | --- | --- |
| Level editing | Full where supported | Full where supported |
| Composition audio | Full quality | Full quality |
| Playtest | Yes; simulation or autoplay | Yes; real performance |
| Visual presentation | Muted blueprint, reduced particles/effects | Rich materials, color, lighting, responsive effects |
| Musical articulation | Limited/simulated | Velocity, duration, pedals, polyphony as available |
| Mastery/verification | Preview or input-specific records | Instrument-specific performance records |

Provide three preview options: **Watch** (automated ideal performance), **Simulate** (touch or keyboard controls), and **Perform** (real instrument). Autoplay lets creators design beyond their current performance ability and aspire to play the result.

Distinguish input capabilities, session purpose, rendering profile, and verification eligibility. Do not key this entirely off the device OS: a tablet connected to a compatible MIDI instrument should receive the real performance experience. Provide reduced-motion/low-effects settings even for real instruments; visual richness should not compromise accessibility or timing.

A specific playtest signal: does creating a world on Android make the child want to go to the drum kit or piano to awaken it?

### Long-term community

Explore publishing, browsing, remixing, difficulty ratings, musical-skill tags, challenges, collaboration, and performance verification. Difficulty should correspond to real musical sophistication (subdivisions, syncopation, limb independence, chord accuracy, counterpoint, ensemble coordination), not just arbitrary obstacle density. A level can be preview-verified by the compiler and separately instrument-verified by a person. No public community services are needed for the first prototype. If eventually opened to children, design moderation, privacy, and safe sharing before public social features.

## 7. MIDI import and adaptive practice

Import a Standard MIDI File, normalize it into the internal score, choose the playable tracks/voices, generate the world and required performance, and use the same runtime as an authored level. Do not require manual charting for ordinary supported files.

Piano practice is an important use case for both parent and child. A pianist should be able to load a piece they are learning and experience practicing it as beating a level.

MIDI considerations:

- Tempo maps, time signatures, note on/off, polyphony, velocity, channels/tracks, and sustain pedal events (CC64) need an explicit representation or import policy.
- Note release and audible duration with sustain are distinct. Initially score onsets/pitches; add duration, dynamics, and pedal judgment when validated.
- Chords require a tolerance for asynchronous onsets; multiple pitches can be judged together without demanding machine-perfect simultaneity.
- MIDI files may contain expressive timing or may be quantized. A recorded performance is not necessarily a normative score. Preserve the original timing and provide optional normalization rather than assuming every deviation from a grid is an error.
- MIDI does not reliably encode left/right hand assignments, fingering, notation, or pedagogical difficulty. Allow manual track/range/voice selection; heuristic hand splitting is optional and imperfect.
- Handle unsupported instruments, malformed files, arbitrary note density, and ambiguous percussion mappings gracefully. Start with a documented supported subset.

### Adaptive practice policy

Practice should be an independent controller over the common transport, scorer, and world runtime.

- Record note-level and section-level outcomes to identify difficult passages.
- Automatically or manually loop a selected passage with a count-in and appropriate musical context.
- Reduce tempo when repeated attempts fail; raise it gradually after consistent success until the target tempo is restored.
- Change tempo between attempts, not unpredictably inside a phrase, to preserve the player's internal pulse.
- Start with short loops (e.g., one or two beats or a measure) and expand to surrounding measures to practice transitions.
- Optionally isolate a hand, voice, or subset of drums while an automated performer plays the rest.
- Offer visual assistance, wait-for-correct-note mode, and assistance fading as distinct policies.
- Track mastery at a particular tempo and assistance setting; a perfect assisted slow run is not the same as mastery at original tempo.
- Later revisit passages to test retention, and let the player choose continuous performance or a full challenge run.

A world mastery map could represent mastered, inconsistent, difficult, and unexplored passages. Hard passages might become localized encounters or bosses. Mastery should be grounded in observed performance; broader musical skill estimates are tentative, not formal assessment.

Example adaptive policy for experimentation: after two unsuccessful loops, reduce tempo by 10%; after two accurate loops, increase tempo by 5–10% up to target tempo. For multi-layer drum sections in Traversal, automatically enter layer isolation after 2 consecutive failed attempts (walking through isolated sub-layers with soft automated backing for dropped voices before weaving back to the full section), and simplify again if the player fails the full weave 4 times in a row. Make thresholds configurable and test them. The exact policy is not decided.

## 8. Co-op / ensemble (later)

The goal is genuinely complementary musicianship, not two unrelated note charts on one screen.

Initial example: one player drums to move/jump/dodge, while another plays a MIDI keyboard to create platforms, clear barriers, or manipulate terrain. Both parts should sound meaningful together. Other candidate mechanics: synchronized accents/chords create powerful actions, call-and-response between players, interlocking rhythms, and coordinated defenses.

Support asymmetric skill levels: a child plays a simple drum groove while a parent plays a more advanced keyboard part, or vice versa. Neither role should be made irrelevant by the other's success.

Model independent tracks with performer assignment from the start. A track (or eventually selected notes within a track) can be assigned to a live player, an automated performer, or a recorded performance. This supports single-player accompaniment, hands-separate practice, local co-op, ghost performances, and asynchronous collaboration.

Start with two MIDI devices and one Mac. Separate devices/channels/players explicitly. Defer remote multiplayer, network clock synchronization, and matchmaking. Eventually let collaborators compose together, record complementary parts, and remix one another's worlds.

## 9. Technical direction

### Platforms

- Near-term: full gameplay on macOS, level design on Android.
- Prefer a browser application / eventual PWA for one codebase. Develop on a normal local Vite server before investing in installability.
- Use a Chromium-based browser on macOS for the initial Web MIDI prototype. Web MIDI browser/device support varies; verify the actual drum kit and keyboard early. Safari/WebKit historically lacks Web MIDI support. Secure contexts (HTTPS or localhost) and user permission are required.
- Android editor need not depend on MIDI support. Test Android browser touch, audio preview, layout, and actual MIDI hardware if desired.
- Long-term: broader desktop/mobile compatibility; possible Electron desktop wrapper, Capacitor mobile wrapper, or Tauri with native MIDI bridging as needed. These are contingencies, not commitments.

### Proposed stack (not yet selected by implementation evidence)

| Area | Candidate |
| --- | --- |
| Language / tooling | TypeScript, Vite; React for application/editor UI |
| Rendering | Phaser for prototype gameplay; Canvas or other renderer if experiments warrant |
| Audio | Web Audio API; Tone.js if useful for scheduling/synthesis, not mandatory |
| MIDI devices | Web MIDI API |
| Alternative input | Keyboard, pointer/touch, Gamepad API for compatible DDR/controller input |
| Local persistence | IndexedDB (possibly Dexie), portable JSON import/export |
| PWA | Vite PWA plugin or equivalent, after core prototype |
| Optional future service | NestJS + PostgreSQL or another small backend, only once sync/sharing needs justify it |

Favor a simple modular repository and minimal dependencies at the start. No backend, accounts, public hosting, elaborate asset pipeline, or native packaging is required to validate the core experience. Use licensed or original samples and keep attribution/license metadata for assets.

### Architectural invariants

- Musical time is authoritative. Store score positions in beats/ticks; preserve a tempo map. Screen coordinates and milliseconds are derived, not the source of musical truth.
- Distinguish **score time** (position in composition), **transport time/state** (position and playback rate, loops, seeks, pause), and **real time** (monotonic physical/input timestamps).
- Web Audio's clock is authoritative for running transport/audio scheduling; map input timestamps and visual rendering into that clock domain. Do not use frame counts or Phaser physics time as the musical clock. Calibrate audio/output and input timing as needed; handle audio context suspend/resume.
- Expected events and performed events are separate data streams. A wrong note remains an expressive event.
- Instrument and action mappings are configurable, not fixed global assumptions.
- Audio/visual expression and performance judgment are independently testable. Gameplay consumes both intended events and actual/judged actions without coupling basic expression to success.
- Multiple tracks and performer assignment are fundamental concepts, even if only one track is interactive initially.
- World compilation should be deterministic for the same score, preset/configuration, compiler version, and seed.
- Musical core, transport, judgment, and compilation should be headless-testable, independent of React and Phaser.
- Record and replay performances for deterministic tests, debugging, practice, and eventual ghost/co-op players. Replays must preserve relevant timing and input identity.
- Seeking/repeating must restore/reconstruct relevant world state (or restart from a checkpoint and replay necessary state); do not assume the timeline always advances monotonically. Clear or restore active audio notes, scheduled events, and gameplay state on transport discontinuities.
- Use capability-based presentation profiles, not a blanket desktop/mobile rule.

### Suggested subsystem boundaries

```mermaid
flowchart TD
    I[Live input adapters] --> E[Normalized performance events]
    E --> X[Immediate audio and visual expression]
    E --> J[Performance judgment]
    S[Versioned composition / score] --> T[Transport and tempo map]
    S --> A[Automated performers]
    S --> C[World compiler]
    S --> J
    T --> A
    T --> J
    T --> G[Gameplay runtime]
    A --> X
    C --> G
    E --> G
    J --> G
    G --> R[Renderer / presentation profile]
    X --> R
    U[Editor / MIDI import] --> S
    J --> P[Practice controller / history]
    P --> T
```

Suggested modules: `music-core` (score, time, events, transport, judgment), `input` (MIDI/keyboard/touch/gamepad), `audio`, `world` (compiler/presets), `game` (runtime/rendering), `editor`, `practice`, and `app` (wiring/UI). These can be directories in a simple project initially; do not prematurely introduce a complex monorepo. The practice-to-transport relationship is a runtime control loop, not a development-DAG cycle.

### First technical spike: latency

Validate the physical electronic drum kit on the target Mac before building elaborate gameplay. Ensure simultaneous hits, velocity, configurable MIDI note mappings, and device reconnects work. Test kit-local audio versus software audio to avoid unwanted double triggering. Test the complete input-to-audio-to-visual path, calibration, and audio/visual sync. Prefer wired audio for latency-sensitive tests; measure the actual experience rather than assume a browser or library meets a specific target. Keep user-initiated audio activation and device permission flows simple.

## 10. Development method: playtest-gated DAG

The development plan is a directed acyclic graph (DAG) of independently assignable work packages, with explicit dependency chains. Work fans out, integrates, then hourglasses into a single human playtest/decision gate. Each gate can lead to a patch wave and retest, or revised downstream plans.

Each wave tests a hypothesis, not just a feature checklist. The graph is provisional; downstream waves are intentionally less specified. Do not start work dependent on an unresolved gate merely because it was described in this document. Agents can work in parallel on ready nodes with shared contracts and disjoint ownership. Prefer small integration points, automated tests, and a runnable app at each gate.

```mermaid
flowchart TD
    A0[A0 Scaffold / contracts] --> A1[A1 Input]
    A0 --> A2[A2 Audio and clock]
    A0 --> A3[A3 Visual expression]
    A1 --> A4[A4 Jam integration]
    A2 --> A4
    A3 --> A4
    A4 --> P1{P1 Instrument playtest}
    P1 --> B1[B1 Timing / scoring]
    P1 --> B2[B2 Traversal]
    P1 --> B3[B3 Combat]
    P1 --> B4[B4 Spatial cues]
    B1 --> B5[B5 Accuracy / recovery policies]
    B2 --> B6[B6 Integrate experiments]
    B3 --> B6
    B4 --> B6
    B5 --> B6
    B6 --> P2{P2 Gameplay playtest}
    P2 --> C1[C1 Composition model]
    P2 --> C2[C2 Material presets]
    C1 --> C3[C3 Rhythm event planner]
    C1 --> C4[C4 Harmony geometry]
    C2 --> C4
    C3 --> C5[C5 Validation]
    C4 --> C5
    C5 --> C6[C6 Compiler integration]
    C1 --> C7[C7 MIDI import]
    C1 --> C8[C8 Piano input / judgment]
    C6 --> C9[C9 Integrated score-to-level demo]
    C7 --> C9
    C8 --> C9
    C9 --> P3{P3 Musical world / MIDI playtest}
    P3 --> D[Creator work packages]
    P3 --> F[Adaptive practice work packages]
    D --> P4A{P4A Creator playtest}
    F --> P4B{P4B Practice playtest}
    P4A --> G4{Review and revise roadmap}
    P4B --> G4
    G4 --> E[Ensemble work packages]
    E --> P5{P5 Co-op playtest}
```

P4A/P4B are independent branch-level playtests; the review node reconverges them for planning. Co-op does not technically require every creator/practice feature; its placement after that review is a proposed priority, not a hard product dependency. It may be moved earlier if a playtest warrants it.

### Wave 1 — The instrument

**Hypothesis:** Playing drums and seeing/hearing the response is intrinsically enjoyable even without goals.

| ID | Work package | Depends on |
| --- | --- | --- |
| A0 | Minimal app scaffold, normalized event interfaces, clock contracts, shared test conventions | — |
| A1 | MIDI and computer-keyboard input adapters, mapping/calibration controls | A0 |
| A2 | Low-latency sample playback and audio clock primitives | A0 |
| A3 | Distinct instrument visual effects; velocity-sensitive expression | A0 |
| A4 | Integrate a free-play/jam sandbox with kick, snare, hi-hat at minimum | A1, A2, A3 |
| P1 | Human instrument playtest | A4 |

No levels, enemies, scoring, or elaborate movement yet. Test drum kit-local and software audio; simultaneous hits; discernible visual identity; velocity; and whether the child voluntarily keeps playing. Include instrumentation for troubleshooting latency.

**Gate:** The audiovisual instrument feels responsive, controllable, and satisfying enough to build on. If it does not, revise the effects, mappings, or input/audio pipeline and retest.

### Wave 2 — The game

**Hypothesis:** Accuracy can produce meaningful gameplay consequences without destroying expressiveness.

| ID | Work package | Depends on |
| --- | --- | --- |
| B1 | Beat transport, expected-note sequence, onset matching and judgments | P1 |
| B2 | Drum-driven traversal experiment using shared action contract and a fixed authored fixture | P1 |
| B3 | Rhythm-combat/call-and-response experiment using same fixture/contract | P1 |
| B4 | Spatial drum-kit prompts and anticipation cues | P1 |
| B5 | Tunable accuracy, energy, damage, fail/recovery policies | B1 |
| B6 | Integrate both experiments with same musical sequence, scorer, and cues | B2, B3, B4, B5 |
| P2 | Comparative gameplay playtest | B6 |

Use a small shared rhythm with automated chord backing; test different presentation and scoring policies without changing the music. Agree on shared interfaces at the gate before parallel work. Expose developer settings for tempo, timing windows, graded versus binary response, and consequence policies. Example initial experiments: 60–100 BPM, generous timing window for beginners, and score-only vs energy vs quick restart. These are tuning candidates, not fixed specs.

**Gate:** At least one gameplay model makes the player want to improve their musical performance. Evaluate whether the player watches the world or merely the note prompts, whether recovery works, whether repeated attempts are compelling, and whether feedback is understandable. Choose traversal, combat, a combination, or revise the approach before building the full compiler.

### Wave 3 — Music becomes a world

**Hypothesis:** A musical composition can generate a recognizable, interesting, mechanically feasible world; imported music can use the same pipeline.

| ID | Work package | Depends on |
| --- | --- | --- |
| C1 | Versioned polyphonic, multi-track, tempo-aware composition schema | P2 |
| C2 | Instrument-to-material preset system | P2 |
| C3 | Rhythm-driven action / movement planner | C1 |
| C4 | Harmony-driven geometry generation | C1, C2 |
| C5 | Constraint and ideal-performance reachability validation | C3, C4 |
| C6 | Deterministic score-to-world compilation and test fixtures | C5 |
| C7 | Standard MIDI File import for a documented initial subset | C1 |
| C8 | MIDI piano input, pitch/polyphonic onset and chord judgment | C1 |
| C9 | Integrated authored and imported score-to-level demos | C6, C7, C8 |
| P3 | Generated-world and imported-composition playtest | C9 |

Use hand-authored JSON before building a full editor. Test sparse and dense scores, drum-only and harmony-only pieces, preset changes, and a simple piano MIDI file. Use automated perfect-performance simulations to catch collisions/impossible paths. Keep advanced pedal, rubato, hand inference, and dynamics policies out of the first import milestone unless needed.

**Gate:** Supported scores produce mechanically completable, recognizably musical, varied worlds. At least one real imported composition can be played meaningfully. If piano integration materially delays the test, split P3 into successive world and import sub-gates rather than waiting for an overbuilt pipeline.

### Wave 4A — The creator

**Hypothesis:** Creation and remixing are intrinsically enjoyable, even for a child without much music theory, and create a desire to perform on real instruments.

| ID | Work package | Depends on |
| --- | --- | --- |
| D1 | World-oriented editing prototype | P3 |
| D2 | Step sequencer / harmony editor | P3 |
| D3 | Live MIDI recording and optional quantization | P3 |
| D4 | Local persistence and portable score files | C1 |
| D5 | Touch interactions and responsive Android layout | D1, D2 |
| D6 | Integrated edit/preview/watch/simulate/perform workflow, blueprint presentation | D1, D2, D3, D4, D5 |
| D7 | Minimal cross-device transfer and PWA installability; sync only if needed | D4, D6 |
| P4A | Human creator playtest | D7 |

D4 may start when C1 is stable; keep it minimal. Cross-device transfer can initially be file export/import rather than accounts or a cloud service. Test whether the child can create with minimal explanation, discover the relationship between sound and geometry, revise and share a level, and spontaneously move from tablet to instrument. Building something beyond current playing ability is a positive signal if it inspires practice.

### Wave 4B — The practice tool (parallel or subsequent)

**Hypothesis:** The game is an effective and enjoyable way to learn real musical passages.

| ID | Work package | Depends on |
| --- | --- | --- |
| F1 | Measure/phrase selection, looping, seeking, and repeatable state restoration | P3 |
| F2 | Performance history and passage-level difficulty summaries | P3 |
| F3 | Adaptive repetition/tempo policy | F1, F2 |
| F4 | Track/voice selection, automated accompaniment, optional hand isolation | P3 |
| F5 | Practice UI, mastery map, quick transitions into challenge mode | F3, F4 |
| P4B | Real-composition practice playtest | F5 |

Use an actual piano piece the parent is learning and a drum passage appropriate for the child. Test multiple sessions; evaluate learning effectiveness, not novelty alone. Check whether improved performance transfers to the instrument without game cues. Keep more advanced assistance and long-term skill profiling optional until the basic loop works.

**Gate:** Repetition is low-friction, adaptive practice helps rather than disrupts musical flow, and players improve in a way that transfers outside the game.

### Wave 5 — Ensemble

**Hypothesis:** Complementary musical parts produce meaningful cooperation and shared enjoyment.

| ID | Work package | Depends on |
| --- | --- | --- |
| E1 | Explicit track-to-performer assignment and device routing | Wave 4 review |
| E2 | Extend piano role and polyphonic judgment if needed; reuse C8 | Wave 4 review |
| E3 | Generalize automated/prerecorded performers; reuse F4 | E1 |
| E4 | Interdependent co-op gameplay mechanics | E1, E2 |
| E5 | Independent difficulty, cues, and player-specific feedback | E1, E2 |
| E6 | Local two-instrument cooperative integration | E3, E4, E5 |
| P5 | Parent-child ensemble playtest | E6 |

**Gate:** Both players are meaningfully involved and their musical parts complement each other. A more experienced player and a beginner can enjoy the same composition. Do not add networked multiplayer until this local experience works.

### Beyond the prototype

Community publishing/discovery/remixing, more instruments, a richer editor, curated musical progressions, remote multiplayer, native packaging, and broad platform support. Define a fresh DAG when the preceding playtests establish a foundation. Avoid building these systems merely because they are on the long-term roadmap.

## 11. Work package conventions and gates

Keep the development DAG in a machine-readable project artifact (e.g., YAML). Node IDs above are proposed. A node represents a bounded deliverable, not an entire subsystem to design in isolation.

Example implementation node:

```yaml
id: B1
type: implementation
title: Musical timing and performance judgment
status: planned
depends_on: [P1]
objective: Evaluate live musical events against expected musical events.
deliverables:
  - Musical transport and expected event scheduling
  - Configurable timing windows and deterministic note matching
  - Missed and unexpected note detection
non_goals:
  - Gameplay consequences
  - Visual scoring effects
  - Level editor
acceptance_criteria:
  - Supports simultaneous drum hits and rests
  - Distinguishes early and late hits
  - Does not suppress wrong-note expression
  - Supports deterministic input replay
validation:
  - Perfect performance
  - Early and late hits
  - Missing and extra notes
  - Simultaneous and repeated notes
  - Tempo changes within the supported transport model
```

Example gate:

```yaml
id: P2
type: playtest
title: Comparative gameplay playtest
status: planned
depends_on: [B6]
hypotheses:
  - Accurate performance has meaningful gameplay consequences
  - Incorrect notes still feel expressive
  - At least one gameplay mode motivates repeated attempts
outputs:
  - Observations and player feedback
  - Decisions with rationale
  - Patch work packages and retest criteria, if necessary
  - Revised downstream DAG
requires_human_approval: true
```

Rules for orchestration:

- Start only ready nodes. Do not mark a human playtest complete based on automated tests or agent opinion.
- Before fan-out, define the minimal shared contracts and ownership boundaries. Branches should integrate at explicit nodes. Avoid concurrent incompatible changes to shared files.
- Each work package should include deliverables, explicit non-goals, acceptance criteria, and verification steps. Add tests where they protect invariants; keep exploratory game code disposable.
- At a gate, capture what worked, what failed, what was surprising, the evidence, and the next hypothesis. Record unresolved questions rather than quietly deciding them in implementation.
- Add patch nodes and a new retest gate (e.g., P2 -> B7/B8/B9 -> P2.1). Rewire downstream nodes to depend on the accepted retest. Do not create backward dependency edges; preserve the graph's history and acyclicity.
- Gate outcomes can be pass/proceed, patch/retest, pivot, or stop. A failed hypothesis is useful information.
- Keep a runnable prototype and reproducible fixture/recording at each accepted gate.

## 12. Playtest scorecard

Evaluate intrinsic enjoyment through observed behavior, not merely a player's polite answer to whether it was fun.

| Question | Evidence to look for |
| --- | --- |
| Does performance feel immediate? | Hits sound and look synchronized; no distracting latency |
| Is it intrinsically satisfying? | Voluntary free play, expressive experimentation |
| Does accuracy feel meaningful? | Player understands why a result improved or failed |
| Is challenge compelling? | Spontaneous retries, attempts at harder passages, quick recovery from failure |
| Is the audiovisual link clear? | Players recognize changes in timbre, note density, and performance as changes in the world |
| Is creation rewarding? | Unprompted editing, iteration, and desire to show or challenge someone |
| Does mobile creation lead to music? | Player moves from tablet to actual instrument to awaken a creation |
| Is practice effective? | Improvement at target tempo, retention, ability to play without game cues |
| Is co-op genuinely cooperative? | Players listen to and depend on each other, rather than independently chasing scores |

Record observations from both child and parent. Include basic engineering metrics (timing errors, dropped input events, deterministic replay, generator validation) and distinguish them from subjective game-design judgments. No single score can establish educational effectiveness.

## 13. First weekend scope / implementation directive

**Essential:** Wave 1. **Target:** Wave 2 and its comparative playtest. **Stretch:** a minimal score-to-world experiment from Wave 3 if the gameplay gate passes. These are priorities, not deadlines or estimates.

An initial fixture can be a four-measure 4/4 loop, starting around 80–90 BPM, with an Am–F–C–G chord progression (one chord per measure), kick on beats 1/3, snare on 2/4, and eighth-note hi-hats. Start with fewer instruments/subdivisions if needed. Test kick propulsion, snare barrier clearing, hi-hat energy, and sustained chord terrain, plus one echo-the-boss rhythm. Use the same fixture for comparison. All timings, presets, and action mappings are provisional.

**What the coding agent should do first:** inspect the scaffold/repository; propose a minimal A0 contract and concrete file/module boundaries; initialize a DAG/decision log if appropriate; implement only the ready Wave 1 tasks and integrate them into a playable jam sandbox. Provide concise run instructions, MIDI troubleshooting/calibration, and a playtest checklist. Do not autonomously implement the entire roadmap or certify a human gate. If no physical instrument is available to the agent, test with simulated/keyboard input and leave actual latency and instrument validation for P1.

Explicitly defer networking, accounts, public community infrastructure, native builds, polished art, comprehensive editor UI, formal curriculum, arbitrary MIDI support, advanced procedural generation, and co-op until relevant gates justify them. Build the smallest thing that can answer the next question.

## 14. Prior art to investigate (design inspiration)

These are references discussed during ideation, not an exhaustive or newly verified market survey. Check current availability, features, licenses, and links before depending on any project.

| Project | Relevant idea |
| --- | --- |
| Geometry Dash | Retry/mastery loop, spatial rhythm cues, creative ownership, verification, level-building community |
| Sound Shapes | Side-scrolling level editing as musical composition |
| Drum Revolution | Real electronic drums as platformer movement controls |
| Patapon | Rhythmic commands, musical call-and-response, combat |
| Rhythm Doctor / rhythm.cafe | Sophisticated rhythmic challenges, expressive visuals, community editor |
| Beat Blast | Musical sequencer determining combat abilities |
| SongRunner | Musical loops generating physical platforms; MIDI input precedent |
| Clapback: Rhythm Boss Fights | Echoing boss rhythms with progressively challenging patterns |
| Jayden's Drum Battle: Demon Beatdown | Parent-child rhythm combat project, configurable bosses/patterns |
| Rhythm Quest | Rhythm-based autorunner and minimal controls |
| Hit the Beat | Spatial drum kit representation and MIDI implementation precedent |
| YARG / Rock Band-style games | Instrument input, chart judgment, and a contrast with generic lane layouts |

Links previously discussed: [Drum Revolution](https://store.steampowered.com/app/3034630/), [Rhythm Doctor community levels](https://rhythm.cafe/), [Beat Blast](https://store.steampowered.com/app/1072640/), [SongRunner](https://mattgoode.itch.io/songrunner), [Clapback](https://apexbackwoodsadventures.com/clapback/), [Jayden's Drum Battle](https://damocrane.com/work/jaydens-drum-battle), [Rhythm Quest](https://rhythmquestgame.com/), [Hit the Beat](https://github.com/Foxden-Game-Studio/hit-the-beat-v2.0).

## 15. Open decisions

- Which core spatial gameplay works best: side-scrolling traversal, combat, flight, or hybrid?
- How much failure/restart versus continuous recovery makes practice compelling for different players?
- How should upcoming instrument cues coexist with a world that is itself a visual score?
- Which sound-material mappings feel intuitive, and which should affect collision/gameplay versus decoration only?
- How much of the world should be deterministically generated versus explicitly authored by the creator?
- What constitutes a successful piano/drum performance, and what assistance policies preserve real musicianship?
- How should tempo scaling affect physics, motion, and difficulty? A slower practice tempo must not accidentally break the level.
- Which parts of a composition are inferred, and which must the user explicitly select (e.g., piano hands, accompaniment, groove)?
- What is the minimum satisfying Android editor experience and cross-device workflow?
- Which audio/rendering libraries best satisfy the physical-instrument latency and responsiveness requirements?
- How should mastery and verification distinguish input devices, tempo, assistance, and human vs automated performance?

The working title **Sonic Bloom** has been selected for prototyping; trademark/domain/store availability has not been checked. The proposed stack, node boundaries, policies, and exact mechanics remain subject to validation. No claims are made that this design is unique, that all arbitrary scores are playable, or that the educational outcomes are established before playtesting.

---

**North star:** The creator designs a dormant world, and playing an instrument brings it to life. The ultimate success is a player choosing to return to a real instrument to master a piece of music, create something new, or share a musical experience with someone else.
