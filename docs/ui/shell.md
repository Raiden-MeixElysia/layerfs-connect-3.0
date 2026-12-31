# App shell, sidebar and window chrome

Source: `src/renderer/src/App.tsx`, `src/renderer/src/components/app-sidebar.tsx`, `src/renderer/src/components/window-bar.tsx`, `src/renderer/src/components/ui/sidebar.tsx`, `src/renderer/src/tokens.css`     Opens from: any route (`#/chat`, `#/projects`, `#/storage`, `#/settings`, `#/activity`); compact overlay below 1024px width
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Desktop shell (wide, >= 1024px)

```text
+-[1] SidebarProvider (h-svh, flex row) ---------------------------------------------------+
| +-[2] AppSidebar ----------------------+ +-[3] WindowBar (when sidebar closed) --------+ |
| | LayerFS Connect              [Hide]  | | [<] Show sidebar                 (#sidebar)| |
| | [New chat]                           | +----------------------------------------------+ |
| | +-[4] Main navigation --------------+| +-[5] main.vt-page (@container/workspace) --+ |
| | | Chat | Projects                  || | TabErrorBoundary                          | |
| | | Storage | Settings              || | (ChatHome / ProjectsHome / ProjectView /   | |
| | +----------------------------------+| |  SessionPage / StoragePage /              | |
| | Recent projects  2           [+]   || |  ActivityPage / SettingsView)             | |
| |   shop                       x    || |                                           | |
| |   billing                    x    || |                                           | |
| | Recent sessions  1               || |                                           | |
| |   Fix checkout attribution  (i) x || |                                           | |
| +-[6] SidebarFooter ------------------+|                                           | |
| | ( Connected )       Agents idle     ||                                           | |
| | [Activity]         ( 3 unread )     ||                                           | |
| +------------------------------------++-------------------------------------------+ |
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Skip link + SidebarProvider + main#main-content | App.tsx:262 | Skip link focuses main#main-content without hash change; main uses flex-1 chain |
| [2] | AppSidebar | components/app-sidebar.tsx:78 | Collapsible shadcn Sidebar; only #sidebar-toggle controls fold |
| [3] | WindowBar | components/window-bar.tsx:11 | Shown when sidebar is folded on desktop; holds Show sidebar |
| [4] | Main navigation SidebarMenu | components/app-sidebar.tsx:214 | Fixed order: Chat, Projects, Storage, Settings (Machines entry removed) |
| [5] | TabErrorBoundary | App.tsx:289 | Per-tab error boundary keyed by tab and selection |
| [6] | SidebarFooter | components/app-sidebar.tsx:328 | Two rows only: HostStatusBadge plus agent idle/running text, then Activity with optional unread Badge |

Skip link: first Tab stop is a shadcn Button asChild anchor (`Skip to main content` / localized, `href="#main-content"`) positioned fixed offscreen with `-translate-y-[200%]` and revealed by `focus-visible:translate-y-0` plus a 2px `var(--ring)` outline. Activation calls `event.preventDefault()` (so the hash router never sees `#main-content`), focuses `<main id="main-content" tabIndex={-1}>` with `preventScroll: true`, and the next Tab continues inside `main` page content. Primary buttons: `:root .btn-primary:focus-visible` in `cindy-theme.css` sets `outline: 2px solid var(--ring); outline-offset: 2px` because unlayered `.btn-primary { box-shadow: none }` otherwise hides Tailwind ring shadows. Input focus rings: `tokens.css` defines `--pressed: 0 0 transparent` (never keyword `none`) so `shadow-(--pressed)` on `ui/input.tsx` stays a valid `box-shadow` list item alongside `focus-visible:ring-3` (a bare `none` token invalidated the whole list and hid Input focus rings).

## Sidebar body and compact overlay

```text
+-[1] Brand + SidebarTrigger (#sidebar-toggle) -----------------------------------------+
| LayerFS Connect                                                          [Hide sidebar]|
+---------------------------------------------------------------------------------------+
| [+ New chat]                                                                          |
| [v] Chat                                                                              |
| [v] Projects                                                                          |
| [v] Storage                                                                           |
| [v] Settings                                                                          |
+-[2] Recent projects group ------------------------------------------------------------+
| Recent projects  2                                                             [+]    |
| shop            [Open project]                                        [Delete (hover)] |
| billing         [Open project]                                        [Delete (hover)] |
+-[3] Recent sessions group ------------------------------------------------------------+
| Recent sessions  1                                                                    |
| Fix checkout attribution (Unread)          (Idle - 1m ago)  [Info] [X] (hover/focus)  |
+---------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Sidebar header trigger | components/ui/sidebar.tsx:33 | Collapse shortcut handled in ui/sidebar.tsx (Ctrl/Cmd+B, case-insensitive) |
| [2] | Recent projects group | components/app-sidebar.tsx:263 | Project links plus New project and per-project Delete buttons |
| [3] | RecentSessions | components/app-sidebar.tsx:358 | Session list with title, Unread Badge, state/ago line and inline hover/focus Info and Delete buttons |

Compact mode (`max-width: 1023px`, `COMPACT_SIDEBAR_QUERY` in `App.tsx`): sidebar renders as a slide-over overlay panel with scrim; closing or pressing Escape returns focus to the visible `#sidebar-toggle` and does not overwrite the saved `connect.sidebar` desktop preference. `?mac=1` before the hash sets `data-platform="darwin"` for titlebar inset and macOS material tokens. Recent project delete uses shadcn `SidebarMenuAction showOnHover` (menu-item padding reserves its space); Recent session `Info`/`X` buttons sit inline in a horizontal flex row shown on hover or focus-within.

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
| [1] | DeleteProjectDialog | App.tsx:371 | Global AlertDialog mounted once in App; closes deleted project tabs |

```text
+-[2] Delete chat AlertDialog ----------------------------+
| Delete conversation "Fix checkout..."?                 |
| Removes local conversation history and its open tabs.  |
|                                  [Cancel] [Delete chat]|
+--------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [2] | DeleteChatDialog | App.tsx:364 | Global delete confirmation; closes tabs and skips deleted entry on Back/Forward |

Global overlays mounted in `App.tsx` outside `<main>`: NewProjectDialog (`<NewProjectDialog`), SettingsDialog (`<SettingsDialog`), plus the two AlertDialogs above.

## Notes

Only one element with `id="sidebar-toggle"` is mounted at a time; folded trigger unmounts or disables pointer events cleanly (checked by browser audit).

Native titlebar overlay, vibrancy and system menus live in `src/main/` and `src/preload/`; browser preview approximates spacing only.
