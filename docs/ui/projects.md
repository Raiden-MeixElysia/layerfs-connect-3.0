# Projects

Source: `src/renderer/src/components/projects/projects-home.tsx`, `src/renderer/src/components/projects/home/project-table.tsx`, `src/renderer/src/components/projects/new-project-dialog.tsx`, `src/renderer/src/components/projects/delete-project-dialog.tsx`     Opens from: sidebar Projects or `#/projects`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Projects board

```text
+-[1] PageHeader (width="max-w-none") ---------------------------------------------------------+
| Projects                                       [Refresh]  [+ New project] (primary)          |
+----------------------------------------------------------------------------------------------+
+-[2] Filter Card (<Card size="sm">, CardContent flex-wrap) ------------------------------------+
| [Search projects____________] (x)  [v All statuses]  [v No grouping]  [v Recent activity]    |
+----------------------------------------------------------------------------------------------+
+-[3] ProjectTable (<Card>, one Card per group section) ----------------------------------------+
| CardHeader: CardTitle (role="heading" level 2: heading or Projects + count Badge)            |
| Table min-w-[104rem] text-sm (11 columns, horizontal scroll inside CardContent p-0):          |
| Project | Project key | Branch | Workspace | Recent commit | Last activity | Machine |       |
| Store | Sessions | Recent session | sr-only Actions                                          |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Projects PageHeader and actions | components/projects/projects-home.tsx:224 | `PageHeader` (`width="max-w-none"`, no subtitle) with Refresh Button (`:230`) and primary New project Button (`:233`) |
| [2] | Filter, Group and Sort Card | components/projects/projects-home.tsx:268 | shadcn `<Card size="sm">` holding `CardContent` (`:269`): Search Input (`:272`, Escape clears, X clear at `:281`), status Select (`:286`), group Select (`:300`) and sort Select (`:313`); 14px `text-sm` controls, popper `SelectContent` below trigger |
| [3] | ProjectTable Card partition | components/projects/home/project-table.tsx:73 | Each group `<section>` (`projects-home.tsx:336`) renders `ProjectTable` as its own `<Card>` with `CardHeader`/`CardTitle` (`:74-75`, `role="heading" aria-level={2}` plus count `Badge`), `CardContent p-0` (`:80`) and `Table` (`:81`) |

Layout and column facts:
- Filter Select options all render in popper `SelectContent` (`ui/select.tsx`): status options `All statuses`, `Needs attention`, `Unavailable`, `Unknown` (`projects-home.tsx:293-296`); group options `No grouping`, `By Store`, `By machine` (`:307-309`, `By machine` `disabled={!sandboxes}`); sort options `Recent activity`, `Name` (`:320-321`).
- Grouping (`groupRows`, `projects-home.tsx:36-55`): `none` returns `head: null` (`:37`) so each table's `CardTitle` reads `Projects`; `store` passes `StoreChip` plus a 14px family/machine fact span (`:48-52`); `machine` passes `MachineChip` or `Not running` (`:53`, `IDLE` bucket sorted last at `:45`). When `sandboxes` is null, machine grouping falls back to `none` (`:217`). Group headings live inside each group's `CardTitle`, never as loose headings above bare tables.
- Status priority in `ProjectRowStatus` (`home/project-table.tsx:42-59`): `down`/`storeDown` -> `Store down` (`:46`); `busy`/`storeOp`/`Busy` refusal -> `Busy` (`:48`); `unresolved` -> `Unknown` (`:50`); `detail.state === 'error'` -> `Unavailable` (`:52`); other `refusal` -> `Refused` (`:54`); loading without branch -> `Reading...` (`:56`); else `Ready` (`:58`). Busy refusals stay `detail.state = 'loaded'` (`projects-home.tsx:142`) so they never show `Unavailable` or `Refused`. All status chips pair icon and text on 14px outline Badges.
- Column cells (`home/project-table.tsx`): `Project` name + `ProjectRowStatus` (`:106`), `Project key` mono `truncate` (`:120-121`), `Branch` button stopping propagation (`:123-133`), `Workspace` mono `truncate` (`:138-142`), `Recent commit` short hash + truncated message + relative time (`:145-158`), `Last activity` tabular time (`:161`), `Machine` plain non-interactive `<span>` (`:164-168`, `Any machine` for PostgreSQL, `Unknown` when absent), `Store` `StoreChip` + optional `StateChip` (`:171-175`), `Sessions` plain tabular count or `--` (`:177-182`), `Recent session` button with state icon + title (`:184-201`) and Delete icon Button (`:204-214`).
- `Machine` cell and `MachineChip` (`components/projects/where-chips.tsx:35`) are static text (`<span>` with Cpu icon on `MachineChip`); neither links to a Machine page. `StoreChip` (`where-chips.tsx:45`) is a button that stops click propagation and opens Store detail on Storage (`go.store`). `Recent session` stops propagation and opens read-only `#/sessions/<id>` via `onOpenSession` (or `onOpen(key)` fallback) at `home/project-table.tsx:188`; there is no `New chat` button.

## States

- Bridge banners: `AsyncBanner kind="reconnecting"` only when `bridge.state === 'reconnecting'` (`projects-home.tsx:240`); `kind="stale"` with `Retry` when cached `data` and `error` (`:241`); `kind="partial"` when `failedDetails > 0` (`:242-248`, explains unreadable Store/runtime cells show `Unknown` and offers `Retry details` bumping `detailTick`).
- Initial load error (`error && !data`, e.g. `CliUnavailable` 503): `LoadError` with original error code Badge and `Retry` (`projects-home.tsx:250`, `components/projects/states.tsx:85`). Initial loading renders an `aria-busy="true"` skeleton block (`:252`); `usePoll` refreshes every 15s (`:77`).
- Empty catalog (`all.length === 0`): `Empty` `No projects yet` with primary `Create project` (`projects-home.tsx:258-262`). Filter/search no-match (`shown.length === 0`): `Empty` `No projects match` with `Clear search` (`:331`). Screen-reader `sr-only` `aria-live="polite"` count sits after the filter Card (`:327`).
- Session counts come from `useSessionRecords('projects-home')` (`projects-home.tsx:76`, `GET /api/sessions`) grouped by `sessionProject(chat)` excluding archived chats (`:83-92`); `ProjectsHome` never creates or sends chat messages.

## Menus and dialogs

```text
+-[1] NewProjectDialog DialogContent (rounded-2xl, max-h-[calc(100dvh-2rem)]) -----------------+
| DialogHeader: New project title and description                                            |
| Scroll body (min-h-0 overflow-y-auto) + fieldset:                                           |
|   Project name Input (maxLength 63, rule hint / destructive error)                          |
|   Start with radio cards: (x) Empty project  ( ) Import folder                              |
|   Source folder Input + [Browse] (folder mode only)                                         |
| [2] Store area (inside scroll body):                                                        |
|     StoreField Select + New Store inputs, OR Storage unavailable Alert + [Retry]            |
|     StartFirst block when chosen Store is down                                              |
| [3] Fixed footer (shrink-0 border-t, outside scroll body):                                  |
|     failure / pollError Alerts above [Cancel] [Check status?] [Create project]*             |
+--------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | NewProjectDialog shell, name and source fields | components/projects/new-project-dialog.tsx:235 | `DialogContent` (`max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden rounded-2xl`) with `overflow-y-auto` body (`:244`): name Input (`:248`), Start with radio labels (`:258`, options `:255-256`) and folder Input (`:272`, Browse `:273` calling `window.connect.chooseDirectory` at `:165`) |
| [2] | Store field, storage unavailable Alert and StartFirst | components/projects/new-project-dialog.tsx:280 | When `stores === null` renders `Storage unavailable` `Alert` (`:281`, title `:283`) with `Retry`; otherwise `StoreField` (`:290`, definition `:371`); down Store renders `StartFirst` (`:300`, definition `:444`, scrolls into view at `:449` and `:452`) |
| [3] | Fixed dialog footer with failure Alerts | components/projects/new-project-dialog.tsx:326 | `shrink-0 border-t` footer outside the scroll body: `failure` destructive Alert and `pollError` Alert (`:329-335`) sit directly above the button row (`:341`: Store indicator, Cancel/Close `:346`, Check status `:348`, submit Create `:350`) |

Create submit (`new-project-dialog.tsx:350`) is disabled while `busy || browsing || !name.trim() || !!nameProblem || !stores || (!making && !store)` (plus `making` validation). `PROJECT_NAME_RE = /^[a-z0-9](?:[a-z0-9_.-]{0,61}[a-z0-9])?$/` (`new-project-dialog.tsx:37`, same as `host/projects.js`) sets `aria-invalid` and destructive rule hint (`:249`), disables Create and refuses `create()` locally before any POST. Because the footer is outside the scroll area, errors and buttons remain together at 900x600.

```text
+-[1] DeleteProjectDialog AlertDialogContent (rounded-2xl, overflow-y-auto) ------------------+
| Title Delete project? + Trash2 icon, destructive description                               |
| Facts dl on flat bg-muted/30 12px inset (Object name/key, Status Badges, Impact)            |
| StoreLine / shared-Store note; open Sandboxes role="status" Alert (gate to close first)     |
| Single failure Alert variant="destructive": CircleAlert + title + code Badge + guidance     |
| [2] Sticky AlertDialogFooter (sticky bottom-0 rounded-b-2xl bg-popover):                    |
|     [Cancel] [Delete project] or [Close N Sandboxes and delete] / [Force close and delete]  |
+--------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | DeleteProjectDialog body, facts and single failure Alert | components/projects/delete-project-dialog.tsx:86 | `AlertDialogContent` (`max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-2xl`) with `dl` inset (`:108`, name span `shrink-0 truncate` `:112`), open-Sandbox `role="status"` Alert (`:142`) and one failure `Alert variant="destructive"` (`:164`) |
| [2] | DeleteProjectDialog sticky footer | components/projects/delete-project-dialog.tsx:187 | `AlertDialogFooter` (`sticky bottom-0 rounded-b-2xl bg-popover pt-2 pb-5`, `pb-0` on content at `:88`) keeping wrapped buttons inside dialog bounds at `scrollTop=0` |

`DeleteProjectDialog` renders one error `Alert` on failure (`delete-project-dialog.tsx:164-185`): `Could not delete {name}`, original code/status `Badge` (`:168`), localized guidance (`InUse` or PostgreSQL `Unsupported`) or message once, plus the `uncertain` outcome-unknown note inside the same `Alert` (`:177-182`). It never stacks `LoadError` with `Refusal`. Its mount callback scrolls the content to `scrollHeight` (`:164`), `AlertDialogContent` uses `pb-0` (`:88`), confirm waits for Sandbox facts, labels switch to `Close N Sandboxes and delete` (`:218`) and `Force close and delete` after failure with open Sandboxes (`:197`), Escape/close is blocked while deleting, and `onCloseAutoFocus` (`:90-96`) restores focus to the captured trigger. Both `NewProjectDialog` and `DeleteProjectDialog` are also mounted globally in `App.tsx`.

## Notes

- Row click opens `#/projects/<key>` (`home/project-table.tsx:105`); Branch (`:123`), Store (`:171`), Recent session (`:184`) and Delete (`:203`) cells stop propagation.
- PageHeader and body share `max-w-none` and workspace gutters `px-6 @min-[56rem]/workspace:px-8` (`projects-home.tsx:226,239`) so title, filter Card and table Card left edges align.
