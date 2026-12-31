# Session detail page

Source: `src/renderer/src/components/sessions/session-page.tsx`, `src/renderer/src/components/sessions/session-metrics.ts`, `src/renderer/src/components/shared/commit-diff-view.tsx`     Opens from: Session links in Activity / Trajectory / Projects / Sidebar session details, or `#/sessions/<id>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Session detail layout

```text
+-[1] PageHeader ------------------------------------------------------------------+
| <Back> Fix checkout commit attribution  (Idle)     [Open in chat] [Open project]|
| s-fixture  main-store/shop  feature/checkout  Last activity - 1 minute ago      |
| [Attribution types] [Refresh]                                                   |
+-[2] Session summary Card ---------------------------------------------------------+
| Agent  Started  Ended  Recent activity  Agent model  Root agent                  |
| Turns: 2                         Tool calls: 2                                  |
| Workspace (Ready)     Branch and Workspace head (mono feature/checkout, commit)  |
+-[3] Commits and attribution Card (immediately follows summary Card) --------------+
| (CardTitle + count Badge, no CardDescription)            [Attribution types]   |
| Session Commits Table (8 cols, min-w-[72rem], inner scroll):                     |
| Commit | Relationship | Branch | Source / operation | Outcome | Attribution | ..|
+-[4] Errors and recovery Card --------+ +-[5] Recovery and persistence Card ------+ |
| Recovery required / Can continue    | | Saved to project journal                | |
| Error list with error codes (sans)  | | Saved / last seq 24 / 24, Pending 0     | |
+-------------------------------------+ +----------------------------------------+ |
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Session PageHeader | components/sessions/session-page.tsx:87 | Session identity, branch/store context and Open in chat / Open project actions |
| [2] | Session summary Card | components/sessions/session-page.tsx:398 | First card: agent, timing, plain Turns/Tool calls counts, Workspace, head (no CardDescription or source subtitles) |
| [3] | Commits and attribution Card | components/sessions/session-page.tsx:468 | Second card directly adjacent to summary; holds Session Commits table |
| [4] | Session Commits table | components/sessions/session-page.tsx:485 | 8 columns: Commit, Relationship, Branch, Source/operation, Outcome, Attribution type, Time, sr-only Actions |
| [5] | Errors and recovery Card | components/sessions/session-page.tsx:518 | Recovery eligibility and error details in UI sans |

## Turn and Tool call metric source

`sessionMetrics(session, trace)` (`session-metrics.ts`, unit-tested by `test/session-metrics.test.mjs`) computes `turns` and `toolCalls`: complete traces (`trace.from === 0 && trace.records.length >= trace.total`) are counted from trace rows, partial 300-row tail windows never overwrite `session.execution.turns` / `session.usage.toolCalls` totals, and missing session totals fall back to loaded trace window counts. The UI renders only the two numeric values in `font-sans text-base font-medium tabular-nums` spans without provenance subtitles or `Runtime total` / `Reported total` lines. Cards omit `CardDescription` subtitles; Errors and recovery shows real `Alert` errors and failed trace steps (never filler `Recovery lets...` / `No Session...` / child-count lines) and non-portable Save/Reconcile reasons move to button `title` tooltips. Session loading/error `mx-auto max-w-3xl` containers use `w-full` and the same workspace gutters as PageHeader.

## States

Loading / missing Session (`Session` h1 with skeleton or not-found Alert and Back action), Reconnecting / Stale notice when SSE drops, partial data warnings for `journalError` / `persistenceError` / `partialErrors`, empty Commits state explaining no Commits are linked yet. Unknown outcome never renders as Success.

## Menus and dialogs

```text
+-[1] Commit detail Sheet (sm:max-w-3xl = 768px, 16px radius) -----------------------+
| Relationship Badge  [Attribution type Badge]                                [x] |
| dddddddd...full commit id (SheetTitle font-mono text-sm break-all)               |
| Branch feature/checkout - <time> (Description)                                  |
| Facts card: Branch Workspace Project Operations Tool call Recorded paths (mono) |
| Attribution evidence (bulleted list of rule and recorded ids, font-sans)        |
| Commit diff section (section aria-label="Commit diff", mono lines, inner scroll)|
| [Open Commit in History]*                                                       |
+--------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Session Commit Sheet | components/sessions/session-page.tsx:673 | 768px Sheet with attribution evidence, Commit diff and History link |

Row click or Enter/Space on a focusable `SessionCommitTableRow` opens the Sheet. `Open Commit in History` navigates to Project History focused on that Commit; browser Back / in-page Back returns to `#/sessions/<id>` with h1 intact.

## Notes

Save now / Reconcile buttons in Recovery and persistence call persistence actions and show pending state; error results keep original error codes.
