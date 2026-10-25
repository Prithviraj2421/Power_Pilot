# PowerPilot Design System (MASTER)

Page files in `pages/` override this file. Tokens live in `frontend/src/theme/tokens.css`; this document is the reason for each one.

## Provenance of this document

The brief in `docs/prompt-11-frontend.md` (Session A) is the source. The `ui-ux-pro-max` search tool was run with
`"AI data analytics BI platform verification trust dark" --design-system --variance 6 --motion 7 --density 8` and its output
**was not adopted as generated**: it returned a light palette (sky blue + gold), the category "Micro-Credentials/Badges" and
"Minimalism & Swiss Style", which contradict the brief. What was kept from the tool: the density/variance/motion dials, the
Fira Code + Fira Sans "Dashboard Data" pairing idea (we use JetBrains Mono + Inter instead, see Typography), the GSAP guidance
(pin at most one or two sections, `matchMedia('(prefers-reduced-motion)')` to skip motion, group DOM writes), the
`prefers-reduced-motion` and 4.5:1 contrast checklist, and the Three.js dispose/instancing guidance. What was rejected: the
light-only palette, the neon-purple "dark OLED" accent, the gold CTA, the `back.out` overshoot on dense data.

Dials: Variance 6 (balanced, not experimental in the workspace), Motion 7 (rich on the landing, restrained in the workspace),
Density 8 (dashboard, many numbers per screen).

## Principles

1. **Golden rule: every animation or 3D element shows something real.** A ring is a pipeline stage that exists; a particle is a row;
   a count-up ends on a computed value. Anything illustrative is labelled "Illustration".
2. **A number is a claim.** Every structured number is rendered by `<VerifiedNumber/>`, which says whether it was verified,
   derived or could not be computed, and where it came from.
3. **Colour carries meaning, so only meaning gets colour.** One accent (cyan) says "interactive / PowerPilot". Four meaning colours say
   what a result is. Nothing else is saturated.
4. **Colour is never the only signal.** Every status has a glyph and screen-reader text beside the colour.
5. **Dark first, light available.** Both themes meet 4.5:1 for text (measured in `theme/tokens.test.ts`).
6. **Honesty over polish.** Weak benchmark numbers are shown with their scope. Empty states say there is nothing, not a placeholder.

## Rejected on purpose

Brutalism; light-only themes; pink/purple/violet AI gradients and any second accent hue; blur-3xl blobs; decorative particles that
mean nothing; emojis as icons; layout-shifting hover scales; invented numbers in any mock or hero.

## Colour

One accent, four fixed meanings, a neutral ladder. Hue of each meaning colour is fixed across themes; only its lightness moves so
that text on the theme's own background clears 4.5:1 (a bright green text on white would fail).

| Token | Dark | Light | Meaning |
|---|---|---|---|
| `background` | `#070B14` | `#F6F8FB` | page (deep navy / cool paper) |
| `card` | `#0C1220` | `#FFFFFF` | panels |
| `surface` | `#111A2B` | `#EDF1F7` | inputs, chips, rows |
| `surface-hover` | `#172238` | `#E2E8F1` | hover |
| `surface-active` | `#1D2B45` | `#D5DDEA` | pressed / selected |
| `border` | `rgba(148,163,184,.16)` | `rgba(15,23,42,.14)` | hairlines |
| `fg` / `fg-2` / `fg-muted` / `fg-subtle` | `#F1F5F9` `#CBD5E1` `#94A3B8` `#7C8BA3` | `#0B1220` `#263447` `#475569` `#5B6B80` | text ladder |
| `primary` (the ONE accent) | `#22D3EE` | `#0E7490` | interactive, brand, focus ring |
| `on-primary` | `#04141A` | `#FFFFFF` | text on a filled accent |
| `success` | `#34D399` | `#047857` | **verified / reproduced** |
| `warning` | `#FBBF24` | `#9A4A07` | **ambiguous / needs a human look** |
| `danger` | `#F87171` | `#B91C1C` | **failed / not reproducible / rejected** |
| `derived` | `#94A3B8` | `#475569` | **computed from other numbers, not independently verified** |

Muted fills (`*-muted`) are the same hue at 12% alpha. Charts read these tokens at runtime (`theme/colors.ts`); no raw hex in components.

## Typography

- Sans: **Inter** (self-hosted `@fontsource`, latin subset). Mono: **JetBrains Mono** for formulas and every `<VerifiedNumber/>` (tabular figures).
- Self-hosted, not Google Fonts: the Power BI window (`/live`) can be offline.
- Scale (px): 12 / 14 / 16 / 20 / 28 / 44 (hero up to 72 with `clamp`). Numbers use `font-variant-numeric: tabular-nums`.
- Hindi and Marathi render through the system Devanagari fallback; no web font is shipped for them.

## Space, shape, depth

- 4px base. Dense workspace uses 8/12/16; landing sections use 64-120.
- Radius 8 (controls), 12 (cards), 16 (modals). No pill buttons except status chips.
- Depth is a hairline border plus a short shadow; glass blur only on the command palette and the navbar, never stacked.
- Glow is allowed only on the primary accent and only when it means "live" (verifying, connected). No ambient glow.

## Motion

- Durations: 120ms feedback, 200ms state, 320ms layout, 600ms+ only for the landing scenes. Ease `cubic-bezier(.2,.8,.2,1)` (no overshoot on data).
- Route change: 160ms fade+8px rise via `AnimatePresence`. Sidebar active pill moves with a shared `layoutId`.
- Count-up: 600-900ms, once, when first visible. The final value is in the DOM from the first paint for assistive tech.
- GSAP ScrollTrigger: landing only; pin at most 1-2 sections; `matchMedia` gates everything.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no count-up, no route transition, no parallax, no auto-rotation; the landing shows the
  static diagram and stacked sections. Same information, no movement.

## 3D rules (src/three/ only, lazy-loaded)

- Quality tier chosen once: reduced motion, no WebGL, or `hardwareConcurrency <= 4` gives the static SVG/CSS fallback of the same content.
- Bloom only on the high tier. DPR capped at 2. Instanced meshes for particles. Render loop pauses when off-screen or the tab is hidden.
- Dispose geometries, materials and textures on unmount. No 3D on `/live`.

## Components

- `VerifiedNumber`: value + unit + status glyph + provenance card (formula, question, columns, rows used/total). Non-finite shows "not computed".
- Buttons: filled accent (primary), outline (secondary), ghost. Visible 2px focus ring in `primary`. Min target 44px on touch.
- Cards: 1px border, 12px radius, no hover lift in the workspace (density); landing cards may lift 2px.
- Status chips: glyph + word + meaning colour at 12% fill.
- Skeletons wherever data loads; never a blank panel.

## Accessibility and responsive checklist

- [ ] Text 4.5:1 (UI 3:1) in both themes, measured
- [ ] Visible focus on every interactive element; keyboard path for provenance cards (Esc closes)
- [ ] `prefers-reduced-motion` honoured
- [ ] 375 / 768 / 1024 / 1440 px, no horizontal scroll, nothing hidden behind fixed bars
- [ ] SVG icons only (lucide), `cursor-pointer` on clickable things
- [ ] Console clean; no layout shift from late fonts (font-display: swap with metric-compatible fallback)
