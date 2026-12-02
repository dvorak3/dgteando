import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { createHtmlPlugin } from 'vite-plugin-html';
import compression from 'vite-plugin-compression';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  base: '/dgteando/',
  publicDir: 'public',
  plugins: [
    createHtmlPlugin({
      minify: {
        collapseWhitespace: true,
        minifyCSS: true,
        minifyJS: true,
        removeComments: true,
      },
    }),
    compression({
      algorithm: 'brotliCompress',
      ext: '.br',
      filter: /\.(js|mjs|json|css|html|svg)$/i,
      threshold: 0,
      verbose: false,
    }),
    compression({
      algorithm: 'gzip',
      filter: /\.(js|mjs|json|css|html|svg)$/i,
      threshold: 0,
      verbose: false,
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