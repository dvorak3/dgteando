import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raizProyecto = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = await readFile(path.join(raizProyecto, 'css/index.css'), 'utf8');

function reglas(selector) {
  const selectorEscapado = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const coincidencia = css.match(new RegExp(`${selectorEscapado}\\s*\\{([^}]*)\\}`));
  assert.ok(coincidencia, `No se encontraron reglas para ${selector}`);
  return coincidencia[1];
}

test('el skeleton aclara superficies, cabecera azul y filas de tests', () => {
  assert.match(reglas('html.home-skeleton-loading .app-shell :where(.card, .tabla-wrapper, .tabla-header)'), /var\(--bg-suave\)\s+70%,\s*white/);
  assert.match(reglas('html.home-skeleton-loading .app-shell .tabla-header'), /var\(--info\)\s+68%,\s*white/);
  assert.match(reglas('html.home-skeleton-loading .app-shell .fila-test'), /var\(--bg-tarjeta\)\s+80%,\s*var\(--bg-suave\)\s+20%/);
});

test('el skeleton muestra solo la silueta vacía de la píldora de modo', () => {
  assert.match(reglas('html.home-skeleton-loading .app-shell :where(*)'), /visibility:\s*hidden/);
  const pill = reglas('html.home-skeleton-loading .app-shell .modo-selector');
  assert.match(pill, /visibility:\s*visible/);
  assert.match(pill, /flex:\s*0 0 313px/);
  assert.match(pill, /width:\s*313px/);
  assert.match(pill, /height:\s*34px/);
  assert.match(pill, /background-color:\s*color-mix\(/);
  assert.match(pill, /border-color:\s*color-mix\(/);
});

test('el skeleton reserva la geometría responsive final de la píldora', () => {
  assert.match(css, /@media \(max-width: 320px\)[\s\S]*?\.sidebar-widgets\s*\{\s*min-height:\s*656\.02px/);
  assert.match(css, /@media \(min-width: 321px\) and \(max-width: 340px\)[\s\S]*?\.sidebar-widgets\s*\{\s*min-height:\s*626\.02px/);
  assert.match(css, /@media \(min-width: 341px\) and \(max-width: 382px\)[\s\S]*?\.sidebar-widgets\s*\{\s*min-height:\s*622\.39px/);
  assert.match(css, /@media \(min-width: 383px\) and \(max-width: 860px\)[\s\S]*?\.sidebar-widgets\s*\{\s*min-height:\s*605\.59px/);
  assert.match(css, /@media \(max-width: 411px\)[\s\S]*?\.app-header\s*\{\s*height:\s*142px/);
  assert.match(css, /@media \(min-width: 412px\) and \(max-width: 672px\)[\s\S]*?\.app-header\s*\{\s*height:\s*103px/);
  assert.match(css, /@media \(max-width: 331px\)[\s\S]*?\.modo-selector\s*\{\s*flex:\s*0 0 285px;\s*width:\s*285px;\s*height:\s*42px/);
  assert.match(css, /@media \(min-width: 332px\) and \(max-width: 358px\)[\s\S]*?\.modo-selector\s*\{\s*flex:\s*0 0 calc\(100vw - 46px\);\s*width:\s*calc\(100vw - 46px\);\s*height:\s*42px/);
  assert.match(css, /@media \(min-width: 541px\) and \(max-width: 608px\),\s*\(min-width: 861px\) and \(max-width: 877px\)[\s\S]*?\.tests-topbar\s*\{\s*flex-direction:\s*column/);
});

test('el reveal del skeleton sigue siendo atómico y sin transiciones', () => {
  const reveal = reglas('html.home-skeleton-atomic-update .app-shell :where(*)');
  assert.match(reveal, /transition:\s*none\s*!important/);
  assert.match(reveal, /animation:\s*none\s*!important/);
});
