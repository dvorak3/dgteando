import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { createHtmlPlugin } from 'vite-plugin-html';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  base: '/dgteando/',
  publicDir: false,
  plugins: [
    createHtmlPlugin({
      minify: {
        collapseWhitespace: true,
        minifyCSS: true,
        minifyJS: true,
        removeComments: true,
      },
    }),
  ],
  esbuild: {
    drop: ['console'],
    legalComments: 'none',
  },
  build: {
    minify: 'esbuild',
    cssMinify: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        test: resolve(root, 'test.html'),
      },
    },
  },
});