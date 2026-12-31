# Session detail page

Source: `src/renderer/src/components/sessions/session-page.tsx`, `src/renderer/src/components/sessions/session-metrics.ts`, `src/shared/session-api.ts`, `src/renderer/src/components/shared/commit-diff-view.tsx`, `src/renderer/src/components/shared/attribution-badge.tsx`     Opens from: Session links in Activity / Trajectory / Projects, or read-only route `#/sessions/<id>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Session detail layout

```text
+-[1] PageHeader (sticky, size="md", width="max-w-6xl") ------------------------------------+
| Title (or Untitled session) (stateBadge) [Open project] [Attribution types] [Refresh]     |
| description: short id (mono) | project link | Branch (mono) | Last activity               |
+-------------------------------------------------------------------------------------------+
| AsyncBanners (outside Cards): reconnecting | stale | partial (journal/links/linkFailures) |
+-[2] Session summary Card -----------------------------------------------------------------+
| CardHeader: CardTitle "Session summary" (no CardDescription); CardContent <dl> of 8 facts |
| Agent, Started, Ended, Recent activity, Turns, Tool calls, Workspace, Branch and head     |
+-------------------------------------------------------------------------------------------+
+-[3] Commits and attribution Card ---------------------------------------------------------+
| CardHeader: CardTitle + count Badge; CardAction: [Attribution types]                       |
| Session Commits Table (min-w-[72rem] text-sm, 8 headers): Commit, Relationship, Branch,   |
| Source / operation, Outcome, Attribution type, Time, sr-only Actions                      |
+-------------------------------------------------------------------------------------------+
| grid grid-cols-1 gap-4 lg:grid-cols-2:                                                     |
| +-[4] Errors and recovery Card ----------------------+ +-[5] Recovery & persist Card --+ |
| | Recovery required Badge (only when required)       | | | Persistence + journal Badges | |
| | Session error / Workspace error Alerts             | | | Saved/Pending/Branch dl      | |
| | failed trace steps inset (rounded-xl bg-muted/30)  | | | [Save now] [Reconcile]       | |
| +---------------------------------------------------+ +-+------------------------------+ |
+-------------------------------------------------------------------------------------------+
+-[6] Recent activity Card -----------------------------------------------------------------+
| CardHeader: CardTitle with Workflow icon; CardContent: first 6 journal rows with Commit   |
| button and OutcomeBadge, else last 6 trace steps, else muted empty sentence               |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Session PageHeader | components/sessions/session-page.tsx:335 | `PageHeader` (`:335`, `sticky` `:336`, `size="md"` `:338`, `width="max-w-6xl"` `:339`) with `stateBadge` (`badges` `:341`, defined `:324-330`: `Running` Spinner / `Error` CircleAlert / `Recorded` Clock) and `font-sans text-sm` description (`:342-363`); actions (`:364-376`) are `Open project` (`:367-369`, only when `project && onOpenProject`), `AttributionLegendButton` (`:371`) and Refresh icon Button (`:372`); no chat, Stop or Continue buttons |
| [2] | Session summary Card | components/sessions/session-page.tsx:387 | First `Card` (`:387`, `gap-0 py-0`) with `CardHeader` (`:388`), `CardTitle` `Session summary` (`:389`), `CardContent p-4` (`:391`) and `<dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">` (`:392`) of 8 `SummaryFact`s (`:393-450`; `SummaryFact` helper `:918-924`, `dt` `text-sm` `:921`, `dd` `min-w-0` `:922`); Workspace `Badge` + mono path (`:431-433`) or `No Workspace attached` (`:436`), and `commitCount !== null` guard (`:447`) |
| [3] | Commits and attribution Card | components/sessions/session-page.tsx:455 | Adjacent `Card` (`:455`, `gap-0 overflow-hidden py-0`) with `CardHeader` (`:456`), `CardTitle` `Commits and attribution` + count `Badge` (`:457-461`), `CardAction` `AttributionLegendButton` (`:462-464`), `LoadError` `Session Commit links` (`:468`), `Empty` `No Commits linked to this Session yet` (`:471` inside `p-4` `:470`), and `<Table className="min-w-[72rem] text-sm" aria-label={t('Session Commits')}>` (`:476`) with 8 `TableHead`s (`:479-486`, `sr-only` `Actions` `:486`) |
| [4] | Errors and recovery Card | components/sessions/session-page.tsx:507 | Left `Card` of `lg:grid-cols-2` grid (`grid` wrapper `:506`); `CardTitle` (`:509`), `Recovery required` warning `Badge` only when `session.recovery?.required` (`:515-517`), `Session error` destructive `Alert` (`:520`) and `Workspace error` destructive `Alert` (`:527`), failed trace steps `<section className="rounded-xl bg-muted/30 p-3.5 text-sm">` (`:536`), or clean muted sentence (`:550`) |
| [5] | Recovery and persistence Card | components/sessions/session-page.tsx:555 | Right `Card` of grid (`:555`) with `CardTitle` (`:557`), `LoadError` `Session persistence` (`:561`), `Loading` (`:563`), badges row (`:566-570` with `PersistenceBadge` `:567` and `Saved to project journal` / `Local-only Session` `Badge` `:568-570`), facts `<dl>` (`:572`, rows `:573-584` including `Local-only reason` `:579-583`), error/conflict `Alert` (`:587`), `save-unknown` `AsyncBanner kind="unknown"` (`:593`), single `actionError` `LoadError` `mutation` (`:595-602`), and `border-t pt-3` button row (`:604`) holding `Save now` (`:605-608`) and `Reconcile` (`:609-612`) |
| [6] | Recent activity Card | components/sessions/session-page.tsx:620 | Full-width `Card` below grid (`:620`) with `CardTitle` (`:622`), `CardContent p-4` (`:624`), first 6 journal rows `<ul>` (`:626-644`, mono operation + Commit button `:631-635`, `ago` + `OutcomeBadge` `:639-640`), else last 6 trace steps `<ul>` (`:646-656`) or muted empty sentence (`:658`) |

Body wrapper (`session-page.tsx:379`) is `mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4 px-6 pt-2 pb-10 @min-[56rem]/workspace:px-8`, giving every top-level block equal 16px vertical separation and one shared left edge with `PageHeader`. None of the six sections nests a `Card` inside another `Card`; insets are flat `rounded-xl bg-muted/30` surfaces (`:536`, `:687`) separated by `border-t pt-4` where appropriate.

`SessionCommitTableRow` (`session-page.tsx:856`) has `tabIndex={0}` (`:857`), opens the Commit Sheet on row click (`:858`) or Enter/Space on the row itself (`:859-865`), and keeps child buttons from double-firing via `stopPropagation` (`:868`, `:891`). Cells show: Commit short-id button (`:869`) plus `Other producer` truncated `text-sm` note with producer id in `title` when `producerSessionId !== sessionId` (`:872-873`); `RelationBadge` (`:876`); `Branch` `max-w-32 truncate` mono (`:877`); first method `<code className="block truncate font-mono text-sm">` plus `+{n} more operations` (`:879-880`); `Current head` outline `Badge` for head-only rows without outcome else `OutcomeBadge` (`:882-886`); non-compact `AttributionBadge` with `type`, `source`, `evidence` (`:888`); `ago` time (`:890`); and `Open in History` outline Button (`:892-894`, disabled when `!canOpen`).

## Turn and Tool call metric source

`sessionMetrics(session, trace)` (`session-metrics.ts:12`) computes `turns` and `toolCalls`: only a complete trace page (`traceComplete` at `:14`, `trace.from === 0 && trace.records.length >= trace.total`) supplies trace-counted turns (`user` rows with `opens !== false`, `:15`) and tool calls (`tool` or `subagent` rows, `:16`). Partial 300-row tail windows never overwrite `session.execution.turns` (`:17`) or `session.usage.toolCalls` (`:18`), falling back to `session.execution.toolCalls` (`:19`). The UI renders `turns` and `toolCalls` in `font-sans text-base font-medium tabular-nums` (`session-page.tsx:423`, `:426`) with no provenance subtitle or `CardDescription`.

## States

- Initial missing/failed Session (`session-page.tsx:117-135`): `PageHeader` `Session` (`width="max-w-3xl"`, `:122`) above a `Card` (`:124`, `CardContent` `:125`) containing `LoadError` with original code and `Retry` (`:126`) and an outline `Back` Button (`:128-130`, when `onBack` exists) -- inside the Card, not a bare page Alert. Initial loading (`:140-149`) renders `PageHeader` (`:143`) and a `Card` containing `Loading` (`:145`).
- Parallel data sources: `Promise.allSettled` (`:99`) fetches `host.session` (`:100`), `host.sessionTrace(sessionId, { limit: 300 })` (`:101`), `host.journal({ session: sessionId, limit: 500 })` (`:102`) and `host.sessionPersistence(sessionId)` (`:103`). `currentGood` (`:108`), `lastGoodRef` (`:109-112`) and `shownData` (`:113`) keep last good data on screen across reloads; `usePoll(query.reload, 5000, session?.state === 'running')` (`:115`) polls only while running. `stale` prop derivation is at `:176`.
- Partial failures never blank healthy Cards: banners sit above the Cards (`:380-386`) for `reconnecting` (`:380`), `stale` (`:381`), `partialErrors` (`:382`), `linksQuery.error` (`:383`) and `linkFailures` (`:384-386`); `journalError && !trace` renders `LoadError` inside Commits `CardContent` (`:467-468`) and `persistenceError` renders `LoadError` inside Recovery Card (`:560-561`).
- Persistence actions: `onPersistenceAction` (`:186-198`) calls `host.sessionPersistenceAction(session.id, action)` (`:190`), tracks `busyAction` (`'save' | 'reconcile'`), and on failure stores `{ action, error, uncertain }` (`:193`), which renders one `LoadError` (`:595`) titled `Persistence result is unknown` or `Persistence action failed` (`:598`) with `uncertain` and `mutation` (`:599`). Non-portable reasons appear in `Save now` / `Reconcile` `title` tooltips (`:605`, `:609`) and both buttons are disabled when `busyAction !== null || !persistence.portable`.
- Unknown outcome and unknown attribution always render neutral icon+text badges, never `Success` or `Direct`. `session-page.tsx` contains no `CardDescription` and all text is `text-sm` (14px) or larger.

## Menus and dialogs

```text
+-[1] Commit detail Sheet (side="right", w-full sm:max-w-3xl overflow-y-auto) --------------+
| SheetHeader pr-12: flex row [RelationBadge] [AttributionBadge]; SheetTitle full commit id |
| (mono text-sm break-all); SheetDescription branch - time (font-sans text-sm)              |
| Producer Session notice Alert (only when producerSessionId differs from session.id)       |
| Facts dl (rounded-xl bg-muted/30, grid-cols-[8rem_minmax(0,1fr)], Branch/Workspace/...)   |
| Attribution evidence section (border-t pt-4) + h3 + list                                  |
| Diff section (border-t pt-4): CommitDiffSection or explanation note                       |
| [Open Commit in History] primary rounded-lg Button (when selectedCommit.project)          |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Session Commit Sheet | components/sessions/session-page.tsx:665 | `Sheet` (`:665`, `onOpenChange` calls `onCloseCommitSheet` when closed) and `SheetContent` (`:666`, `sm:max-w-3xl overflow-y-auto`) with `SheetHeader` (`:669`), badge row `RelationBadge` + `AttributionBadge` (`:670-673`), full-id `SheetTitle` `font-mono text-sm break-all` (`:674`) and `SheetDescription` `font-sans text-sm` (`:675-677`); body (`:679`, `font-sans text-sm`) has producer notice `Alert` (`:681-685`), facts `<dl>` (`:687-704`), `Attribution evidence` `<section>` (`:706-711`), diff `<section>` (`:713-719` with `CommitDiffSection` `:715` or fallback text `:717`) and `Open Commit in History` Button (`:723-725` inside wrapper `:722`) |

`Attribution types` buttons (`session-page.tsx:371` and `:463`) render `AttributionLegendButton` (`components/shared/attribution-badge.tsx:114`), whose `PopoverContent` (`:127`, `max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-xl` `:132`, `collisionPadding={12}` `:129`, `aria-labelledby` / `aria-describedby` `:130-131` pointing to title/desc `<p>` ids `:100-101`) stays inside the viewport and scrolls internally at 14px text. `Open Commit in History` (`:723-725`) closes the Sheet and calls `onOpenCommit(project, branch, commitId)` to open Project History at `?commit=<id>`; it never opens a Chat view.

## Notes

- Read-only record view: `SessionRecordDetail.recovery.canContinue` is typed literal `false` (`src/shared/session-api.ts`) and `recovery.required` equals `execution.phase === 'interrupted'`; there is no composer, model selector, Stop or Continue action.
- The recovery badge area shows only `Recovery required` when required (`:515-517`), never `Can continue` or a filler `No recovery required` chip.
- Persistence buttons only sync project Session journal metadata via `host.sessionPersistenceAction` and never start an agent or resume execution.
