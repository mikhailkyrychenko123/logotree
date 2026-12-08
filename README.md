# Logotree

Browser prototype for a product-catalog tree. Each company logo is rendered as a mosaic of product images and attached to a growing, pannable Phaser tree.

## Features

- Upload logos and build product-image mosaics from catalog candidates.
- Zoom, pan, search for logos, and inspect individual product tiles.
- Keep the rough product-photo mosaic at overview scale; zoomed detail is cached in small chunks from the same product photos, up to their 200×200 source size.
- Load large trees in visible batches and focus a selected logo.
- Adjust mosaic density, tile spacing, color, sharpness, and tile rotation.
- Add sample logos and use the Samsung debug action.

Initial settings: zoom `0.71×` on desktop and `0.49×` on phones/tablets (coarse pointer or viewport up to 980 px), 400 photo candidates, 10 px tiles, 0 px gap, 200% color accent, and nearest-neighbor pixel rendering.

The active Vite entry point is `src/main.ts`; the scene and tree rendering are in `src/game.ts`. The top-level TypeScript files are retained as project references from earlier iterations.

## Development

```sh
npm install
npm run dev
```

The browser app expects the catalog API on the same origin at `/api/health`, `/api/palettes`, and the product endpoints used by the feed. Without that API, the tree UI can load, but catalog-backed mosaics cannot be built.

## Build

```sh
npm run typecheck
npm run build
```

The current Vite base path is `/phaser2/` (`vite.config.ts`).
