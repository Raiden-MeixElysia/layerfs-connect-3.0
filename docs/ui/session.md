# Session detail page

Source: `src/renderer/src/components/sessions/session-page.tsx`, `src/renderer/src/components/sessions/session-metrics.ts`, `src/shared/session-api.ts`, `src/renderer/src/components/shared/commit-diff-view.tsx`     Opens from: Session links in Activity / Trajectory / Projects, or read-only route `#/sessions/<id>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Session detail layout

```text
+-[1] PageHeader (sticky, max-w-6xl, size="md") -----------------------------------------------+
| Title (or Untitled session) (Badge) [Open project] [Attribution types] [Refresh]             |
| description: short id (mono) | project link | Branch (mono) | Last activity                  |
+----------------------------------------------------------------------------------------------+
+-[2] Session summary Card (CardTitle Session summary, no CardDescription) --------------------+
| dl: Agent (provider/model/root) | Started | Ended | Recent activity                          |
| Turns | Tool calls | Workspace (Badge + path) | Branch & head                                |
+----------------------------------------------------------------------------------------------+
+-[3] Commits and attribution Card (directly follows summary Card) ----------------------------+
| CardTitle + count Badge + AttributionLegendButton (no CardDescription)                       |
| Session Commits Table (min-w-[72rem]): 8 headers (lines 481-488):                            |
| Commit, Relationship, Branch, Source/operation, Outcome,                                     |
| Attribution type, Time, sr-only Actions (row opens Commit Sheet)                             |
+----------------------------------------------------------------------------------------------+
+-[4] Errors and recovery Card (left of lg:grid-cols-2 row) -----------------------------------+
| Recovery required Badge (only if recovery.required; no Can continue badge)                   |
| Session error / Workspace error destructive Alerts; failed trace steps list                  |
+----------------------------------------------------------------------------------------------+
+-[5] Recovery and persistence Card (right of lg:grid-cols-2 row) -----------------------------+
| PersistenceBadge + Saved to project journal / Local-only Session Badge                       |
| Saved / last seq, Pending events, Session Branch (mono)                                      |
| [Save now] [Reconcile] (disabled when !portable or busyAction !== null)                      |
+----------------------------------------------------------------------------------------------+
+-[6] Recent activity Card (full width below lg:grid-cols-2 pair) -----------------------------+
| Journal list (up to 6 rows): mono operation + Commit button + ago + OutcomeBadge             |
| Fallback: last 6 trace steps (Turn N title + OutcomeBadge) or empty muted text               |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Session PageHeader | components/sessions/session-page.tsx:326 | `PageHeader` (`:326`) with state `stateBadge` (`:332`), branch/project/time description (`:334-353`) and actions `Open project` (`:358`, only when project and `onOpenProject`), `AttributionLegendButton` (`:362`) and Refresh icon button (`:363`). No `Open in chat`, Stop or Continue buttons |
| [2] | Session summary Card | components/sessions/session-page.tsx:389 | First Card (`:389-455`), `CardTitle` `Session summary` (`:391`), `<dl>` of 8 `SummaryFact`s (`:394-453`); Workspace state icon/label (`:433`) never fakes readiness and Commit count renders only when `commitCount !== null` (`:449`) |
| [3] | Commits and attribution Card | components/sessions/session-page.tsx:457 | Second Card directly adjacent to summary (`:457-506`), count Badge (`:462`), `AttributionLegendButton` in `CardAction` (`:465`), `Session Commits` table (`:478`) with 8 headers (`:481-488`) |
| [4] | Errors and recovery Card | components/sessions/session-page.tsx:509 | Left card of `lg:grid-cols-2` grid (`:508-549`); shows `Recovery required` warning Badge only when `session.recovery?.required` (`:515-517`), error Alerts (`:519-532`) and failed trace steps (`:534-547`), all UI sans |
| [5] | Recovery and persistence Card | components/sessions/session-page.tsx:551 | Right card of grid (`:551-603`); Badges (`:562-567`), facts `dl` (`:568-581`), conflict/error Alert (`:582-588`), `save-unknown` banner (`:589`) and `Save now` (`:591-594`) / `Reconcile` (`:595-598`) buttons |
| [6] | Recent activity Card | components/sessions/session-page.tsx:606 | Full-width card below grid (`:606-647`) showing up to 6 journal rows with Commit button and `OutcomeBadge` (`:611-630`), else last 6 trace steps (`:631-643`) |

Data loading: `useHostQuery` fetches four sources in parallel via `Promise.allSettled` (`session-page.tsx:100-105`): `host.session(sessionId)`, `host.sessionTrace(sessionId, { limit: 300 })`, `host.journal({ session: sessionId, limit: 500 })` and `host.sessionPersistence(sessionId)`. `usePoll` polls every 5s only while `session.state === 'running'` (`:110` -- imported/read-only records settle to `idle` so normal viewing does not spin). Commit version-link enrichment is loaded separately (`versionLinks` evidence merged into `enriched` rows so attribution rules and producer Session ids are accurate).

## Turn and Tool call metric source

`sessionMetrics(session, trace)` (`session-metrics.ts:12`, unit-tested by `test/session-metrics.test.mjs`) computes `turns` and `toolCalls` and their source tags: complete traces (`trace.from === 0 && trace.records.length >= trace.total`, `:14`) are counted from trace rows (`user` rows with `opens !== false` for turns, `tool`/`subagent` rows for tool calls, `:15-16`); partial 300-row tail windows never overwrite `session.execution.turns` (`:17`) or `session.usage.toolCalls` (`:18`), falling back to `session.execution.toolCalls` (`:19`) and then loaded trace window counts. The UI renders the numeric values in `font-sans text-base font-medium tabular-nums` (`session-page.tsx:424-429`) with no provenance subtitle or `CardDescription`.

## States

- Initial loading: `PageHeader` titled `Session` (`width="max-w-3xl"`) and `Loading` `Reading Session...` (`session-page.tsx:134-136`). Missing/failed Session (`GET /api/sessions/<id>` rejected): `Session` `h1` (`:117`), `LoadError` with original error code and `Retry` (`:119`) and `Back` button (`:121`) when `onBack` is provided. Missing id route renders cleanly without crashing (e.g. 404 from `SessionJournalService.record`).
- Partial source failures (`journalError`, `persistenceError`, `partialErrors`, `linksQuery.error`, `linkFailures`): `AsyncBanner kind="partial"` (`:373-377`) or `LoadError` inside the affected card (`persistenceError` at `:557`, `journalError` when no trace at `:470`); other cards keep rendering available facts.
- Bridge `reconnecting` and `stale` banners (`:371-372`). Persistence action failure shows `LoadError` (`:379-385`) titled `Persistence action failed`, or `Persistence result is unknown` with `uncertain` when the request outcome is uncertain, plus `AsyncBanner kind="unknown"` (`:387`); non-portable reasons sit in button `title` tooltips (`:591`, `:595`).
- Commits empty state: `Empty` `No Commits linked to this Session yet` (`:473-475`). Unknown outcome and unknown attribution render neutral labels and never `Success` or `Direct`. `session-page.tsx` contains no `CardDescription`.

## Menus and dialogs

```text
+-[1] Commit detail Sheet (side="right", w-full sm:max-w-3xl) -------------------------------+
| Header: RelationBadge + AttributionBadge; SheetTitle full commit id (mono break-all)       |
| SheetDescription: branch and time (font-sans text-xs)                                      |
| Producer Session notice Alert when producerSessionId differs from session.id               |
| Facts dl (sans labels, mono values) + Attribution evidence list + Commit diff section      |
| Button: [Open Commit in History] (when row.project and onOpenCommit)                       |
+--------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Session Commit Sheet | components/sessions/session-page.tsx:651 | shadcn `Sheet` (`:651`) and `SheetContent` (`:652`, `sm:max-w-3xl`) with `SheetHeader` (`:655`), badges (`:657-658`), `SheetTitle` (`:660`), `SheetDescription` (`:661`) and producer notice (`:666`); opens via row click or Enter/Space on `SessionCommitTableRow` |

`Attribution types` buttons (`AttributionLegendButton` at `:362` and `:465`) open the shared attribution legend popover/dialog component (not a model or chat settings dialog). `Open project` calls `onOpenProject(project)` (`App.tsx:288`). `Open Commit in History` (`:710`) calls `onOpenCommit(row.project, row.branch ?? undefined, row.id)` which navigates to Project History at `?commit=<id>` (`App.tsx:289`); Back returns to `#/sessions/<id>` with `h1` intact.

## Notes

- Read-only record view: `SessionRecordDetail.recovery.canContinue` is typed literal `false` (`src/shared/session-api.ts`) and always `false` on Host (`host/sessions/service.js`); `recovery.required` equals `execution.phase === 'interrupted'`.
- `recovery` badge area shows only `Recovery required` when required (no `Can continue` or `No recovery required` chip). There is no chat composer, message list editor, model selector, Stop or Continue action anywhere on this page.
- Persistence buttons call `host.sessionPersistenceAction` (`POST /api/sessions/:id/persistence` with `save` or `reconcile`) which only syncs project Session journal metadata (`busyAction` covers `'save' | 'reconcile'`, `:94`); they never start an agent or resume execution.
