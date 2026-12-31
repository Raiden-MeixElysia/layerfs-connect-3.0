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
| Turns: 2 (source - Runtime total: n)   Tool calls: 2 (source - Reported total)  |
| Workspace (Ready)     Branch and Workspace head (mono feature/checkout, commit)  |
+-[3] Commits and attribution Card (immediately follows summary Card) --------------+
| Session -> Commit links summary                          [Attribution types]   |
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
| [2] | Session summary Card | components/sessions/session-page.tsx:398 | First card: agent, timing, Turns/Tool calls with source and total comparison, Workspace, head |
| [3] | Commits and attribution Card | components/sessions/session-page.tsx:477 | Second card directly adjacent to summary; holds Session Commits table |
| [4] | Session Commits table | components/sessions/session-page.tsx:497 | 8 columns: Commit, Relationship, Branch, Source/operation, Outcome, Attribution type, Time, sr-only Actions |
| [5] | Errors and recovery Card | components/sessions/session-page.tsx:530 | Recovery eligibility and error details in UI sans |

## Turn and Tool call metric source

`sessionMetrics(session, trace)` (`session-metrics.ts`) only counts rows from `trace` when the trace page is complete (`trace.from === 0 && trace.records.length >= trace.total`); otherwise it uses `session.execution.turns` and `session.usage.toolCalls` (fallback `session.execution.toolCalls`), and only falls back to the loaded trace window (labelled `Counted in loaded trace window` (localized to zh-CN in Chinese UI)) when session totals are missing. A tail window of 300 records never overwrites full-session totals. When runtime/usage totals differ from the trace source, the sans secondary line appends `Runtime total: {n}` (`Reported total: {n}` for tool calls) with Chinese translations in `connect3.ts` instead of the terse `exec` / `usage` tags. Session loading/error `mx-auto max-w-3xl` containers use `w-full` and the same workspace gutters as PageHeader.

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
| [1] | Session Commit Sheet | components/sessions/session-page.tsx:697 | 768px Sheet with attribution evidence, Commit diff and History link |

Row click or Enter/Space on a focusable `SessionCommitTableRow` opens the Sheet. `Open Commit in History` navigates to Project History focused on that Commit; browser Back / in-page Back returns to `#/sessions/<id>` with h1 intact.

## Notes

Save now / Reconcile buttons in Recovery and persistence call persistence actions and show pending state; error results keep original error codes.
