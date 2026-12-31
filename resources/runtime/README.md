# LayerFS Connect runtime bundle

The packaged application stages the LayerFS CLI, LayerFS daemon, `manifest.json`,
their support files and (optionally) a standalone Node runtime in this directory.
Release builds populate this directory with platform-specific binaries before
packaging:

- `bin/layerfs` (`bin/layerfs.exe` on Windows)
- `bin/layerfs-daemon` (`bin/layerfs-daemon.exe` on Windows)
- `manifest.json`
- optional: `node` or `node.exe`

The Host prefers these bundled paths when running from an installed app. A
development checkout may provide the same binaries through
`LAYERFS_CONNECT_NODE`, `LAYERFS_CONNECT_CLI`, and `LAYERFS_CONNECT_DAEMON`.
When `node` / `node.exe` is staged here (or set via `LAYERFS_CONNECT_NODE`), it
runs the Host. Otherwise the Host runs on Electron's own Node runtime via the
Electron executable with `ELECTRON_RUN_AS_NODE=1`. No global Node installation
or system-wide Node is required by an installed application.
