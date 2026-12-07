import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('el manifiesto configura una aplicación instalable con rutas relativas y sus iconos', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'public/manifest.webmanifest'), 'utf8'));

  assert.equal(manifest.name, 'DGT-eando');
  assert.equal(manifest.short_name, 'DGT-eando');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#f3f2ee');
  assert.equal(manifest.theme_color, '#f3f2ee');
  assert.deepEqual(manifest.icons.map(({ sizes, type, purpose }) => ({ sizes, type, purpose })), [
    { sizes: '192x192', type: 'image/png', purpose: 'any' },
    { sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
  ]);
  for (const size of [192, 512]) {
    const png = await readFile(path.join(root, `public/icons/dgteando-${size}.png`));
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  const appleIcon = await readFile(path.join(root, 'public/icons/dgteando-180.png'));
  assert.equal(appleIcon.readUInt32BE(16), 180);
  assert.equal(appleIcon.readUInt32BE(20), 180);
});

for (const filename of ['index.html', 'test.html']) {
  test(`${filename} incluye metadatos de instalación móvil`, async () => {
    const html = await readFile(path.join(root, filename), 'utf8');

    assert.match(html, /name="viewport"[^>]+maximum-scale=1\.0/);
    assert.match(html, /name="viewport"[^>]+user-scalable=no/);
    assert.match(html, /name="viewport"[^>]+viewport-fit=cover/);
    assert.match(html, /<link rel="manifest" href="\.\/manifest\.webmanifest">/);
    assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
    assert.match(html, /name="mobile-web-app-capable" content="yes"/);
    assert.match(html, /name="apple-mobile-web-app-status-bar-style" content="default"/);
    assert.match(html, /name="apple-mobile-web-app-title" content="DGT-eando"/);
    assert.match(html, /<link rel="apple-touch-icon" href="\.\/icons\/dgteando-180\.png">/);
  });
}

test('las páginas PWA desactivan el encadenamiento horizontal de overscroll', async () => {
  for (const filename of ['css/index.css', 'css/test.css']) {
    const css = await readFile(path.join(root, filename), 'utf8');
    assert.match(css, /html\s*\{[^}]*overscroll-behavior-x:\s*none;/s);
    assert.match(css, /body\s*\{[^}]*overscroll-behavior-x:\s*none;/s);
  }
});
