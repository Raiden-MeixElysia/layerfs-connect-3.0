# Project History tab

Source: `src/renderer/src/components/projects/history-tab.tsx`, `src/renderer/src/components/projects/history/lineage-graph.tsx`, `src/renderer/src/components/projects/history/commit-detail.tsx`     Opens from: Project page History tab (`#/projects/<key>/history/<branch>`), `?commit=<id>` deep link, `#map` alias, or Session / Trajectory Commit links
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Lineage view

```text
+-[1] History toolbar --------------------------------------------------------------+
| [Search branches or commits________] [All|Open branches|Finished] [Map|Lineage]  |
+-[2] Branches aside ----------------+-[3] LineageGraph ----------------+----------+
| Branches 3                        | Fork ancestry: main > feature/.. | Commit   |
| v # main            2 L           | +--------------------------------+ panel   |
|   <git> feature/checkout  +2      | | feature/checkout (+2 chip)     | (see    |
|   <git> feature/review     +0      | | dddddddd Fix tax rounding...   | commit- |
|                                   | | ffffffff Publish totals      | detail) |
|                                   | main                           |         |
|                                   | dddddddd Apply checkout ...    |         |
|                                   +--------------------------------+         |
+-[4] MissingNote (only for ?commit= miss) -----------------------------------------+
| Commit (<id>) is not available in this history.                            [x] |
+----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | History toolbar Segmented controls | components/projects/history-tab.tsx:313 | Show Branches filter and View switch (Map / Lineage) |
| [2] | Branches sidebar | components/projects/history-tab.tsx:320 | Branch tree list beside graph |
| [3] | LineageGraph | components/projects/history/lineage-graph.tsx:70 | Keyboard-navigable commit DAG rows with lane chips |
| [4] | MissingNote | components/projects/history-tab.tsx:369 | Shown only when deep-linked ?commit= is absent from history |

## Lineage keyboard model and commit selection

```text
+-[1] Commit row button (aria-pressed) -----------------------+
| [commit id mono] [message] [time]              [branch chip] |
+-------------------------------------------------------------+
Branch chip is a SIBLING <button tabIndex={-1}> outside the row button (no nested buttons).
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | RowLine focusable row | components/projects/history/lineage-graph.tsx:336 | data-row-id preserves focus across branch changes via useLayoutEffect |

`ArrowUp`/`ArrowDown` move between commits, `ArrowLeft`/`ArrowRight` between lanes/parents, `Home`/`End` jump to ends; `onKeyDown` refocuses after commit via `data-row-id` refocus effect so `branch.name` key changes never drop focus to `<body>`. Selecting a commit updates `?commit=<id>` in the hash and keeps `branch` and `tab`. Branch tree rows use a Lucide `GitBranch` icon with plain `border-border` guide lines and no agent `AgentDot`; commit rows, breadcrumb items and Author facts omit colored lane/agent dots (`LaneMark` removed), while SVG topology lines in Map view keep lane-colored paths and graph nodes.

## States

Deep-link `?commit=<id>` selects the matching row and syncs detail panel; switching away to Trajectory/Workspaces and back restores Branch and tab. Missing commit shows `MissingNote` dismissible Alert with `aria-label="Dismiss"`. Loading and error states render inline placeholders / Retry.

## Menus and dialogs

```text
+-[1] Full details & diff Sheet (sm:max-w-2xl = 672px, 16px radius) -----------------+
| <branch chip> [Commit] [Head]                                              [x]  |
| Commit message (Dialog/Sheet Title, sans medium)                                |
| Commit id (mono)  Branch (mono chip)  Author  Time  Parent Commit                |
| Created by (mono op)  Agent Session  Turn  Tool call  Workspace                  |
| Outcome (OutcomeBadge)            Attribution & trust (AttributionBadge)        |
| Changed files and mono diff (inner horizontal scrollers)                        |
| [Full details & diff trigger opens this Sheet; Escape closes and returns focus] |
+--------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | CommitDetail | components/projects/history/commit-detail.tsx:140 | Full commit facts, attribution, lineage and file diff |

Inline commit panel uses `section` with `aria-label` from item kind; narrow layouts open the `Sheet` (`aria-label="Open full details and diff"` button) instead of squeezing three columns.

## Notes

`historyView` starts as `map` when route tab alias is `map`, otherwise `lineage`; Map view shares the same selection and `?commit=` deep link.
