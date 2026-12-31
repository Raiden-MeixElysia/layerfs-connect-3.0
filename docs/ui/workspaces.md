# Project Workspaces tab

Source: `src/renderer/src/components/projects/workspaces-tab.tsx`, `src/renderer/src/components/shared/confirm-action-dialog.tsx`     Opens from: Project page Workspaces tab (`#/projects/<key>/workspaces/<branch>`) or `#sandboxes` / `#worktree` alias
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Workspaces table

```text
+-[1] Workspaces Table (aria-label="Project Workspaces", min-w-[72rem]) --------------+
| Workspace | Project | Branch | Machine | Path | Mount status | Dirty status |     |
| Current Commit | Pending Merge | Last operation | Actions                        |
|-----------------------------------------------------------------------------|
| checkout-1 | shop | feature/checkout | native | /ws/checkout | Mounted | Dirty 3||
|            |      |                 |        |              |         |        ||
| [Current commit mono] | None | Mount 2m ago | [Unmount] [Discard]              |
+------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Project Workspaces Table | components/projects/workspaces-tab.tsx:135 | 11 columns: 10 spec fields plus Actions column |

Column mapping: `Workspace` name, `Project`, `Branch` (mono), `Machine` (sans plain text, no Machine page link), `Path` (mono), `Mount status` badge, `Dirty status` badge/count, `Current Commit` (mono short id), `Pending Merge`, `Last operation`, `Actions`. The toolbar above the table holds only a right-aligned Refresh button with no explanatory caption paragraph.

## States

Loading: skeleton rows. Empty: Empty component when project has no Workspaces on any machine. Error / Unavailable: inline Alert with original error type and Retry. Dirty badge uses icon plus label (never color alone); pending merge and unmounted states stay explicit text badges.

## Menus and dialogs

```text
+-[1] Unmount / Discard ConfirmActionDialog (AlertDialog, 16px radius) -------------+
| Unmount Workspace "<name>"?  (or: Discard changes and unmount "<name>"?)        |
| Explains mount removal vs discarding uncommitted Workspace changes.             |
|                            [Cancel]  [Unmount / Discard & unmount (confirm)]    |
+--------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ConfirmActionDialog in WorkspacesTab | components/projects/workspaces-tab.tsx:237 | mode unmount vs discard selects title, body, confirmLabel and pendingLabel |

Both `Unmount` and `Discard` buttons only open the confirmation dialog first; Cancel or Escape closes without any Host mutation and returns focus to the trigger.

## Notes

Dirty count comes from Host Workspace facts; unmount never implies discarding changes unless Discard mode was confirmed.
