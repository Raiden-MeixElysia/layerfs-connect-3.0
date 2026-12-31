# Project Trajectory tab

Source: `src/renderer/src/components/projects/trajectory-tab.tsx`, `src/renderer/src/components/shared/attribution-badge.tsx`, `src/renderer/src/components/shared/outcome-badge.tsx`     Opens from: Project page Trajectory tab (`#/projects/<key>/trajectory/<branch>`) or `#live` / `#runs` alias
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Trajectory board

```text
+-[1] Filter toolbar --------------------------------------------------------------+
| [Search trajectory________] [v Caller] [v Operation kind] [v Outcome filter] [Refresh] |
+-[2] AsyncBanner kind="unknown" (when hasUnknown) ---------------------------------+
| Some operations or commits are not directly linked; outcome and attribution     |
| stay Unknown / Reconciled and are never shown as Direct or Success.              |
+-[3] Agent operation trajectory Table (min-w-[88rem], inner scroll) ----------------+
| [Expand] Time | Session | Turn | Tool call | Caller | Category | Operation | ... |
| Project | Branch | Workspace | Outcome | Commit | Changed files | Duration      |
| [>] dddd... 2m | s-1 | 1 | tool-1 | agent | fs | fs.write | shop | feat | /ws | ..|
+----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Filter toolbar | components/projects/trajectory-tab.tsx:96 | Search input, Caller, Operation kind and Outcome Selects |
| [2] | AsyncBanner kind="unknown" | components/projects/trajectory-tab.tsx:161 | Banner shown when page has unknown-attribution rows; never marks Direct |
| [3] | Trajectory Table | components/projects/trajectory-tab.tsx:185 | 14 columns including Category badge column and sr-only Expand |

## Row expansion and attribution badges

```text
+-[1] Expanded row detail (inside colSpan row) -------------------------------------+
| Attribution evidence (Reconciled)                                                |
| - Rule: linked through reconciliation or inherited log records                  |
| - Session recorded: s-fixture                                                    |
| - Tool call recorded: tool-2                                                     |
+---------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Row expand trigger and evidence list | components/projects/trajectory-tab.tsx:257 | Expand button toggles evidence row; items use font-sans |

Columns: sr-only `Expand`, `Time`, `Session`, `Turn`, `Tool call`, `Caller`, `Category`, `Operation`, `Project`, `Branch`, `Workspace`, `Outcome`, `Commit`, `Changed files`, `Duration`. Required fields from spec are all present; `Category` is an extra badge column. No caption bar (`{shown} of {total} matching operations` / `Newest first...`) sits above the table; semantic `AsyncBanner` and `Alert` notices above the table are kept.

## States

Loading: skeleton/spinner rows. Empty: Empty component explaining no operations match the filter with Reset filters action. Error / Offline / Partial: Alert with original error code and Retry. Unknown attribution renders neutral `Unknown` badge (`--attribution-unknown` gray token, help/circle icon) and never `Direct` or `Success`.

## Menus and dialogs

```text
+-[1] Outcome filter SelectContent -----------------------------------------------+
| ( ) All outcomes    ( ) Success     ( ) Failed   ( ) Refused                    |
| ( ) Running         (*) Unknown result (shown as "Unknown result" text)         |
+---------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Outcome filter SelectContent | components/projects/trajectory-tab.tsx:143 | Outcome options keep Unknown result distinct from Success and Failed |

No modal dialogs belong to Trajectory itself; popups are shadcn Select menus and row links.

## Notes

Attribution token colors: Direct `#1d4ed8`, Reconciled `#6c57b2`, Imported `#885b0a`, Manual `#146c63`, Unknown neutral; all meet WCAG AA on 8% tint backgrounds.
