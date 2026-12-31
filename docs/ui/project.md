# Project page (Files, History, Trajectory, Workspaces, Activity)

Source: `src/renderer/src/components/projects/project-view.tsx`, `src/renderer/src/components/projects/files-tab.tsx`, `src/renderer/src/components/activity/activity-page.tsx`     Opens from: Projects row click, Recent projects in sidebar, or `#/projects/<key>/<tab>/<branch>` (`#/projects/<key>?tab=<tab>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Project header and five tabs

```text
+-[1] PageHeader (motion=false, size="md", width="max-w-none") --------------------------------+
| < Projects   shop  (ProjectStatusBadge)           [Refresh icon] [... More]                  |
| contextFacts: project key | [v Branch] | Workspace: [ws] | Machine: native                   |
|              Recent commit: dddddddd msg 2m ago | Store: main-store                          |
+----------------------------------------------------------------------------------------------+
+-[2] TabsList variant="line" (aria-label="Project views") ------------------------------------+
| | Files | History | Trajectory | Workspaces | Activity |                                     |
+----------------------------------------------------------------------------------------------+
+-[3] Tabs body (min-h-0 flex-1 overflow-y-auto) ----------------------------------------------+
| AsyncBanner reconnecting / stale | StoreBanner | LoadError (when no s)                       |
| TabsContent (mt-0 min-h-[24rem] flex-1):                                                     |
| Files / History / Trajectory / Workspaces / Activity                                         |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Project PageHeader + contextFacts | components/projects/project-view.tsx:318 | `PageHeader` (`:318`, `width="max-w-none"`) with `ProjectStatusBadge` (`:329`), context row (`contextFacts` at `:244`), Refresh icon button (`:333`) and More actions trigger (`:338`); no `New chat` button |
| [2] | Project views TabsList | components/projects/project-view.tsx:363 | `TabsList` (`:363`, `variant="line"`, `aria-label` `Project views`) mapping `PROJECT_TABS` in exact order Files, History, Trajectory, Workspaces, Activity |
| [3] | TabsContent body | components/projects/project-view.tsx:372 | Scroll container (`min-h-0 flex-1 overflow-y-auto`) with `AsyncBanner`s (`:374-375`), `StoreBanner` (`:376`), guarded `LoadError` (`:377-379`, skipped for tabs that render their own errors) and five `TabsContent` panels (`:380-404`) |

Context facts (`contextFacts`, `project-view.tsx:244-314`): mono project key `<code>` with `title` (`:246`), Branch `Select` (`:250`, mono trigger with `title` of branch head), `Workspace:` label followed by a Workspace name button that selects `workspaces` tab (`:274-280`, or `Not mounted` text at `:282`), `Machine:` label followed by a plain non-interactive mono `<span>` (`:285-289`, `machineName` or em dash placeholder -- never a link to a Machine page), `Recent commit:` with short-id button calling `openCommit` (`:294-300`) plus truncated message and relative time (`Unknown` on error, `No Commits yet` when absent, `:305`), and `Store:` button calling `go.store(storeName)` when a Store name exists (`:308-312`).

Branch and tab context are preserved across the five tabs via controlled `Tabs` (`:317`, `value={tab}`, `onValueChange={select}`) and `onLocationChange` URL updates (`#/projects/<key>/<tab>/<branch>?commit=&focus=`). Legacy aliases (`askedTab`, `project-view.tsx:40-47`): `work`/`worktree`/`worktrees`/`sandboxes`/`storage` -> `workspaces` (`:42`); `live`/`chats`/`sessions`/`runs` -> `trajectory` (`:43`); `blame` -> `files` (`:44`); `map` -> `history` (`:45`).

Project body container (`project-view.tsx:373`, `mx-auto w-full max-w-none ... px-6 @min-[56rem]/workspace:px-8`) and `PageHeader` (`width="max-w-none"`) share the same workspace gutters. ProjectView is a standalone route view; there is no Chat host embedding it. Inside the Activity tab, `ActivityPage` receives `embedded` (`:400`) so it reuses the shared Activity implementation without a second PageHeader (see `cli-activity.md`).

## Files tab

```text
+-[1] Files aside (aria-label="Files") ------------------------------------------------------+
| [v Branch (mono)]   [v Filter files]   [Search] [Refresh]                                  |
| role="tree" rows: v src/ -> [M] checkout.ts, [ ] rounding.ts                               |
| Status uses icon + text Badge (never color alone)                                          |
+--------------------------------------------------------------------------------------------+
+-[2] Open files tablist (role="tablist", aria-label="Open files") --------------------------+
| [checkout.ts x] [a.ts x]  (ArrowLeft/Right moves, Close button closes)                     |
+--------------------------------------------------------------------------------------------+
+-[3] FileBody (Content / Diff segmented group at line 241) ---------------------------------+
| [Content] [Diff]   Branch / Status Badge / Commit link                                     |
| CodeView (mono, line numbers, horizontal scroll) or CommitDiffSection                      |
+--------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Files sidebar | components/projects/files-tab.tsx:543 | `<aside aria-label={t('Files')}>` (`:543`) with Branch Select (`:549-550`, mono trigger) and Filter files Select (`:578-579`), plus keyboard-navigable `role="tree"` and search/refresh controls |
| [2] | Open files tablist | components/projects/files-tab.tsx:609 | `role="tablist"` `aria-label` `Open files` with keyboard ArrowLeft/ArrowRight navigation and per-tab Close buttons |
| [3] | File view switch and body | components/projects/files-tab.tsx:241 | `FileBody` (`:167`) segmented group `role="group"` `File view` (`:241`) with `Content` (`:243`) and `Diff` (`:246`) options, `CommitDiffSection` for Diff (`:254`) and mono `CodeView` for Content (`:259`) |

## States

Project loading: `ProjectStatusBadge` loading state and tab panels rendering `Loading` (`Reading Branches and Commits` for history at `project-view.tsx:241`, or tab-specific loading). Project/Store error with no cached `s`: `LoadError` with original error code and `Retry` (`:377-379`, on tabs without their own error view); `ProjectView` keeps header and tab context mounted. Reconnecting / stale / Store start-needed banners render above tabs (`:374-376`). Files tree keeps `role="tree"` keyboard semantics, truncation on long names/paths, mono `CodeView` with inner horizontal scroll, and UI sans for error/`Unavailable` messages.

## Menus and dialogs

```text
+-[1] More project actions DropdownMenuContent (w-52) -------------+
| Group 1: Open Files / Open Store on Storage / Open Activity      |
| Separator (only when onDeleteProject provided)                   |
| Group 2: Delete project (destructive, disabled until s loads)    |
+------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | More actions DropdownMenu | components/projects/project-view.tsx:342 | `DropdownMenuContent` (`w-52`) with items grouped in `DropdownMenuGroup` (`:343-357`); trigger has `aria-label` `More project actions` (`:338`); `Delete project` calls `onDeleteProject(s.project)` and opens global `DeleteProjectDialog` |

Branch context switching uses shadcn `Select` popups only. Destructive Project deletion and Workspaces Unmount/Discard confirmations are `AlertDialog`/`ConfirmActionDialog` flows (see `projects.md` and `workspaces.md`). `Open Machine on Machines` menu item is removed; menu has only Open Files, Open Store on Storage, Open Activity and Delete project.

## Notes

- Tab slugs resolve through `askedTab` (`project-view.tsx:40-47`); see `project-live.md` and `sandbox.md` for legacy alias details.
- `TrajectoryTab` (`project-view.tsx:387`), `WorkspacesTab` (`:395`) and embedded `ActivityPage` (`:398`) receive `onOpenSession` / `onOpenCommit` callbacks so session and commit links open read-only detail or History without a chat composer.
