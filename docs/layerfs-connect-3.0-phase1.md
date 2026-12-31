# LayerFS Connect 3.0 — Phase 1

## Repository map

| Area | Location | Responsibility |
| --- | --- | --- |
| Electron main | `src/main/index.ts` | Window lifecycle, single instance, native dialogs, external links, Host startup/shutdown, platform integration |
| Preload | `src/preload/index.ts` | Context-isolated platform and Host endpoint bridge |
| React renderer | `src/renderer/src/` | UI, navigation, accessibility, subscriptions, page state |
| Shared contracts | `src/shared/` | Typed Host, Agent, Trace, Activity, and attribution contracts |
| Node Host | `host/` | Agent sessions, LayerFS CLI/daemon calls, workspaces, storage, activity, receipts, SSE |
| Electron packaging | `electron-builder.yml`, `resources/` | Windows, Linux, macOS artifacts and staged runtime resources |
| UI components | `src/renderer/src/components/` | App shell, Chat, Projects, Files, History, Live/Trajectory, Activity, Storage, Machines, Settings |
| Tests | `test/`, `host/test/` | Contract, host, renderer, recovery, security, and integration coverage |

## Migration matrix

| Reference source | Migrated capability | Target location | Runtime dependency |
| --- | --- | --- | --- |
| `dsh-layerfs` | LayerFS call rules, receipt shape, trajectory rows, error classification, log filters | `host/activity/`, `host/runs/`, `src/shared/` | None; reference code is not imported |
| `dsh-layerfs` brand metadata branch `ca019481040afdb9db8986ff4777f594050f5b57` | Legacy provenance fields and import labels | `src/shared/connect-contracts.ts`, migration importer | None; compatibility data only |
| `dsh-layerfs` brand UI branch `ca019481040afdb9db8986ff4777f594050f5b57` | Legacy source badges and attribution distinctions | Activity and Session views | None; no DSH UI component is bundled |
| `layerfs-connect` | Electron shell, Host bridge, React pages, History graph, Files, Storage, Machines, Session/Trace | `src/main/`, `src/preload/`, `src/renderer/`, `host/` | Independent Node Host |
| LayerFS 2.0 CLI/daemon | Project, Branch, Commit, File, Workspace, Machine, Store operations | `host/layerfs.js`, `host/projects.js`, `host/storage.js` | Bundled pinned CLI/daemon |

## Runtime boundary

The installed product contains Electron, the Node Host, Agent runtime, LayerFS
CLI, LayerFS daemon, resources, and the version manifest. The Renderer talks
only to the Host over the local authenticated endpoint exposed by Preload.
It cannot access Node APIs, shell commands, model credentials, absolute paths,
or the LayerFS daemon directly.

No DSH, Cordis, DeepSeek Harness, DSH Remote, DSH slots, DSH session catalog,
conversation view, DSH workspace API, DSH UI components, DSH routes, DSH plugin
loader, or `@deepseek-ai` runtime object is a product dependency. References to
those names in historical comments, fixtures, or imported data are retained
only where they identify provenance and are never used as runtime APIs.

## Brand compatibility

New records use `source: layerfs-connect | local-agent | imported-session |
reconciliation` and product labels `LayerFS Connect`, `LayerFS`, `Agent
session`, `Agent tool call`, `LayerFS Activity`, and `Commit created by this
session`. Historical records may carry `source: deepseek-harness`,
`integration: dsh-layerfs`, `brand: DeepSeek Harness`, and `productLabel:
LayerFS powered by DeepSeek Harness`; those fields are normalized to
`legacy-harness` for provenance display and never copied into prompts, Branch
names, Commit messages, CLI arguments, or raw LayerFS operations.

## Attribution contract

`src/shared/connect-contracts.ts` defines `InvocationEvent`,
`SessionReceipt`, `CommitAttribution`, `AttributionType`, `ConnectSource`, and
the classification rules. An event is `direct` only when Session, Turn, Tool
call, and Commit identity are all present. Call-log completion is
`reconciled`; legacy receipt relationships are `imported`; user bindings are
`manual`; everything else is `unknown`. Original events are preserved,
reconciliation is idempotent, and unknown is never displayed as direct.

## Phase 1 UI inventory

The first-stage information architecture keeps Chat, Projects, Machines,
Storage, Settings, project Files, History, Live/Trajectory, Chats/Session,
Workspaces/Sandboxes, Storage, and Activity. The Activity page exposes Session,
Turn, Tool call, Commit, outcome, source, and attribution columns. Loading,
Empty, Error, Offline/Reconnecting, and Unavailable states remain visible and
keyboard reachable.

## Packaging

`electron-builder.yml` defines NSIS and portable Windows x64, AppImage and deb
Linux x64, and DMG/ZIP macOS x64 and arm64 targets. `resources/runtime` is the
staging directory for the pinned Node executable, LayerFS CLI, LayerFS daemon,
and `manifest.json`. Release automation must populate that directory before
invoking `pnpm package:win`, `pnpm package:linux`, or `pnpm package:mac`.

## Phase 1 verification

```text
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm test:host
pnpm build
```

Native packaging and installed-app smoke tests are platform-gated. They must
verify startup, main window, Renderer, Host, Sidebar, Projects, Files, History,
Activity, Session/Commit relationship, safe exit, crash recovery, state
restore, upgrade compatibility, and absence of global Node/LayerFS
prerequisites.
