# Machines

Source: `src/renderer/src/components/compute/compute-page.tsx`, `src/renderer/src/components/compute/machine-card.tsx`, `src/renderer/src/components/compute/machine-page.tsx`, `src/renderer/src/components/compute/add-machine.tsx`, `src/renderer/src/components/shared/unresolved-calls.tsx`     Opens from: sidebar Machines or `#/machines` (`#/compute` alias); detail `#/machines?focus=machine:<name>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Machines board

```text
+-[1] PageHeader ---------------------------------------------------------------+
| Machines                                            [+ New machine]* [Refresh]|
+------------------------------------------------------------------------------+
+-[2] LayerFS runtime card ------------------------------------------------------+
| LayerFS runtime                                  (Connected) [Refresh status] |
| LayerFS CLI: (Configured / Unavailable)  /abs/path/to/layerfs (mono)           |
| LayerFS home: /abs/path/home (mono)     Version and settings: 2.0.0 [ready]    |
| Daemon record: Not reported / Recorded / Not recorded (Badge, never fake run) |
| Recent machine operation: summary or explanation text                         |
+-[3] Machine grid (aria-label="Machines", auto-fill minmax(17.5rem,1fr)) ---------+
| +-[4] MachineTile (native) --------+ +-[5] MachineTile (lima-dev) -----------+ |
| | native (Lima/Native icon)  [...]| | lima-dev                     [...]      | |
| | (Running)                        | | (Stopped)                             | |
| | 4 CPU - 8 GiB - disk meter ###  | | 2 CPU - 4 GiB                         | |
| | Store chips: [main-store]       | | Store chips: [vm-store]               | |
| | [Start / Stop]                  | | [Start / Stop]                        | |
| +--------------------------------+ +---------------------------------------+ |
| [+ New machine dashed card]                                                    |
+------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ComputePage PageHeader | components/compute/compute-page.tsx:71 | Machines header with New machine and Refresh |
| [2] | LayerFS runtime card | components/compute/compute-page.tsx:144 | CLI configured/unavailable, mono CLI/home paths, daemon record fact |
| [3] | Machines section grid | components/compute/compute-page.tsx:334 | Responsive grid of MachineTile and NewMachineTile |
| [4] | MachineTile | components/compute/machine-card.tsx:159 | Name stretch button opens detail; power button, store chips, menu |
| [5] | MachineMenu MoreButton | components/compute/machine-card.tsx:70 | Dropdown menu with settings and remove actions |

Machines PageHeader and `w-full` body containers share `max-w-5xl` and `px-6 @min-[56rem]/workspace:px-8` gutters so h1, actions, runtime card and grid align. Unresolved machine and sandbox blocks render `UnresolvedCalls` (sans `Status command:` / `Clear command:` labels, mono `code` commands with `break-words` word wrapping instead of `break-all`, and ghost `icon-xs` shadcn copy buttons with per-command `aria-label`, `Copied` state and unmount timer cleanup).

## Machine detail page

```text
+-[1] MachinePage h1 + power button ---------------------------------------------+
| < Back   Machines / (L) lima-dev (mono/sans name h1) (Running)  [Stop]  [...]  |
| 4 CPU - 8 GiB - 80 GiB - 2.0.0-fixture - default image layerfs/vm:2  ### 40 GiB|
+-[2] Stores / Sandboxes / Details sections --------------------------------------+
| Stores: [SQLite n] [PostgreSQL n]                                               |
| [Store row: name mono/sans, size]                                               |
| Sandboxes: Sandbox cards with state Badge and Workspace mount meter             |
| Details: Platform, Tool, CPUs, Memory, Disk, Free disk facts grid               |
+-------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | MachinePage | components/compute/machine-page.tsx:57 | Machine detail selected via focus=machine:<name> or card click |
| [2] | MachineFacts | components/compute/machine-card.tsx:298 | Shared CPU / memory / disk facts and Store sections on detail page |

## States

CLI `Unavailable`: runtime card shows `Unavailable` Badge and explanation in UI sans (path stays mono); machine actions that require CLI surface Host `Refusal` (`error !== null && <Refusal error={error} ... />`) with original error code. Daemon record `null` renders `Not reported` -- never claims daemon is running. Stopped / starting / stopping machines disable or spin buttons appropriately. Machine detail unresolved notice and `machine-sandboxes.tsx` unresolved rows also use `UnresolvedCalls`.

## Menus and dialogs

```text
+-[1] AddMachineDialog (Add a machine, sm:max-w-2xl) ------------------------------+
| Add a machine                                                             [x] |
| DialogDescription explains machine kinds.                                       |
| Kind choices (native / lima / docker / etc. from platforms)                     |
| New <kind> machine form: name Input, Sandbox image Select, CPUs / Memory        |
|                                      [Cancel]  [Create machine / Add machine]   |
+-------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | AddMachineDialog | components/compute/add-machine.tsx:56 | DialogTitle Add a machine; inner VmMachineForm labelled New {kind} machine |

```text
+-[2] MachineSettingsDialog + RemoveDialog ---------------------------------------+
| Update settings (DialogTitle, sm:max-w-lg)   | Remove <name> and its disk?       |
| Form fields for runtime settings             | ConfirmActionDialog (AlertDialog) |
|                        [Cancel] [Save]       | [Cancel] [Remove]                 |
+-------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [2] | SettingsDialog (machine) | components/compute/machine-card.tsx:341 | Update settings Dialog from MachineMenu |

## Notes

Remove dialog uses `ConfirmActionDialog` (`Remove {name} and its disk?`) and shows LayerFS refusal `InUse` reasons before or after asking.
