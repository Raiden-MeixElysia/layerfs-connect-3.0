# Project page (Files, History, Trajectory, Workspaces, Activity)

Source: `src/renderer/src/components/projects/project-view.tsx`, `src/renderer/src/components/projects/files-tab.tsx`, `src/renderer/src/components/activity/activity-page.tsx`     Opens from: Projects row click, Recent projects in sidebar, or `#/projects/<key>/<tab>/<branch>` (`#/projects/<key>?tab=<tab>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Project header and five tabs

```text
+-[1] Back + Project icon + h1 + ProjectStatusBadge -------------------------------+
| <  [shop icon] shop - main-store  (Ready)             [New chat]* [Refresh][...]|
| main-store/shop  [v feature/checkout]  Workspace: feature/checkout  Machine: ..|
| Recent commit: dddddddd Fix tax rounding...  4 minutes ago   Store: main-store  |
+-[2] Project views TabsList (line variant) ----------------------------------------+
| Files | History | Trajectory | Workspaces | Activity                              |
+-[3] Active TabsContent -----------------------------------------------------------+
| (Files / History / Trajectory / Workspaces / Activity component)                 |
+----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Project PageHeader + Current Branch | components/projects/project-view.tsx:307 | Project identity, Branch Select (mono), Workspace, Machine (plain text span, not a button) and commit context |
| [2] | Project views TabsList | components/projects/project-view.tsx:422 | Exact tab order: Files, History, Trajectory, Workspaces, Activity |
| [3] | More project actions / Refresh | components/projects/project-view.tsx:397 | Icon buttons with aria-label and visible focus ring |

## Files tab

```text
+-[1] Files sidebar (aside aria-label="Files") ---+ +-[2] File viewer -------------+
| [v Branch (mono)]                              | | [Back] path/to/file.ts     |
| [Filter files v]   [Search files____]          | | [3] File view: Code/Diff |
| [Refresh files and status]                     | | Branch feature/checkout   |
| v src/                                         | | Status Badge: Modified    |
|   [M] checkout.ts                              | | Code / diff (mono, line #)|
|   [ ] rounding.ts                              | | Commit link               |
| Open files tablist: [checkout.ts x] [a.ts x]   | |                           |
+------------------------------------------------+ +---------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Files tree | components/projects/files-tab.tsx:110 | Roving tabindex tree with status badges and Branch Select |
| [2] | Open files tablist | components/projects/files-tab.tsx:609 | Keyboard-navigable open file tabs with ArrowLeft/Right and Close buttons |
| [3] | File view switch | components/projects/files-tab.tsx:241 | Code / Diff segmented control in FileBody |

Branch and tab context are preserved across the five tabs via URL segments (`tab`, `branch`) and controlled state. Legacy aliases (`project-view.tsx`): `work`/`worktree`/`worktrees`/`sandboxes`/`storage` -> `workspaces`; `live`/`chats`/`sessions`/`runs` -> `trajectory`; `blame` -> `files`; `map` -> `history` (opens Map view inside History).

Non-embedded ProjectView body and PageHeader share `w-full` and `px-6 @min-[56rem]/workspace:px-8` gutters; embedded Chat ProjectView keeps its own chat gutter.

## States

Project loading: PageHeader skeleton and `aria-busy` panels. Project error / Store unavailable: inline Alert / Refusal with original error type and Retry. Files tree keeps `role="tree"` with empty folder message and file-level load errors in FileBody. StoreBanner unresolved renders shared `UnresolvedCalls` (sans labels, mono commands, copy buttons).

## Menus and dialogs

```text
+-[1] More project actions menu -------------------+
| Open Files                                       |
| Open Store on Storage                            |
| Open Activity                                    |
| ----------------------------------------------- |
| Delete project (destructive)                     |
+--------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | More actions DropdownMenu | components/projects/project-view.tsx:397 | Overflow menu items in DropdownMenuGroup; Open Machine on Machines item removed |

## Notes

Chat embeds this component for its Files (`files`), History (`history`) and Sandboxes (`sandboxes` mapped to embedded view) tabs; there is one implementation of each tab.
