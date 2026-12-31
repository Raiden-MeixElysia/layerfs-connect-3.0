# Agent notes

## Product scope (latest user directives override the initial prompt)

Later user directives (`删除agentharness功能`, `直接写代码的功能。只保留dshlayerfs那些功能`,
`删除machine，backup入口，都删除掉`) intentionally override the initial project prompt's
Phase 1 Chat / Pi Agent runtime / multi-model Settings / Machines / Backup / Bucket
sections. Never reintroduce:

- A coding agent runtime (`host/agents`, `@earendil-works/*`, `pi-subagents`), model
  provider/auth configuration, or Chat page/composer/subagents/capabilities/SDKs/Tools/Hooks/Commands/Runs settings.
- Demo presets, scenarios, simulations, run folders, or Agent execution/resume from Session detail
  (`Open in chat`, Stop, Continue). `SessionRecordDetail.recovery.canContinue` is always `false`.
- Machine pages/routes/nav items or Backup/Restore/Bucket UI and HTTP routes. Only
  `GET /api/machines` and `POST /api/machines/:id/start` remain on Host for Store placement and
  push/pull/move target forms.
- Bridge calls to `/api/agent`, `/api/demos`, `/api/runs`, `/api/simulations`, `/api/demo-presets`,
  `/api/demo-runtime`, `/api/buckets` or `/api/platforms`: `validateBridgeRequest` rejects them
  and Host answers 404 (covered by `host/test/server.test.js` and `test/session-journal-service.test.mjs`).

What stays is the dsh-layerfs style LayerFS management surface plus recorded session provenance:
Projects (create/open/delete/list/search/filter/group/sort/refresh), Project tabs (`Files`, `History`,
`Trajectory`, `Workspaces`, `Activity`), Storage/Stores (push/pull/move, PostgreSQL connect, Doctor,
job progress; no backup/restore), global Activity (`journal` + `cli` sources, `/api/cli-activity` read-only),
read-only Session detail with Commit attribution, import from project LayerFS session stores
(`GET /api/sessions/portable`, `POST /api/sessions/import`, `ImportSessionDialog` on Trajectory), and
Session journal persistence (`save` / `reconcile` metadata sync only, never agent execution).
The five Commit attribution rules, `unknown` never shown as `direct`, and legacy Harness brand
metadata compatibility from the initial prompt still apply.

## Study LayerFS sources before changing LayerFS behavior

This repository is LayerFS Connect 3.0, an independent Electron desktop app for
LayerFS. It is the only development target; never commit product changes to the
reference repos (`dsh-layerfs`, `layerfs-connect`, `dsh-layerfs-reference`).

- The previously named LayerFS branch `layerfs_v2_0_0` on
  `https://github.com/Ephemeral-AI-Lab/layerfs` was not present in
  `git ls-remote --heads https://github.com/Ephemeral-AI-Lab/layerfs.git` when
  last checked. Re-check with `git ls-remote` (or `git ls-remote --tags`) instead
  of assuming a branch name. Never claim to have read a branch or file you could
  not fetch. If a user-named branch, tag or path cannot be found locally or on the
  remote, report that and clarify its location before proceeding.
- Read `docs/layerfs-2.0-integration.md`, `docs/layerfs-model.md` and the Host
  adapter and route code under `host/` first. LayerFS source wins if docs and
  source disagree.
- To read a LayerFS checkout without disturbing another session's working tree,
  use a clean temporary `git worktree` and `git show <ref>:<path>` (for example
  `docs/architecture/api/sdk/README.md` and per-call pages under
  `docs/architecture/api/sdk/` when that ref provides them).

## Repository layout

The product is a single root pnpm project (`packageManager: pnpm@11.28.5...`, Node
`>=24`); root `package.json`, `src/` and `electron.vite.config.ts` are the packaged
application. The tracked `desktop/` directory is a legacy baseline subpackage (kept
for `test/desktop-host-startup.test.mjs`), not the product entry; do not develop the
3.0 UI there. Do not add `"type": "module"` to the root `package.json` (electron-vite,
preload and `host/*.js` rely on the current module setup; Node 24 strips types for
imported `.ts` files in tests).

- Electron main: `src/main/` (`index.ts`, `host-client.ts`, `host-launch.ts`). Preload:
  `src/preload/index.ts`.
- Renderer (used by both Electron and web preview): `src/renderer/index.html`,
  `src/renderer/preview-bridge.ts` (browser bridge), `src/renderer/src/App.tsx`,
  `src/renderer/src/components/ui/` (shadcn primitives),
  `src/renderer/src/components/shared/` (shared business badges/dialogs/diff),
  feature folders (`projects/`, `sessions/`, `activity/`, `storage/`,
  `settings/`, `tabs/`, `motion/`; the coding agent `chat/` and `live/` folders were
  deleted), `src/renderer/src/tokens.css`,
  `src/renderer/src/styles.css`, `src/renderer/src/cindy-theme.css`, and
  `src/renderer/src/i18n/` (`connect3.ts` holds 3.0 strings).
- Shared contracts and pure helpers: `src/shared/` (`connect-bridge.ts`,
  `connect-contracts.ts`, `connect-data.ts`, `hash-route.ts`, `host-api.ts`,
  `session-api.ts`).
- Host process (plain Node, spawned with `host/main.js --state <dir>`): `host/`.
  It hosts no Agent runtime: `host/sessions/service.js` (`SessionJournalService`)
  indexes saved session records from disk (`chat.json` files under `<state>/chats/<id>`
  kept for on-disk compatibility), branch `.jsonl` history and `<state>/chats/<id>/traces/*.jsonl`,
  and exposes read-only `/api/sessions/*` routes plus import and persistence sync.
  Tests live in `test/*.test.mjs` and `host/test/*.test.js`.
- shadcn config: `components.json` (`style: radix-nova`, aliases `@/components`,
  `@/components/ui`, CSS `src/renderer/src/styles.css`, `lucide` icons).

## UI development: use the web preview first

Do not launch, control, restart, or test the Electron GUI unless the user
explicitly asks for desktop verification. Use the browser preview instead.

- Start from the repository root with `pnpm web` (`vite --config vite.web.config.ts`).
  Open `http://127.0.0.1:1025/`. The preview binds `127.0.0.1` on fixed port `1025`
  with `strictPort: true` and fails rather than switching ports. Reuse an existing
  preview server belonging to this checkout; do not kill another session's process.
- `vite.web.config.ts` spawns a real Host (`host/main.js --state <dir>`, using
  `LFS_STATE` or a private temp directory) through `HostClient` and proxies
  same-origin `POST /__preview/request` (validated by `validateBridgeRequest` in
  `src/shared/connect-bridge.ts`), SSE `/__preview/events`, `/status` and `/restart`.
  `src/renderer/preview-bridge.ts` installs the renderer bridge in the browser.
  Preserve origin checks and never put Host tokens in URLs, logs or storage.
- When LayerFS CLI is not installed/configured, Host starts in degraded mode:
  bridge and SSE stay connected, LayerFS routes return structured `503`
  (`CliUnavailable` / LayerFS unavailable errors), and pages render
  Unavailable + Retry states. This is expected, not a page crash. Set
  `LAYERFS_CONNECT_CLI` (and `LAYERFS_CONNECT_DAEMON` when needed) to absolute
  pinned binaries before starting preview for real LayerFS behavior.
- Never build a separate demo page or put fake data in product code. To verify
  populated states without a live LayerFS daemon, a Playwright test may intercept
  `POST /__preview/request` via context `page.route` (outside the repo), leave SSE
  untouched, block all non-GET mutations, and report that results came from
  controlled test interception rather than live LayerFS writes.
- Preview URLs: `?mac=1` goes before the hash (for example
  `http://127.0.0.1:1025/?mac=1#/projects`) to exercise macOS titlebar inset and
  vibrancy styling. Valid routes (`src/shared/hash-route.ts`) are `#/projects`
  (default when hash is empty or unparseable), `#/projects/<project>/<tab>/<branch>?commit=&focus=`,
  `#/sessions/<id>` (read-only Session record detail), `#/storage?focus=store:<name>`,
  `#/activity` and `#/settings`. `#/chat`, `#chat`, `#/machines`, `#compute` and unknown
  hashes parse to `null` and `App.tsx` canonicalizes the URL back to the current valid route.
  There are no Machine, Chat or Backup/Restore/Bucket entry points; machine names on
  Stores/Workspaces are plain text, and machine targeting inside Push/Move pickers is a form
  field, not an entry. Legacy `#projects/...` hashes are also parsed by `src/shared/hash-route.ts`.
- Verify at 1280x820 and 900x600, and with `?mac=1`. Wide tables (Projects 11 columns,
  Trajectory, Workspaces, Activity 10 columns, Session Commits) are allowed to
  scroll horizontally inside their own `table-container`; page `scrollWidth` must
  stay `<= innerWidth` and `main` must fit viewport height (`flex-1` height chain
  in `<main className="vt-page ...">`, never `h-svh` inside pages).
- Keep shared views shared: Project `Files` / `History` / `Trajectory` / `Workspaces` /
  `Activity` tabs live in `src/renderer/src/components/projects/project-view.tsx`; only
  the project `Activity` tab embeds `ActivityPage` with `embedded` (`project-view.tsx:400`).
- Update the page's spec in `docs/ui/*.md` in the same change as its code
  (conventions in `docs/ui/README.md`; legend `file:line` paths are relative to
  `src/renderer/src/`).

## Commands and tests

Run from the repository root:

- Typecheck: `pnpm -s typecheck` (`tsconfig.node.json` + `tsconfig.web.json`).
- Build: `pnpm -s build` (`electron-vite build` -> `out/`, gitignored).
- Targeted renderer / contract / bridge unit tests (fast, platform independent):

  ```sh
  node --test --test-timeout=60000 test/hash-route.test.mjs test/connect-contracts.test.mjs test/host-launch.test.mjs test/host-client-bridge.test.mjs test/job-progress.test.mjs test/ui-contracts.test.mjs test/i18n.test.mjs test/session-metrics.test.mjs test/session-journal-service.test.mjs test/desktop-host-startup.test.mjs
  ```

  `node --test` importing `.ts` prints `MODULE_TYPELESS_PACKAGE_JSON` on Node 24;
  that warning is expected. Bare `node --test test/` fails on Node 24; pass files
  or globs.
- Session journal tests: cross-platform `node --test --test-timeout=60000 test/session-journal-service.test.mjs`
  and `node --test host/test/session-store.test.js` (some Windows runs hit `rmSync` EPERM because
  SQLite catalogs are not closed in `after`, and POSIX `chmod` read-only directory checks do not
  restrict Windows processes; report those separately as environment failures).
- Full `pnpm test` (`test/*.test.mjs`) and `pnpm test:host` (`host/test/*.test.js`)
  contain suites that assume POSIX `/bin/sh`, `/bin/bash`, extensionless shebangs
  (which can fall through to WSL on Windows), forward-slash paths in regexes (for example
  `web-preview-host.test.mjs` matching `isolation/scratch/`) and POSIX `chmod` / SQLite handle
  semantics. On Windows report those as environment failures separately; do not weaken
  product behavior to satisfy them.
- Browser checks: because preview holds an SSE stream open, never use Playwright
  `waitUntil: 'networkidle'`; use `domcontentloaded` plus explicit UI waits. In
  `en-US` Chrome/Edge UI text uses English `t()` keys (and passes through unchanged
  in English); `zh-CN` translates via `src/renderer/src/i18n/connect3.ts`. Check
  cross-dictionary collisions before adding a short English key like
  `"{n} unknown"` whose meaning differs between machines and storage jobs.

## UI rules (enforced by review and `test/ui-contracts.test.mjs`)

- Compose shadcn primitives from `components/ui` (`Dialog`, `AlertDialog`, `Alert`,
  `Badge`, `Empty`, `Separator`, `Sheet`, `Table`, `Tabs`, `Switch`, ...). Never
  hand-write lookalike dialogs, badges, alerts or empty states, and do not
  duplicate shadcn components. In `components/ui/` import `cn` from `"cn"`.
- Separate page shells (`*Page`, `*Home`, `*View`) from business components and
  data hooks. Business logic, Host calls and shared formatting belong in data /
  hook / utility modules, not inline in presentational primitives.
- Use only semantic tokens from `tokens.css` mapped in `styles.css` (`bg-card`,
  `bg-popover`, `text-muted-foreground`, `text-destructive`, `bg-(--code-background)`,
  `text-attribution-*`, `text-lane-*`, etc.). No raw Tailwind colors (`bg-blue-500`,
  `text-gray-600`, hex classes), and no `space-x-*` / `space-y-*` (use `flex`/`grid`
  `gap-*`). Do not override `tokens.css` / `styles.css` / `cindy-theme.css` ad hoc
  per page or create page-local color or font systems.
- Typography: Inter Variable + CJK fallbacks via `--font-sans`; minimum UI text
  size is 14px (`text-sm`), never render `<14px` small print or tiny subtitle lines
  (secondary facts use 14px `text-muted-foreground` or `title`/detail Sheet; a
  `styles.css` floor also pins legacy `text-xs` / `text-[8.5px..13.5px]` to
  `0.875rem`). Section titles are `CardTitle` at `text-base` 16px / 500 (inner
  sub-section headings `text-sm` / 500), one visible page `h1` per route at 20px /
  500 (use `PageHeader`), session prose ~15px. Monospace (`font-mono`) is for
  Commit id, Branch, path, command/argv, code, diff and identifiers that need
  alignment; normal errors, `Unavailable`, `Denied` and `Unknown` use UI sans.
  Tabular numbers (`tabular-nums`) for aligned counts/times.
- Radii and spacing: 4px spacing scale (8/12/16/24/32px); `--radius-control` is
  `9999px` so text buttons are pills (`rounded-full`), while icon buttons, inputs
  and Select triggers are `12px` (`--radius-composer` / `rounded-xl`, enforced in
  `cindy-theme.css`); Card, Dialog, Sheet, AlertDialog and large panels
  (`.hist-frame`) are `rounded-2xl` = 16px; `rounded-xl` = 12px for inset alerts
  and inner sub-surfaces; Badge and status chips are `rounded-full` pills (do not
  put `glass-liquid` on pills or 16px panels, it overrides radius). Every primary
  block on a page is its own shadcn `Card` partition (`CardHeader` + `CardTitle`,
  optional `CardAction`); inside a Card use `border-t pt-4` `<section>` sub-blocks
  and flat `bg-muted/30` inset surfaces, never Card-in-Card or glass decoration.
  Do not inflate radius tokens with multipliers.
- State semantics: never show `unknown`, interrupted or unconfirmed results as
  `Success` or `Direct`; `Refused`/`Denied` and `Unavailable` preserve the original
  error code/type. Never render literal `undefined`, `NaN` or `[object Object]`:
  normalize optional fields to `null` and guard with `!== null` or
  `typeof v === 'number'`. Five Commit attribution kinds (`Direct`, `Reconciled`,
  `Imported`, `Manual`, `Unknown`) use `AttributionBadge`
  (`components/shared/attribution-badge.tsx`) with distinct color tokens, an icon
  and text label (color is never the only signal); `Unknown` is neutral.
- Accessibility: every icon button has `aria-label`; visible `focus-visible` ring;
  keyboard navigation on trees, file tabs, Lineage rows (`ArrowUp/Down/Left/Right`,
  `Home/End`) and tables; `Escape` closes overlays/menus/sheets and returns focus
  to the trigger (or the visible `#sidebar-toggle` after sidebar collapse); no
  nested interactive elements inside `<button>`; `aria-labelledby` +
  `aria-describedby` wired on Dialog/Sheet/AlertDialog. Body text contrast must
  meet WCAG AA (>= 4.5:1, >= 3:1 for large text).
- Sidebar: `NAV_ITEMS` (`app-sidebar.tsx:42`) order is `Projects, Storage, Activity, Settings`.
  There is no `New chat` button, no `Recent sessions` group, no `Agents idle` label, no
  `StorageActivityLine` and no sidebar footer (`SidebarFooter` and `HostStatusBadge` are not
  rendered; `useHostBridgeState()` from `components/shared/host-status-badge.tsx` lets pages
  show `AsyncBanner` / `LoadError` themselves). `Recent projects` shows up to 6 projects with a
  `New project` (`+`) button and hover `SidebarMenuAction` Delete (`app-sidebar.tsx:229`).
  Status chips use icons + text Badges without colored LED dots or pulse rings; page/table
  filler captions and decorative aura/cursor glow components (`RunAura`, `CursorAura`, `HeroTile`)
  are removed. Desktop fold uses the single `#sidebar-toggle` trigger in `window-bar.tsx:19`
  (mounted only when the sidebar is closed; `#sidebar-close` at `app-sidebar.tsx:143` is a
  distinct id in the open header) and `Ctrl+B` / `Cmd+B` (`ui/sidebar.tsx:100` checks
  `event.key.toLowerCase()` so CapsLock works). Compact mode is `max-width: 1023px`
  (`COMPACT_SIDEBAR_QUERY` in `App.tsx` matches `ui/sidebar.tsx`) and opens an overlay
  (`.shell-sidebar-wrap` `z-index: 40`, scrim `.shell-sidebar-dismiss` `z-index: 30` in
  `app-shell.css:38-63`) without persisting `connect.sidebar`.
- Motion: functional transitions only (`opacity`, `transform`, width/height,
  color/border): 150ms fast, 200ms base, 250ms page/reveal, up to 400ms expand.
  Respect `prefers-reduced-motion` (`styles.css` and `motion-reduce:` utilities) so
  animations/transitions collapse to near-zero duration while keeping state and
  focus changes understandable. Never add decorative glows, cursor auras, LED status dots,
  shake or perpetual ambient motion.

## Electron and IPC safety (non-GUI review)

- Validate `event.senderFrame` / origin window on every IPC handler and bridge
  request (`src/shared/connect-bridge.ts`, `src/main/index.ts`). Keep
  `contextIsolation` on and `nodeIntegration` off in BrowserWindow webPreferences.
- External URLs open through `shell.openExternal` (http/https allowlist), never
  in-app child windows. Host token stays in Main <-> Host loopback IPC only; never
  expose it to the renderer or put it in brand metadata.
- Receipts, Activity rows and CLI arguments displayed or logged must be redacted
  (no passwords, tokens, secrets or full sensitive args). LayerFS commands must go
  through the allowlisted Host CLI adapter with argument validation — never build
  arbitrary shell strings in the renderer.
- Host shutdown closes the HTTP server and SSE clients, Storage, the session journal
  service and its SQLite catalog, Projects, LayerFS Stores, activity buffers and child
  processes (`host/main.js` `shutdown`). Native-only behavior (window material/vibrancy,
  titlebar overlay, native menus/dialogs/notifications, close behavior, high-DPI
  chrome) belongs in `src/main/` or platform adapters, never as forked page
  components per OS. Verify with code review and non-GUI tests such as
  `test/host-client-bridge.test.mjs`; state explicitly what browser preview cannot
  verify.

## Commits and repository hygiene

- Commit to `Ephemeral-AI-Lab/layerfs-connect-3.0` in clear, independent per-phase
  commits. Each commit message must state all six items: what changed
  (修改内容), migration source (迁移来源), architecture impact (架构影响), test
  commands (测试命令), test results (测试结果), and unresolved risks (未解决风险).
  Never write local absolute paths (Windows drive-letter paths or user profile
  home paths) inside commit messages.
- Stage explicit paths (`git add <path>...`), inspect `git status` and
  `git diff --cached` before committing. Never commit `node_modules/`, `out/`,
  build caches, secrets/tokens, local absolute paths, user data, screenshots or
  recordings, unsanitized logs, unused experimental code, or duplicate component
  implementations.
- Do not force-push. Check `git config extensions.objectformat` and remote object
  format before pushing: a local `sha256` repository cannot push directly to a
  `sha1` remote without `compatObjectFormat` / migration. If the remote rejects
  pushes or credentials lack permission, keep clean local commits and provide a
  patch or `git bundle` outside the repository instead of rewriting history.
