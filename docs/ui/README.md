# UI specs

One file per surface. Each maintained spec is ASCII diagrams with numbered regions, a legend per
diagram, and as little prose as possible. Update a page's file in the same change as its code.
The LayerFS model the pages show (machines, Stores, Sandboxes, Workspaces) is drawn in
[../layerfs-model.md](../layerfs-model.md).

## Index

| File | Surface |
|---|---|
| [shell.md](shell.md) | App shell, sidebar (desktop fold, Ctrl+B/Cmd+B, compact overlay), window bar and global overlays |
| [chat.md](chat.md) | Chat welcome, open conversation, embedded Files/History/Sandboxes views, Trace, ModelSelector and Composer |
| [projects.md](projects.md) | Projects list (11 columns), filter/group/sort, New project dialog, Delete project AlertDialog |
| [project.md](project.md) | Project page: header, Branch context, tab order (Files, History, Trajectory, Workspaces, Activity), Files tab |
| [project-history.md](project-history.md) | Project History: toolbar, Branches, Lineage graph keyboard model, Commit detail and diff Sheet |
| [trajectory.md](trajectory.md) | Project Trajectory: filters, columns, five attribution kinds, Unknown/partial banners, evidence expansion |
| [workspaces.md](workspaces.md) | Project Workspaces: 10 spec columns plus Actions, Mount/Dirty states, Unmount and Discard confirmations |
| [machines.md](machines.md) | Machines board, LayerFS runtime card, MachineTile, machine detail, Add machine and settings/remove dialogs |
| [storage.md](storage.md) | Storage board (Stores, Backups), Store card, JobsChip and JobPanel semantics, Store page, menus and dialogs |
| [cli-activity.md](cli-activity.md) | Activity page (Session operation journal and LayerFS CLI calls), 10 columns, outcome/attribution badges, row Sheet |
| [settings.md](settings.md) | Settings page and SettingsDialog sections, language switch, Extensions Switch confirmation AlertDialog |
| [session.md](session.md) | Session detail: summary, adjacent Commits and attribution card, metric source rules, recovery cards, Commit diff Sheet |
| [project-live.md](project-live.md) | Compatibility alias note: legacy live / runs project slugs map to the Trajectory tab (see trajectory.md) |
| [sandbox.md](sandbox.md) | Compatibility alias note: legacy sandboxes / worktree / storage project slugs map to Workspaces (see workspaces.md) |

## Legacy reference (pre-3.0)

The two files below belong to the retired pre-migration tree: their Source paths under
desktop/src/renderer/... do not exist in this repository. They are kept for historical reference
only, are not updated by the 3.0 UI checklist, and do not describe current routes in App.tsx or
src/shared/hash-route.ts. Use project-history.md and trajectory.md for current views.

| File | Historical surface (not a current 3.0 spec) |
|---|---|
| [chat-history.md](chat-history.md) | Retired desktop History graph under desktop/src/renderer/src/components/history/ (superseded by project-history.md) |
| [presets.md](presets.md) | Retired CLI project library / Studio demo runner under desktop/src/renderer/src/components/presets/ (no current route) |

## Conventions

Plain ASCII only. Diagram lines at most 100 characters (legend tables may run longer). Diagrams
sit in four-backtick or three-backtick `text` fenced blocks (use ```text ... ```). One diagram
per text block; each diagram is followed immediately by its own legend table.

```text
+-[1] Region name -------------------+   a numbered region; the legend under the diagram names it
| ...                                |
+------------------------------------+
```

Legend table format (immediately below the closing fence, separated by one blank line):

```text
| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Region component | components/example.tsx:42 | What the region shows or does |
```

Legend tokens in diagrams:
- [Button] is a button label; [Primary]* marks the primary button.
- [v Label] is a select / dropdown; [...] is a more menu.
- ( Chip ) is a chip / pill; (* Running) is a live state chip (* = pulsing dot).
- (o) / ( ) are radio on / off; [x] / [ ] are checkbox on / off (use (x) or [x] carefully; [1] is a region number).
- ____________ is a text input; [<] [>] are back / chevron.
- ###....... is a bar or meter; |Tab| Tab is tabs (|Tab| selected).
- <icon> is an icon; x at a corner is a close control; ... is more rows of the same kind.

UI text keeps its words; its typography is written in ASCII: ` - ` (space-hyphen-space) for the middle dot
(U+00B7), `...` for ellipsis (U+2026), `--` for em dash (U+2014), straight quotes for curly quotes,
`Cmd` / `Opt` / `Ctrl` for Command / Option / Control symbols (U+2318, U+2325, U+2303), and `->` for
the right arrow (U+2192). Never paste non-ASCII glyphs into diagrams or prose in these files.

Each maintained file follows this section order:

```text
# <Surface>
Source: <files>     Opens from: <how the user gets here>   (one line, Source then Opens from)
Legend file paths are relative to src/renderer/src/.

## <View>                 one or more view sections; each has a diagram and its legend table
## States                loading / empty / error / offline / stale / partial / unknown notes
## Menus and dialogs     a diagram per menu or dialog, each with its own legend table
## Notes                 at most a few lines (max 4): aliases, flags, known gaps
```

Note: inside the two format examples above, bracketed tokens like `[n]` or `[Surface]` are schema
placeholders. Numbered region markers in real diagrams are written `[1]`, `[2]`, ... and appear in
both the diagram and the legend rows (`| [1] | ... |`). Legend `file:line` paths are relative to
`src/renderer/src/` (for example `components/projects/projects-home.tsx:225`) and point at the real
component, JSX element, or CSS rule that renders that region.

Diagrams use illustrative names; the application displays only actual host data and never hardcoded
sample rows in product code. Paths starting with `src/` in the Source header are relative to the
repository root.
