# Agent notes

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

There is no `desktop/` package: this is a single root pnpm project
(`packageManager: pnpm@11.28.5...`, Node `>=24`). Do not add `"type": "module"` to
the root `package.json` (electron-vite, preload and `host/*.js` rely on the current
module setup; Node 24 strips types for imported `.ts` files in tests).

- Electron main: `src/main/` (`index.ts`, `host-client.ts`). Preload:
  `src/preload/index.ts`.
- Renderer (used by both Electron and web preview): `src/renderer/index.html`,
  `src/renderer/preview-bridge.ts` (browser bridge), `src/renderer/src/App.tsx`,
  `src/renderer/src/components/ui/` (shadcn primitives),
  `src/renderer/src/components/shared/` (shared business badges/dialogs/diff),
  feature folders (`projects/`, `chat/`, `sessions/`, `activity/`, `storage/`,
  `settings/`, `tabs/`, `motion/`), `src/renderer/src/tokens.css`,
  `src/renderer/src/styles.css`, `src/renderer/src/cindy-theme.css`, and
  `src/renderer/src/i18n/` (`connect3.ts` holds 3.0 strings).
- Shared contracts and pure helpers: `src/shared/` (`connect-bridge.ts`,
  `connect-contracts.ts`, `connect-data.ts`, `hash-route.ts`, `host-api.ts`).
- Host process (plain Node, spawned with `host/main.js --state <dir>`): `host/`.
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
  vibrancy styling. Routes are `#/chat` (`?session=`), `#/projects`,
  `#/projects/<project>/<tab>/<branch>?commit=&focus=`, `#/sessions/<id>`,
  `#/storage?focus=store:<name>`, `#/activity`, `#/settings`. `#/machines` and
  `#compute` are removed and parse to `null` (App canonicalizes back to the
  current valid route). There are no Machine or Backup/Restore/Bucket entry
  points; machine names on Stores/Workspaces are plain text, and machine
  targeting inside Push/Move/PostgreSQL pickers is a form field, not an entry.
  Legacy `#projects/...` hashes are also parsed by `src/shared/hash-route.ts`.
- Verify at 1280x820 and 900x600, and with `?mac=1`. Wide tables (Projects 11 columns,
  Trajectory, Workspaces, Activity 10 columns, Session Commits) are allowed to
  scroll horizontally inside their own `table-container`; page `scrollWidth` must
  stay `<= innerWidth` and `main` must fit viewport height (`flex-1` height chain
  in `<main className="vt-page ...">`, never `h-svh` inside pages).
- Keep shared views shared: Chat's `files` / `history` / `sandboxes` views embed
  `ProjectView` (`src/renderer/src/components/projects/project-view.tsx`) instead
  of duplicating tabs.
- Update the page's spec in `docs/ui/*.md` in the same change as its code
  (conventions in `docs/ui/README.md`; legend `file:line` paths are relative to
  `src/renderer/src/`).

## Commands and tests

Run from the repository root:

- Typecheck: `pnpm -s typecheck` (`tsconfig.node.json` + `tsconfig.web.json`).
- Build: `pnpm -s build` (`electron-vite build` -> `out/`, gitignored).
- Targeted renderer / contract / bridge unit tests (fast, platform independent):

  ```sh
  node --test --test-timeout=60000 test/hash-route.test.mjs test/connect-contracts.test.mjs test/tabs-forget-session.test.mjs test/host-client-bridge.test.mjs test/job-progress.test.mjs test/ui-contracts.test.mjs test/i18n.test.mjs test/session-metrics.test.mjs
  ```

  `node --test` importing `.ts` prints `MODULE_TYPELESS_PACKAGE_JSON` on Node 24;
  that warning is expected. Bare `node --test test/` fails on Node 24; pass files
  or globs.
- Session journal unit test: `node --test host/test/session-store.test.js`.
- Full `pnpm test` (`test/*.test.mjs`) and `pnpm test:host` (`host/test/*.test.js`)
  contain suites that assume POSIX `/bin/sh`, `/bin/bash`, extensionless shebangs
  (which can fall through to WSL on Windows) and POSIX file locking (SQLite EBUSY
  on Windows). On Windows report those as environment failures separately; do not
  weaken product behavior to satisfy them.
- Live session tests (`host/test/session-live.test.js`) require real pinned
  binaries and explicit opt-in (`LAYERFS_CONNECT_LIVE_SESSIONS=1`,
  `LAYERFS_CONNECT_CLI`, `LAYERFS_CONNECT_DAEMON`, plus owned bucket/bucket env
  vars for backup/restore cases). Do not run them unless configured and requested.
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
- Typography: Inter Variable + CJK fallbacks via `--font-sans`; base UI ~14px,
  session prose ~15px, one visible page `h1` per route at 20px / 500 (use
  `PageHeader`), muted small text for secondary facts. Monospace (`font-mono`) is
  for Commit id, Branch, path, command/argv, code, diff and identifiers that need
  alignment; normal errors, `Unavailable`, `Denied` and `Unknown` use UI sans.
  Tabular numbers (`tabular-nums`) for aligned counts/times.
- Radii and spacing: 4px spacing scale (8/12/16/24/32px); `rounded-xl` = 12px (Card
  and Composer 12px), `rounded-2xl` = 16px (Dialog, Sheet and large panels 16px,
  also enforced in `cindy-theme.css`), small controls `rounded-md` (8px) or pill
  buttons via `--radius-control`. Do not inflate radius tokens with multipliers.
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
- Sidebar: `NAV_ITEMS` order is `Chat, Projects, Storage, Settings` (Machines
  entry removed). The footer has one compact row of `HostStatusBadge` plus
  agent idle/running text, and one `Activity` row with an optional unread
  Badge (no `StorageActivityLine` or Workspace line). Recent session `Info`/`X`
  actions sit inline on hover/focus (`group-hover/session:opacity-100`,
  `group-focus-within/session:opacity-100`). Status chips use icons + text
  Badges without colored LED dots or pulse rings; page/table filler captions
  are omitted. Desktop fold uses the single `#sidebar-toggle` trigger
  and `Ctrl+B` / `Cmd+B` (`event.key.toLowerCase()` check so CapsLock works);
  compact mode is `max-width: 1023px` (`COMPACT_SIDEBAR_QUERY` in `App.tsx` matches
  `ui/sidebar.tsx`) and opens an overlay without persisting `connect.sidebar`.
- Motion: functional transitions only (`opacity`, `transform`, width/height,
  color/border): 150ms fast, 200ms base, 250ms page/reveal, up to 400ms expand.
  Respect `prefers-reduced-motion` (`styles.css` and `motion-reduce:` utilities) so
  animations/transitions collapse to near-zero duration while keeping state and
  focus changes understandable. Avoid perpetual glow, shake or large movement.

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
- Host shutdown closes HTTP server, SSE clients, Agent managers, Workspaces,
  Stores and child processes. Native-only behavior (window material/vibrancy,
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
