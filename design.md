<!-- Hallmark · pre-emit critique: P5 H4 E4 S5 R5 V3 -->
# Design — LayerFS Connect

Approved Cindy theme migration, 2026-11-07. Owner direction: one light theme,
closer Cindy geometry, no wallpaper options and no mobile testing. This is the shared visual system for
Projects, Storage, Activity, Settings, Project tabs and Session detail. Preserve their behavior and
LayerFS terminology while extending the system consistently across surfaces.
The coding agent Chat/composer, model settings, Machines and Backup/Bucket surfaces were later
removed per user directives.

## System and provenance

Genre: modern-minimal. App structure: Workbench with a continuous window canvas,
quiet sidebar, compact navigation and focused content. No marketing decoration.
The reference is the user-supplied Cindy screenshot and makecindy/cindy commit
`5c1ddeeab20476e9fc8fd40a99ad19ac958b7006`. Colors and geometry were verified
against its desktop theme source; screenshot motion was not inferred.

Cindy's code is Apache-2.0; adapted semantic theme values retain this source
credit (Cindy, Copyright 2026 XD Inc.). Connect keeps its own product identity
and artwork. No Cindy logo or character wallpaper is bundled.

## Tokens and typography

`src/renderer/src/tokens.css` holds the single light semantic palette and compatibility
aliases for Connect's existing shadcn consumers. `cindy-theme.css` adapts shared
surfaces; the existing `styles.css` keeps its framework imports and utilities.
Use existing semantic names rather than inline component colors. Use a cool neutral light-gray canvas and milky near-white raised surfaces. Use `--success`, `--warning`, `--destructive` for status and
`--link` / `--ring` for links and focus. Brand colors are limited to identity art.

Inter Variable is the UI family, with system/CJK fallbacks. Monospace is reserved
for code and identifiers. Foundation text is 14px.
Ordinary action controls use pills; secondary tabs use compact small corners,
content cards 12px, panels/dialogs/sheets 16px. Top-level page headers use
20px medium titles and small unboxed glyphs. Navigation and session rows follow
the supplied Cindy reference, with status and timestamps from real data. Spacing follows the
existing 4px scale, with named 8/12/16/24/32px tokens for shared adapters.

## Surfaces

One fixed light canvas spans the main work area. On macOS the sidebar uses
native sidebar vibrancy under an 85% neutral tint; other platforms use the
solid neutral fallback. There is no theme selector.
There are no wallpaper options (owner decision, 2026-11-07). Cards use opaque raised
surfaces and 12px corners; dialogs and sheets use 16px corners. Technical data, menus,
dialogs, code, diffs and editor surfaces use opaque semantic fills. Texture comes from the
native material, never grain or blue bevels.

## Interaction and accessibility

Use neutral ink hover/pressed states, visible blue keyboard focus, and explicit
status labels alongside colors. Default controls have no decorative shadows;
floating menus/dialogs may use the shared panel shadow. Fast/base/entry motion
uses 150/200/250ms; respect reduced motion. Success stays quiet.

Keep project/Store context, Branch/Commit attribution, read-only Session recovery facts and
destructive confirmations. Do not add Cindy-only controls without their behavior. At compact
renderer widths, the sidebar is a dismissible overlay. The native app retains its 900px
minimum width.

## Exports

The drop-in CSS export is `src/renderer/src/tokens.css`, using existing shadcn
variable names (`--background`, `--foreground`, `--card`, `--primary`, `--border`,
`--ring`) and the Tailwind v4 `@theme inline` mappings already in `styles.css`.
Do not regenerate an independent palette per page.
