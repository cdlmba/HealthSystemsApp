# Design system

HealthSystemsApp uses the Apple-style monochrome matte system from [cdlmba/tsd-crm](https://github.com/cdlmba/tsd-crm) (`src/app/globals.css` and `DESIGN.md` there). Safe Diner implements it in plain CSS in [`safe-diner/src/styles/tokens.css`](safe-diner/src/styles/tokens.css) and [`app.css`](safe-diner/src/styles/app.css). Dean Tracker, the root app, implements it with Tailwind v4 in [`src/index.css`](src/index.css).

## Rules

- Monochrome. The primary action is ink on light and paper on dark (`--accent` / `--cta`). There is no brand color.
- Color is only for status: danger for failing or closed, success for passing, warning for caution. Show status as colored inline text separated by `·`, not as tinted badges or pills.
- Matte surfaces. No `backdrop-filter`, glass, glows, or gradients. Bars and sheets are solid with a 1px hairline.
- Shadows only on floating layers: sheets, modals, and the tab bar.
- No eyebrows or decorative badges.
- Touch targets are at least 44px. Body text is at least 16px on mobile. Long prose uses a line height of 1.6 to 1.75.
- Offline-safe type: no web fonts. The stack lists Geist first but never loads it, so it falls through to the system font (SF Pro on Apple devices).

## Tokens

TSD CRM names in parentheses where Safe Diner's differ.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#ffffff` | `#000000` | Page canvas, header |
| `--surface` | `#f5f5f7` | `#161617` | Cards, grouped lists |
| `--surface-elevated` | `#ffffff` | `#1c1c1e` | Sheets, tab bar, select popups |
| `--surface-subtle` | `rgba(0,0,0,0.03)` | `rgba(255,255,255,0.04)` | Inset panels, search, segmented track, selected chip |
| `--surface-hover` | `rgba(0,0,0,0.06)` | `rgba(255,255,255,0.07)` | Pressed rows |
| `--field-bg` | `#ffffff` | `rgba(255,255,255,0.06)` | Text fields |
| `--border` | `rgba(0,0,0,0.08)` | `rgba(255,255,255,0.08)` | Hairlines |
| `--border-strong` (`--border-hover`) | `rgba(0,0,0,0.16)` | `rgba(255,255,255,0.16)` | Outlined buttons, chips, fields |
| `--text` (`--text-primary`) | `#1d1d1f` | `#f5f5f7` | Primary text |
| `--text-secondary` | `#424245` | `#a1a1a6` | Secondary text |
| `--text-tertiary` (`--text-muted`) | `#6e6e73` | `#86868b` | Captions, group titles, inactive tabs |
| `--accent` (`--cta-bg`) | `#1d1d1f` | `#f5f5f7` | Primary button, links |
| `--accent-hover` (`--cta-bg-hover`) | `#000000` | `#ffffff` | Primary hover |
| `--accent-contrast` (`--cta-fg`) | `#ffffff` | `#000000` | Text on primary |
| `--danger` | `#d70015` | `#ff6b6b` | Failing, closed, errors |
| `--success` | `#1f8a3b` | `#4ade80` | Passing |
| `--warning` | `#b25000` | `#fbbf24` | Caution |
| `--focus-ring` | `rgba(29,29,31,0.8)` | `rgba(245,245,247,0.85)` | `:focus-visible` outline |
| `--scrim` | `rgba(0,0,0,0.32)` | `rgba(0,0,0,0.7)` | Sheet backdrop |
| `--shadow-elevated` | `0 24px 48px -16px rgba(0,0,0,0.16)` | `0 24px 48px -16px rgba(0,0,0,0.7)` | Floating layers |
| `--segment-active` | `#ffffff` | `rgba(255,255,255,0.12)` | Selected segment |

Type: `--font-sans` is `"Geist", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, ui-sans-serif, system-ui, sans-serif` and `--font-mono` is `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`. Numbers use `tabular-nums`. Sizes: 10px tab labels, 12px captions, 13px secondary text and group titles, 14px buttons, 15px row titles, 16px body, 17px nav and sheet titles, 30px page titles. Display text is weight 600 with `-0.015em` tracking; there is no 700.

Radii: 8px search fields and segments, 12px buttons, fields, and inset panels, 16px cards and grouped lists, 24px sheets, pill for chips, small buttons, and the tab bar. Spacing follows the 4px Tailwind scale.

Motion: 0.15s ease for color and border changes, 0.2s for sheets (fade plus a 16px slide up), and `scale(0.98)` on press.

## Theming

TSD CRM defaults to dark on `:root`, overrides with `html[data-theme="light"]`, and resolves a stored `system | dark | light` mode with `matchMedia('(prefers-color-scheme: light)')`. Safe Diner has no theme toggle, so it follows the system setting with `prefers-color-scheme`, which matches TSD CRM's system mode. Set `color-scheme` with each palette so native controls match, and keep the `theme-color` meta tags in step with `--bg`.

## Components

- **Primary button:** `--accent` fill and border, `--accent-contrast` text, 44px tall, 12px radius, 14px semibold. Hover uses `--accent-hover`.
- **Secondary button:** transparent, `--text`, 1px `--border-strong`. Hover fills `--surface-subtle`. Ghost buttons are plain `--text-secondary`; destructive buttons are outlined with `--danger` text.
- **Small button:** 36px pill, 13px medium, as in the header's Add button. Icon buttons are 36px circles in `--text-secondary`.
- **Card:** `--surface`, 1px `--border`, 16px radius, no shadow.
- **Grouped list:** a 13px regular `--text-tertiary` title above a `--surface` block with 16px radius and 1px dividers. Rows are at least 52px, with a 15px semibold title, a 13px secondary line, and a `--text-tertiary` chevron. Pressed rows use `--surface-hover`. Footers are 12px `--text-tertiary`.
- **Search field:** 36px, 8px radius, `--surface-subtle` with a 1px `--border` and a leading icon. Focus darkens the border to `--text-tertiary` and adds a 2px `--border` ring.
- **Text field:** `--field-bg`, 1px `--border-strong`, 12px radius, same focus treatment.
- **Segmented control:** a `--surface-subtle` track with a 1px border, 12px radius, and 4px padding. Segments are 13px medium `--text-tertiary`; the selected one uses `--segment-active`, `--text`, and a hairline shadow.
- **Chip:** 34px pill, transparent with 1px `--border-strong`. Selected chips fill `--surface-subtle` with a `--text` border.
- **Tab bar:** a floating solid pill, `--surface-elevated` with a hairline and `--shadow-elevated`, inset 12px from the edges and the bottom safe area. Items are at least 48px, 10px medium labels with 20px icons. Inactive items are `--text-tertiary` at stroke 1.75; the active item is `--text` at stroke 2.25, with no fill.
- **Header:** solid `--bg` with a bottom hairline, 56px tall, 17px semibold title.
- **Sheet:** `--scrim` backdrop, `--surface-elevated` panel with a 24px top radius and `--shadow-elevated`, a 17px semibold title, and a hairline under the header. Pad the bottom for the safe area.
- **Focus:** a global `:focus-visible` outline, 2px `--focus-ring` with a 2px offset.

## Root app (Dean Tracker)

Dean Tracker uses Tailwind v4 and shadcn, like TSD CRM, and keeps TSD CRM's variable names (`--text-primary`, `--text-muted`, `--border-hover`, `--cta-bg`, `--cta-bg-hover`, `--cta-fg`, and `--shadow-elevated-value` for the floating shadow) so they don't collide with shadcn's `--accent` and `--border`. Like TSD CRM, dark is the default on `:root`; the header toggle adds a `light` class to `<html>` and updates the `theme-color` meta tag.

[`src/index.css`](src/index.css) maps the palette to Tailwind colors, so components use classes rather than raw variables:

| Class suffix | Variable |
| --- | --- |
| `canvas` | `--bg` |
| `surface`, `surface-elevated`, `surface-subtle`, `surface-hover` | matching `--surface*` |
| `field` | `--field-bg` |
| `hairline`, `hairline-strong` | `--border`, `--border-hover` |
| `ink`, `ink-secondary`, `ink-muted` | `--text-primary`, `--text-secondary`, `--text-muted` |
| `cta`, `cta-hover`, `cta-fg` | `--cta-bg`, `--cta-bg-hover`, `--cta-fg` |
| `danger`, `success`, `warning` | matching status colors |
| `segment-active`, `scrim` | matching variables |

`shadow-elevated` is the floating-layer shadow. The shadcn variables (`--primary`, `--card`, `--muted`, and the rest) point at these tokens, so shadcn primitives follow the system. Radii use Tailwind's defaults: `rounded-lg` 8px, `rounded-xl` 12px, `rounded-2xl` 16px, `rounded-3xl` 24px.

Shared classes in `src/index.css` cover the app's recurring patterns: `tsd-card` and `metric-card` (cards), `section-header` (group titles), `bottom-nav` (tab bar), `gym-input` (large number field), `rir-btn`, `day-chip`, and `bool-btn` (chips).
