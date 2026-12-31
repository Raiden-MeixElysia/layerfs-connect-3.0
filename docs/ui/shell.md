# App shell, sidebar and window chrome

Source: `src/renderer/src/App.tsx`, `src/renderer/src/components/app-sidebar.tsx`, `src/renderer/src/components/window-bar.tsx`, `src/renderer/src/components/ui/sidebar.tsx`     Opens from: any route (`#/chat`, `#/projects`, `#/machines`, `#/storage`, `#/settings`, `#/activity`); compact overlay below 1024px width
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Desktop shell (wide, >= 1024px)

```text
+-[1] SidebarProvider (h-svh, flex row) ---------------------------------------------------+
| +-[2] AppSidebar ----------------------+ +-[3] WindowBar (when sidebar closed) --------+ |
| | LayerFS Connect              [Hide]  | | [<] Show sidebar                 (#sidebar)| |
| | + New chat                     Ctrl | +----------------------------------------------+ |
| | +-[4] Main navigation --------------+| +-[5] main.vt-page (@container/workspace) --+ |
| | | Chat | Projects | Machines       || | TabErrorBoundary                          | |
| | | Storage | Settings               || | (ChatHome / ProjectsHome / ProjectView /   | |
| | +----------------------------------+| |  SessionPage / ComputePage / StoragePage  | |
| | Recent projects  2           [+]   || |  / ActivityPage / SettingsView)          | |
| |   v shop                       x  || |                                           | |
| |   v billing                    x  || |                                           | |
| | Recent sessions  1  [filter][+]   || |                                           | |
| |   Fix checkout attribution  (i) x || |                                           | |
| +-[6] SidebarFooter ------------------+|                                           | |
| | ( Connected )   ( Agents idle )     ||                                           | |
| | Workspace: ready                    ||                                           | |
| | [Activity]         ( 3 unread )     ||                                           | |
| | [1 storage job running]             ||                                           | |
| | [1 unknown job]                     ||                                           | |
| +------------------------------------++-------------------------------------------+ |
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | SidebarProvider + main | App.tsx:280 | App shell fills viewport height; main uses flex-1 height chain |
| [2] | AppSidebar | components/app-sidebar.tsx:86 | Collapsible shadcn Sidebar; only #sidebar-toggle controls fold |
| [3] | WindowBar | components/window-bar.tsx:11 | Shown when sidebar is folded on desktop; holds Show sidebar |
| [4] | Main navigation SidebarMenu | components/app-sidebar.tsx:226 | Fixed order: Chat, Projects, Machines, Storage, Settings |
| [5] | TabErrorBoundary | App.tsx:281 | Per-tab error boundary keyed by tab and selection |
| [6] | SidebarFooter | components/app-sidebar.tsx:340 | Host status, running agents, workspace state, Activity, storage jobs |

## Sidebar body and compact overlay

```text
+-[1] Brand + SidebarTrigger (#sidebar-toggle) -----------------------------------------+
| LayerFS Connect                                                          [Hide sidebar]|
+---------------------------------------------------------------------------------------+
| [+ New chat]                                                                          |
| [v] Chat                                                                              |
| [v] Projects                                                                          |
| [v] Machines                                                                          |
| [v] Storage                                                                           |
| [v] Settings                                                                          |
+-[2] Recent projects group ------------------------------------------------------------+
| Recent projects  2                                                             [+]    |
| v shop          [Open project]                                          [Delete project]|
| v billing       [Open project]                                          [Delete project]|
+-[3] Recent sessions group ------------------------------------------------------------+
| Recent sessions  1   [Show running sessions only]                            [New chat]|
| Fix checkout attribution...  (Idle - 1m)         [Session details] [Delete conversation]|
+---------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Sidebar header trigger | components/ui/sidebar.tsx:33 | Collapse shortcut handled in ui/sidebar.tsx (Ctrl/Cmd+B, case-insensitive) |
| [2] | Recent projects group | components/app-sidebar.tsx:275 | Project links plus New project and per-project Delete buttons |
| [3] | RecentSessions | components/app-sidebar.tsx:407 | Session list with running-only filter, details and delete actions |

Compact mode (`max-width: 1023px`, `COMPACT_SIDEBAR_QUERY` in `App.tsx`): sidebar renders as a slide-over Sheet with scrim; closing or pressing Escape returns focus to the visible `#sidebar-toggle` and does not overwrite the saved `connect.sidebar` desktop preference. `?mac=1` before the hash sets `data-platform="darwin"` for titlebar inset and macOS material tokens.

## States

Loading: Recent projects / Recent sessions render `aria-busy="true"` placeholder rows (`Loading projects`, `Loading chats`). Error: group error text with Retry; Host disconnected shows HostStatusBadge offline/reconnecting state while pages keep their own Unavailable/Retry banners.

## Menus and dialogs

```text
+-[1] Delete project AlertDialog -------------------------+
| Delete project "shop"?                                 |
| Description explains Store / history scope and data kept.|
|                                  [Cancel] [Delete project]|
+--------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | DeleteProjectDialog | App.tsx:373 | Global AlertDialog mounted once in App; closes deleted project tabs |

```text
+-[2] Delete chat AlertDialog ----------------------------+
| Delete conversation "Fix checkout..."?                 |
| Removes local conversation history and its open tabs.  |
|                                  [Cancel] [Delete chat]|
+--------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [2] | DeleteChatDialog | App.tsx:366 | Global delete confirmation; closes tabs and skips deleted entry on Back/Forward |

Global overlays mounted in `App.tsx` outside `<main>`: NewProjectDialog (`<NewProjectDialog`), SettingsDialog (`<SettingsDialog`), plus the two AlertDialogs above.

## Notes

Only one element with `id="sidebar-toggle"` is mounted at a time; folded trigger unmounts or disables pointer events cleanly (checked by browser audit).

Native titlebar overlay, vibrancy and system menus live in `src/main/` and `src/preload/`; browser preview approximates spacing only.
