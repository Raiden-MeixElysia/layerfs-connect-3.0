# Project History tab

Source: `src/renderer/src/components/projects/history-tab.tsx`, `src/renderer/src/components/projects/history/lineage-graph.tsx`, `src/renderer/src/components/projects/history/branch-tree.tsx`, `src/renderer/src/components/projects/history/fork-map.tsx`, `src/renderer/src/components/projects/history/commit-detail.tsx`     Opens from: Project page History tab (`#/projects/<key>/history/<branch>`), `?commit=<id>` deep link, `#map` alias, or Session / Trajectory / Activity Commit links
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Lineage view

```text
+-[1] .hist-frame toolbar (shrink-0, rounded-2xl 16px outer frame) -------------------------+
| [Search branches or commits________] [|All|Open branches|Finished] [|Lineage|Map]        |
+-[5] MissingNote (only when ?commit= is not in loaded Branch) ----------------------------+
| (!) Commit [hash] is not available in this history.                              [x]      |
+-[2] Branches aside ----+--[3] LineageGraph ----------------+--[4] Detail section -------+|
| Branches  3            | Fork ancestry: main > ... > google| Commit            [expand] ||
| v # main          2 L  |   > device-flow                    | [hash] (Commit) (Head)      ||
|   <git> auth     +2    | +-------------------------------+ | Fix device flow token      ||
|   <git> google   +0    | | [dddddddd] Fix device...  auth | | facts dl (label / value)    ||
|                        | | [cccccccc] OAuth device flow   | | Changed files / diff        ||
|                        | +-------------------------------+ |                             ||
+------------------------+-+-------------------------------+-+-----------------------------+|
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | History frame and toolbar | components/projects/history-tab.tsx:312 | `.hist-frame` (`@container/history`, `h-0 min-h-0 flex-1`, `rounded-2xl`) with `shrink-0` toolbar (`:313`), `SearchField` (`:314`), Show Branches `Segmented` (`:315`, options `sortByLabelLength` `:277`) and View `Segmented` (`:316`, `VIEWS` order `Lineage` then `Map` `:24-27`, unsorted `:278`) |
| [2] | Branches aside and BranchTree | components/projects/history-tab.tsx:322 | `<aside aria-label="Branches">` (`:322`) with `PaneHead` count (`:323`) and `BranchTree` (`:324`); left column is `13.5rem` (`:321`) |
| [3] | LineageGraph panel | components/projects/history/lineage-graph.tsx:152 | `<section className="@container/lineage ...">` (`:152`, component `:70`) mounted at `history-tab.tsx:345` with Fork ancestry `<nav>` (`:154`) and virtualized `RowLine` list |
| [4] | Detail section and detailPanel | components/projects/history-tab.tsx:346 | `<section aria-label="{kind} detail">` (`:346`) spans 2 columns below the graph below 50rem container width and sits in the `16rem` right column at `@min-[50rem]/history` (`:321`); `detailPanel` (`:279`) scrolls inside `@container/cdetail` (`:290`) |
| [5] | MissingNote banner | components/projects/history-tab.tsx:318 | Rendered between toolbar and graph only when `missing` is set; `MissingNote` definition (`:371`) is a warning `Alert` (`:375`) with `HashChip` (`:378`) and `aria-label="Dismiss"` icon Button (`:380`) |

`detailPanel` (`history-tab.tsx:279-309`) renders `PaneHead` (`:282`) with an `aria-label="Open full details and diff"` ghost icon Button (`:284`, ref `fullDetailsTriggerRef` `:215`) when not missing and not in a Sheet. Its `@container/cdetail` scroller (`:290`) shows either the missing-item warning `Alert` (`:293`), full-id `<code className="font-mono text-sm break-all">` (`:296`), `Read Commit by id on {branch}` outline Button (`:299`, `missingBusy` guard `:264-275`), optional `missingError` `<p>` (`:302`), or `<CommitDetail>` (`:305`). The frame never grows the outer page scroller: `.hist-frame` is `h-0 min-h-0 flex-1` and each pane owns its internal scroll.

## Commit rows, crumbs, Branch tree and Map

```text
+-[1] Fork ancestry <nav> (min-w-0, crumb spans never overlap) ----------------------------+
| main > ... > google > device-flow     ([...] trigger is shrink-0, root is shrink-0)       |
+-[2] RowLine row (min-w-0 flex row, gap-2, pr-3) -----------------------------------------+
| [<button flex-1 min-w-0 overflow-hidden: [hash] message  1 hour>] [<auth chip> <fork>]    |
|         main button title="message - full time"; chip cluster max-w-[44%] shrink-0        |
+-[3] BranchTree branch button (id="branch-row-...") --------+--[4] ForkMap SVG ----------+ |
| <git> device-flow                 2 L                      | <rect> L4 markers + labels | |
+------------------------------------------------------------+----------------------------+ |
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Fork ancestry breadcrumb nav | components/projects/history/lineage-graph.tsx:154 | Root and folded crumbs use `shrink-0` while middle crumbs use `min-w-0 shrink overflow-hidden` (`:160`); folded `DropdownMenuTrigger` (`:166`, `shrink-0`) opens `DropdownMenuContent`/`DropdownMenuGroup` (`:172-180`); current crumb `aria-current="page"` truncates leaf name (`:183-184`), leaf label is `b.name.slice(b.name.lastIndexOf('/') + 1)` with full `b.name` on `aria-label` and `title` |
| [2] | RowLine commit / layer row | components/projects/history/lineage-graph.tsx:366 | Row wrapper `min-w-0` (`:366`), primary `<button>` `data-lineage-option` / `data-row-id` (`:367-370`, `overflow-hidden` `:379`, full `title` `:377`); `age` beside chips appears only at `@min-[24rem]/lineage` (`:386`, plain rows always show `:390`); label and fork chips live in a sibling `max-w-[44%]` cluster (`:396`) with `min-w-0 shrink truncate` chip buttons (`:398-405`) |
| [3] | BranchTree row button | components/projects/history/branch-tree.tsx:173 | `BranchTree` row button has `id={treeRowId(name)}` (`treeRowId` `:124`, `id` `:175`), `aria-label` full branch name (`:177`), `title` branch + origin (`:178`), Lucide `GitBranch` icon (`:182`) and leaf-name `<span>` (`:147`, `:183`) with full-name `title` |
| [4] | ForkMap layer markers | components/projects/history/fork-map.tsx:346 | Map SVG draws each visible Layer as `<rect>` (`:346`, `<title>` `:357`, click opens Branch Lineage) and non-colliding `L{n}` `<text>` labels (`:359-362`, spacing filter `layerLabelIds` `:183`, 28px gap check `Math.abs` `:187`) |

`RowLine` (`lineage-graph.tsx:344`) never nests buttons: branch label and fork chips are sibling `<button tabIndex={-1}>` controls outside the row button inside the `max-w-[44%]` wrapper (`:396`). `onKeyDown` (`lineage-graph.tsx:90`) ignores events from non-row buttons (`:91`), handles `ArrowUp`/`ArrowDown` across `selectable` rows (`:92-95`) and `Home`/`End` (`:96-118`), and `useLayoutEffect` (`:120`) restores focus by `data-row-id` after branch switches so focus never falls to `<body>`.

Selection and deep-link behavior (`history-tab.tsx`): `normItem` (`:168`) normalizes layer vs commit kind; `setFocus` (`:223`) updates branch, selected item, `missing` and URL callbacks; `openBranch` (`:253`) focuses a branch and switches to `lineage`; `selectNode` (`:257`) updates selection and `onItemChange` without changing the URL branch. Initial `?commit=<id>` seeds either `picked` (`:207`) or `missing` (`:208`); `found` effect (`:245-249`) switches focus once a previously missing commit arrives via `readMissing` (`:133-137`).

## States

- Load states before tree exists (`history-tab.tsx:139-142`): `LoadError` (`:140`, `what` project history, `onRetry` `q.reload`) or `Loading` `Reading Branches and Commits` (`:141`). Empty repository (`:143-149`): `Empty` `No history yet` (`:147`) below optional `partial` `AsyncBanner` (`:146`). Loaded partial failures render `AsyncBanner kind="partial"` above `HistoryBody` (`:153-155`).
- Missing `?commit=` never swaps in another Branch's head: top `MissingNote` (`:318`, dismiss clears `missing`) plus detail-panel `Alert` and explicit `Read Commit by id on {branch}` button (`:293-302`). `CommitDetail` with neither commit nor layer renders a muted `Select a commit to view details` placeholder (`commit-detail.tsx:145-151`).
- Localized labels: `Lineage` is localized as the Chinese term for commit lineage in zh-CN (`i18n/resources.ts:345`), `Map` as map (`:347`), and branch filters `Open branches` / `Finished branches` at `i18n/projects.ts:5-6`; all UI text stays at 14px `text-sm` or larger.

## Menus and dialogs

```text
+-[1] History full-details Sheet (history-tab.tsx, sm:max-w-2xl, overflow-hidden) ---------+
| SheetHeader (border-b): SheetTitle "Commit details" + mono SheetDescription project/id    |
| detailPanel(true): CommitDetail (inSheet=true) renders facts, Changes and fullDiff inline |
+-------------------------------------------------------------------------------------------+
+-[2] CommitDetail own Sheet (commit-detail.tsx, sm:max-w-2xl, overflow-y-auto) ------------+
| SheetTitle: commit message (line-clamp-2) + mono SheetDescription branch - short id        |
| Badges (type, Head, OutcomeBadge) + renderDetailsBody() + fullDiff section (border-t)      |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | History `detailPanel` expand Sheet | components/projects/history-tab.tsx:358 | `Sheet` (`:358`) with `SheetContent` (`:359`, `sm:max-w-2xl overflow-hidden`, `onCloseAutoFocus` returning focus to `fullDetailsTriggerRef`), `SheetHeader` (`:360`), `SheetTitle` (`:361`), mono `text-sm` `SheetDescription` (`:362`) and `detailPanel(true)` (`:364`) |
| [2] | CommitDetail inline expand Sheet | components/projects/history/commit-detail.tsx:438 | Opened from the inline `Full details & diff` outline Button (`:428`, shown only when `!inSheet` `:427`); `SheetContent` (`:439`), `SheetHeader` (`:440`), `SheetTitle` (`:441`), `SheetDescription` (`:442`), `renderDetailsBody()` (`:450`) and full diff section (`:451`) |

`CommitDetail` (`commit-detail.tsx:141`, `CommitFacts` `:155`) renders `HashChip` (`:418`), type `Badge` (`typeLabel` `:412`, `<Badge>` `:419`), optional `Head` badge (`:423`), message `<h3>` at 16px medium (`:426`), then `renderDetailsBody` (`:254`). The facts `<dl>` (`:256`) is `grid-cols-1` by default and becomes `7rem_minmax(0,1fr)` only at `@min-[20rem]/cdetail` (container query on `detailPanel` scroller `:290`), so narrow right panels stack label above value and `break-all` commit ids never wrap a 2-character orphan. `Tool call` (`:342-345`) shows mono shortRef or `None (not a tool invocation)`; `<Changes>` renders only for commits (`:394`). Diff choice (`:251-252`, rendered `:435`) is `layerDiffNotice` (`:235`, Layer snapshot diff notice), `CommitDiffSection` when `fullHex`, else `unavailableDiff` (`:243`). The folded-ancestor menu is `DropdownMenuContent` / `DropdownMenuGroup` (`lineage-graph.tsx:172-180`).

## Notes

- `historyView` starts as `map` only for the legacy `#map` alias; `initialItem` deep links force `lineage` (`history-tab.tsx:211`).
- History uses `hist-frame` / `hist-side` flat panes inside one 16px-radius container rather than nested shadcn Cards; `Card` is used on surrounding Project chrome.
- All labels, facts and menu items are at least `text-sm` (14px); chips and badges are icon-plus-text pills without colored LED dots.
