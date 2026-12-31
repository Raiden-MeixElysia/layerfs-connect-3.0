# Connect Host (`host/`)

The Host is a plain Node ESM backend process (Node `>=24`, no build step; ESM comes
from `host/package.json` `"type": "module"`). It runs LayerFS 2.0 operations through
an allowlisted native `layerfs` CLI adapter and serves recorded session journals
read-only. It never starts a model, Pi session, bash tool, subagent or simulation.

## Entry point and lifecycle

```sh
node host/main.js --state <dir> [--port <n>]
```

`--state <dir>` and `--port <n>` also accept `--state=<dir>` / `--port=<n>`. Any other
flag or a non-integer port fails before listening.

Startup sequence (`host/main.js`):

1. `resolveSpec(state)` (`config.js`): creates `<state>` and private `<state>/home-2`
   (`0700`), refusing a non-empty `home-2` without `layerfs.json` so LayerFS never
   converts a legacy home in place. `LAYERFS_CONNECT_MODE` other than `real` throws.
2. `configureActivity(spec.state)` and `recordNativeDaemon(spec)`.
3. Constructs `Projects`, `Storage`, `SessionJournalService`, `DoctorManager`,
   `Machines` (with `storage.place` for Store placement) and `createHostServer`.
4. Binds `127.0.0.1` (`--port` or ephemeral port 0) and prints exactly one JSON line
   to stdout:

   ```json
   {"ready":true,"url":"http://127.0.0.1:<port>","token":"<64 hex>","mode":"real"}
   ```

   On startup failure it prints `{"ready":false,"error":"..."}`, logs to stderr and
   exits `1`. Normal logs go to stderr only.
5. Writes `<state>/host.json` `{ url, token, pid }` (`mode: 0o600`) unless another
   live Host process owns it (`liveOwner` checks `pid` liveness).

Shutdown triggers: `SIGTERM`, `SIGINT`, stdin `end` or `close` (Electron's
`HostClient` closes stdin on stop). `shutdown(why)` is idempotent and runs:

- close HTTP server (and SSE streams via `handle.closeStreams`), then `storage.close()`;
- `sessionRecords.close()` (drains pending journal work and closes the SQLite
  session catalog so files are unlocked on Windows);
- `projects.close()` and `closeStores()` (native SDK handles);
- remove `<state>/host.json` only if this process owns it, `activity.flush()`, exit `0`.

A 30-second `setTimeout` (unref'd) forces exit `1` if cleanup hangs.

## How Electron launches it

`src/main/host-launch.ts` (`resolveHostLaunch`) is the single launcher policy:

- `command`: `LAYERFS_CONNECT_NODE` if set, else staged `<runtimeDir>/node(.exe)` when
  `exists()`, else `input.execPath` (Electron binary).
- `env`: when using Electron as Node, sets `ELECTRON_RUN_AS_NODE = '1'`; when using a
  dedicated Node binary, deletes `ELECTRON_RUN_AS_NODE` so it never leaks into
  LayerFS CLI children.
- `args`: `<hostDir>/main.js --state <stateDir>`; `cwd`: `appDir`.
- Fills `LAYERFS_CONNECT_CLI` and `LAYERFS_CONNECT_DAEMON` from staged
  `<runtimeDir>/bin/` only when those files exist and env does not already set them.

Packaged apps resolve `hostDir` under `app.asar.unpacked/host` and `runtimeDir` under
`process.resourcesPath/runtime` (`electron-builder.yml` `asarUnpack` +
`extraResources`).

## Environment variables

| Variable | Meaning |
| --- | --- |
| `LAYERFS_CONNECT_STATE` | Default state dir when `--state` is omitted (standalone default `~/.layerfs-connect`) |
| `LAYERFS_CONNECT_CLI` | Absolute pinned `layerfs` binary; `config.js` fallback is `path.join(APP, 'runtime', 'bin', 'layerfs')` (Electron Main passes `LAYERFS_CONNECT_CLI` from staged `<resources>/runtime/bin/layerfs.exe` on Windows) |
| `LAYERFS_CONNECT_DAEMON` | Native daemon binary (default beside CLI); recorded on macOS `native` machine at startup |
| `LAYERFS_CONNECT_MODE` | Must be unset or `real` (`LAYERFS_CONNECT_MODE` simulation/demo modes are retired and rejected) |
| `LAYERFS_CONNECT_NODE` | Read by Electron Main launcher (`host-launch.ts`), not by Host runtime itself |

## HTTP, SSE and error contract

- Transport: HTTP/1.1 JSON on `http://127.0.0.1:<port>`. CORS headers allow local
  preview requests (`OPTIONS` preflight returns 204).
- Auth: every route except `OPTIONS` requires a Bearer token compared with
  `timingSafeEqual` over SHA-256 digests (length-independent timing). `GET
  /api/events` also accepts `?token=<token>` for `EventSource` compatibility.
  Missing/wrong token -> `401 {"code":"unauthorized","message":...}`.
- Methods: non-`OPTIONS` `/api/events` with non-`GET` -> `405 method-not-allowed`.
  Invalid JSON in `POST` body -> `400 invalid-input`; malformed URL encoding ->
  `400 invalid-input`. Unmatched routes -> `404 not-found`.
- Action tracking: `X-LFS-Action` header (URI-encoded JSON) supplies action
  metadata; non-CLI-activity requests are recorded into Activity (`origin: user`)
  after redaction and bounded string sanitization (`200` chars max per field).
  Errors carry `activityId` when tracked; `errorAnswer(error)` preserves
  `error.status` and `error.code` (`503` `CliUnavailable` / LayerFS refusals stay
  `503` with original code, unexpected errors become `500`).
- SSE `/api/events`: starts with `: connected\n\n`, emits `data: <JSON>\n\n` for
  `sessionRecords` (`{ type: 'session-journal', sessionId }`), `storage`, `doctor`
  and `activity` events, and sends `: heartbeat\n\n` every `HEARTBEAT_MS`
  (`15_000` ms). Listeners and intervals are removed on close.
- `runtimeBusy({ projects, storage, doctor })` reports human-readable in-flight
  work labels from project creations/Inits, storage jobs and queued/running Doctor
  jobs only (there is no agent runtime to report).

## Route groups (`host/server.js` + `host/sessions/routes.js`)

### Sessions (read-only records + import + persistence)

Handled before the `rest.length` short-segment check so nested
`/operations/:opId` paths match. Requires `deps.sessionRecords` (otherwise `503
session-journal-unavailable`):

| Method & path | Service method | Notes |
| --- | --- | --- |
| `GET /api/sessions` | `list()` | All loaded session summaries (`SessionRecordSummary`, including `archived` flag), sorted by `updated` descending; `thinkingLevel`/`permissionMode` null when unrecorded |
| `GET /api/sessions/journal` | `journal(query)` | Returns `{ items, total, errors }` of LayerFS operation journal rows; filters `session`, `project`, `outcome`, `category`, `caller`; `limit` clamped 1..1000 (default 200); each item carries `turnId`, `toolCallId`, `agentId`, `parentAgentId`, `caller`, `category`, `commitId`, `changedFiles`, `evidenceHint` |
| `GET /api/sessions/versions?project=&commit=` | `versionLinks(project, commit)` | Commit version-link provenance producers; `commit` must be 40-66 hex chars or `400` |
| `GET /api/sessions/portable?project=` | `portableSessions(project)` | Saved session branches listed from the project's LayerFS session store; marks `local`, `valid`, `problem` |
| `POST /api/sessions/import` | `importSession(body)` | Imports `{ project, sessionId }` from project session store into `<state>/chats/<id>`; validates `sessionId` and resolved path containment (`400` on traversal/invalid) |
| `GET /api/sessions/:id` | `detail(id)` | `SessionRecordDetail` with `recovery: { required: execution.phase === 'interrupted', canContinue: false }`, `tools: []`, `approvals: []`, `queued: []` |
| `GET /api/sessions/:id/trace?before=&limit=` | `trace(id, { before, limit })` | Parsed trace rows from branch JSONL (`sessionFileOf`) + `<state>/chats/<id>/traces/<agent>.jsonl` SDK trace lines, linked to `byTool` operations |
| `GET /api/sessions/:id/operations` | `operations(id, query)` | Paginated recorded LayerFS tool operations |
| `GET /api/sessions/:id/operations/:requestId` | `operation(id, requestId)` | Single recorded operation detail (404 when absent) |
| `GET /api/sessions/:id/persistence` | `persistence(id)` | Session Store journal sync state (`state`, `portable`, `saved_through`, `last_seq`, `pending`, `branch`, `local_only`, `error`, `conflict`) |
| `POST /api/sessions/:id/persistence` | `persistence(id, body.action)` | Body `{ action: 'save' \| 'reconcile' \| 'adopt' }` -> `save`/`reconcile`/`adopt` on session journal (never starts an agent) |

Session chat mutations (`POST /api/sessions` chat creation, `/messages`, `/turns`,
`/stop`, `/continue`, `/compact`, model/permission updates, etc.) match no route and
return `404 not-found`.

### Sessions implementation modules (`host/sessions/`)

| File | Responsibility |
| --- | --- |
| `service.js` | `SessionJournalService`: loads `<state>/chats/*/chat.json`, `syncFromDisk` mtime scan, summary/detail/trace/journal/versions/import/portable wrappers (`importSession` writes `chat.json` atomically via `.tmp` rename, rejects duplicate local ids with 409 and invalid/traversal ids with 400), emits `event` `{ type: 'session-journal', sessionId }`, idempotent `close()` |
| `routes.js` | Pure `sessionRoute(service, method, parts, query, body)` route table |
| `index.js` | `ConversationSessions` catalog facade, `toolOperations` projection, `save`/`reconcile`/`adopt` lane serialization per Store, `SessionStore` journal sync |
| `catalog.js` | SQLite session catalog (node:sqlite) |
| `store.js` | LayerFS session store read/write of session journal branches and portable manifests |
| `journal.js`, `operations.js` | LayerFS operation journal reading and operation projection |
| `recorder.js` | Invocation/operation recorder helpers linking `sessionId`, `toolCallId`, `commitId` and `source` |
| `trace.js` | `chatTrace({ record, entries, dir, before, limit })` and `chatCalls(traceDir, agent)` projecting branch tool calls plus `traces/<agent>.jsonl` SDK trace lines into UI trace pages and attaching recorded operations to tool rows |
| `pi-branch.js` | Pure parser for Pi-format JSONL session branch files (`readBranchEntries`) — reads files only, never imports Pi packages |
| `traces.js`, `trajectory.js` | Trace file discovery and operation trajectory projection shared with History/Activity |

### LayerFS management routes

- Status: `GET /api/status` -> `projects.status()`.
- Projects: `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:id`,
  `DELETE /api/projects/:id`, `POST /api/projects/:id/sandboxes`,
  `POST /api/projects/:id/close-sandboxes`; GET subresources `history`,
  `storage-history`, `storage-report`, `branches`, `file-query`, `commit-diff`,
  `stats`, `commits`, `branch-commits` (repeat `?branch=`), `sandboxes`, `fs`, `file`.
  `:id` is the encoded project key `<store>/<name>`.
- Sandboxes and Workspaces: `GET /api/sandboxes/:id`, `DELETE /api/sandboxes/:id?force=1`,
  `POST /api/sandboxes/:id/workspaces` (`{ branch, fork?, name? }`),
  `GET /api/workspaces/:id/status`, `DELETE /api/workspaces/:id?discard=1`.
- Project init jobs: `GET /api/project-inits`, `GET /api/project-inits/:id`.
- Storage / Stores (no Backup/Restore/Bucket):
  - `GET /api/storage`
  - `POST /api/stores`, `POST /api/stores/postgresql`
  - `GET /api/stores/:id/stats`, `.../observations`, `.../storage-report`
  - `DELETE /api/stores/:id?confirm=...`, `POST /api/stores/:id/disconnect`
  - `POST /api/stores/:id/push` (`{ machine }`), `POST /api/stores/:id/pull`,
    `POST /api/stores/:id/move` (`{ machine }`)
  - `GET /api/storage-jobs/:id`, `POST /api/storage-jobs/:id/inspect`,
    `POST /api/storage-jobs/:id/retry`
  - `GET /api/doctor` (report-only), `GET /api/doctor-jobs`,
    `POST /api/doctor-jobs`, `GET /api/doctor-jobs/:id`
- Machines (only what Store locations need):
  - `GET /api/machines` -> `machines.view()` (machine list for Store `Runs on`,
    grouping and push/pull target options)
  - `POST /api/machines/:id/start` -> `machines.start(id)` (start a stopped target
    machine before a Store push/move)
- CLI Activity (`host/activity/routes.js`, GET only):
  - `GET /api/cli-activity` (query `actionId`, `origin`, `status`, `search`,
    `before`, `limit`, `summary=1`)
  - `GET /api/cli-activity/:actionId`
  - `GET /api/cli-activity/:actionId/invocations?after=&project=&limit=`
  - `GET /api/cli-activity/:actionId/invocations/:invocationId`

### Removed routes (return 404 `not-found` on Host)

`host/main.js` does not mount Agent managers, RunManager, SimulationManager or demo
presets, and the routes are absent from `server.js`:

- `/api/agent*` (model providers, auth, capabilities, tools, hooks, commands, SDKs,
  subagents, agent sessions/children/approvals).
- `/api/demos*`, `/api/demo-presets*`, `/api/demo-runtime*`, `/api/runs*`,
  `/api/simulations*`, scenario run controls.
- `/api/buckets*`, `/api/platforms*`, `POST /api/storage/check`.
- `/api/stores/:id/backup` and any backup/restore HTTP routes (backup and restore
  jobs are also filtered out of the Storage UI).
- Machine management: `POST /api/machines`, `PATCH`/`PUT`/`DELETE /api/machines/:id`,
  `POST /api/machines/:id/stop`, `GET /api/machines/:id/inspect`, `.../images`,
  `.../stores`.

In addition, Electron Main and the web preview both pass bridge requests through
`validateBridgeRequest` (`src/shared/connect-bridge.ts`), which rejects the removed
harness/demo/bucket/platform prefixes up front with `400 invalid-request` so they
never reach the Host socket.

## LayerFS adapter and Activity

- `host/layerfs.js` and `host/cli/` wrap LayerFS 2.0 SDK/CLI calls. Binary paths come
  from `spec.cli` / `spec.daemon`; commands and arguments are validated and spawned
  without shell interpolation. Errors keep LayerFS error types (`Refused`,
  `InvalidInput`, `CliUnavailable`, timeouts) and HTTP statuses.
- `host/projects.js` manages Projects, Branches, Commits, Files, Sandboxes and
  Workspaces and emits project/storage change events. Project summaries carry no
  demo/run provenance fields (`demo` / `run` were removed with the scenario engine).
- `host/storage.js` manages SQLite Stores (create, remove, push, pull, move,
  stats/observations), PostgreSQL Stores (connect, disconnect, remove) and
  push/pull/move job inspection/retry.
- `host/doctor/` runs report-only `layerfs doctor` checks and explicit fix jobs.
- `host/activity/` (`recorder.js`, `store.js`, `redact.js`, `context.js`, `gate.js`)
  persists operation/action receipts and CLI invocations with secret redaction and
  bounded fields, and broadcasts SSE events.

## Host tests

Cross-platform suites that pass on Windows:

```sh
node --test --test-timeout=60000 host/test/server.test.js host/test/chat-trace.test.js host/test/trajectory.test.js host/test/layerfs2.test.js host/test/doctor.test.js host/test/history.test.js host/test/project-reads.test.js host/test/storage-observations.test.js host/test/activity-scaling.test.js host/test/activity-project-association.test.js host/test/simulation-activity.test.js
node --test --test-timeout=60000 test/session-journal-service.test.mjs
```

Note: `host/test/simulation-activity.test.js` is a retained Activity-shard
association unit test (it tests the Activity store's handling of legacy external
`simulation` source labels); it does not start a simulation engine.

Known Windows-only environment failures in other legacy suites (do not weaken
product code to pass them):

- `activity.test.js`, `cli-adapter.test.js`, `cli-progress.test.js`,
  `activity-pressure.test.js`: fake `#!/bin/sh` executables and POSIX shell syntax
  cannot run under native Windows spawn (or fall through to WSL and hang until the
  test timeout).
- `session-store.test.js`: assertions pass, but some `after` hooks call `rmSync`
  without closing the SQLite catalog first (`EPERM` on Windows), and POSIX `chmod`
  read-only directory checks do not apply on Windows.
