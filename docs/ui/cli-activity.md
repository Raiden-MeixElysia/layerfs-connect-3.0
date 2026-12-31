# Activity (Session operation journal and LayerFS CLI calls)

Source: `src/renderer/src/components/activity/activity-page.tsx`, `src/renderer/src/components/shared/outcome-badge.tsx`, `src/renderer/src/components/shared/attribution-badge.tsx`     Opens from: Sidebar footer Activity button or `#/activity` (also project Activity tab via `embedded`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Activity board

```text
+-[1] PageHeader (standalone route) ------------------------------------------------+
| Activity                                                          [6 rows]     |
| Agent sessions, tool calls, LayerFS operations, outcomes, and Commit evidence.  |
+-[2] Filter row ------------------------------------------------------------------+
| [Search session, tool, branch, commit...] [v Session operation journal]         |
| [v All outcomes] [Attribution types] [Refresh]                                  |
| (Source select All activity / Agent / User appears for CLI source)              |
+-[3] Activity Table (min-w-[88rem], inner horizontal scroll) -----------------------+
| Time | Session | Agent | Operation | Project | Branch | Workspace | Outcome |   |
| Commit | Attribution type                                                         |
| 2m.. | s-fix.. | agt | fs.write (mono op)  | shop | feat | /ws | Success | dddd |D|
| 5m.. | s-unk.. | agt | store.sync          | shop | main | /ws | Unknown result |U|
+----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Activity PageHeader | components/activity/activity-page.tsx:241 | Standalone PageHeader (hidden when embedded in Project Activity tab) |
| [2] | Filter controls | components/activity/activity-page.tsx:325 | Source select (journal / CLI calls), Outcome filter, Attribution legend, Refresh |
| [3] | Activity Table | components/activity/activity-page.tsx:448 | Fixed 10 columns: Time, Session, Agent, Operation, Project, Branch, Workspace, Outcome, Commit, Attribution type |

Standalone Activity PageHeader and body container share `w-full` and `px-6 @min-[56rem]/workspace:px-8` gutters (`project-view.tsx` embedded Activity tab keeps its compact flex gutters).

## Outcome and attribution semantics

`OutcomeBadge` (`<OutcomeBadge outcome={row.outcome} errorCode={row.errorCode} />`) maps success -> `Success` (green check), failed/refused -> `Refused` / failure badge with `Denied` label when refused (`errorCode` preserved in detail Alert), unknown/interrupted -> `Unknown result` (never Success). `AttributionBadge` shows `Direct`, `Reconciled`, `Imported` (with `Legacy dsh-layerfs record` note when imported), `Manual`, or `Unknown`. `Outcome` and `Operation` use UI sans; `Branch`, `Commit`, `Workspace` path, session/turn/tool ids use mono.

## States

Loading, Empty (`Real LayerFS CLI invocations appear here...`), Partial data banner (`CLI_EXPANDED_ACTIONS` cap notice), Error Alert with error codes, Reconnecting/Stale from SSE. CLI actions that never launched a process show `No CLI launched` outcome with `Unknown` attribution (never Direct, never Success).

## Menus and dialogs

```text
+-[1] Activity detail Sheet (sm:max-w-xl = 576px, 16px radius) ----------------------+
| [2] (Success) OutcomeBadge [Session journal / CLI invocation]               [x] |
| fs.write (SheetTitle, mono)                                                      |
| fs.write - <time> (Description)                                                  |
| (Direct) AttributionBadge   + [Error Alert with original errorCode if failed]    |
| [3] Operation context (dl): Session Turn Tool call Agent Operation Project      |
| Workspace Commit Duration [Exit code only when numeric - never "undefined"]     |
| Command arguments (redacted) (mono pre, only for CLI rows with argv)            |
| Recorded file paths / Commit file changes (mono list or guidance text)          |
| Attribution evidence - Direct (bulleted evidence list)                          |
| [Open Session page]   [Open Commit in History]                                  |
+--------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Activity detail Sheet | components/activity/activity-page.tsx:549 | 576px right Sheet, Escape closes, focus returns to row |
| [2] | OutcomeBadge + source badge | components/activity/activity-page.tsx:556 | Source badge distinguishes journal vs CLI invocation |
| [3] | Operation context dl | components/activity/activity-page.tsx:588 | Exit code row rendered only when exitCode !== null (number) |

## Notes

Selecting a row opens the Sheet via click or Enter/Space; `Open Session page` navigates to `#/sessions/<id>` and `Open Commit in History` opens Project History at `?commit=<id>`.
