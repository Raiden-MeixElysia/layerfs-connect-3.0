# Project Workspaces tab

Source: `src/renderer/src/components/projects/workspaces-tab.tsx`, `src/renderer/src/components/shared/confirm-action-dialog.tsx`, `src/renderer/src/components/projects/states.tsx`     Opens from: Project page Workspaces tab (`#/projects/<key>/workspaces/<branch>`) or `work` / `worktree` / `worktrees` / `sandboxes` / `storage` slug aliases
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Workspaces table Card

```text
+-------------------------------------------------------------------------------------------+
| Optional refresh-failure LoadError above Card (only when query.data and query.error both) |
+-[1] Workspaces Card (<Card className="gap-0 overflow-hidden py-0">) ----------------------+
| CardHeader (border-b px-4 py-3):                                                          |
|   CardTitle "Workspaces" + count Badge          CardAction: [Refresh] outline Button      |
+-------------------------------------------------------------------------------------------+
| CardContent (p-0):                                                                        |
|   LoadError (hard failure, p-4) | Loading | Empty | Table                                 |
| Table min-w-[72rem] text-sm aria-label="Project Workspaces":                               |
| Workspace | Project | Branch | Machine | Path | Mount status | Dirty status |            |
| Current Commit | Pending Merge | Last operation | Actions (right-aligned)                 |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Workspaces table Card | components/projects/workspaces-tab.tsx:116 | Outer container is `flex min-w-0 flex-1 flex-col gap-4` (`:112`); `Card` (`:116`) holds `CardHeader` (`:117`) with `CardTitle` `Workspaces` and count `Badge` (`:118-121`), `CardAction` (`:122`) Refresh outline Button (`:123-126`, disabled `query.loading`), and `CardContent p-0` (`:129`) |

Refresh-failure notice above the Card (`workspaces-tab.tsx:113-115`): when cached `query.data` exists alongside `query.error`, a compact `LoadError` (`:114`, `rounded-xl px-3 py-2`, title `Refresh failed -- showing previous Workspace list`) renders above the Card so stale rows stay usable. Inside `CardContent` (`:129`), hard failure (`query.error && !query.data`) renders `LoadError` `Project Workspaces` in `p-4` (`:130-131`), initial loading renders `Loading` `Reading Sandboxes and Workspaces...` (`:132-133`), and empty rows render `Empty` (`:134-139`, `FolderTree` icon, `No Workspaces mounted` title `:135`, body `:136-138` distinguishing existing Sandboxes without mounts from no Sandboxes yet).

## Columns and cell rules

`Table` (`workspaces-tab.tsx:141`, `min-w-[72rem] text-sm`, `aria-label="Project Workspaces"`) has 11 `TableHead`s (`:144-154`, `Actions` right-aligned at `:154`):

1. `Workspace`, `Project`, `Branch` (mono), `Machine` (plain sans machine name, never a Machine-page link), `Path` (mono), `Mount status` (icon + label `Badge` with `MountIcon`, `:178-180`).
2. `Dirty status` (`:182-191`, count from `dirtyCountOf` `:71` reading `ws.dirty.entries` or status `data.dirty.entries`): `dirty === null` shows neutral `Unknown` outline `Badge` with `HelpCircle` (`:183-184`); `dirty > 0` shows warning `"{n} dirty entries"` `Badge` (`:185-186`); `0` shows `Clean` outline `Badge` with `CheckCircle2` and `text-success` (`:187-188`). When `status?.error` exists, a second line `Live status unavailable` in `font-sans text-sm text-muted-foreground` with `title={status.error.message}` renders below the badge (`:190`).
3. `Current Commit` (`:192-198`): ghost mono `Button` (`:194`) showing `shortId(commit)` calling `onOpenCommit(ws.branch, commit)` (`title` full id) or muted dash (`:197`).
4. `Pending Merge` (`:199-207`): `Unknown` `Badge` (`HelpCircle`) when `null` (`:200-201`), warning `Pending` `Badge` when true (`:202-203`), or plain muted `None` text (`:204-205`).
5. `Last operation` (`:208-210`): `max-w-36` cell with inner `block truncate` span (`:209`, `title` full `ws.activity` or `sandbox.op?.name`).
6. `Actions` (`:211-233`): right-aligned wrapping `inline-flex` group (`:212`) with `Unmount` outline Button (`:213-221`, `Unplug` icon, sets `confirm` mode `'unmount'` at `:218`) and `Discard` destructive-text ghost Button (`:222-230`, `Trash2` icon, sets mode `'discard'` at `:227`). Both clear `actionError` before opening confirmation and never mutate on click alone.

## States

- Dirty and pending-merge states never rely on color alone: badges pair icon and text (`HelpCircle`, `CheckCircle2`, warning text label), and `Unknown` is never shown as `Clean` or `None` (`workspaces-tab.tsx:183-205`).
- `Live status unavailable` (`:190`) stays visible at 14px below the dirty badge whenever the live status read failed, with the raw message in `title`.
- Unmounting preserves uncommitted changes (`workspaces-tab.tsx:253`); only confirming Discard in `discard` mode permanently discards uncommitted edits (`:252`).

## Menus and dialogs

```text
+-[1] ConfirmActionDialog AlertDialog (rounded-2xl 16px, max-h viewport-3rem, overflow-y) -+
| AlertDialogHeader: AlertDialogMedia icon + Title (text-base) + Description (text-sm)      |
| Facts inset dl (rounded-xl bg-muted/30 px-3 py-2.5 text-sm):                              |
|   Object | Current status | Impact                                                        |
| Mutation LoadError (mutation=true, uncertain flag when networkUncertain) when error       |
| Sticky AlertDialogFooter (bottom-0 rounded-b-2xl bg-popover pt-1 pb-5): [Cancel] [Action] |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ConfirmActionDialog | components/shared/confirm-action-dialog.tsx:32 | Rendered from WorkspacesTab at `workspaces-tab.tsx:243-269`; `AlertDialog` `onOpenChange` blocks close while `pending` (`confirm-action-dialog.tsx:57`), `AlertDialogContent` (`:58-66`, `rounded-2xl`, `onCloseAutoFocus` restores `returnFocusRef` `:55` `:61-65`), `<dl>` `bg-muted/30` (`:77`, rows `Object`/`Current status`/`Impact` `:78-83`), mutation `LoadError` (`:87-93`), and sticky `AlertDialogFooter` (`:95`, `Cancel` `:96`) |

Mode-driven copy in `workspaces-tab.tsx` (`:243-269`): `discard` mode is `destructive` (`:247`) with `Trash2` icon (`:246`), title `Discard changes and unmount {name}?` (`:248-250`), permanent-discard description (`:251-253`), impact naming Branch/Sandbox/machine (`:259-261`), `confirmLabel` `Discard & unmount` (`:262`) and `pendingLabel` `Discarding...` (`:263`). `unmount` mode uses `Unplug`, title `Unmount Workspace {name}?`, mount-detach description and `Unmount` / `Unmounting...` labels. `statusText` (`:255-258`) combines mount label with `Dirty state unknown` / `Clean` / `{n} uncommitted entries` using `dirtyCountOf` (`:256`).

`LoadError` `mutation` prop (`components/projects/states.tsx:80`, default `false` `:85`) omits the read-oriented `Affected:` / retry-this-read sentence (`:125-136`) and switches offline copy to unconfirmed-change wording (`:100-102`); when `unknownOutcome` is true (`:90`) it renders the warning box `This operation may already have completed, but its result is unknown...` (`:137-141`). Workspaces passes no `onRetry` to dialog `LoadError` because confirmation retry stays on `AlertDialogAction`. Escape or Cancel closes without mutation and restores focus to the trigger.

## Notes

- Every group of Workspaces facts lives in one `Card` with `CardHeader`/`CardTitle`/`CardAction`/`CardContent`; banners above it are standalone `LoadError` / `AsyncBanner` surfaces.
- All headers, cells, badges, hints and dialog facts use `text-sm` (14px) or larger; identifiers use mono `text-sm` and UI explanations use sans `text-sm`.
- There is no separate toolbar strip above the Workspaces Card: Refresh sits in `CardAction` inside the Card header.
