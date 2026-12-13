# Askit Design System — Archival Instrument

## Visual Direction
Askit operates in two intentional modes:
- **Landing (`/`) — Persuade through Technical Proof:** Left-aligned editorial masthead paired with a live interactive RAG + MCP pipeline schematic and architectural specification ledger. Zero invented customer counts, zero stock illustrations, zero marquee ribbons, zero decorative glows.
- **Workbench (`/app/*`) — Operate Mode:** Restraint, scannability, tabular precision, and earned familiarity. Edge-to-edge architectural panes separated by 1px stone hairlines (`#262522`) rather than nested floating cards.

## Color Tokens (Warm Obsidian & Terracotta Signal)
- `--bg-canvas`: `#0C0C0B` — primary workspace canvas
- `--bg-panel`: `#121210` — navigation rail, inspector drawers, table headers
- `--bg-surface`: `#181816` — interactive controls, inputs, code blocks
- `--bg-hover`: `#20201D` — subtle hover elevation
- `--border-subtle`: `#262522` — structural 1px dividers
- `--border-strong`: `#363430` — focused inputs and active control borders
- `--fg-primary`: `#F2EFE9` — primary archival bone text (contrast > 14:1)
- `--fg-secondary`: `#A6A29A` — secondary prose and descriptions (contrast > 6.8:1)
- `--fg-muted`: `#78746C` — labels, captions, placeholders (contrast >= 4.5:1)
- `--accent`: `#D97736` — burnt terracotta signal reserved strictly for primary CTAs, active citation badges, and active trace spans
- `--accent-hover`: `#E5884A`
- `--accent-tint`: `rgba(217, 119, 54, 0.12)`
- `--status-ok`: `#4E9F76` — grounded, verified, connected
- `--status-warn`: `#D49B38` — abstained, low confidence, degraded
- `--status-err`: `#D15B56` — blocked injection, failed request, schema error

## Typography & Hierarchy
- **UI & Prose (`--font-sans`):** `Plus Jakarta Sans`, `Inter`, system sans. Fixed rem scale (`0.75rem`, `0.8125rem`, `0.875rem`, `1rem`, `1.25rem`, `1.5rem`, `2.25rem`). Sentence case on all navigation items, table headers, badges, and form labels (no tracked uppercase eyebrows).
- **Data & Protocol (`--font-mono`):** `JetBrains Mono` with `font-variant-numeric: tabular-nums` used exclusively for latencies (`ms`), chunk/document IDs, SHA-256 hashes, evaluation scores (`0.000`), and JSON-RPC payloads.

## Component & Motion Rules
- **No nested cards, no purple/blue gradients, no glass decorative halos, no emoji icons.**
- Consistent 1.5px stroke authored SVG icon set.
- Every interactive control defines `default`, `hover`, `focus-visible`, `active`, `disabled`, `loading`, and `error` states.
- Transitions limited to `150ms–200ms` exponential ease-out (`transform`, `opacity`, `background-color`, `border-color`) with full `prefers-reduced-motion: reduce` support.
