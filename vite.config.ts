import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  base: '/phaser2/',
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        treeFlight: resolve(root, 'tree-renderer-options-test.html'),
      },
    },
  },
});
