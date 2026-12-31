# Storage (Stores only)

Source: `src/renderer/src/components/storage/storage-page.tsx`, `src/renderer/src/components/storage/store-card.tsx`, `src/renderer/src/components/storage/store-page.tsx`, `src/renderer/src/components/storage/job-progress.tsx`, `src/renderer/src/components/storage/storage-dialogs.tsx`, `src/renderer/src/components/storage/new-dialog.tsx`, `src/renderer/src/components/storage/needs-attention.tsx`, `src/renderer/src/components/storage/dialogs/confirm-by-name.tsx`     Opens from: Sidebar Storage or `#/storage`; Store detail via `#/storage?focus=store:<name>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Storage board (Stores only)

```text
+-[1] Storage PageHeader (sticky, width max-w-5xl, shared gutters with body) ---------------+
| Storage   [JobsChip when running/failed/unknown]       [New Store] primary  [Refresh icon]|
+-------------------------------------------------------------------------------------------+
| bridgeBanners (reconnecting / stale + Retry) and Refused Notice (when failed) outside Card|
+-[2] Summary Card (<Card size="sm" className="py-0">) -------------------------------------+
| CardContent: "{size} in {n} sqlite Stores"                    [DoctorBadge]               |
+-------------------------------------------------------------------------------------------+
+-[3] DoctorFindings Card (when doctorOpen and findings exist) -----------------------------+
| Needs attention (layerfs doctor) - count summary | per-finding Chip + message + Fix cmd   |
+-------------------------------------------------------------------------------------------+
+-[4] <section aria-label="Stores"> grid (GRID auto-fill minmax(17.5rem,1fr), gap-4) -------+
| One StoreCard section surface per Store (see StoreCard diagram)                           |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Storage PageHeader | components/storage/storage-page.tsx:219 | `PageHeader` (`:219`, `sticky` `:220`, `width="max-w-5xl"` `:222`) with conditional `JobsChip` (`:225-232`, only when `running`, `failed` or `unknown` count > 0), primary `New Store` Button (`:236-238`) and Refresh icon Button (`:240-242`); body container (`:246`) uses matching `max-w-5xl` and `px-6 @min-[56rem]/workspace:px-8` gutters |
| [2] | SQLite size and doctor summary Card | components/storage/storage-page.tsx:259 | `<Card size="sm" className="py-0">` (`:259`) with `CardContent` (`:260`) showing `{size} in {n} sqlite Stores` (`:261-263`) and `DoctorBadge` (`:264`); rendered only when there are sqlite Stores or doctor state/findings (`:258`) |
| [3] | DoctorFindings Card | components/storage/needs-attention.tsx:55 | Mounted when `doctorOpen` (`storage-page.tsx:268`); local `<Card>` (`needs-attention.tsx:55`, `aria-label="Needs attention"`, header line `:56-58`, `<ul>` `:59`, severity `Chip` `:63`) pairs sans `Fix command:` label (`:73`) with wrapping mono `<code>` (`:74`) |
| [4] | Stores section grid | components/storage/storage-page.tsx:282 | `<section aria-label="Stores">` (`:282`) wraps `cards(ordered)` (`:140-156`) in `GRID` (`:33`, `repeat(auto-fill,minmax(17.5rem,1fr))` with `gap-4`); `ordered` puts home SQLite Stores first, then other SQLite by machine, then PostgreSQL (`:117`) |

`PageHeader` and board body share the same left/right alignment (`max-w-5xl` with `px-6` / `@min-[56rem]/workspace:px-8`, `storage-page.tsx:222`, `:246`). Store `Location` renders machine names as plain text and Project rows show `runs on <machine>` text (`store-card.tsx:195-197`); there is no Machine page link, no Backups tab, no BucketCard, no `Back up a Store` or `New bucket` button. Backup and restore jobs are excluded from `seedJobs` (`:91`) and `allJobs` (`:93`), so `Restoring...` badges, backup/restore `JobsChip` counts and backup job panels never appear. Board and Store detail `Card`s are separate sibling surfaces stacked with `gap-4` (`:246`, `store-page.tsx:78`), never nested inside one another.

## StoreCard

```text
+-[1] StoreCard surface (local Card = section CARD rounded-2xl bg-card ring-1, aria-label) -+
+-[2] StoreCard header: StoreIcon + h3 name button (stretch target) + [...] StoreMenu -------+
| StateChip (icon+text state/op) + StoreStateBadges                                         |
+-------------------------------------------------------------------------------------------+
+-[3] Facts <dl> (grid-cols-[5rem_minmax(0,1fr)]): Location | Size or Server                |
+-[4] Projects <ul> or empty row "No projects yet" [Add project] ---------------------------+
| Folder icon + project name button (truncate)      runs on <machines> (max-w-[45%] truncate)|
| Show fewer / {n} more toggle when projects exceed SHOWN                                   |
+-------------------------------------------------------------------------------------------+
| footer (border-t mt-auto pt-3):                                                           |
|   JobPanel (if job) / OpPanel (if busy op) / down message or UnresolvedCalls               |
|   moves buttons: [Push to...] or [Pull to home] or [Start {machine}] (or Add project for pg)|
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | StoreCard root surface | components/storage/store-card.tsx:129 | Local `Card` (`:129`, imported from `overview/row-parts.tsx:13`, renders `<section>` with `CARD` `rounded-2xl bg-card ring-1 ring-foreground/10`) carrying `aria-label={s.name}` (`:132`), `data-focus` (`:131`) and attention rings for warning/danger (`:133`) |
| [2] | StoreCard header and state chips | components/storage/store-card.tsx:136 | `<header>` (`:136`) with `StoreIcon` (`:137`), `<h3>` `text-base` (`:139`) containing stretch name `<button>` (`:141`, opens detail, Cmd/Ctrl-click opens new tab), `StateChip` (`:147`) and `StoreStateBadges` (`:148`) in a 14px row, and `StoreMenu` trigger wrapper (`:151-153`) |
| [3] | Location and Size/Server facts | components/storage/store-card.tsx:156 | `<dl>` (`:156`) shows `Location` (`:157-159`) plus `Server` for PostgreSQL (`:160-163`) or `Size` (`:164-171`: bytes plus `{file} file - {wal} WAL` at `:167`, or `size unknown` `:170`) |
| [4] | Projects list and inline Add project | components/storage/store-card.tsx:174 | Empty projects row (`:174-182`) with `No projects yet` and `Add project` Button (`:178-180`, when `!pg` and `canAdd`); otherwise `<ul>` (`:184`) of project `<button>` rows (`:190-193`) with `runs on {machines}` span (`:194-198`) and `Show fewer` / `{n} more` toggle (`:202-207`) |

Footer (`store-card.tsx:212-235`) is a `border-t` section separated from body facts, not a nested Card. `JobPanel` renders when `job` exists (`:213-214`), `OpPanel` when `s.state === 'busy' && s.op` (`:215-216`); otherwise it shows `s.down` destructive `<p>` (`:219-220`), `UnresolvedCalls` (`:221-222`) and `moves` outline Buttons (`:224-232`, `min-w-0 flex-1` with `<span className="truncate">` label). `movesOf` (`:64-72`) maps PostgreSQL to `Add project` (`:65`), a `stopped` target machine to `Start {machine}` (`:69`, never auto-starts), native SQLite to `Push to...` (`:70`, disabled unless `idle`), and remote running SQLite to `Pull to home` (`:71`, disabled when `busy`). All `Button` sizes including `size="xs"` inherit 14px `text-sm` (`components/ui/button.tsx:7`, `:25`), so there is no sub-14px button text.

## Job panels and Activity

```text
+-[1] JobPanel branches (rendered in StoreCard footer; push/pull/move jobs only) -----------+
| running: role="status" + doingWords + step/Halves + JobBar + Measures                     |
| succeeded: Check icon + endedWords + ago + bytes / took <time>                            |
| unknown / interrupted: warning Alert (CircleHelp, endedWords title, error code+message,   |
|   [Inspect and retry] [Details] [Dismiss]) | failed: failure Alert                        |
+-------------------------------------------------------------------------------------------+
+-[2] JobSteps panel (<section aria-label=doingWords class="... rounded-2xl bg-card ...">) -+
| Header h3 title + took/for duration + rate and ETA; per-step rows                         |
+-------------------------------------------------------------------------------------------+
+-[3] JobActivity Card (Store detail only, when jobs for this Store exist) -----------------+
| CardHeader (border-b): CardTitle "Activity" (id="store-activity") + "this session"        |
| CardContent p-0: divide-y list of jobs (failure / uncertain badges, expandable details)   |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | JobPanel | components/storage/job-progress.tsx:103 | `JobPanel` (`:103`) branches by `jobOutcome`: running `role="status"` block (`:109-117` with `JobBar` `:115`), succeeded status block (`:119-130` with `Check` icon and `took` line `:128`), unknown/interrupted warning `Alert` (`:131-145`, `Alert` `:133`, `AlertTitle` `:135`, buttons `Inspect and retry` / `Details` / `Dismiss` at `:139-141`), and failure Alert below |
| [2] | JobSteps | components/storage/job-progress.tsx:189 | `JobSteps` (`:189`) renders `<section>` with `rounded-2xl bg-card p-4 text-sm ring-1 ring-foreground/10` (`:198`) and `<h3 className="text-sm font-medium">` (`:200`); mounted on Store detail when `job` is active or just ended (`store-page.tsx:163-164`) |
| [3] | JobActivity Card | components/storage/job-progress.tsx:289 | `JobActivity` (`:282`, returns `null` for empty `jobs` `:286`) wraps `<section aria-labelledby="store-activity">` (`:288`) around shadcn `<Card>` (`:289`), `CardHeader` (`:290`), `CardTitle id="store-activity"` (`:291`), `"this session"` label (`:292`) and `CardContent p-0` list (`:294-295`); mounted at `store-page.tsx:252` |

Unknown and interrupted jobs (`job-progress.tsx:131-145`) never render `Success` or a check icon and preserve `j.error.code` verbatim (`:137`). `JobSteps` (`:198`) and busy `OpPanel` wrapper (`store-page.tsx:168`, `rounded-2xl bg-card p-4 ring-1 ring-foreground/10`) are standalone 16px-radius panels in the conditional status stack (`store-page.tsx:144`), not nested inside the header Card.

## Store detail page

```text
+-[1] Store header Card (<Card className="gap-0 py-0">) ------------------------------------+
| CardContent p-5: back Crumbs -> header (StoreIcon, h1 name, family text, StateChip,        |
| StoreStateBadges, meta line with dot separators) -> [Push to... / Pull to home] [StoreMenu]|
+-------------------------------------------------------------------------------------------+
| Conditional status stack (outside Cards): Notice (down/unresolved/stopped) + Start button |
|   + UnresolvedCalls; JobSteps or rounded-2xl OpPanel when job/busy                         |
+-[2] Projects Card (<section aria-labelledby="store-projects"> -> <Card>) ----------------+
| CardHeader: CardTitle "Projects" + count Badge; CardAction: [Add project]                 |
| CardContent: role="table" custom grid (Project / Runs on / Sessions / Last activity)      |
+-------------------------------------------------------------------------------------------+
| JobActivity Card (mounted at store-page.tsx:252 when Store jobs exist; legend above)      |
+-[3] Details Card (<section aria-labelledby="store-details"> -> <Card>) ------------------+
| CardHeader: CardTitle "Details"; CardContent: dl (Family, File on, File, WAL, Created,    |
| Open now) + border-t Danger zone row with Remove/Disconnect outline Button                |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Store header Card | components/storage/store-page.tsx:79 | `<Card className="gap-0 py-0">` (`:79`) with `CardContent p-5` (`:80`), back `Crumbs` (`:81`, `back` element `:53`), `<header>` (`:82`), `StoreIcon` (`:83`), `<h1>` `text-xl` (`:86`), family label / `StateChip` / `StoreStateBadges` (`:87-89`), meta `<p>` (`:91` with `aria-hidden` middle-dot separator spans at `:107`, `:113`, `:121`), `Push to...` (`:130`) or `Pull to home` (`:134`) and `StoreMenu` (`:138`) |
| [2] | Projects Card | components/storage/store-page.tsx:177 | `<section aria-labelledby="store-projects">` (`:176`) wrapping shadcn `<Card>` (`:177`), `CardHeader` (`:178`), `CardTitle id="store-projects"` + count `Badge` (`:179-182`), `CardAction` `Add project` outline Button (`:183-188`), and `CardContent` (`:189`) |
| [3] | Details Card and Danger zone | components/storage/store-page.tsx:255 | `<section aria-labelledby="store-details">` (`:254`) wrapping `<Card>` (`:255`), `CardHeader` (`:256`), `CardTitle` (`:257`) and `CardContent` (`:259`) holding `<dl>` (`:260`, `Fact`s `:261-266`) and `border-t pt-4` Danger zone row (`:268`, label `:269`, outline destructive-text Remove/Disconnect Button `:270-273`) |

Between [1] and [2] (`store-page.tsx:143-174`) sits a conditional status stack outside Cards: semantic `Notice` (`:146`, `danger` or `warning` tone `:147`) for `unresolved` / `down` / stopped machine with `Start {machine}` outline Button (`:150-153`), `UnresolvedCalls` (`:158`) and explanation text, followed by `JobSteps` when `job` (`:163-164`) or a rounded-2xl `bg-card` `OpPanel` box when busy (`:166-171`).

Projects inside [2] uses a custom `<div role="table">` grid rather than shadcn `<Table>` (`store-page.tsx:195`): header `role="row"` with `role="columnheader"` spans `Project`, `Runs on`, `Sessions`, `Last activity` at `:196-201` (visible at `@min-[36rem]/store`), and keyboard-activatable `role="row"` items at `:210-244` (`Enter`/`Space` open project at `:216-220`). Cells show truncated project name (`:230`), `RunsOnChips` static machine chips (`:233`), session count or dash (`:235-237`) and relative last activity (`:238-240`). Narrow containers below 36rem stack those cells on a second row inside each item (`:231`, `@min-[36rem]/store:contents`).

When the route names a Store absent from `view.stores`, `StorePage` renders a single header `<Card>` (`store-page.tsx:57`, `CardContent` `:58`, `h1` `:60`) above an `Empty` (`:63`, `No Store named {name}`) explaining removal or disconnection (`:64`). `focus=store:<name>` opens this detail view and `onBack` returns to `#/storage`.

## States

- Storage load states (`storage-page.tsx:248-249`): when `!view`, `storage.error` renders `LoadError` `Storage` with `Retry`, otherwise `Loading` `Reading the Stores`; neither is a blank screen.
- Empty board (`storage-page.tsx:270-280`): `Empty` with `HardDrive` icon, `rounded-2xl` radius, title `No Stores yet` (`:273`) and primary `New Store` Button (`:276-278`). No separate summary Card renders when there are no SQLite Stores, no doctor error and zero findings (`:258`).
- Bridge and refusal surfaces (`bridgeBanners` `:97-108`): `AsyncBanner kind="reconnecting"` renders only while `bridge.state === 'reconnecting'` (`:99`); `AsyncBanner kind="stale"` with `Retry` action renders when `view && storage.error` (`:100-105`). Both render above board or detail content (`:247`, `:193`). Failed Store actions render `Notice tone="danger" title="Refused"` containing `<Refusal error={failed} />` and `Dismiss` on both board (`:252-256`) and detail (`:194-198`).
- Connection lost / stopped machine and low-space states surface through `StateChip` (`store-card.tsx:147`, `store-page.tsx:88`), `StoreStateBadges` (`store-card.tsx:148`, `store-page.tsx:89`) and the `down` `Notice` (`store-page.tsx:146-161`), plus warning/danger ring outlines on `StoreCard` (`store-card.tsx:133`); they never render as a healthy green state. Sidebar footer has no storage activity line.

## Menus and dialogs

```text
+-[1] StoreMenu DropdownMenuContent ("{store}'s actions" trigger, align="end") -------------+
| SQLite native: [Group: Push to...] - Separator - [Group: Add project] - [Group: Remove...]|
| SQLite remote: [Group: Pull to home, Move to another machine...] + Add + Remove groups    |
| PostgreSQL: [Group: Add project] - Separator - [Group: Disconnect...]                     |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | StoreMenu | components/storage/store-card.tsx:295 | `StoreMenu` (`:295`) uses `DropdownMenuTrigger` (`:302`, `MoreButton`) and `DropdownMenuContent` (`:305`, `align="end" min-w-48`); every item sits inside `DropdownMenuGroup` separated by `DropdownMenuSeparator`: PostgreSQL groups `:308` and `:314`, SQLite groups `:322`, `:339` and `:345`, with `variant="destructive"` on Remove/Disconnect (`:315`, `:346`); no Backup or Restore items |

```text
+-[1] ConfirmByName AlertDialogContent (rounded-2xl, max-h viewport-3rem, overflow-y-auto) -+
| AlertDialogMedia + AlertDialogTitle + AlertDialogDescription (font-sans text-sm)          |
| Label + type-name <Input> (rounded-xl text-sm) + hint <p> (text-sm)                       |
| FormError Alert (when failure)                                                            |
| AlertDialogFooter: [Cancel] [destructive Action (disabled until name matches or busy)]    |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ConfirmByName | components/storage/dialogs/confirm-by-name.tsx:62 | `ConfirmByName` (`:32`) renders `AlertDialog` (`:61`, blocks close while `busy`) with `AlertDialogContent` (`:62`), `AlertDialogHeader` (`:63`, `AlertDialogTitle` `:67`, `AlertDialogDescription` `:68`), `<label>` (`:75`) + `<Input>` (`:78`, `rounded-xl text-sm`) + hint `<p>` (`:91`), `FormError` (`:96`) and `AlertDialogFooter` (`:97`, `AlertDialogCancel` `:98`, `AlertDialogAction` `:101-111` disabled when name does not match or while `busy`) |

`ConfirmByName` instances in `storage-page.tsx:162-185` confirm Remove (`host.removeStore(name, typed)` `:170`) and PostgreSQL Disconnect (`host.disconnectStore(name)` `:182`, where `name` prop is omitted so it confirms via button without typing). Remove calls the Host with the typed name only after `matches` is true; Enter submits only when `matches && !busy` (`confirm-by-name.tsx:82`).

```text
+-[1] FormSheet DialogContent (SHEET rounded-2xl max-h viewport-2rem overflow-y-auto) ------+
| Custom SheetHeader helper -> DialogHeader / DialogTitle (icon tile) / DialogDescription   |
| <form onSubmit=go> children fields + Refusal error box (rounded-xl destructive tint)      |
| optional hint <p> + custom SheetFooter row: [Cancel] [Submit action]                      |
+-[2] Choice field (Field + shadcn Select, popper SelectContent below trigger) -------------+
| FieldLabel (text-sm) + SelectTrigger (text-sm) + SelectContent -> SelectGroup -> Items    |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | FormSheet dialog wrapper | components/storage/storage-dialogs.tsx:53 | `FormSheet` (`:30`) is a `Dialog` (`:52`, close blocked while `busy`) around `DialogContent` (`:53`, uses `SHEET` class from `dialogs/fields.tsx:17`: `rounded-2xl`, `max-h-[calc(100dvh-2rem)]`, `overflow-y-auto`, width `sm:max-w-[480px]` or `sm:max-w-[680px]` when `wide`), custom `SheetHeader` helper (`:54`, defined in `dialogs/fields.tsx:28` using shadcn `DialogHeader`/`DialogTitle`/`DialogDescription` at `:30-41`), `<form>` (`:57-76`), `Refusal` (`:65`, `rounded-xl bg-destructive/[0.06] px-3.5 py-3`), `hint` `<p>` (`:66`) and custom `SheetFooter` (`:67`, helper `dialogs/fields.tsx:80`) with `Cancel` (`:68`) and submit Button (`:71-74`, disabled when invalid or `busy`) |
| [2] | Choice Select field | components/storage/storage-dialogs.tsx:91 | `Choice` (`:91`) wraps shadcn `Select` (`:95`) in `Field` (`:94`, `dialogs/fields.tsx:46` shadcn `Field`/`FieldLabel`/`FieldDescription` with `text-sm` labels and hints at `:56` `:60`) with `SelectTrigger` (`:96`) and default popper `SelectContent` (`:99`) -> `SelectGroup` (`:100`) -> `SelectItem` options (`:102`) |

`TextField` (`storage-dialogs.tsx:82-89`) uses `Field` plus `<Input className="text-sm ...">` (`:86`). `StorageDialogs` (`:114`) switches on `dialog.kind` (`:130-149`): `new-store` `FormSheet` with Name `TextField` (`:133-135`), `push` / `move` delegate to `PlaceSheet` (`:139`, definition `:160`), and `postgresql` `FormSheet` with Name, URL, Password `TextField`s and `synchronous_commit` `Choice` (`:142-147`).

`PlaceSheet` (`storage-dialogs.tsx:160-215`) renders `<FormSheet>` (`:175`) with Machine `Choice` (`:189-195`) whose `onChange` also clears `startError` (`:192`), and `submit` clears `startError` before `host.pushStore` / `host.moveStore` (`:187`). Selected target free-disk copy (`:196-201`) uses `text-sm`; a `stopped` target shows `Start {machine}` outline Button (`:202-206`, `disabled={starting}`) calling `host.startMachine` (`:203`) with failure `Refusal` (`:207`), and held Stores/Sandboxes render `Notice tone="warning" title="Held now: the push is refused while these remain"` (`:208-212`).

`NewDialog` (`new-dialog.tsx:46-90`, mounted at `storage-page.tsx:160`) also uses `<FormSheet wide>` (`:46`, `wide` `:48`): `TileChoice` switches `SQLite` vs `PostgreSQL` (`:58-66`), empty pane renders `Section` + Name `TextField` (`:68-71`) and postgresql pane renders Store `TextField`/`Choice` (`:74-81`) plus Database URL/Password `TextField`s (`:82-87`), with `Still needed: ...` hint (`:56`). There is no Restore pane. `dialogs/fields.tsx` `Field` (`:46-63`) sets `data-invalid` and `aria-invalid` on invalid controls and renders 14px `FieldError` / `FieldDescription` (`:60`).

## Notes

- Backup, Restore and Bucket entry points are intentionally removed: only push, pull, move, add-project, remove, disconnect, start and doctor surfaces remain.
- Board summary, doctor findings, each `StoreCard`, Store header, Projects, Activity and Details are distinct sibling cards or 16px surfaces; none nests a shadcn `Card` inside another `Card`.
- Push/Move machine pickers stay because selecting a runtime target is part of a Store operation, not a Machine-page entry; all labels, hints, chips and table cells stay at 14px `text-sm` or larger.
