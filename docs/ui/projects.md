# Projects

Source: `src/renderer/src/components/projects/projects-home.tsx`, `src/renderer/src/components/projects/home/project-table.tsx`, `src/renderer/src/components/projects/new-project-dialog.tsx`, `src/renderer/src/components/projects/delete-project-dialog.tsx`     Opens from: sidebar Projects or `#/projects`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Projects board

```text
+-[1] PageHeader --------------------------------------------------------------------+
| Projects                                                     [+ New project]*   |
+-----------------------------------------------------------------------------------+
+-[2] Filter and group bar -----------------------------------------------------------+
| [Search projects____________] [v Filter by status] [v Group] [v Sort] [Refresh]  |
| Group values: No grouping / By Store / By machine                                 |
+-----------------------------------------------------------------------------------+
+-[3] ProjectTable (min-w-[104rem], inner horizontal scroll) --------------------------+
| Project | Project key | Branch | Workspace | Recent commit | Last activity | ...  |
|-----------------------------------------------------------------------------------|
| shop (Ready) | main-store/shop | main | ws 1 | bbbbbbbb Fix tax.. | 2m ago | ...  |
| billing(Ready) | main-store/billing | main | ws 2 | 99999999 Open.. | 5m ago | ... |
+-----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader + New project | components/projects/projects-home.tsx:225 | Sticky PageHeader with primary New project button |
| [2] | Filter / Group / Sort controls | components/projects/projects-home.tsx:287 | Search input plus status, grouping and sort Selects |
| [3] | ProjectTable | components/projects/home/project-table.tsx:76 | 11-column table inside overflow-x-auto container |

Eleven table columns in order (`project-table.tsx`): `Project`, `Project key`, `Branch`, `Workspace`, `Recent commit`, `Last activity`, `Machine`, `Store`, `Running agents`, `Recent session`, plus sr-only `Actions`. Group headings render `t('No grouping')` (`No grouping` (zh-CN translation)) when Group = No grouping. Wide table scrolls inside `table-container`; page itself never overflows horizontally.

Projects PageHeader and body container both use `w-full` (`max-w-none`) and `px-6 @min-[56rem]/workspace:px-8` gutters so title, filter toolbar and table edges align at every workspace width. The PageHeader has no filler description line; `MachineChip` in the Machine column is a static non-interactive `<span>` chip (no Machine page link), while `StoreChip` still opens the Store on Storage.

## States

Loading: `aria-busy="true"` `Loading projects` block. Empty: `states.tsx` empty state with explanation and New project action. Error / LayerFS unavailable: inline error / Unavailable notice with Retry; never a blank page.

## Menus and dialogs

```text
+-[1] New project Dialog (rounded-2xl, 16px) -----------------------------------------+
| [icon] New project                                                           [x] |
| A LayerFS workspace with its own history.                                         |
| [2] Project name                                                                 |
| [ my-project________________________ ]  hint: lowercase, numbers, dots, - and _  |
| Start with                                                                       |
| +---------------------------+  +---------------------------+                     |
| | Empty project             |  | Import folder             |                     |
| | A clean workspace         |  | Copy existing files       |                     |
| +---------------------------+  +---------------------------+                     |
| [3] Store                                                                        |
| [v main-store                                                               ]    |
| Footer: Store main-store                         [Cancel]  [Create project]*     |
+----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | NewProjectDialog | components/projects/new-project-dialog.tsx:61 | DialogTitle + DialogDescription, 16px radius, focus trap |
| [2] | Choose source folder | components/projects/new-project-dialog.tsx:266 | Folder picker for Import folder start mode |
| [3] | StoreField | components/projects/new-project-dialog.tsx:349 | Store Select or new Store name Input (aria-invalid on error) |

```text
+-[1] Delete project AlertDialog ----------------------------------------------+
| Delete project "<name>"?                                                    |
| Warns about Store scope and projects sharing the Store; never hides data loss.|
|                                      [Cancel]  [Delete project (destructive)]|
+----------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | DeleteProjectDialog | components/projects/delete-project-dialog.tsx:32 | AlertDialog confirmation; uses ConfirmByName or explicit confirm per scope |

## Notes

Row click opens `#/projects/<key>`; inner action buttons (Branch link, Delete, session link) stop propagation so they do not also trigger row open.
