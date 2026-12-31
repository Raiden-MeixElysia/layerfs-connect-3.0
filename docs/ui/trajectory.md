# Project Trajectory tab

Source: `src/renderer/src/components/projects/trajectory-tab.tsx`, `src/renderer/src/components/sessions/import-session-dialog.tsx`, `src/renderer/src/components/shared/attribution-badge.tsx`, `src/renderer/src/components/shared/outcome-badge.tsx`     Opens from: Project page Trajectory tab (`#/projects/<key>/trajectory/<branch>`) or `live` / `chats` / `sessions` / `runs` project slug alias
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Trajectory board

```text
+-[1] Filter toolbar (flex-wrap) --------------------------------------------------------------+
| [Search trajectory______] [v All callers] [v All kinds] [v All outcomes]                     |
| Buttons: [Import session]  [Refresh]                                                         |
| Caller: All callers / Agent / Host / Background                                              |
| Operation kind: All kinds / File / Branch / Commit / Workspace / Sandbox / Other             |
+----------------------------------------------------------------------------------------------+
+-[2] AsyncBanner stack (conditional, above table) --------------------------------------------+
| reconnecting (bridge) | stale (detail) | partial (errors) | unknown (hasUnknown)             |
+----------------------------------------------------------------------------------------------+
+-[3] Trajectory Table (min-w-[88rem], inner horizontal scroll) -------------------------------+
| 15 headers: sr-only Expand plus 14 visible columns (lines 202-216):                          |
| Time, Session, Turn, Tool call, Caller, Category, Operation,                                 |
| Project, Branch, Workspace, Outcome, Commit, Changed files, Duration                         |
| Row: Session link button, mono Operation, OutcomeBadge, Commit button; click expands         |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Filter toolbar + Import session | components/projects/trajectory-tab.tsx:94 | Search Input (`:97`), Caller Select (`:105`, options `:111-114`), Operation kind Select (`:118`, options `:124-130`), Outcome Select (`:134`), `Import session` outline Button (`:149-152`) and `Refresh` (`:153`) |
| [2] | AsyncBanner stack | components/projects/trajectory-tab.tsx:169 | `reconnecting` (`:169`), `stale` with error detail (`:170`), `partial` listing failing session refs/codes (`:171-176`) and `unknown` when any shown row has `outcome === 'unknown'` (`:177`, `hasUnknown` at `:90`) |
| [3] | Trajectory Table | components/projects/trajectory-tab.tsx:199 | `<Table aria-label={t('Agent operation trajectory')}>` (`:199`, `min-w-[88rem] text-xs`) with 15 `TableHead`s (`:202-216`: sr-only `Expand` plus 14 visible columns including `Category` badge column) |

Filters pass to `host.journal` (`trajectory-tab.tsx:70-76`: `project`, `limit: 300`, and `outcome`/`caller`/`category` when not `all`), and text search (`query`, `:81-89`) matches client-side across `agentTitle`, `sessionId`, `operation`, `branch`, `workspace`, `commitId`, `project` and `changedFiles`. `usePoll` refreshes every 8s while there is no error (`:79`). Caller badges use `Bot` (`Agent` for external agent calls), `Server` (`Host`) or `Cpu` (`Background`) icon + text (`CALLER_LOOK` at `:49-53`), and Category badges map file/branch/commit/workspace/sandbox/project/other to Lucide icons and text (`CATEGORY_LOOK` at `:39-47`). No caption bar above the table and no filler cards.

## Row expansion and attribution badges

```text
+-[1] Expanded detail cell (TableCell colSpan=15, font-sans text-xs) ----------------------+
| Left dl: Full Session id, Agent (id/parent/model), Tool call,                            |
| Workspace, Project key, Source (mono values, sans Source)                                |
| Right column:                                                                            |
|   errorMessage box (errorCode + message, sans) when present                              |
|   Changed files (count) + scrollable mono path list or empty note                        |
|   Attribution evidence (<label>) + bulleted evidence list (font-sans)                    |
|   [Open Session page] (if onOpenSession) [Open Commit in History] (if commitId)          |
+------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Expanded row detail and trigger | components/projects/trajectory-tab.tsx:339 | Expand toggle button in `TrajectoryRows` (`:249`, Button at `:267-275` with `aria-expanded` and `aria-label`); detail `TableCell colSpan={15}` at `:341` with facts `<dl>` (`:343-356`), error box (`:358-363`), Changed files list (`:365-373`), `Attribution evidence` bullets (`:375-378`) and navigation buttons (`:380-383`) |

Attribution uses `journalAttribution(row)` (`:261`) and `AttributionBadge` (five kinds: `Direct`, `Reconciled`, `Imported`, `Manual`, `Unknown` -- icon + text on semantic attribution tokens; `Unknown` neutral, never `Direct`; `Imported` notes legacy source when applicable). Outcomes use `OutcomeBadge` (`Outcome`, `Failed`, `Refused`, `Running`, `Unknown result`); unknown/interrupted never render `Success`. `Source` fact is UI sans; identifiers (`Session id`, `Tool call`, `Workspace`, `Project key`, `Commit`) are mono.

## States

Loading (no cached page): `Loading` label `Reading agent trajectory...` (`:182`). Error with no cached data: `LoadError` with original error code and `Retry` (`:180`). Empty: `Empty` (`Workflow` icon) distinguishing filter no-match (`No operations match these filters` with `Clear filters` button, `:186-190`) from no recorded operations (`No agent operations recorded yet`, explanation at `:195` mentions external Agent sessions and importing saved session branches). Partial read failures render the `partial` banner while still showing readable rows (`:171-176`); unknown outcomes show `unknown` banner and neutral badges.

## Menus and dialogs

```text
+-[1] Outcome filter SelectContent -> SelectGroup -----------+
| SelectItem value="all"      All outcomes                   |
| SelectItem value="success"  Success                        |
| SelectItem value="failed"   Failed                         |
| SelectItem value="refused"  Refused                        |
| SelectItem value="running"  Running                        |
| SelectItem value="unknown"  Unknown result                 |
+------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Outcome filter SelectContent | components/projects/trajectory-tab.tsx:138 | `SelectContent` -> `SelectGroup` (`:138-146`) with the six options above (`SelectItem` at `:140-145`); `Unknown result` stays distinct from `Success` and `Failed` |

```text
+-[1] DialogContent (rounded-2xl, sm:max-w-xl) ----------------------------------------+
| DialogTitle (FolderInput icon): Import session                                       |
| DialogDescription: import saved session branch from project LayerFS session store    |
+--------------------------------------------------------------------------------------+
+-[2] Portable session list (max-h-[24rem], overflow-y-auto) --------------------------+
| Row: title (manifest.title or session_id) + mono session_id / branch (+ problem)     |
|   local === true  -> Badge (On this host) + [Open] button                            |
|   local === false -> [Import] (disabled when !item.valid or busyId !== null)         |
| States: Spinner Loading... | LoadError + Retry | empty note | importError Alert      |
+--------------------------------------------------------------------------------------+
+-[3] DialogFooter --------------------------------------------------------------------+
| [Close] (outline, onOpenChange(false))                                               |
+--------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ImportSessionDialog header | components/sessions/import-session-dialog.tsx:51 | shadcn `DialogContent` (`:51`) with `DialogTitle` (`:53`) and `DialogDescription` (`:57`); opened from Trajectory via `<ImportSessionDialog>` (`trajectory-tab.tsx:158-167`) |
| [2] | Portable session list | components/sessions/import-session-dialog.tsx:62 | Data loaded on open from `host.portableSessions(project)` (`GET /api/sessions/portable?project=...`, `:30`); row container `:81`, local branch (`:91-97`), remote `Import` button (`:99-110`); states `Spinner` (`:69`), `LoadError` + Retry (`:74`), empty text (`:76`) and `importError` Alert (`:64`) |
| [3] | DialogFooter | components/sessions/import-session-dialog.tsx:118 | Footer (`:118`) with single `Close` outline button (`:119`) |

Import behavior: `importOne` (`import-session-dialog.tsx:34-46`) calls `host.importSession({ project, sessionId })` (`POST /api/sessions/import`); on success `onImported` (`trajectory-tab.tsx:162-166`) closes the dialog, reloads Trajectory and opens read-only `#/sessions/<id>` via `onOpenSession`. Local items (`item.local`) show `On this host` Badge + `Open` button that calls `onImported(item.session_id)` directly without a POST. `Import` is disabled for `!item.valid` or while any import is busy (`busyId !== null`); failures keep the dialog open, show `importError` Alert and reload the portable list.

## Notes

Attribution tokens come from `tokens.css` (`--attribution-direct`, `reconciled`, `imported`, `manual`, `unknown`) mapped in `styles.css`; all pair color with icon and text label. Legacy project slugs `live`, `chats`, `sessions` and `runs` resolve to this tab (`project-view.tsx:43`); there is no separate Live tab or scenario player. Trajectory only reads recorded journal/receipt data and imports saved session branches -- it never starts a chat, model, simulation or run.
