# Project Workspaces tab

Source: `src/renderer/src/components/projects/workspaces-tab.tsx`, `src/renderer/src/components/shared/confirm-action-dialog.tsx`     Opens from: Project page Workspaces tab (`#/projects/<key>/workspaces/<branch>`) or the `sandboxes` / `worktree` / `worktrees` / `work` / `storage` slugs
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Workspaces

```text
+-[1] Lines -----------------------------------------------------------------------------------+
| login    <!> 3 uncommitted entries                 feature-login       [Unmount]  [Discard]  |
|   [2]    Current Commit  0dcdbd8a                  Path          /work/login                 |
|          Sandbox         web-dev                   Machine       native                      |
| orders                                             fix-orders                                |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Line per Workspace | components/projects/workspaces-tab.tsx:131 | Name, what needs a look (`wordsFor`, components/projects/workspaces-tab.tsx:109), Branch; Unmount and Discard show on hover or focus |
| [2] | LineFacts | components/projects/workspaces-tab.tsx:143 | Current Commit (opens History), path, Sandbox, machine, mount status, pending Merge and the last operation |

A mounted Workspace with everything saved has no word. The others say Closed or Unknown, how many entries are not committed, `Dirty state unknown` when that could not be read, and Pending Merge.

## States

- Reading: `Loading`. Failed: `LoadError` with Retry; with a list shown the error stands above it. No Workspaces: `Empty`.
- Each Workspace's status is read on its own, four at a time; one that fails is unknown, not clean.

## Menus and dialogs

```text
+-[1] ConfirmActionDialog -------------------------------------------+
| Discard changes and unmount login?                                 |
| Uncommitted changes are lost for good. Committed history stays.    |
| (LoadError when it was refused, or its result is unknown)          |
|                                      [Cancel]  [Discard & unmount] |
+--------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ConfirmActionDialog | components/shared/confirm-action-dialog.tsx:31 | What will happen, one sentence, two ways out; Cancel has the focus unless there is a field to fill in |

## Notes

- Unmount keeps uncommitted changes; only Discard loses them, and only it is red.
