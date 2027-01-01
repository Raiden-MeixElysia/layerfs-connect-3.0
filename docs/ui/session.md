# Session

Source: `src/renderer/src/components/sessions/session-page.tsx`, `src/renderer/src/components/sessions/session-versions.ts`, `src/renderer/src/components/sessions/session-metrics.ts`, `src/renderer/src/components/activity/activity-log.tsx`     Opens from: a Session's name in Activity, Trajectory or History (`#/sessions/<id>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## A recorded Session

```text
+-[1] PageHeader (size="md") ------------------------------------------------------------------+
| < Activity   Rework login  atlas-web  feature-login                              <i>  [...]  |
+-[2] Notices ---------------------------------------------------------------------------------+
| <!> Ownership conflict                                                                       |
+-[3] Versions --------------------------------------------------------------------------------+
| Versions    0dcdbd8a                                       <v> Direct              6 h ago   |
|             12ab34cd  Referenced                           <?> Unknown             9 h ago   |
+-[4] ActivityLog -----------------------------------------------------------------------------+
| Today       10:53  Save version  src/session.ts                                              |
|             08:13  Mount Workspace                                                           |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader | components/sessions/session-page.tsx:119 | Title, project and Branch; a word only while it runs or when it ended in an error. `i` holds agent, started, ended, turns, tool calls, Workspace, how its record is kept, and its id (components/sessions/session-page.tsx:334) |
| [2] | Notices | components/sessions/session-page.tsx:361 | Only what went wrong: recovery required, a Session or Workspace error, failed steps, a record that was not kept |
| [3] | VersionLine | components/sessions/session-page.tsx:250 | A version it is linked to, and how; opens to the Commit's facts, its attribution and evidence, and its diff |
| [4] | ActivityLog | components/sessions/session-page.tsx:196 | What it did by day, from its operation journal, or from its trace when it has none |

- A link that is not plainly `made here` says what it is: Referenced, Reported link or Workspace head (`RELATION`, components/sessions/session-page.tsx:235).
- Its attribution is one of five kinds, by icon and word: Direct, Reconciled, Imported, Manual, Unknown. Only Direct takes the accent.
- Turns and tool calls come from `sessionMetrics` (components/sessions/session-metrics.ts:12), which counts what was recorded and does not guess.

## States

- Reading: the title the reader pressed, then `Loading`. Failed: `LoadError` with Retry; with a record shown: `AsyncBanner kind="stale"`.
- Trace, journal or persistence unreadable: `AsyncBanner kind="partial"` naming which. A running Session is read again every 5 seconds.
- Nothing recorded: `Empty`.

## Menus and dialogs

```text
+-[1] More actions ----+
| Save now             |
| Reconcile            |
|                      |
| Refresh              |
+----------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | SessionMenu | components/sessions/session-page.tsx:296 | Save and Reconcile keep the record on a Session Branch; both are off for a Session without a project. An unconfirmed result is said to be unknown |

## Notes

- Read-only: no Continue, Stop or Open in chat. `recovery.canContinue` is always `false`.
- The sidebar stays on the section the Session was opened from.
