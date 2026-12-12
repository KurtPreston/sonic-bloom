# Agent Instructions

## Overview

Sonic Bloom is a browser-based rhythm game, AV synth lab, and song studio built with TypeScript, React 19, Vite, Web Audio, Web MIDI, Three.js, and Canvas 2D.

## Commands

- `pnpm dev` — start local Vite dev server
- `pnpm build` — type-check (`tsc --noEmit`) and build production bundle
- `pnpm test` — run Vitest unit tests
- `pnpm lint` — run ESLint (`eslint src`)

## UI Consistency

Before adding or modifying any React UI components or styles, read [`docs/ui-guidelines.md`](docs/ui-guidelines.md).
Before adding or modifying gameplay modes or shared systems, read [`docs/best-practices.md`](docs/best-practices.md).

- Use the shared UI primitives in `src/ui/` (`Button`, `ToggleButton`, `SegmentedControl`, `Select`, `Input`, `Slider`, `Badge`, `Drawer`) instead of creating ad-hoc button, input, select, slider, badge, or drawer styles.
- When introducing a new reusable UI pattern or variant, add it to `src/ui/` and update `docs/ui-guidelines.md`.

## Code Conventions

- ESLint enforces `curly: ['error', 'all']` and `max-params: ['error', 3]`. Use braces on all control blocks and pass an options object when a function needs more than 3 parameters.
- Run `pnpm lint`, `pnpm build`, and `pnpm test` before committing changes.
