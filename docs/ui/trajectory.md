# Project Trajectory tab

Source: `src/renderer/src/components/projects/trajectory-tab.tsx`, `src/renderer/src/components/sessions/import-session-dialog.tsx`, `src/renderer/src/components/shared/attribution-badge.tsx`, `src/renderer/src/components/shared/outcome-badge.tsx`     Opens from: Project page Trajectory tab (`#/projects/<key>/trajectory/<branch>`) or `live` / `chats` / `sessions` / `runs` project slug alias
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Trajectory board

```text
+-[1] Filter Card (<Card size="sm">, CardContent flex-wrap p-3) ----------------------------+
| [Search trajectory________] [v All callers] [v All kinds] [v All outcomes]                |
| [Import session]  [Refresh]                                                               |
+-------------------------------------------------------------------------------------------+
| AsyncBanner stack (conditional, outside Cards): reconnecting | stale | partial | unknown  |
+-[2] Trajectory Card (<Card className="gap-0 overflow-hidden py-0">) ----------------------+
| CardHeader (border-b): CardTitle "Trajectory" + count Badge                               |
| CardContent states: LoadError | Loading | Empty | table scroller                           |
| Table min-w-[88rem] text-sm (15 TableHeads: sr-only Expand + 14 visible columns):         |
| Time, Session, Turn, Tool call, Caller, Category, Operation, Project, Branch, Workspace,  |
| Outcome (OutcomeBadge + compact AttributionBadge side by side), Commit, Changed files,    |
| Duration                                                                                  |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Filter Card | components/projects/trajectory-tab.tsx:95 | `<Card size="sm" className="py-0">` (`:95`) with `<CardContent className="flex min-w-0 flex-wrap items-center gap-2.5 p-3">` (`:96`), Search `Input` (`:99-105`), Caller `Select` (`:107`, trigger `:108`, items `:113-116`), Operation kind `Select` (`:120`, trigger `:121`, items `:126-132`), Outcome `Select` (`:136`, trigger `:137`, `SelectContent` `:140`, items `:142-147`), `Import session` Button (`:151-154`) and `Refresh` Button (`:155-158`) |
| [2] | Trajectory table Card | components/projects/trajectory-tab.tsx:182 | `<Card className="gap-0 overflow-hidden py-0">` (`:182`), `CardHeader` (`:183`) with `CardTitle` `Trajectory` and count `Badge` (`:184-187`), guarded `LoadError` inside `CardContent` (`:189-192`), `Loading` (`:195`), `Empty` (`:199-213`, title `:202`, `Clear filters` Button `:205`, explanation `:209-211`), and table `CardContent min-w-0 @container/traj overflow-hidden p-0` (`:215`) holding `<Table className="min-w-[88rem] text-sm">` (`:216`) and 15 `TableHead`s (`:219-233`) |

`ImportSessionDialog` mounts between filter Card and banners (`trajectory-tab.tsx:161-169`). Banners render outside Cards (`:172-180`): `reconnecting` (`:172`), `stale` with error message (`:173`), `partial` listing `shortRef(sessionId) (code)` (`:174-179`), and `unknown` when `hasUnknown` (`:91`, `:180`). Filters pass to `host.journal` (`:70-79`: `project`, `limit: 300`, and `outcome`/`caller`/`category` only when not `all`) with an 8s poll while there is no error (`:80`). Client-side search (`query` `:82-90`) matches `agentTitle`, `sessionId`, `operation`, `branch`, `workspace`, `commitId`, `project` and `changedFiles`.

Columns and cells in `TrajectoryRows` (`trajectory-tab.tsx:267`): row `<TableRow>` (`:283`) toggles expansion on click with `data-state={open ? 'selected' : undefined}`; expand icon Button (`:285-295`, `aria-expanded` `:289`) stops propagation. Session button (`:300-309`) shows `agentTitle || sessionId` (`:308`, full `title` `:305`, `max-w-40 truncate` `:306`) and navigates via `onOpenSession`. Caller badges use `Bot`/`Server`/`Cpu` icon + text (`CALLER_LOOK` `:50-54`, cell `:313-315`); Category badges use `CATEGORY_LOOK` icons and text (`:40-48`, cell `:316-318`). `Operation` is `<code className="block truncate font-mono text-sm">` (`:320`); Project, Branch and Workspace cells use `truncate` with full-value `title` (`:322-324`) so `whitespace-nowrap` table cells never spill into neighbors. Outcome cell (`:325-330`) uses `flex flex-nowrap items-center gap-1.5` (`:326`) with `OutcomeBadge` (`:327`) and `<AttributionBadge compact />` (`:328`) side by side on one line; `AttributionBadge` (`attribution-badge.tsx:57`) hides `originText` when `compact` (`:79`) and uses icon + text pills for all five kinds (`Direct`, `Reconciled`, `Imported`, `Manual`, `Unknown`).

## Row expansion

```text
+-[1] Expanded TableCell colSpan=15 (sticky left-0 w-[100cqw], font-sans text-sm) ----------+
| Left <dl> (grid-cols-[7.5rem_minmax(0,1fr)]): Full Session id, Agent, Tool call, Workspace|
|   Project key, Source (sans provenance label)                                             |
| Right column: errorMessage destructive-tinted box | Changed files (count) + mono list     |
|   Attribution evidence bullets | [Open Session page] [Open Commit in History]             |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Expanded detail cell | components/projects/trajectory-tab.tsx:358 | Inner detail wrapper `sticky left-0 w-[100cqw] ... font-sans text-sm whitespace-normal sm:grid-cols-2` (`:358`, inside `TableCell colSpan={15}` `:357`) containing facts `<dl>` (`:359`, `Tool call` fallback `:365`), `errorMessage` box (`:374-379`), `Changed files` (`:381-388`, scrollable mono `<ul>` `:385`) and `Attribution evidence` bullets (`:391-394`) plus navigation buttons (`:397-398`) |

`journalAttribution(row)` (`trajectory-tab.tsx:279`) supplies `{ type, source, evidence }` for both the compact row badge and expanded `Source` / `Attribution evidence` blocks. Outcomes use `OutcomeBadge` (`success` -> `Success`, `failed` -> `Failed`, `refused` -> `Refused`, `running` -> `Running`, `unknown`/`interrupted` -> `Unknown result`); unknown or interrupted rows never render `Success`. Identifiers (`Full Session id`, `Agent`, `Tool call`, `Workspace`, `Project key`) are mono `text-sm` and `Source` is sans `text-sm` (`:370-371`). Expansion renders in normal flow inside the `<tbody>` without nested Cards.

## States

- Hard error with no cached page (`trajectory-tab.tsx:189-192`): `LoadError` `Trajectory` with original error and `Retry` inside table `CardContent p-4`. Initial loading (`:193-196`): `Loading` `Reading agent trajectory...` inside `CardContent p-0`.
- Empty (`:197-213`): `Empty` with `Workflow` icon distinguishes filter no-match (`No operations match these filters` plus `Clear filters` button resetting `query` and all three Selects at `:205`) from no recorded rows (`No agent operations recorded yet` with explanation of external Agent LayerFS calls and importing saved session branches, `:209-211`).
- Partial and stale data keep the last good table visible: `stale` and `partial` banners render above the Card (`:173-179`) while unknown outcomes show the neutral `unknown` banner (`:180`) and neutral badges.

## Menus and dialogs

```text
+-[1] Outcome filter SelectContent (popper below trigger) ----+  Caller / kind Selects:   |
| SelectGroup                                                  |  same SelectGroup        |
|   All outcomes / Success / Failed / Refused / Running /      |  pattern in their own    |
|   Unknown result                                             |  SelectContent           |
+--------------------------------------------------------------+--------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Outcome filter SelectContent | components/projects/trajectory-tab.tsx:140 | `SelectContent` (`:140`) -> `SelectGroup` (`:141`) with six `SelectItem`s (`:142-147`) opened below `SelectTrigger` (`:137`, `rounded-lg`); all items inherit 14px `text-sm` menu typography |

```text
+-[1] Import session DialogContent (rounded-2xl, sm:max-w-xl) ------------------------------+
| DialogTitle (FolderInput icon) + DialogDescription (font-sans text-sm)                    |
+-[2] Portable session list (max-h-[24rem] overflow-y-auto) --------------------------------+
| importError destructive Alert (when import fails)                                         |
| Row bg-muted/30 rounded-xl: title (truncate) + mono session_id - branch (+ problem)       |
|   local: Badge "On this host" + [Open] | remote: [Import] (disabled if invalid or busy)   |
| States: Spinner Loading... | LoadError + Retry | empty note                               |
+-------------------------------------------------------------------------------------------+
| DialogFooter: [Close] (outline)                                                           |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Import session Dialog header | components/sessions/import-session-dialog.tsx:51 | shadcn `DialogContent` (`:51`, `rounded-2xl sm:max-w-xl`) with `DialogTitle` (`:53`) and `font-sans text-sm` `DialogDescription` (`:57`); mounted from Trajectory (`trajectory-tab.tsx:161-169`) |
| [2] | Portable session list | components/sessions/import-session-dialog.tsx:62 | Scroll list `max-h-[24rem]` (`:62`) with `importError` `Alert` (`:64`), `Spinner` status row (`:69-71`), `LoadError` (`:74`), empty text (`:76`), and item rows `rounded-xl bg-muted/30` (`:81`); local branch shows `On this host` `Badge` and `Open` Button (`:91-96`), remote branch shows `Import` Button disabled when item is invalid or `busyId !== null` (`:99-110`, disabled at `:103`); footer `DialogFooter` (`:118`) holds `Close` (`:119`) |

Portable sessions load only while open via `host.portableSessions(project)` (`import-session-dialog.tsx:30`). `importOne` (`:34-46`) calls `host.importSession({ project, sessionId })` (`:38`); success calls `onImported(result.session.id)` (`:39`), and failure sets `importError` (`:41`), reloads the portable list (`:42`) and keeps the dialog open. `trajectory-tab.tsx:163-169` handles `onImported` by closing the dialog, reloading Trajectory and calling `onOpenSession(sessionId)` to open the read-only Session page. Local items (`item.local`) render `Open` calling `onImported(item.session_id)` directly (`:94`) with no POST.

## Notes

- All filters live in one filter `Card` and the result table in a second `Card`; no `CardDescription` or caption small print is rendered.
- Attribution tokens pair semantic color with icon and label; `compact` is used in the dense Outcome cell so provenance text stays in the expansion rather than wrapping or truncating into tiny text.
- Legacy project slugs `live`, `chats`, `sessions` and `runs` resolve to this tab; Trajectory only reads journal records and imports saved session branches, never starting a chat, model or simulation.
