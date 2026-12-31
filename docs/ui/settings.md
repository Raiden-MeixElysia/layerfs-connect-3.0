# Settings

Source: `src/renderer/src/components/settings/settings-page.tsx`     Opens from: sidebar Settings (`#/settings`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## General settings

```text
+-[1] PageHeader (sticky, max-w-4xl) --------------------------------------------------------+
| Settings                                                                                   |
+--------------------------------------------------------------------------------------------+
+-[2] AsyncBanner kind="reconnecting" (only while bridge reconnects) ------------------------+
|                                                                                            |
+--------------------------------------------------------------------------------------------+
+-[3] General Card (size="sm") --------------------------------------------------------------+
| (gear icon) General                                                                        |
| +-[4] Language row ----------------------------------------------------------------------+ |
| | Language / Interface language          [v English                   ]                  | |
| +----------------------------------------------------------------------------------------+ |
| +-[5] LayerFS runtime block -------------------------------------------------------------+ |
| | LayerFS runtime                      (Available / Unavailable Badge)                   | |
| | LayerFS version: 2.0.0        | Stores: 3                                              | |
| | LayerFS CLI: /path/layerfs    | LayerFS home: /state/home-2                            | |
| | State directory: /state       | Native daemon: (Recorded Badge)                        | |
| |                                                                                        | |
| |                                                                                        | |
| +----------------------------------------------------------------------------------------+ |
+--------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader | components/settings/settings-page.tsx:28 | Single visible `h1` `Settings` (`size="lg"`, `width="max-w-4xl"`), optional back button; no description subtitle |
| [2] | Bridge reconnecting banner | components/settings/settings-page.tsx:31 | Rendered above the Card when `useHostBridgeState().state === 'reconnecting'` |
| [3] | General Card | components/settings/settings-page.tsx:32 | One shadcn `Card` containing only General settings (CardTitle `General` with Settings icon at line 35) |
| [4] | Language Select | components/settings/settings-page.tsx:45 | `Select` bound to `locale`/`setLocale`; trigger has `data-testid="language-switcher"` and `aria-label` `Interface language` (line 46) |
| [5] | LayerFS runtime facts | components/settings/settings-page.tsx:61 | Heading + availability Badge (`Available` at line 66, `Unavailable` at line 68), followed by `<dl>` fact grid at line 82 |

Gutters: `PageHeader` (`width="max-w-4xl"`) and the body container (`settings-page.tsx:30`, `mx-auto w-full max-w-4xl ... px-6 @min-[56rem]/workspace:px-8`) share `max-w-4xl` and workspace gutters so the `h1` and Card left edges align. Runtime `dl` (`settings-page.tsx:82`, 1 column on narrow, 2 columns at `sm:`) renders `Fact` (`settings-page.tsx:120`) items: `LayerFS version` (mono, dash when `null`), `Stores` (sans `tabular-nums` count), `LayerFS CLI` (mono path with `title`, or sans `Unavailable` when `settings.cli` is null), `LayerFS home` (mono), `State directory` (mono) and `Native daemon` Badge (`Recorded` / `Not recorded`, only when `info.daemon` is truthy). Paths wrap via `break-all` without overflowing the card.

## States

- Initial loading (no `info` yet): `Loading` spinner label `Loading...` inside the runtime block (`settings-page.tsx:74`); the Language Select stays usable.
- Initial status request failure (e.g. `503`): `LoadError` with original error code (`CliUnavailable` etc.), `what` = `LayerFS runtime` and `Retry` calling `status.reload` (`settings-page.tsx:76`).
- Loaded status with `settings.cli === null` (Host running without configured CLI): HTTP 200 `HostStatus` renders the `Unavailable` Badge and all facts (CLI fact shows `Unavailable` in sans); no `undefined` or `NaN` is printed (`info.stores` numeric, `info.layerfs` falls back to dash).
- Background refetch failure with cached `info`: inline `LoadError` above the `<dl>` while last known facts remain visible (`settings-page.tsx:79`). `useHostQuery` depends on `[bridge.state]` (`settings-page.tsx:22`) so status reloads when the bridge reconnects.
- Availability and daemon state Badges use icon + text (`CheckCircle2` / `ServerOff`), never color alone and never LED dots.

## Menus and dialogs

```text
+-[1] Language SelectContent ------------------------------------------------+
| ( ) English  (value="en", lang="en")                                       |
| ( ) Chinese native label (value="zh-CN", lang="zh-CN")                     |
+----------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Language SelectContent | components/settings/settings-page.tsx:49 | `SelectContent` -> `SelectGroup` -> `SelectItem` list from `LANGUAGES` (`settings-page.tsx:14`) |

Exact options from `LANGUAGES` (`settings-page.tsx:14-17`): value `zh-CN` (`label` is the Chinese native name, `lang="zh-CN"`) and value `en` (`English`, `lang="en"`), each rendered as `SelectItem` at `settings-page.tsx:52` with `lang={language.value}`.

There are no modal `Dialog`, `AlertDialog`, `Sheet` or `SettingsDialog` components on Settings.

## Notes

- Model providers, Models, Runs, Agents, Extensions, SDKs, Tools, Hooks and Commands sections and SettingsDialog are removed with the coding agent harness.
- Switching language calls `setLocale` immediately (`t()` updates in place) without changing the route, project or tab context; `localStorage` persistence lives in the i18n provider.
- No Backup, Restore, Bucket or Machine settings sections exist.
