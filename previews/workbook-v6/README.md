# Deployed Workbook v6 preview

Snapshot of the files served under `/phaser2/` on 2026-12-14. The entry is `tree-flight-workbook-v6.html`. The snapshot preserves the server versions of the office, its battle module, and the separate Storyboard 48 battle preview.

`SHA256SUMS` lists the server hashes. The snapshot includes the eleven repaired test mosaics and their product mappings. The catalog and mosaic APIs, other mosaics, and shared art and sprite assets are served separately.

The current entry loads the versioned Workbook tabs and the `edge-menu` flight bundle. Logo Tree uses the initial flight view for direct visits and preserves the camera when leaving the game tab. Balloon tour supports keyboard and on-screen steering. The office and battle previews include the profile, office switcher, compact Army & Training stylesheet, and portrait battle atlas. The deployed preview-state API source is tracked separately at `server/game_state_api.py`.
