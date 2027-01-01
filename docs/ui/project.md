# Project page (History, Files, Trajectory, Workspaces, Activity)

Source: `src/renderer/src/components/projects/project-view.tsx`, `src/renderer/src/components/projects/files-tab.tsx`, `src/renderer/src/components/projects/store-banner.tsx`, `src/renderer/src/components/shared/commit-diff-view.tsx`     Opens from: a project's stack, line or plate, Recent projects in the sidebar, or `#/projects/<key>/<tab>/<branch>` (`#/projects/<key>?tab=<tab>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Project header and five tabs

```text
+-[1] PageHeader (size="md") ------------------------------------------------------------------+
| < Projects  atlas-web - studio   [2] |History| Files Trajectory Workspaces Activity <i> [...]|
+----------------------------------------------------------------------------------------------+
| [3] banners, then the tab's body                                                             |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader | components/projects/project-view.tsx:270 | Back, the project's name, and `ProjectStatus` (components/projects/project-view.tsx:75) only when it is not ready; `i` holds key, Workspace, Machine, recent Commit and Store |
| [2] | TabsList | components/projects/project-view.tsx:284 | `PROJECT_TABS` in order: History, Files, Trajectory, Workspaces, Activity; the capsule stretches to the chosen one, then settles |
| [3] | Tab bodies | components/projects/project-view.tsx:321 | History and Files fill the height and scroll inside; the others scroll the page |

Tab, Branch and Commit stay in the address through `onLocationChange`. History picks its Branch in `BranchBar`, Files in its own Select.

## Files tab

```text
+-[1] Files --------------------------+-[2] Open files ----------------------------------------+
| (v feature-login)                   | (|session.ts x|)  app.tsx      <i>  (|Content|Diff|)   |
| [Find in opened folders]  <filter>  |                                                        |
| > <folder> src                      |  1  import { refresh } from "./token"                  |
|   <file>   README.md                |  2                                                     |
|   <file>   package.json             |  3  export function useSession() {                     |
+-------------------------------------+--------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Files | components/projects/files-tab.tsx:427 | Branch, search over the opened folders, and a filter (everything, changed files, folders) with Refresh, over a keyboard tree or a flat list |
| [2] | FileBody, OpenFiles | components/projects/files-tab.tsx:141 | A tab per open file; `i` holds its path, last change, head, status and size; then its content, or its diff |

A changed file carries an icon with a name in the tree. A file that is not text has no diff.

## States

- Each tab shows `LoadError` or `Loading` until the project is read; a project opened from Projects or a Store starts from what was read there. With the Store down, Files says so and `StoreBanner` offers Start.
- A folder that could not be read says so in its place, with Retry. When a file's last change or the Branch's changes could not be read they are Unknown, never none.
- `translate` (`i18n/index.ts`) removes spaces between Chinese characters only.

## Menus and dialogs

```text
+-[1] More project actions --+
| Refresh                    |
|                            |
| Delete project             |
+----------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | More project actions | components/projects/project-view.tsx:294 | Refresh reads the project and its tab again; Delete opens `DeleteProjectDialog` (see `projects.md`) |

## Notes

- Tab slugs resolve through `askedTab`; the legacy `map` slug opens History.
- Session and Commit links open the read-only Session page or History.
