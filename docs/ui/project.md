# Project page (Files, History, Trajectory, Workspaces, Activity)

Source: `src/renderer/src/components/projects/project-view.tsx`, `src/renderer/src/components/projects/files-tab.tsx`, `src/renderer/src/components/projects/store-banner.tsx`, `src/renderer/src/components/shared/commit-diff-view.tsx`, `src/renderer/src/components/activity/activity-page.tsx`     Opens from: Projects row click, Recent projects in sidebar, or `#/projects/<key>/<tab>/<branch>` (`#/projects/<key>?tab=<tab>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Project header and five tabs

```text
+-[1] PageHeader (size="md", width="max-w-none", description=contextFacts) --------------------+
| < Projects  shop (ProjectStatusBadge)                  [Refresh icon] [More icon]          |
| contextFacts: key | [v Branch] | Workspace: ws | Machine: native | Recent commit | Store    |
+--------------------------------------------------------------------------------------------+
| [2] TabsList variant="line" (aria-label="Project views")                                    |
|     | Files | History | Trajectory | Workspaces | Activity |                                |
| [3] Body scroll container (min-h-0 flex-1 overflow-y-auto; flex flex-col on Files/History)  |
|     banners (reconnecting / stale / StoreBanner) + guarded LoadError                        |
|     TabsContent Files/History: min-h-0 flex-1 (internal pane scroll)                        |
|     TabsContent Trajectory/Workspaces/Activity: min-h-[24rem] flex-1 (outer scroll)         |
+--------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Project PageHeader and contextFacts | components/projects/project-view.tsx:317 | `PageHeader` (`width="max-w-none"` `:320`) with `ProjectStatusBadge` (`:328`), `contextFacts` description (`:329`, defined `:244`), Refresh icon Button (`:332`) and More icon trigger (`:337`); no `New chat` button |
| [2] | Project views TabsList | components/projects/project-view.tsx:362 | `TabsList` (`variant="line"`, `aria-label="Project views"`) mapping `PROJECT_TABS` (`:363-367`) in exact order Files, History, Trajectory, Workspaces, Activity at 14px `text-sm` |
| [3] | Tab body scroller and TabsContent panels | components/projects/project-view.tsx:371 | `overflow-y-auto` wrapper adds `flex flex-col` on Files/History; inner wrapper (`:372`) uses `min-h-0 flex-1` on split tabs (`min-h-full` otherwise); banners `:373-375`, `LoadError` `:377`, `TabsContent` `:379-403` |

`contextFacts` (`project-view.tsx:244-313`): mono project key `<code>` (`:246`), Branch `Select` (`:250`, mono trigger `:251`), `Workspace:` button selecting `workspaces` (`:274-280`, else `Not mounted` `:282`), `Machine:` plain mono `<span>` (`:285-289`, `machineName` or `--`, never a link), `Recent commit:` short-id button calling `openCommit` (`:294-300`) plus relative time (`Unknown` on error, `No Commits yet` when absent, `:304`), and `Store:` button calling `go.store` (`:308-310`). Fonts are `text-sm` (14px) throughout.

Controlled `Tabs` (`project-view.tsx:316`, `select` `:167`, `changeBranch` `:175`, `openCommit` `:182`) and `onLocationChange` keep tab, branch and commit coherent. History `onBranchChange` (`:224-228`) updates URL branch, while `onItemChange` (`:229-233`) sends `{ tab: 'history', commit: item?.id }` without `branch` so selecting a node never overwrites the URL branch. `askedTab` aliases (`:40-47`): `work`/`worktree`/`worktrees`/`sandboxes`/`storage` -> `workspaces`, `live`/`chats`/`sessions`/`runs` -> `trajectory`, `blame` -> `files`, `map` -> `history` (initial `historyView` `map` only for `map` alias at `:99`).

`StoreBanner` (`components/projects/store-banner.tsx:18`) renders a busy warning Notice `Store {store} is busy: {op}` (`:29`, Clock icon) before down/unresolved/refusal branches. Its `down` branch (`:44-64`) renders `Start {machine}` Button (`:53`) disabling while `starting` and showing rejections via `<Refusal>` (`:62`). `startStoreMachine` (`project-view.tsx:192`) refreshes on both outcomes and rethrows rejection so errors are never swallowed. Body inner wrapper (`:372`) shares gutters `px-6 @min-[56rem]/workspace:px-8` with `PageHeader`. Embedded `ActivityPage` (`:397-401`, `embedded` `:399`) omits a second PageHeader (see `cli-activity.md`); `TrajectoryTab` (`:386`) and `WorkspacesTab` (`:394`) sit in their own normal-flow tab panels.

## Files tab

```text
+-[1] Files breadcrumb Card (<Card size="sm">, shrink-0) --------------------------------------+
| [< Back] / src / checkout.ts  Branch status: ...  [Refresh]                                 |
+--------------------------------------------------------------------------------------------+
| .hist-frame (16px panel, h-0 min-h-0 flex-1, explicit minmax(0,1fr) rows)                   |
| [2] Left aside aria-label="Files" -----------------+-[3] Right section -------------------+
| Branch Select (mono) + head short id               | Open files tablist (overflow-x-auto) |
| Find in opened folders SearchField                 | [checkout.ts x] [a.ts x]             |
| Filter files Select (All / Changed / Folders)      | FileBody header: Breadcrumb, Status  |
| role="tree" / changed flat list (own scroller):    | Badge, Head, Last change, File view  |
| v src/ -> checkout.ts                              | (Content | Diff capsule group)      |
|                                                   | CodeView | FileDiffSection | Empty   |
+--------------------------------------------------+--------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Files breadcrumb Card | components/projects/files-tab.tsx:513 | Standalone `<Card size="sm" className="shrink-0 py-0">` with `CardContent` (`:514`): Back (`:515`), breadcrumb buttons (`:522-538`), `Branch status` (`:549-551`) and Refresh (`:552`); always above `.hist-frame` and never scrolled out of view |
| [2] | Files tree pane inside `.hist-frame` | components/projects/files-tab.tsx:558 | `.hist-frame` (`:557`, `h-0 min-h-0 flex-1` with `grid-rows-[minmax(0,1fr)_minmax(0,1fr)] sm:grid-rows-[minmax(0,1fr)]`) holds `<aside aria-label="Files">` (`:558`) with Branch `Select` (`:564`), `SearchField` (`:592`), Filter `Select` (`:593`) and scrollable tree area (`:604`, `<ul role="tree">` `:480`) |
| [3] | Open files tablist and FileBody | components/projects/files-tab.tsx:621 | Right `<section>` (`:621`): `role="tablist"` (`:623`) with `role="tab"` buttons (`:633-658`) and Close icon buttons (`:659`), then `FileBody` (`:668`, definition `:170`, header `:212`, `File view` group `:251`) and empty `Empty` (`:670`) |

`File view` group (`files-tab.tsx:251-258`) is `role="group" aria-label={t('File view')}` on a `rounded-full bg-muted p-1` track containing two `Button variant="ghost"` pills (`Content` `:252`, `Diff` `:255`) with `aria-pressed`. The active button uses `bg-card text-foreground shadow-xs hover:bg-card` (raised white pill) and the inactive button uses `text-muted-foreground hover:text-foreground` so selection is unmistakable at 14px. Non-text files (`data.text === null` -> `nonText`, `:186`) force `effView = 'content'` (`:187`), keep `Content` pressed, and disable `Diff` (`:255`), showing `A binary file` or `Too large to show` `Empty` (`:271`) while preserving the user's `view` preference for the next text file. `FileBody` body picks `FileDiffSection` when `effView === 'diff'` (`:262-264`), else `CodeView` (`:269`) or `LoadError` (`:267`). `StatusBadge` (`:33-40`) renders nothing when `status` is null.

Branch comparison status is never faked: `leftPin` (`:333`) and `headPin` (`:334`) define `compared` (`:335`); when `!compared`, `Branch status` shows `--` (`:550`) and `statusOfPath` (`:473`) returns `null`, so `StatusBadge` renders nothing in tree and `FileBody` (`:232`) rather than a false `Unknown` badge. When `branch-diff` fails, `Branch status` shows `Unknown` with `title` reason and Changed-only filter shows `File change status is unknown` (`:610`).

File Diff uses `FileDiffSection` (`components/shared/commit-diff-view.tsx:175`) calling `host.fileQuery` with `{ kind: 'compare', ... }` (`commit-diff-view.tsx:197`). Each diff file renders `DiffFileCard` as `<Card size="sm" className="gap-0 overflow-hidden py-0">` (`commit-diff-view.tsx:35`) with `table` `font-mono text-sm leading-6` (`:58`) inside horizontal scroll. `CommitDiffSection` (`commit-diff-view.tsx:92`) computes `layerEndpoint` (`:94`, `commitId` or `from` starting `32`), skips loading (`:102`) and renders a non-destructive `role="status"` `Alert` `Diff needs two saved Commits` (`:130-140`) instead of calling `commit.diff` on Layer endpoints.

## States

- Project tab states (`project-view.tsx`): Files shows `LoadError` when no `s` (`:211`) else `Loading` (`:213`); when Store is `down`, Files renders `{machine} is stopped. Start it to browse this Store's files.` (`:195-198`) and `StoreBanner` supplies Start. History `LoadError` (`:239`) or `Loading` `Reading Branches and Commits` (`:241`). `Workspaces` guarded `LoadError` sits in body (`:377`).
- Files tree and body (`files-tab.tsx`): `Tree` loading `Reading...` `role="status"` (`:106`), per-directory `LoadError` with `Retry` (`:108`, `onRetryDir` at `:617`), `No subfolders` / `Empty folder` (`:111`); `FileBody` `LoadError` (`:267`), `Last change` `--` or `Unknown` only on lookup failure (`:248`). Long paths truncate with `title` and `CodeView` scrolls inside its pane.
- Localization (`i18n/index.ts:37-40`): `translate` substitutes `{key}` values and removes Han-to-Han spaces in `zh-CN` (`:40`) without touching Latin-CJK spacing or English strings.

## Menus and dialogs

```text
+-[1] More project actions DropdownMenuContent (w-52) ----------------+
| Group: Open Files | Open Store on Storage | Open Activity          |
| Separator (only when onDeleteProject is set)                       |
| Group: Delete project (destructive, disabled until s loads)        |
+-------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | More actions DropdownMenuContent | components/projects/project-view.tsx:341 | `DropdownMenuContent` (`w-52`) groups (`:342-355`), trigger `aria-label="More project actions"` (`:337`), `Delete project` item (`:351-352`) calling `onDeleteProject(s.project)` |

Branch switching uses shadcn `Select` (`SelectContent` at `project-view.tsx:254`, popper below trigger, 14px `SelectItem` at `:260`). `Delete project` opens global `DeleteProjectDialog` (see `projects.md`; destructive Alert and sticky footer at `components/projects/delete-project-dialog.tsx:164` and `:187`) whose `Object` name span is `shrink-0 truncate` (`:112`) and `onCloseAutoFocus` (`:90-96`) restores focus. No Machine navigation item exists.

## Notes

- Tab slugs resolve through `askedTab` (`project-view.tsx:40-47`); legacy `map` alias opens History `Map` (`:99`), other History links open `Lineage`.
- `TrajectoryTab` (`project-view.tsx:386`), `WorkspacesTab` (`:394`) and embedded `ActivityPage` (`:397-401`) route Session and Commit links to read-only Session detail or History without a chat composer.
