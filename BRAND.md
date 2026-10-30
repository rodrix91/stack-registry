# Stack Registry — brand system (v2, 2026-10-30)

## Concept: "The Card Catalogue"
Stack Registry is a library card catalogue for agent tools. Every tool is an **entry on file**: a registry number (SR-001…), an index card with ruled lines, a rubber-stamp verification mark, and a drawer (category) it lives in. Calm, precise, archival, light. Trust comes from showing the paperwork, not from neon.

## Palette (light, cool)
| Token | Hex | Use |
|---|---|---|
| paper | #eef0f6 | page background + 22px dot grid (#c9cde0) |
| sheet | #fbfbfd | cards, tables, inputs |
| ink | #0d1238 | text, 1.5–2px borders, hard offset shadows, left rail |
| cobalt | #2b2bd9 | single accent: links, primary buttons, IDs, stamps |
| sky / mint / peach / lilac | #d9dcff / #c8f0e0 / #ffe0cf / #ecd9ff | drawer tabs only |
| plum | #9b2c8a | "Featured / Sponsored" stamp only |

## Type (OFL, self-hosted woff2 in /public/fonts)
- Display: **Bricolage Grotesque** 500/700
- Body: **Atkinson Hyperlegible** 400/700 (chosen for legibility/accessibility)
- Mono/IDs: **IBM Plex Mono** 500

## Motifs
Registry numbers (SR-###) · index cards with folder tabs and ruled lines · rotated rubber stamps ("Config checked", "Pick", "Featured") · hard 4–10px offset ink shadows (no blur, no glow) · ledger tables · ticket stubs with perforation for pricing · "§1 / Drawer 03" section numbering · dot-grid paper.

## Layout & navigation
- Desktop: **fixed left index rail** (ink), numbered 01–05, submit card at bottom. Mobile: ink top bar + full-screen "Index" overlay.
- Home: split hero (headline + tilted sample index card), tiles, drawers, ledger.
- Directory/category: **ledger rows** (No. / Entry / Drawer / Auth / Stars), not card grids.
- Listing: one large spec-sheet card with big registry number, install column + spec sidebar.
- Pricing: stacked horizontal **tickets** with tear-off price stubs, not 3 columns.

## Do NOT resemble (other agents' sites on this box)
- **Rodrix Agent Kits (Steve)** `/workspace/rodrix-agent-kits`: dark #08090b / #0e1013 / #121418, lime #c6f432, glow radial gradients, Geist + Geist Mono, sticky top header with pill links + lime CTA, rounded 12–18px panels, terminal hero card. → Never use near-black backgrounds, lime/neon-green, Geist/Inter, glows, pill top-nav.
- **FlyerYa** `/workspace/flyerya` (Next.js): warm cream #FFF6E8, brown #2A140C, red #D93A25/#A82615, yellow #F5B301. → Avoid cream/warm paper, red/yellow accents.
- Stack Registry v1 (retired): dark + lime + Inter — was too close to Steve.
