# Projects

Source: `src/renderer/src/components/projects/projects-home.tsx`, `src/renderer/src/components/projects/home/project-table.tsx`, `src/renderer/src/components/projects/new-project-dialog.tsx`, `src/renderer/src/components/projects/delete-project-dialog.tsx`     Opens from: sidebar Projects or `#/projects`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Projects board

```text
+-[1] PageHeader (sticky, max-w-none) ---------------------------------------------------------+
| Projects                                [Refresh]  [+ New project] (primary)                 |
+----------------------------------------------------------------------------------------------+
+-[2] Filter / Group / Sort toolbar (flex-wrap) -----------------------------------------------+
| [Search projects________] [v All statuses] [v No grouping] [v Recent activity]               |
| Status: All statuses / Needs attention / Unavailable / Unknown                               |
| Group:  No grouping / By Store / By machine                                                  |
| Sort:   Recent activity / Name                                                               |
+----------------------------------------------------------------------------------------------+
+-[3] ProjectTable (min-w-[104rem], inner overflow-x-auto) ------------------------------------+
| 11 headers: Project, Project key, Branch, Workspace, Recent commit, Last activity,           |
| Machine (plain span), Store (StoreChip), Sessions, Recent session, sr-only Actions           |
| Group heading (only for By Store / By machine): StoreChip or MachineChip label               |
| Sample: shop (Ready Badge) | main/shop | main | ws | dddddddd Fix tax... | 2m ago            |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader + actions | components/projects/projects-home.tsx:223 | Sticky PageHeader (`width="max-w-none"`) with Refresh (`:229`) and primary New project (`:232`) buttons; no subtitle |
| [2] | Filter / Group / Sort controls | components/projects/projects-home.tsx:267 | Search Input (`:270`, Escape clears query, clear X button), status Select (`:284`), group Select (`:298`), sort Select (`:311`); Refresh lives in PageHeader, not here |
| [3] | ProjectTable | components/projects/home/project-table.tsx:72 | 11-column shadcn Table (`min-w-[104rem] text-xs`) inside horizontal scroll container; group headings rendered by `ProjectsHome` above each table (`projects-home.tsx:335`) |

Eleven table columns in order (`project-table.tsx:75-85`): `Project` (name + `ProjectRowStatus` icon/text Badge at `:41`), `Project key`, `Branch`, `Workspace`, `Recent commit` (short mono id, truncated message, relative time), `Last activity`, `Machine`, `Store`, `Sessions`, `Recent session`, plus sr-only `Actions`.

- `Machine` cell (`project-table.tsx:155-161`) is a plain non-interactive `<span>` with `title` (or `Any machine` for PostgreSQL / `Unknown` when unknown); there is no Machine page link. `MachineChip` (`where-chips.tsx:35`) is itself a static `<span>` with Cpu icon and is used only for group headings / runs-on facts, never as a link.
- `Store` cell renders `StoreChip` (opens Store detail on Storage via `go.store`, `project-table.tsx:164`) plus a `StateChip` only when Store needs words (`storeNeedsWord`).
- `Sessions` cell (`project-table.tsx:168-174`) is a plain tabular count of non-archived session records for the project (or em dash placeholder when zero/loading); no running-agent badge and no dots. `Recent session` cell (`:176-193`) is a button opening read-only `#/sessions/<id>` via `onOpenSession` (icon + title; `CircleAlert` for error, spinner icon for recorded running state, `MessageSquare` otherwise). No `New chat` button exists.
- Status filter options (`projects-home.tsx:291-294`): `All statuses` (`all`), `Needs attention` (`attention`), `Unavailable` (`unavailable`), `Unknown` (`unknown`). Sort options (`:318-319`): `Recent activity` (`recent`), `Name` (`name`).
- Group options (`projects-home.tsx:305-307`): `No grouping` (`none`, `groupRows` returns `head: null` at `:36` so no group heading row is rendered), `By Store` (`store`, heading shows `StoreChip` + family/machine subtitle at `:47-51`), `By machine` (`machine`, `disabled={!sandboxes}` at `:307`; groups by `runsOn` machine with `Not running` bucket last at `:41-52`; falls back to `none` when `sandboxes` is null at `:216`).

Projects PageHeader and body container (`projects-home.tsx:238`, `mx-auto w-full max-w-none ... px-6 @min-[56rem]/workspace:px-8`) share `max-w-none` and workspace gutters so title, filter toolbar and table left edges align at every workspace width.

## States

- Bridge reconnecting: `AsyncBanner kind="reconnecting"` (`projects-home.tsx:239`); stale data with refresh error: `AsyncBanner kind="stale"` with Retry (`:240`).
- Partial detail failure: `AsyncBanner kind="partial"` when `failedDetails > 0` (`:241-247`, explains unreadable Store/runtime cells show `Unknown` and offers `Retry details` bumping `detailTick`).
- Initial load error (e.g. LayerFS `CliUnavailable` 503): `LoadError` with original error code and `Retry` (`:249`). Initial loading: 4 `Skeleton` rows in `aria-busy="true"` block (`:251`). `usePoll` refreshes project list every 15s (`:76`).
- Empty list: `Empty` (`No projects yet`) with primary `Create project` (`:257`). Filter/search no-match: `Empty` (`No projects match`) with `Clear search` (`:328`). Screen-reader live count in `sr-only` `aria-live="polite"` (`:324`).

## Menus and dialogs

```text
+-[1] New project DialogContent (rounded-2xl, sm:max-w-[480px]) -----------------------+
| DialogTitle: New project     DialogDescription: A LayerFS workspace...               |
| Project name: [my-project____________] (maxLength 63 + format hint)                  |
| Start with (radio labels): (x) Empty project    ( ) Import folder                    |
| Footer: [Store indicator]          [Cancel / Close]  [Create project]*               |
+--------------------------------------------------------------------------------------+
+-[2] Source folder block (only when source === "folder") -----------------------------+
| Source folder: [path/to/folder____________] [Browse]                                 |
+--------------------------------------------------------------------------------------+
+-[3] StoreField (when stores !== null) and async state blocks ------------------------+
| Store Select (existing Stores or New Store input) + validation message               |
| Progress role="status" | ready-on-native Push Store box | error / pollError Alerts   |
+--------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | NewProjectDialog shell and fields | components/projects/new-project-dialog.tsx:228 | `DialogContent` (`:228`, `rounded-2xl`) with `DialogTitle`/`DialogDescription` (`:232-234`), name Input (`:241`, `maxLength={63}`), Start with radio cards (`:248-250`) and footer (`:320-330`) |
| [2] | Source folder input and Browse | components/projects/new-project-dialog.tsx:266 | Shown when `source === 'folder'` (`:261`); Browse button (`:266`) opens native directory picker via `window.connect.chooseDirectory` |
| [3] | StoreField and async states | components/projects/new-project-dialog.tsx:349 | `StoreField` definition (`:349`, rendered at `:274`) with Store Select or new Store name input; `StartFirst` (`:284`) when Store is down; progress (`:286`), optional native-to-machine Store push offer after creation (`:292-308`, calls `host.pushStore` Store push, not a Machine page), failure Alert (`:309`) and pollError warning Alert with `Check status` (`:310-330`) |

```text
+-[1] Delete project AlertDialog ------------------------------------------------------+
| Delete project?  (Trash2 media icon)                                                 |
| Permanently deletes project and history from Store <store>.                          |
| Facts dl: Object (name + key) | Current status Badges | Impact                       |
| StoreLine + note when other projects share the Store                                 |
| Open Sandboxes Alert (must close first) when open.length > 0                         |
| LoadError + Refusal block on failure (uncertain preserved)                           |
| Footer: [Cancel]  [Delete project] (destructive) or:                                 |
|   [Close N Sandboxes and delete] / [Force close and delete]                          |
+--------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | DeleteProjectDialog | components/projects/delete-project-dialog.tsx:90 | `AlertDialog` with `AlertDialogContent` (`:91`), `Delete project?` title (`:107`), scope/status/impact `dl` (`:113-133`), open Sandbox warning (`:146-166`), failure `LoadError`/`Refusal` (`:168-174`) and footer actions (`:177-209`) |

`DeleteProjectDialog` disables confirm until Sandbox facts load (`disabled={deleting || sandboxes === null}`, `:200`), changes primary label to `Close N Sandboxes and delete` when open Sandboxes exist (`:206-208`), offers `Force close and delete` only after a close/delete failure with open Sandboxes (`:186-196`), and blocks Escape/close while deletion is in flight (`:90`, `:181-182`). It is an `AlertDialog` (never a hand-written modal). Both dialogs are also mounted globally in `App.tsx:298` and `App.tsx:305`.

## Notes

- Row click opens `#/projects/<key>` (`project-table.tsx:96`); Branch cell (`:114`), Store cell (`:162`), Recent session (`:175`) and Delete button (`:194`) stop click propagation.
- Session counts come from `useSessionRecords` (`projects-home.tsx:75`, `GET /api/sessions`) filtered to `sessionProject(chat) === key && !chat.archived` (`:82-91`); `ProjectsHome` never creates or sends chat messages.
