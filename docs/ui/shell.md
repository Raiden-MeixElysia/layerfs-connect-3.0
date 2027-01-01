# App shell, sidebar and window chrome

Source: `src/renderer/src/App.tsx`, `src/renderer/src/components/app-sidebar.tsx`, `src/renderer/src/components/window-bar.tsx`, `src/renderer/src/components/app-shell.css`, `src/renderer/src/components/motion/view-transition.ts`, `src/renderer/src/components/strata/flight.ts`     Opens from: any route (`#/projects`, `#/storage`, `#/activity`, `#/settings`, `#/projects/<key>`, `#/sessions/<id>`); compact overlay below 1024px width
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Rail and open sidebar

```text
+-[1] rail, 88px --+-[4] main -------------------+   +-[3] open sidebar, 260px ----+
| [2] <logo>       | page                        |   | <logo> LayerFS Connect  [<] |
| <Projects>       |                             |   | <i> Projects                |
| <Storage>        |                             |   | <i> Storage                 |
| <Activity>       |                             |   | <i> Activity                |
| <Settings>       |                             |   | <i> Settings                |
|                  |                             |   | v Recent projects  8  [+]   |
|                  |                             |   |   atlas-web       [Delete]  |
+------------------+-----------------------------+   +-----------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | AppSidebar | components/app-sidebar.tsx:56 | A rail of icons with names as tooltips; `NAV_ITEMS` (components/app-sidebar.tsx:36) in order Projects, Storage, Activity, Settings; one capsule moves to the chosen page |
| [2] | `#sidebar-toggle` | components/app-sidebar.tsx:148 | The logo; on hover or focus it turns into the open-sidebar icon |
| [3] | Open sidebar | components/app-sidebar.tsx:134 | Names, and up to six recent projects with New project and, on hover, Delete |
| [4] | main and WindowBar | App.tsx:265 | `WindowBar` is only the drag strip; `main#main-content` holds the one page and is the skip link's target |

- Ctrl+B or Cmd+B opens and closes the sidebar. The choice is kept in `connect.sidebar`; the rail is the default.
- Below 1024px the open sidebar lies over the page (`z-index` 40, scrim 30) while the rail keeps its place. Escape, the scrim or picking a page closes it, and this is not remembered.
- Focus follows the button that was pressed; focus inside the page stays there.

## From one page to the next

- `viewTransition` (components/motion/view-transition.ts:67) cross-fades the page. What was pressed does not fade: an element marked `data-carry="<part>:<id>"` on both pages is one element that travels. A line's name becomes the page's title, the old title becomes the back button, and back the same way.
- Of several marked alike in a list, going back returns to the one that was pressed.
- Plates travel on their own (`useLeavePlates`, `takePlates` and `flyFrom`, components/strata/flight.ts:29): a page notes where its plates are before it goes, and the next one starts the same plates from there. A Store's plate opens into its projects' plates, a project's into its versions.
- `useKept` and `useKeptScroll` (lib/use-kept.ts:8) keep a page's search, filters, opened lines and scroll position.

## States

Recent projects: two `Skeleton` rows and no count while reading, `Projects unavailable` with Retry when it failed, `No projects yet` when there are none.

## Menus and dialogs

`NewProjectDialog` and `DeleteProjectDialog` are mounted once, here (App.tsx:324); they are drawn in `projects.md`.

## Notes

- No Chat, Machines or Backup entries, status lights or footer.
- `?mac=1` before the hash shows the macOS inset: the rail starts 44px down, clear of the traffic lights.
- The titlebar overlay, vibrancy and system menus live in `src/main/index.ts`; the browser preview cannot show them.
