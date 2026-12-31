# Storage

Source: `src/renderer/src/components/storage/storage-page.tsx`, `src/renderer/src/components/storage/store-card.tsx`, `src/renderer/src/components/storage/store-page.tsx`, `src/renderer/src/components/storage/job-progress.tsx`, `src/renderer/src/components/storage/storage-dialogs.tsx`, `src/renderer/src/components/shared/unresolved-calls.tsx`, `src/renderer/src/components/storage/needs-attention.tsx`     Opens from: sidebar Storage or `#/storage`; Store detail via `#/storage?focus=store:<name>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Storage board (Stores and Backups)

```text
+-[1] Storage PageHeader ------------------------------------------------------+
| Storage                                                     [Refresh icon]   |
| [Segmented: Stores | Backups]  [JobsChip: n running / 1 failed / 1 unknown job]|
| [New Store] [Connect PostgreSQL] [New bucket] action buttons                  |
+-[2] Stores section / Backups view ---------------------------------------------+
| +-[3] StoreCard (section aria-label="<store>") -----------------------------+ |
| | <Store name stretch button> (PG/SQLite chip)   (state badges)    [...]    | |
| | JobPanel / OpPanel (relative segment JobBar, font-sans job status)        | |
| | Location / size meter / Backup summary                                   | |
| | Projects in <store> list (each row opens Project page)                   | |
| +-------------------------------------------------------------------------+ |
| Backups tab: bucket cards (bucket name, endpoint, file count, Restore / back) |
+-----------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | StoragePage PageHeader and Segmented | components/storage/storage-page.tsx:282 | Stores / Backups segmented tabs with counts |
| [2] | JobsChip | components/storage/job-progress.tsx:338 | Header chip combines running, failed and unknown job counts |
| [3] | StoreCard section | components/storage/store-card.tsx:182 | Card wrapper is a section without data-slot; stretch name button opens detail |

Storage PageHeader and `w-full max-w-5xl` body use `px-6 @min-[56rem]/workspace:px-8` so the h1, segmented tabs and Store cards share one left edge (`mx-auto` flex children no longer shrink-to-fit without `w-full`).

## Storage job semantics (JobPanel)

```text
+-[1] JobPanel four branches ---------------------------------------------------+
| running     -> role="status" label, relative JobBar segments (JobBar)           |
| succeeded   -> Check icon + endedWords ("took ..." / bytes), success token      |
| unknown /   -> warning Alert (border-warning/30 bg-warning/[0.06]), CircleHelp  |
| interrupted    icon, font-sans title "Outcome unknown - Inspect" (endedWords),  |
|                error code (kept verbatim) + message, [Inspect and retry]        |
|                [Details] [Dismiss]                                             |
| failed      -> destructive Alert with error.phase / error code preserved       |
+--------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | JobPanel | components/storage/job-progress.tsx:102 | Four outcome branches; unknown/interrupted never render Success or check icon |

Unresolved Store commands on cards, Store detail, operations rows and banners share `UnresolvedCalls` (`components/shared/unresolved-calls.tsx`): sans labels above mono commands that wrap at word boundaries, plus a copy Button per command. Doctor findings (`needs-attention.tsx`) render a sans `Fix command:` label beside the mono command; `Halves` uses a Lucide `ChevronRight` separator instead of a Unicode triangle.

## Store detail page

`StorePage` renders an `h1` with the Store name (`font-sans text-xl font-medium`), keeps its sans `Unresolved operation` explanation `p` above `UnresolvedCalls`, and `focus=store:<name>` opens it (external hash navigation back to `#/storage` clears `focus`). Projects table inside Store detail uses `role="table"` with `aria-label="Projects in {store}"`; each project button (`Open {name}`) opens the project.

## States

Loading: `Loading` label `Reading the Stores`. Empty: `No Stores yet` Empty card with next-step button; Backups empty explains connecting r2/MinIO bucket. Connection lost: stopped machine Store shows `Connection lost` warning ring (not danger ring, no check icon) and never renders as healthy. Error: `LoadError` with original error and Retry. Sidebar `StorageActivityLine` summarizes running / failed / unknown jobs (`1 storage job running`, `1 unknown job`).

## Menus and dialogs

```text
+-[1] StoreMenu ("<store>'s actions") -------------------------------------------+
| DropdownMenuContent -> DropdownMenuGroup items (grouped menuitems):            |
|   Push / Pull / Back up now, Add project, Settings...                         |
|   Restore (disabled with reason when not applicable)                          |
| DropdownMenuSeparator                                                         |
|   Delete Store... (opens ConfirmByName)                                        |
+------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | StoreMenu | components/storage/store-card.tsx:381 | All menuitems inside DropdownMenuGroup; destructive items separated |

```text
+-[2] ConfirmByName (dialogs/confirm-by-name.tsx) -----------------------------+
| Title + body + type-name Input to enable destructive action                 |
|                                        [Cancel] [Confirm action]            |
+----------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [2] | ConfirmByName | components/storage/dialogs/confirm-by-name.tsx:32 | Type-store-name confirmation for destructive Store actions |

```text
+-[3] FormSheet (storage-dialogs.tsx) -----------------------------------------+
| Dialog shell: title, description, form fields, [Cancel] [Submit action]     |
+----------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [3] | FormSheet | components/storage/storage-dialogs.tsx:35 | Shared form dialog wrapper for New Store, Backup, Connect PostgreSQL, New bucket |

## Notes

Unknown and failed jobs never add to a failed count silently and never render `success` styling; storage unknown job labels use `1 unknown job` / `{n} unknown jobs` keys (distinct from machine (machine zh-CN counter label)).
