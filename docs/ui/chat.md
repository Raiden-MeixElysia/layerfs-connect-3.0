# Chat

Source: `src/renderer/src/components/chat/chat-home.tsx`, `src/renderer/src/components/chat/composer.tsx`, `src/renderer/src/components/chat/model-selector.tsx`, `src/renderer/src/components/chat/trace-view.tsx`     Opens from: sidebar Chat, New chat, or `#/chat` (`#/chat?session=<id>` opens an existing session)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## New chat welcome (fresh, no session yet)

```text
+-[1] Chat header (compact when fresh) -----------------------------------------------+
|                                            [Subagents] [...] Conversation actions  |
| |Chat| Files | History | Sandboxes | Trace    (line TabBar, view switches)           |
+-------------------------------------------------------------------------------------+
|                                                                                     |
| +-[2] Welcome identity -----------------------------------------------------------+ |
| | <logo> LayerFS Connect                                                           | |
| |                                                                                 | |
| | [v ws folder]  [v No project / project picker]                                  | |
| | +-[3] Composer surface (12px radius) ------------------------------------------+ | |
| | | Ask the agent to work on your project... (/ for commands)                    | | |
| | |                                                                             | | |
| | | [+] attachments/options   [v Model]  [v Thinking: level]          (^) Send   | | |
| | +------------------------------------------------------------------------------+ | |
| | [Workspace status / branch chip when project selected]                         | |
| +-----------------------------------------------------------------------------+ |
+-------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Chat header + Chat views TabBar | components/chat/chat-home.tsx:725 | Line tabs for Chat, Files, History, Sandboxes, Trace |
| [2] | Welcome identity h1 | components/chat/chat-home.tsx:786 | Single visible h1 on welcome screen |
| [3] | Composer surface | components/chat/chat.css:260 | 12px radius, token border, focus ring on focus-within |

## Open conversation and subagent view

```text
+-[1] Conversation header ------------------------------------------------------------+
| Session title (h1)  (Idle / Running chip)  [Subagents v] [...] Conversation actions  |
| |Chat| Files | History | Sandboxes | Trace                                            |
+-[2] WorkspaceStatus (project chats only) --------------------------------------------+
| Branch feature/checkout | Workspace ready | Open project                             |
+-[3] Transcript scroller -------------------------------------------------------------+
| role="status" Reconnecting... (only while SSE reconnects)                             |
| User message bubble                                                                 |
| Agent message (markdown, code blocks in --code-background, mono)                     |
| Tool call card (name, status Badge, collapsible output, mono args/result)            |
| Subagent child view (when opened via SubagentsMenu, breadcrumb parent > child)       |
+-[4] Composer ------------------------------------------------------------------------+
| [Message textarea]              [+] [Model v] [Thinking v] [Stop / Send]             |
+-------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Session h1 and Conversation actions | components/chat/chat-home.tsx:694 | Title h1 (20px medium); subagent child view separates parent button and child h1 with Lucide ChevronRight |
| [2] | WorkspaceStatus | components/chat/chat-home.tsx:767 | Branch and Workspace context for project chats |
| [3] | TraceView (Trace view) | components/chat/chat-home.tsx:753 | Session trace timeline; opens checkpoints in Project History |
| [4] | Composer | components/chat/composer.tsx:63 | Textarea, slash command listbox, attachment input, send/stop |

## States

Loading: centered `role="status"` spinner with `Loading...`. Empty welcome: `chat-welcome-identity` h1 and Composer. Missing session / no project fallback: `shown` falls back to `chat` when `projectView` has no `activeProject` or `trace` has no `session`. Reconnecting / pending approvals render `role="status"` banners without covering Composer. Trace Checks rows use Lucide `Check` / `X` icons with `sr-only` `Passed` / `Failed` text; Trace rows and Subagents views use kind/status chips and state text without colored LED dots (`STATUS_DOT` and subagent `StateDot` removed), and `WorkspaceStatus` omits `GapLine` placeholder notes.

## Menus and dialogs

```text
+-[1] ModelSelector dropdown -------------------+
| (o) Model A                                    |
| ( ) Model B                                    |
| ---------------------------------------------- |
| [Thinking intensity radio group]               |
| (o) medium   ( ) high                          |
| ---------------------------------------------- |
| [gear] Manage models...                        |
+------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ModelSelector | components/chat/model-selector.tsx:11 | Model radio items, thinking level, Manage models opens SettingsDialog in place |

```text
+-[2] Composer options dropdown -----------------+
| Send with: (o) Enter to send                   |
|            ( ) Cmd/Ctrl+Enter to send          |
| Hint: Shift+Enter always adds a new line.      |
+------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [2] | Composer options menu | components/chat/composer.tsx:276 | Send shortcut radio choice and hint |

`Manage models` calls `onManage` and opens `SettingsDialog` in place (URL hash stays `#/chat`). Escape while agent runs stops the agent (Stop agent button also shown); Escape inside menus/dialogs closes them first.

## Notes

`CHAT_VIEWS` = `chat, trace, files, sandboxes, history`; Files/History/Sandboxes embed `ProjectView` (`embedded={view}`) so chat and project share identical tab components.
