# Storage (Stores only)

Source: `src/renderer/src/components/storage/storage-page.tsx`, `src/renderer/src/components/storage/store-card.tsx`, `src/renderer/src/components/storage/store-page.tsx`, `src/renderer/src/components/storage/job-progress.tsx`, `src/renderer/src/components/storage/storage-dialogs.tsx`, `src/renderer/src/components/storage/new-dialog.tsx`, `src/renderer/src/components/shared/unresolved-calls.tsx`, `src/renderer/src/components/storage/needs-attention.tsx`     Opens from: sidebar Storage or `#/storage`; Store detail via `#/storage?focus=store:<name>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Storage board (Stores only)

```text
+-[1] Storage PageHeader ----------------------------------------------------------+
| Storage                   (JobsChip: n running / unknown)  [New Store]* [Refresh]|
+----------------------------------------------------------------------------------+
+-[2] Stores board body -----------------------------------------------------------+
| {size} in {n} sqlite Stores                                     (DoctorBadge)    |
| <section aria-label="Stores"> -> grid (auto-fill minmax(17.5rem,1fr), gap-4)      |
| +-[3] StoreCard (section aria-label="<store>") --------------------------------+ |
| | StoreIcon <name button>  (StateChip icon+text) (Connection lost?)     [...]   | |
| | Location: LayerFS Home / machine name    Size: bytes (file - WAL)             | |
| | Projects list (row opens Project; "runs on <machine>" plain text)             | |
| | Footer: JobPanel / OpPanel / UnresolvedCalls / [Push to...] [Pull to home]    | |
| +------------------------------------------------------------------------------+ |
+----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | StoragePage PageHeader | components/storage/storage-page.tsx:222 | Header with JobsChip badge only when non-backup jobs exist, New Store and Refresh icon button (no Stores/Backups Segmented, no Back up or New bucket buttons) |
| [2] | Stores board section | components/storage/storage-page.tsx:279 | Single Stores section grid with optional DoctorBadge and DoctorFindings above |
| [3] | StoreCard section | components/storage/store-card.tsx:118 | Card section with stretch name button opening Store detail, icon+text StateChip and StoreStateBadges, Location and Size facts, Projects list and action footer |

Storage PageHeader and `w-full max-w-5xl` body use `px-6 @min-[56rem]/workspace:px-8` so the h1 and Store cards share one left edge. There is no Backups tab, no BucketCard, no `Back up a Store` button and no `New bucket` button. Store `Location` renders machine names as plain text; Project rows show `runs on <machine>` text. Store cards have no `Backup` fact row and footer only offers `Push to...` (native), `Pull to home` (remote) or `Start {machine}` (stopped target machine). Backup and restore jobs are filtered out of `seedJobs` and `allJobs` so `Restoring...` badges and restore job panels never render.

## Storage job semantics (JobPanel)

```text
+-[1] JobPanel branches (push / pull / move jobs only) ------------------------------+
| running     -> role="status" label, relative JobBar segments (solid --primary    |
|                fill without gradient or glow)                                    |
| succeeded   -> Check icon + endedWords ("took ..." / bytes), success token       |
| unknown /   -> warning Alert (border-warning/30 bg-warning/[0.06]), CircleHelp   |
| interrupted    icon, font-sans title "Outcome unknown - Inspect" (endedWords),   |
|                error code (kept verbatim) + message, [Inspect and retry]         |
|                [Details] [Dismiss]                                               |
| failed      -> destructive Alert with error.phase / error code preserved        |
+----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | JobPanel | components/storage/job-progress.tsx:102 | Outcome branches; unknown/interrupted never render Success or check icon |

Unresolved Store commands on cards, Store detail, operations rows and banners share `UnresolvedCalls` (`components/shared/unresolved-calls.tsx`): sans labels above mono commands that wrap at word boundaries, plus a copy Button per command. Doctor findings (`needs-attention.tsx`) render a sans `Fix command:` label beside the mono command and `DoctorBadge` returns `null` when doctor has no error and zero findings; `Halves` uses a Lucide `ChevronRight` separator.

## Store detail page

```text
+-[1] StorePage header and facts --------------------------------------------------+
| < Back to Storage / <store>                                                      |
| (StoreIcon) <store name h1>  SQLite Store (StateChip)      [Push to...] [...]    |
| file on <machine plain text>  size (file / WAL)  created ...                     |
+-[2] Notice (only for down / unresolved / stopped machine) ------------------------+ |
| Unresolved operation / Store down / Machine stopped -> <UnresolvedCalls>        |
+----------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | StorePage header | components/storage/store-page.tsx:48 | h1 at 20px medium, StateChip and StoreStateBadges, plain text machine name, Push/Pull button and StoreMenu (no Back up or Backup section) |
| [2] | Store Notice with UnresolvedCalls | components/storage/store-page.tsx:150 | Semantic Notice for unresolved/down/stopped with shared UnresolvedCalls command block |

`StorePage` renders an `h1` (`font-sans text-xl font-medium`), followed by the Projects `<section aria-labelledby="store-projects">` (`role="table"`, columns `Project` at `store-page.tsx:183`, `Runs on` at `:184` rendered with `RunsOnChips` static `MachineChip` spans at `:219`, `Sessions` at `:185` showing plain count or dash at `:221-223`, and `Last activity` at `:186`), `JobActivity` for this Store's filtered push/pull/move jobs, and `<section aria-labelledby="store-details">` (`Family`, `File on`, `File`, `WAL`, `Created`, `Open now` plus a single `Danger zone` row with Remove or Disconnect button). There is no Backups section (`store-backups`), no `Back up to...` button and no GapLine notes. `focus=store:<name>` opens detail; external hash navigation back to `#/storage` clears `focus`.

## States

Loading: `Loading` label `Reading the Stores`. Empty: `No Stores yet` Empty card with `New Store` action. Connection lost: stopped machine or unreachable PostgreSQL renders `Connection lost` warning `Chip` with `Unplug` icon and never renders as healthy. Low disk space from Store/job refusal renders `Low space reported` warning `Chip` with `TriangleAlert` icon. Error: `LoadError` with original error and Retry, `Refused` Notice for refused actions, and `AsyncBanner` reconnecting/stale when the Host bridge drops. Sidebar footer has no `StorageActivityLine`.

## Menus and dialogs

```text
+-[1] StoreMenu ("<store>'s actions") -------------------------------------------+
| DropdownMenuContent -> DropdownMenuGroup items (grouped menuitems):            |
|   Group 1: Push to... (native) / Pull to home + Move to another machine...     |
|   Group 2: Add project;  Group 3: Remove... (destructive)                      |
|   (PostgreSQL: Group 1 Add project; Group 2 Disconnect...)                     |
|   Separated by DropdownMenuSeparator; no Back up or Restore menuitems          |
+------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | StoreMenu | components/storage/store-card.tsx:295 | All menuitems inside DropdownMenuGroup; only Push/Pull/Move, Add project and Remove/Disconnect (no Backup or Restore, single-line items) |

```text
+-[2] ConfirmByName (dialogs/confirm-by-name.tsx) -----------------------------+
| Title + body + type-name Input to enable destructive action                 |
|                                        [Cancel] [Confirm action]            |
+----------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [2] | ConfirmByName | components/storage/dialogs/confirm-by-name.tsx:32 | Type-store-name confirmation for Remove and Disconnect |

```text
+-[3] FormSheet (storage-dialogs.tsx) and NewDialog ------------------------------+
| Dialog shell: title, description, form fields, [Cancel] [Submit action]     |
| NewDialog panes: empty SQLite Store or PostgreSQL Store (no Restore pane)   |
| StorageDialogs kinds: new-store, push, move, postgresql (no bucket dialog)  |
+----------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [3] | FormSheet | components/storage/storage-dialogs.tsx:30 | Shared form dialog wrapper for NewDialog and StorageDialogs Push/Move/PostgreSQL forms |

## Notes

Backup, Restore and Bucket entry points are intentionally removed per user instruction (overriding earlier multi-entry storage specs). Push/Move target machine pickers in forms remain because moving a Store to a runtime target is a Store operation, not a Machine page entry. Unknown and interrupted push/pull/move jobs keep explicit warning badges and never render `Success`.
