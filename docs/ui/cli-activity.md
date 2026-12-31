# Activity (Session operation journal and LayerFS CLI calls)

Source: `src/renderer/src/components/activity/activity-page.tsx`, `src/renderer/src/components/shared/outcome-badge.tsx`, `src/renderer/src/components/shared/attribution-badge.tsx`     Opens from: Sidebar Activity navigation item or `#/activity` (also Project Activity tab via `embedded`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Activity board

```text
+-[1] PageHeader (standalone route only, size="lg", width="max-w-none") --------------------+
| Activity                                              (Badge: {shown} rows)              |
+-------------------------------------------------------------------------------------------+
+-[2] Filter Card (<Card size="sm" className="py-0">) --------------------------------------+
| CardContent flex-wrap p-3: [Search activity______] [v Journal] [v Origin (cli only)]      |
|   [v Outcome filter]  [Attribution types]  [Refresh]                                      |
+-------------------------------------------------------------------------------------------+
| Banners and status Alerts outside Cards (reconnecting / stale / CLI index / partial / cap)|
+-[3] Activity table Card (<Card className="gap-0 overflow-hidden py-0">) ------------------+
| CardHeader: CardTitle (source title) + count Badge; CardAction (embedded only): n of m    |
| CardContent: LoadError | Loading | Empty | Table min-w-[88rem] text-sm aria-label=Activity|
| 10 columns: Time, Session, Agent, Operation, Project, Branch, Workspace, Outcome, Commit, |
| Attribution type                                                                          |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Activity PageHeader | components/activity/activity-page.tsx:398 | Rendered only when `!embedded` (`:397-409`): `PageHeader` (`:398`, `size="lg"` `:399`, `width="max-w-none"` `:400`) with rows `Badge` (`:403-406`); when `embedded` (`:396`, `:411-412`) it omits PageHeader and outer `overflow-y-auto` scroller and mounts inside Project `project-view.tsx:397-401` (`embedded` prop at `:399`) |
| [2] | Filter Card | components/activity/activity-page.tsx:333 | `<Card size="sm" className="py-0">` (`:333`) with `CardContent` (`:334`, `flex min-w-0 flex-wrap items-center gap-2.5 p-3`), Search `Input` (`:337`, `aria-label` `:338`), `Activity source` `Select` (`:345`, trigger `:346`, items `journal`/`cli` `:351-352`), CLI-only Origin `Select` (`:357`, trigger `aria-label="Source"` `:358`, items `all`/`user`/`background` `:363-365`), `Outcome filter` `Select` (`:370`, trigger `aria-label="Outcome filter"` `:371`, items `:376-381` plus `no-cli` `No CLI launched` at `:382` when `source === 'cli'`), `AttributionLegendButton` (`:386`) and `Refresh` outline Button (`:387-390`) |
| [3] | Activity table Card | components/activity/activity-page.tsx:436 | `<Card className="gap-0 overflow-hidden py-0">` (`:436`) with `CardHeader` (`:437`), `CardTitle` dynamic `Session operation journal` / `LayerFS CLI calls` + count `Badge` (`:438-441`), embedded-only `CardAction` showing `{shown} of {total} entries` (`:442-448`, count text `:445`), hard-error `LoadError` inside `CardContent p-4` (`:451`), `Loading` (`:453`), `Empty` (`:456-473`, title `:459`, action Buttons `Clear filters` `:462` or `Check LayerFS CLI calls` `:464`, explanation `:468-472`) and table `CardContent p-0` (`:476`) with `<Table className="min-w-[88rem] text-sm" aria-label={t('Activity')}>` (`:477`) and 10 `TableHead`s (`:480-489`) |

Standalone Activity shares full-width gutters (`px-6 @min-[56rem]/workspace:px-8`, `activity-page.tsx:412`) between header wrapper, filter Card, banners and table Card. All three filter dropdowns are shadcn `Select` components with `SelectGroup` items and default popper `SelectContent` opening below their triggers (`SelectContent` blocks at `:349-354`, `:361-367`, `:374-384`); all items inherit 14px menu text. `Origin` (trigger aria-label `Source`) only renders when `source === 'cli'` (`:356`).

## Rows, badges and source loading

`TableRow` (`activity-page.tsx:494`) is focusable (`tabIndex={0}` `:496`), sets `data-state="selected"` for the open Sheet row (`:497`), and opens the detail Sheet on click (`openRow` `:498`) or Enter/Space on the row itself (`:499-505`, with `cursor-pointer` and focus ring `:506`). Cells:

- `Time` (`:508-510`): `ago(row.at)` `text-foreground` span with full `when(row.at)` `title`.
- `Session` (`:511-526`): when `row.sessionId` exists, `Button variant="link" size="sm"` (`:513-523`, stops row click via cell `onClick` `stopPropagation` `:511`) holds `<span className="truncate">{row.sessionId}</span>` (`:522`, full id in DOM with CSS truncation and full-id `title` `:519`); when absent shows `None recorded` (`:524`). Optional `sessionTitle` renders on a second `block max-w-36 truncate font-sans text-sm` line (`:525`).
- `Agent` (`:527-529`): inner `<span className="block truncate">` (`:528`) with full `title`, showing recorded caller/agent id or dash (provenance of past calls, never a live agent status light).
- `Operation` (`:530-533`): `<code className="block truncate font-mono text-sm text-foreground">` (`:531`) plus `<OperationMeta row={row} />` (`:532`). `OperationMeta` (`:74-82`) builds `parts` from non-null `turnId`, `toolCallId` and `duration !== null ? durationLabel(row.duration) : null` (`:75`), returns `null` when empty (`:76`), and otherwise renders one `block truncate font-sans text-sm text-muted-foreground` line (`:78`, `parts.join(' - ')` separator `:79`) -- CLI rows without turn/tool metadata never show `-- - --` placeholders.
- `Project`, `Branch`, `Workspace` (`:534-536`): each `TableCell` uses `max-w-* truncate py-2.5 font-mono text-sm` with `title` so `whitespace-nowrap` table cells never spill text into adjacent columns (no `whitespace-nowrap` + `break-all` combination).
- `Outcome` (`:537-542`): `OutcomeBadge` (`:539`) with an extra `Unconfirmed invocation result` `text-sm` line (`:540`) when outcome is `unknown` and `incompleteNote` is present.
- `Commit` (`:543-558`): link `Button` (`:546-555`, calls `openCommitOf(row)`) when `canOpenCommit(row)` (`:325`), plain mono `<code>` (`:556`) otherwise, or dash when no commit.
- `Attribution type` (`:559-561`): non-compact `AttributionBadge` with `type`, `source` and `evidence` (`:560`).

`commitProjectOf` (`activity-page.tsx:326`) refuses to guess a single target project when `row.project` is a multi-project `", "` list unless `project` is already fixed by the surrounding Project page; `openCommitOf` (`:327-330`) then calls `onOpenCommit(targetProject, row.branch ?? undefined, row.commitId)` only when `targetProject` and `commitId` exist.

Data loading and normalization:
- Journal source queries `host.journal` (`activity-page.tsx:272-276`, `limit: 500`, passing `outcome` only when it is neither `all` nor `no-cli` at `:275`). `result.errors` are normalized at `:280-289`: strings are trimmed (`:281`), objects become `[sid, what].filter(Boolean).join(': ') || null` (`sid` shortRef or `null` `:284`, `what` `code` or `message` or `null` `:285`, join at `:286`), and falsy results are filtered out at `:289`, so banners never contain `undefined` or `--: undefined`.
- CLI source uses `loadCli` (`:211-249`): `host.cliActivity({ origin, status: 'all', search: '', limit: 100 })` (`:213`), project prefilter by `action.target === project || action.projects?.includes(project)` (`:214-216`), newest `CLI_EXPANDED_ACTIONS = 40` (`:72`) actions (`slice` at `:217`), and `poolMap(expanded, 4, ...)` concurrency 4 to fetch each action's invocations (`:218`). Rejected invocation reads push `${action.label}: ${errorText(...)}` to `errors` and emit an action-level row with `incompleteNote` (`:223-227`). Actions whose `invocationCount > 0` return zero invocations while not `running` are marked `outcome = 'unknown'` with an explanatory note (`:234-237`) instead of `Success`.
- `OutcomeBadge` maps `success` -> `Success` (icon + text), `failed` -> failure badge with preserved `errorCode` (`title`/detail), `refused` -> refusal label, `running` -> running icon+text, and `unknown`/`interrupted` -> `Unknown result` (never `Success`). `AttributionBadge` (`attribution-badge.tsx:57`) renders five kinds (`Direct`, `Reconciled`, `Imported`, `Manual`, `Unknown`) with icon + text pills on semantic tokens; `Unknown` is neutral and `no-cli` actions never claim `Direct` or `Success`.

## States

- `LoadError` (`activity-page.tsx:451`, `what` `Activity`, `onRetry` `page.reload`) renders inside table `CardContent p-4` when there is no cached `value`; otherwise `page.error` with cached `value` shows a `stale` `AsyncBanner` with `Retry` (`:416`).
- Loading (`:452-453`): `Loading` `Reading activity...` inside `CardContent p-0` while `value` is not yet available and there is no error.
- Empty (`:454-474`): `Empty` (`:456`, `Workflow` icon) distinguishes filter no-match (`No activity matches these filters` with `Clear filters` Button resetting `query`, `outcome` and `origin` at `:462`) from empty source (`No session operations recorded yet` offering `Check LayerFS CLI calls` Button switching `source` to `cli` and resetting `outcome` at `:464`, or `No CLI calls recorded yet` explaining real LayerFS CLI invocations and `No CLI launched` actions, `:459`, `:468-472`).
- Bridge and CLI banners/Alerts outside Cards (`:415-434`): `reconnecting` `AsyncBanner` (`:415`), `stale` `AsyncBanner` (`:416`), CLI index `Alert` `CLI activity index notice` (`:418`, title `:420`, message `:421`), `partial` `AsyncBanner` joining `value.errors.slice(0, 3)` (`:424-426`, detail `:425`), and CLI action-cap `Alert` (`:428-434`, explaining that all invocations from the newest `expandedActions` actions are shown out of `actionCount`, `:431`) when `actionCount > expandedActions`.
- Structured `503 CliUnavailable` errors from LayerFS CLI routes flow into `page.error` / `LoadError` with original `CliUnavailable` error code and `Retry` via `LoadError` (`components/projects/states.tsx:85`), never a blank page; partial CLI invocation failures still show loaded rows plus `partial` banner and `incompleteNote` details.

## Menus and dialogs

```text
+-[1] Activity row Sheet (side="right", SheetContent overflow-y-auto sm:max-w-xl) ----------+
| SheetHeader pr-12: single flex-wrap badge row: [OutcomeBadge] [source Badge]              |
|   [AttributionBadge (type, source, evidence)]                                             |
| SheetTitle font-mono (inherits text-base 16px) + SheetDescription font-sans text-sm       |
+-------------------------------------------------------------------------------------------+
| Sheet body div (flex flex-col gap-4 px-4 pb-6 font-sans text-sm, 14px throughout):        |
|   Alert: Operation error or refusal (errorCode Badge, fallback message) when error        |
|   Alert: incompleteNote (role="status") when present                                      |
| [2] Operation context section (border-t pt-4): h3 + dl rounded-xl bg-muted/30 (11 Facts)  |
| [3] Command arguments (redacted) section (border-t pt-4, when argv): mono scroll block    |
| [4] Recorded file paths / Commit file changes section (border-t pt-4): list or note       |
| [5] Attribution evidence section (border-t pt-4) + [Open Session page] [Open Commit ...]  |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Sheet header and body wrapper | components/activity/activity-page.tsx:572 | `Sheet` (`:572`) and `SheetContent` (`:573`, `w-full max-w-none overflow-y-auto sm:max-w-xl`) with `SheetHeader pr-12` (`:576`), consolidated badge row (`:577-583` holding `OutcomeBadge` `:578`, source `Badge` `:579-581` and `AttributionBadge` `:582`), `SheetTitle className="font-mono"` (`:584`, base `text-base` 16px) and `SheetDescription font-sans text-sm` (`:585-587`); body container `flex flex-col gap-4 px-4 pb-6 font-sans text-sm` is at `:590` with error Alert (`:591-602`, `errorCode` Badge `:596`, no-message fallback `:599`) and `incompleteNote` Alert (`:604-608`) |
| [2] | Operation context section | components/activity/activity-page.tsx:610 | `<section className="flex flex-col gap-2.5 border-t pt-4">` (`:610`) with `<h3>` (`:611`) and `<dl>` (`:612`, `grid-cols-[8.5rem_minmax(0,1fr)] rounded-xl bg-muted/30 p-3.5 text-sm`) of 11 `Fact`s (`:613-623` covering Session, Turn, Tool call, Agent, Operation, Project, Branch, Workspace, Commit, Duration, and `Exit code` only when `exitCode !== null` at `:623`) |
| [3] | Command arguments section | components/activity/activity-page.tsx:628 | Conditional `<section>` (`:627-634`, `border-t pt-4` at `:628`) with `<h3>` `Command arguments (redacted)` (`:629`) and `max-h-36 overflow-auto rounded-xl bg-muted/30 p-3.5 font-mono text-sm` block (`:630`) |
| [4] | File paths / Commit changes section | components/activity/activity-page.tsx:636 | `<section>` `border-t pt-4` (`:636`) with `Recorded file paths` (journal) or `Commit file changes` (CLI) `<h3>` (`:637-639`), scrollable mono `<ul>` (`:641-643`) or explanatory `<p>` pointing to History for confirmed diff (`:645-649`) |
| [5] | Attribution evidence and actions | components/activity/activity-page.tsx:653 | `<section className="flex flex-col gap-2 border-t pt-4">` (`:653`, `<h3>` with attribution label `:654`, bullet `<ul>` `:655-657`), followed by button row `flex flex-wrap gap-2 pt-1` (`:660`) with `Open Session page` primary rounded-lg Button (`:662-664`) and `Open Commit in History` outline rounded-lg Button (`:667-669`) |

The Sheet header collects outcome, source and attribution in one wrap-safe row (`:577-583`) so `AttributionBadge` never sits orphaned at the top of the body. Subsections inside the Sheet use flat `border-t pt-4` dividers with `rounded-xl bg-muted/30` inset blocks rather than nested Cards, and every paragraph, Fact, list item and badge label is 14px `text-sm` or larger. `Open Session page` (`:662`) and `Open Commit in History` (`:667`) close the Sheet before navigating to `#/sessions/<id>` or Project History; neither opens a Chat view. Escape closes via shadcn `Sheet`.

```text
+-[1] Attribution types Popover (PopoverTrigger outline Button -> PopoverContent) ---------+
| PopoverContent: align="end", collisionPadding=12, w-80 rounded-xl p-3.5, max-h from       |
| Radix available height, overflow-y-auto, aria-labelledby / aria-describedby               |
| AttributionLegend (font-sans text-sm): title p + description p + 5 items (compact Badge   |
| + text-sm detail sentence per type)                                                       |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Attribution legend Popover | components/shared/attribution-badge.tsx:127 | Opened by `AttributionLegendButton` (`:114`, outline `Button` trigger `:121-126`) from Activity filter Card (`activity-page.tsx:386`); `PopoverContent` (`attribution-badge.tsx:127`, `align="end"` `:128`, `collisionPadding={12}` `:129`, `aria-labelledby={titleId}` / `aria-describedby={descId}` `:130-131`, `max-h-(--radix-popover-content-available-height) w-80 overflow-y-auto rounded-xl p-3.5` `:132`) contains `AttributionLegend` (`:96`) with `text-sm` title/desc `<p>` ids (`:100-101`) and five `text-sm` legend rows (`:103-108`) |

## Notes

- Selecting a row by click or Enter/Space opens the Sheet; Escape closes it and returns focus to the row.
- Filter controls and result table are two separate Cards; status Alerts and `AsyncBanner`s render between them as independent surfaces.
- Compact `AttributionBadge` is reserved for dense inline badge clusters and the legend; the Activity table Attribution column and Sheet header pass full `type`, `source` and `evidence` without tiny text.
