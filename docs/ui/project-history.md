# Project History tab

Source: `src/renderer/src/components/projects/history-tab.tsx`, `src/renderer/src/components/projects/history/*.tsx`, `src/renderer/src/components/strata/slab.tsx`, `src/renderer/src/components/motion/glide.ts`, `src/renderer/src/data/strata.ts`     Opens from: a stack on Projects, a plate on a Store's page, or the Project page History tab (`#/projects/<key>/history/<branch>?commit=<id>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Stack and timeline

```text
+-[1] BranchBar ------------------------------------------------------------------------------+
| ( main ) (|feature-login|) ( fix-orders ) <all Branches>                                    |
+-[2] StrataView -----------------------------------------+-[3] VersionSummary ---------------+
|   /outline\     --- newer version          2 h          | Extract session hook              |
|   /ACCENT  \\   --- Extract session hook   6 h          | 0dcdbd8a   6 h                    |
|   /plate   \    --- Pin toolchain          9 h          | <edit> src/session.ts    +48 -12  |
|   /plate   \    --- Update lockfile        2 d          | <add>  src/token.ts      +96      |
|                                                         | <v> Direct   Rework login         |
|                                                         | [Full details & diff]             |
+-[4] Timeline -------------------------------------------+-----------------------------------+
|              fix-orders o--o--o--\            |                                             |
| main o--o--o--o--o--o--o--o--o--o--o--o--o---|- - - - (pale: not reached yet)              |
|                         \--o--o--o--o--o--( O )- - -  feature-login                        |
| Dec 16     Dec 21     Dec 26          ( Dec 31 10:53 )                                      |
+---------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | BranchBar | components/projects/history/branch-bar.tsx:32 | main and the Branches worked on last, the chosen one filled; the last button opens search, filters and `BranchTree` in a Popover |
| [2] | StrataView | components/projects/history/strata-view.tsx:45 | The chosen version drawn out in the accent color, what it was built on under it, newer versions as outlines; tiles on its face count its changed files, up to five |
| [3] | VersionSummary | components/projects/history/version-summary.tsx:51 | Message, id and time move with the stack; files with line counts, attribution and Session are read once a version stays on show |
| [4] | Timeline | components/projects/history/timeline.tsx:88 | Every Branch over time; lanes from `lanes.ts`; the playhead shows the chosen version's time |

What a stack holds comes from `strataOf` (data/strata.ts:25): the Branch's own Commits, then its parent's history from the fork point down, to main. A fork point outside the loaded history ends the stack; nothing is invented under it.

Moving through versions:
- One number, the position in the stack, moves on a spring (`Glide`, components/motion/glide.ts:18). The plates, their names, the summary's title and the playhead are all drawn from it in the same frame, so it can be redirected at any moment without a jump.
- Drag anywhere on the timeline, wheel over the stack, or use Up / Down / Home / End in its list and the arrow keys, Home and End on the time pill (`role="slider"`). Coming to rest writes `?commit=`.
- Click a version of another Branch on the timeline, or a Branch name, to switch to it: versions both Branches share stay where they are.

## States

- Opening from a stack or plate: the versions already known are drawn at once (`mergeRead`, components/projects/history-tab.tsx:56); the other Branches and the timeline follow. Opened any other way: `Loading`.
- Failed: `LoadError` with Retry. No history at all: `Empty` `No history yet`; a Branch with none: `No versions on this Branch`. Some reads failed: `AsyncBanner kind="partial"`.
- `?commit=` outside the loaded history: `MissingNote` (components/projects/history-tab.tsx:406) names the id and offers to read it; no other version stands in for it.
- No Session made the version: `No Session recorded for this version`, never shown as Direct.

## Menus and dialogs

```text
+-[1] Details Sheet (sm:max-w-2xl) --------------------------+
| Extract session hook                                   [x] |
| 0dcdbd8a   6 h ago                                         |
| <edit> src/session.ts  +48 -12       its diff, file by file|
| Session    Rework login          Attribution  <v> Direct   |
| Branch     feature-login         Parent       1a2b Pin ... |
| Author     builder               Time         Dec 31 10:53 |
+------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | CommitDetail in a Sheet | components/projects/history/commit-detail.tsx:36 | Its diff, then what is known about it; a fact with nothing to say is left out. Ids of other versions close it and move the stack; closing returns the focus to its button |

## Notes

- Plates and names move by CSS transform only; nothing is drawn or removed inside the visible stack while it moves.
- The legacy `map` tab slug opens this tab.
