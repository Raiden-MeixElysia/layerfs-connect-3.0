# LayerFS Connect runtime bundle

The packaged application stages the pinned Node runtime, LayerFS CLI, LayerFS
daemon, and their support files in this directory. Release builds replace the
placeholder files with platform-specific binaries before packaging:

- `node` or `node.exe`
- `bin/layerfs`
- `bin/layerfs-daemon`
- `manifest.json`

The Host prefers these bundled paths when running from an installed app. A
development checkout may provide the same binaries through
`LAYERFS_CONNECT_NODE`, `LAYERFS_CONNECT_CLI`, and `LAYERFS_CONNECT_DAEMON`.
No global Node installation or system-wide LayerFS CLI is required by an
installed application.
