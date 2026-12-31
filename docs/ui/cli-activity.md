# Activity (Session operation journal and LayerFS CLI calls)

Source: `src/renderer/src/components/activity/activity-page.tsx`, `src/renderer/src/components/shared/outcome-badge.tsx`, `src/renderer/src/components/shared/attribution-badge.tsx`     Opens from: Sidebar Activity navigation item or `#/activity` (also project Activity tab via `embedded`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Activity board

```text
+-[1] PageHeader (standalone route only, max-w-none) ----------------------------------------+
| Activity                                                [Badge: {n} rows]                  |
+--------------------------------------------------------------------------------------------+
+-[2] Filter row (flex-wrap) ----------------------------------------------------------------+
| [Search activity______] [v Session operation journal] [v All activity] [v All outcomes]    |
| Buttons: [Attribution types]  [Refresh]                                                    |
| Source Select: Session operation journal (journal) | LayerFS CLI calls (cli)               |
| Origin (cli only): All activity / Desktop actions / Background calls                       |
| Outcome: All outcomes / Success / Failed / Refused / Running / Unknown result              |
| Extra CLI-only Outcome option: No CLI launched (value="no-cli")                            |
+--------------------------------------------------------------------------------------------+
+-[3] Activity Table (min-w-[88rem], inner horizontal scroll) -------------------------------+
| 10 headers: Time, Session, Agent, Operation, Project,                                      |
| Branch, Workspace, Outcome, Commit, Attribution type                                       |
| Row click or Enter/Space opens Sheet; Session/Commit cells stop propagation                |
+--------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Activity PageHeader | components/activity/activity-page.tsx:376 | Standalone `PageHeader` (`:376`, `size="lg"`, `width="max-w-none"`) with row-count outline Badge (`:381`); omitted when `embedded` is true (project Activity tab) |
| [2] | Filter controls | components/activity/activity-page.tsx:313 | Filter row `<div>` (`:313`): Search Input `Search activity` (`:316`), Activity source Select (`:324`, `journal`/`cli` items `:330-331`), CLI-only Origin Select (`:336`, `all`/`user`/`background` items `:342-344`), Outcome Select (`:349`, options `:355-361` including `no-cli` when `source === 'cli'`), `AttributionLegendButton` (`:365`) and `Refresh` (`:366`) |
| [3] | Activity Table | components/activity/activity-page.tsx:442 | Fixed 10 columns (`TableHead`s at `:445-454`): `Time`, `Session`, `Agent`, `Operation`, `Project`, `Branch`, `Workspace`, `Outcome`, `Commit`, `Attribution type` |

Standalone Activity PageHeader and body container share `w-full` and `px-6 @min-[56rem]/workspace:px-8` gutters (`project-view.tsx:398` embedded Activity tab uses `embedded` so it omits this PageHeader and keeps compact flex gutters). The `Agent` column (`:447`, value at `:493`) shows the recorded caller/agent id in mono or `--` (em dash in UI); it is a provenance column of past records, not a running-agent status widget. `Operation` and `Outcome` labels use UI sans; `Branch`, `Commit`, `Workspace` and ids use mono. Source query mapping: `journal` loads the session operation journal; `cli` loads CLI activity (`loadCli`, `:200`) with `origin` (`all`, `user` mapped from `Desktop actions`, `background` from `Background calls`).

## Outcome and attribution semantics

`OutcomeBadge` (`<OutcomeBadge outcome={row.outcome} errorCode={row.errorCode} />`) maps `success` -> `Success` (icon + text on success token), `failed`/`refused` -> failure/`Refused` (`Denied` label when refused; `errorCode` preserved in detail Alert), `running` -> running icon+text, and `unknown`/`interrupted` -> `Unknown result` (never `Success`). `AttributionBadge` shows `Direct`, `Reconciled`, `Imported` (with `Legacy dsh-layerfs record` / imported provenance note when legacy source applies), `Manual` or `Unknown` -- always icon + text on semantic attribution tokens, with `Unknown` neutral. CLI actions that never launched a process (`no-cli` outcome option, `:361`) show `No CLI launched` outcome with `Unknown` attribution (never Direct, never Success).

## States

Loading (`Loading` while fetching initial source page), Empty (`Empty` with explanation of real LayerFS CLI invocations or session journal records and a `Check LayerFS CLI calls` action button switching `source` to `cli` when helpful, `:430`), partial data `AsyncBanner` (`partial`), `LoadError` with original error code and `Retry`, and `AsyncBanner` `reconnecting` / `stale` from bridge state. Structured `503 CliUnavailable` from LayerFS CLI routes surfaces as an unavailable/error state with original `CliUnavailable` code and `Retry`, never a blank screen.

## Menus and dialogs

```text
+-[1] SheetHeader (pr-12) -----------------------------------------------------------+
| OutcomeBadge + source Badge (Session journal / CLI invocation)                     |
| SheetTitle mono operation + SheetDescription label and time                        |
+------------------------------------------------------------------------------------+
+-[2] AttributionBadge and conditional Alerts (sans) --------------------------------+
| AttributionBadge (type + source + evidence)                                        |
| Operation error or refusal Alert (errorCode Badge)                                 |
| incompleteNote Alert (when present)                                                |
+------------------------------------------------------------------------------------+
+-[3] Body sections and navigation buttons (font-sans text-xs) ----------------------+
| Context dl: Session, Turn, Tool call, Agent, Operation, Project,                   |
|   Branch, Workspace, Commit, Duration, Exit code (if numeric)                      |
| Command arguments (redacted) mono block (when argv)                                |
| Recorded file paths / Commit file changes list or note                             |
| Attribution evidence list + [Open Session page] [Open Commit in History]           |
+------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Activity detail Sheet header | components/activity/activity-page.tsx:543 | `<SheetContent side="right" className="w-full max-w-none overflow-y-auto sm:max-w-xl">` (`:543`, inside `Sheet` `:542`); `SheetHeader` at `:546` with `OutcomeBadge` (`:548`), source Badge (`:549-551`), `SheetTitle` (`:553`) and `SheetDescription` (`:554`) |
| [2] | Attribution and Alerts | components/activity/activity-page.tsx:560 | `AttributionBadge` with evidence (`:560`), conditional `Operation error or refusal` Alert with `errorCode` Badge (`:562-573`, variant `destructive` for failed/refused else default) and `incompleteNote` Alert (`:575-579`) |
| [3] | Operation context and detail lists | components/activity/activity-page.tsx:581 | Section title `Operation context` (`:582`) and `<dl>` (`:583`) with Exit code `Fact` only when `activeDetail.exitCode !== null` (`:594`); redacted argv block when `argv` (`:598-605`); recorded file paths / commit file changes (`:607-622`); attribution evidence bullets (`:624-629`); `Open Session page` (`:632-636`) and `Open Commit in History` (`:637-641`) buttons |

## Notes

- Selecting a row by click or Enter/Space opens the Sheet; Escape closes it and focus returns to the row trigger (shadcn `Sheet`).
- `Open Session page` closes the Sheet and navigates to `#/sessions/<id>` (read-only Session detail); `Open Commit in History` closes the Sheet and opens Project History at `?commit=<id>`. Neither action opens a Chat view.
