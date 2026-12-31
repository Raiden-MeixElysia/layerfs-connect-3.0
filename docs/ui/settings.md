# Settings

Source: `src/renderer/src/components/settings/settings-dialog.tsx`, `src/renderer/src/components/settings/extensions-section.tsx`, `src/renderer/src/components/settings/models-section.tsx`     Opens from: sidebar Settings (`#/settings`), or Manage models in Chat ModelSelector (opens SettingsDialog in place)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Settings page (full route)

```text
+-[1] PageHeader --------------------------------------------------------------------+
| Settings                                                                          |
+-----------------------------------------------------------------------------------+
| +-[2] Settings sections nav ---------------+ +-[3] Section card ----------------+ |
| | (gear) General    <-- selected          | | Extensions                        | |
| | (db)   Models                           | | Pi extensions loaded into chats.  | |
| | (run)  Runs                             | | +-[4] Extension row ------------+ | |
| | (bot)  Agents                           | | | LayerFS Connect [3.0.0]       | | |
| | (ext)  Extensions                       | | | [Lock] [o Switch enabled]     | | |
| | (sdk)  SDKs                             | | | Tools [mono] Hooks Commands   | | |
| | (wrench) Tools                          | | +-------------------------------+ | |
| | (hook) Hooks                            | | | Subagents helper [o Switch]   | | |
| | (term) Commands                         | | +-------------------------------+ | |
| +-----------------------------------------+ +---------------------------------+ | |
+-----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | SettingsView PageHeader | components/settings/settings-dialog.tsx:47 | Full-page Settings surface with PageHeader |
| [2] | Settings sections nav | components/settings/settings-dialog.tsx:89 | Nine sections: general, models, runs, agents, extensions, sdks, tools, hooks, commands |
| [3] | Section panel | components/settings/settings-dialog.tsx:92 | Active section body (SectionBody) inside labelled region |
| [4] | Extension row + Switch | components/settings/extensions-section.tsx:15 | Switch changes open confirmation before mutating |

Settings PageHeader and the section grid share `w-full` and `px-6 @min-[56rem]/workspace:px-8` gutters so the h1, section navigation and section panel left edges align at every workspace width.

## SettingsDialog (modal from Chat)

`SettingsDialog` wraps the same section navigation and `SectionBody` inside shadcn `DialogContent` with an sr-only `DialogTitle` (`Settings`) and a Close icon button (`aria-label="Close"`). Opening and closing never mutates the route hash.

```text
+-[1] SettingsDialog (DialogContent) ---------------------------------------+
| Settings (sr-only DialogTitle)                                  [Close x] |
| [General|Models|Runs|Agents|Extensions|SDKs|Tools|Hooks|Commands] [Body]   |
+---------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | SettingsDialog | components/settings/settings-dialog.tsx:130 | Modal wrapper sharing SectionBody with SettingsView |

## States

General section includes Interface language Select (`data-testid="language-switcher"`, English / Chinese) which switches `t()` strings immediately while keeping current route, tab and Branch context. Sections loading or failing show inline Loading/Error primitives from the section components. Models section renders `Signed in`, `API key configured` and `API key missing` as shadcn `Badge` items with Lucide icons and text (no `.st-dot` status dots), and PageHeader carries no filler description subtitle.

## Menus and dialogs

```text
+-[1] Turn off Subagents helper? AlertDialog -------------------+
| Chats lose its tools (subagent, subagent_wait) and its 2       |
| hooks. Each chat starts its agent again on its next message.   |
|                           [Cancel]  [Turn off (destructive)]   |
+---------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Extension disable AlertDialog | components/settings/extensions-section.tsx:47 | Confirming disables extension; Cancel sends zero mutations |

## Notes

Core built-in LayerFS Connect extension toggle is locked; optional extensions confirm before turning off.
