# Sonic Bloom UI Guidelines

All standard interactive controls and shared containers live in `src/ui/` and are styled with the design tokens in `src/ui/ui.css`. Reuse these components instead of creating ad-hoc `<button>`, `<select>`, `<input>`, badge, or drawer styles in feature modules.

## Visual Language (Hybrid Shape System)

Sonic Bloom uses a dark studio palette (`#080b14`–`#0f172a` surfaces, subtle slate-blue borders, cyan focus/selection accents) with two distinct shapes so users can tell action controls from state/mode controls at a glance:

- **Rounded-rect (`6px–8px` radius):** Action buttons (`Button`) and form inputs (`Select`, `Input`).
- **Pill (`999px` radius):** Navigation/mode tabs (`SegmentedControl`), binary toggles & status triggers (`ToggleButton`), and non-interactive status labels (`Badge`).

## Shared Components (`src/ui`)

Import all shared components from `src/ui`:

```tsx
import {
  Badge,
  Button,
  Drawer,
  Input,
  SegmentedControl,
  Select,
  Slider,
  ToggleButton,
} from '../ui'
```

### `Button` (`src/ui/Button.tsx`)

Rounded-rect action button for toolbars, panels, drawers, and modals. Defaults to `type="button"`.

| Prop | Values | Default | Notes |
| --- | --- | --- | --- |
| `variant` | `'default' \| 'primary' \| 'success' \| 'active' \| 'danger' \| 'ghost'` | `'default'` | Pick by semantic intent (below). |
| `size` | `'xs' \| 'sm' \| 'md'` | `'md'` | `xs` for dense studio rows/inspectors, `sm` for toolbars/HUD/drawers, `md` for modals/overlays. |
| `iconOnly` | `boolean` | `false` | Compact square padding for single-glyph actions (`↶`, `↷`, `+`, `-`, `M`, `S`, `×`). |

**Variant intent:**
- `default`: Standard toolbar/panel action (`+ New`, `Copy`, `Export CSV`, `Replay Level`).
- `primary`: Primary call-to-action (`Play Song`, `Start Run`, `Save *`, `Resume`, `Connect MIDI`, `+ Add Synth`).
- `success`: Positive launch CTA (`▶ Play as Level`).
- `active`: Action button currently in an engaged/running state (`■ Pause`, `Cancel` during MIDI Learn, active `M`/`S` mute/solo).
- `danger`: Destructive action (`Delete`, `Clear`).
- `ghost`: Low-emphasis secondary action (`Close`, `Pause`, `Stop`, `Reset layout`, `Reset GM`, `Keep Grooving`).

### `ToggleButton` (`src/ui/ToggleButton.tsx`)

Pill-shaped button for binary toggles and top-bar status/panel triggers. Sets `aria-pressed={active}` automatically.

| Prop | Values | Default | Notes |
| --- | --- | --- | --- |
| `active` | `boolean` | `undefined` | Highlights in cyan/teal when `true`. |
| `tone` | `'default' \| 'ok' \| 'warn' \| 'danger'` | `'default'` | Status color override (e.g. `Audio: Live` → `'ok'`, `Click to Enable Audio` → `'warn'`). |
| `size` | `'xs' \| 'sm' \| 'md'` | `'md'` | `md` in top bar, `sm` in HUD, `xs` in compact racks. |

### `SegmentedControl` (`src/ui/SegmentedControl.tsx`)

Pill-shaped group of mutually exclusive options (mode switcher, bottom dock instrument tabs, Synth Lab waveform/filter/rate/render-mode selectors).

| Prop | Values | Default | Notes |
| --- | --- | --- | --- |
| `options` | `readonly { value: T; label: string }[]` | required | Options rendered in order. |
| `value` | `T` | required | Currently selected value. |
| `onChange` | `(value: T) => void` | required | Selection callback. |
| `ariaLabel` | `string` | required | Accessible group label. |
| `role` | `'tablist' \| 'group'` | `'group'` | Use `'tablist'` for view/tab switchers; `'group'` for parameter selectors. |
| `size` | `'sm' \| 'md'` | `'md'` | `md` for top bar / dock, `sm` for racks. |

### `Select` (`src/ui/Select.tsx`) and `Input` (`src/ui/Input.tsx`)

Rounded-rect form controls sized to align with `Button` in toolbars and panels.

| Prop | Values | Default | Notes |
| --- | --- | --- | --- |
| `size` | `'sm' \| 'md'` | `'md'` | Matches `Button` height (`26px` for `sm`, `30px` for `md`). |

All standard HTML `<select>` / `<input>` attributes (except native `size`) are forwarded. Pass a narrow width class (e.g. `studio-bpm-input`) only when layout requires a specific width.

### `Slider` (`src/ui/Slider.tsx`)

Styled `<input type="range">` with a consistent dark track, cyan thumb, focus-visible ring, and enlarged touch hit area (`44px` tall, `26px` thumb) on coarse pointers or when `data-touch-ui="true"` is active. Forwards all standard `<input>` attributes except `type`.

### `Badge` (`src/ui/Badge.tsx`)

Non-interactive pill label for status callouts, clip/instrument kinds, and warnings.

| Prop | Values | Default | Notes |
| --- | --- | --- | --- |
| `tone` | `'neutral' \| 'info' \| 'success' \| 'warn' \| 'danger' \| 'accent'` | `'neutral'` | Semantic color tone. |
| `size` | `'sm' \| 'md'` | `'sm'` | `sm` for uppercase metadata tags (`PHASE`, `DRUMS`, `SPIKE`), `md` for status banners. |

### `Drawer` (`src/ui/Drawer.tsx`)

Shared slide-out panel with a consistent header, `Close` button, Escape-key dismissal, and optional click-outside backdrop.

| Prop | Values | Default | Notes |
| --- | --- | --- | --- |
| `open` | `boolean` | required | Renders `null` when `false`. |
| `title` | `string` | required | Heading displayed in the drawer header. |
| `onClose` | `() => void` | required | Invoked by the Close button, Escape key, and backdrop click. |
| `side` | `'right' \| 'left' \| 'bottom'` | `'right'` | Edge the drawer slides from (`bottom` renders as a bottom sheet). |
| `width` | `'default' \| 'wide'` | `'default'` | `360px` (`default`) or `440px` (`wide`) for left/right drawers. |
| `backdrop` | `boolean` | `false` | Adds a dimmed backdrop that closes on click. |

Use `<section className="ui-drawer-section">` inside a `Drawer` for separated sections with consistent uppercase headings.

## Touch & Tablet Accessibility

Tablets are a primary target for Sonic Bloom (especially `/studio`). Follow these rules for all new and updated UI:

1. **Meet touch target minimums automatically.** All `src/ui/` primitives scale up via `--ui-target-*` and `--ui-slider-*` tokens under `@media (pointer: coarse)` and `[data-touch-ui="true"]` (`42px` md, `38px` sm, `36px` xs, `44px` sliders) and set `touch-action: manipulation` to prevent double-tap zoom on rapid taps. Domain widgets (step cells, timeline lanes, resize handles) must provide comparable touch sizing under `@media (pointer: coarse)` and `[data-touch-ui="true"]`.
2. **Never rely on `:hover` for discoverability.** Interactive handles (such as clip resize grips) and actions must be visible or revealed on selection rather than only on hover.
3. **Never rely solely on HTML5 Drag-and-Drop.** Native `draggable`/`onDrop` does not work reliably on iPadOS/Android tablets. Pair drag interactions with single-tap workflows (e.g. tap-to-arm → tap-lane-to-place) or pointer-event gestures.
4. **Prevent scroll/drag conflicts on direct manipulation.** Any element supporting pointer drag/resize or swipe painting must set `touch-action: none` (or `pan-y` for horizontal sliders), capture the pointer with `setPointerCapture`, and handle `pointercancel`.
5. **Pair direct manipulation with discrete controls.** Fine-grained gestures like edge-resizing should also have one-tap inspector controls (e.g. `← Bar`, `Bar →`, `-1m`, `+1m`, `Delete`) for precision on touchscreens.
6. **Adapt multi-pane desktop layouts.** Avoid squeezing 4–5 docked panels onto tablet viewports; collapse secondary panels into tabs or `Drawer` sheets on coarse pointers or narrow screens (`<= 1024px`), with an optional manual toggle.

## Rules for Adding or Changing UI

1. **Reuse `src/ui/` first.** Do not write raw `<button>`, `<select>`, range `<input type="range">`, or text/number `<input>` elements with custom `.btn-*` or `.pill-*` classes for standard controls.
2. **Keep domain surfaces separate.** Musical/timeline interactive surfaces — such as on-screen piano keys (`.piano-key`), song progress segments (`.song-segment`), draggable clip browser cards (`.studio-browser-clip`), and step-sequencer grid cells (`.studio-step-cell`) — are domain widgets, not standard buttons, and may keep their dedicated classes in `src/styles.css`.
3. **Extend `src/ui/` when a pattern repeats.** If two or more views need a new control or variant (e.g. a shared `Modal` or `Slider`), add it to `src/ui/`, export it from `src/ui/index.ts`, and document it here rather than duplicating CSS across feature files.
4. **Use design tokens.** Prefer `--ui-*` CSS custom properties from `src/ui/ui.css` over hardcoded hex/rgba values when styling new shared primitives.
