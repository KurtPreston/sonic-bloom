# Design & Engineering Best Practices

Project-wide design principles for Sonic Bloom. Read this document before adding or modifying gameplay modes or shared systems.

## Rendering Framework

- **Standardize gameplay modes on the 3D framework.** Build new gameplay modes on the Three.js cel-shaded 3D stage (`src/game/traversal3d/`) rather than creating new 2D canvas renderers. Sharing one 3D pipeline keeps characters (like Wamdag), materials, camera rigs, and visual polish consistent across modes.

## Difficulty Across Modes

- **Use a shared difficulty model across gameplay modes** rather than per-mode fail rules:
  - **`learn`**: When the player flubs, adaptively simplify or slow the phrase so they can build mastery without hitting a wall.
  - **`hardcore`**: Strict execution—a single flub restarts the current phrase from the beginning.

## Multiplayer & Solo Playability

- **Auto-play unstaffed instruments in every multiplayer mode.** Any instrument role without a human player assigned is automatically played by the computer (including its character animation and audio), so every co-op mode works seamlessly solo or with multiple players.

## Unified Song Format

- **Use `SongProject` for both Studio and gameplay modes.** Rather than maintaining separate game-only song formats, author songs as `SongProject` arrangements and filter the song library by instrument capabilities (e.g., drums + monophonic synth for Dash) so any Studio song or built-in song is automatically playable wherever it fits.
