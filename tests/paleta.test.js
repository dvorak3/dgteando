import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const variables = await readFile(path.join(root, 'css/variables.css'), 'utf8');
const componentes = await readFile(path.join(root, 'css/componentes.css'), 'utf8');
const index = await readFile(path.join(root, 'css/index.css'), 'utf8');

function valorVariable(nombre) {
  const coincidencia = variables.match(new RegExp(`--${nombre}:\\s*([^;]+);`));
  assert.ok(coincidencia, `No se encontró --${nombre}`);
  return coincidencia[1].trim();
}

function regla(selector, css) {
  const escapado = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const coincidencia = css.match(new RegExp(`${escapado}\\s*\\{([^}]*)\\}`));
  assert.ok(coincidencia, `No se encontró el selector ${selector}`);
  return coincidencia[1];
}

test('el primario usa el azul Pantone elegido y ofrece superficies suaves de marca', () => {
  assert.equal(valorVariable('primario'), '#307fe2');
  assert.equal(valorVariable('primario-hover'), '#0047bb');
  assert.match(valorVariable('primario-fondo'), /color-mix\(in srgb, var\(--primario\) 12%, white\)/);
  assert.match(regla('.widget-icon-green', componentes), /background-color:\s*var\(--primario-fondo\)/);
  assert.match(regla('.widget-icon-green', componentes), /color:\s*var\(--primario\)/);
});

test('los tokens y componentes de éxito conservan sus verdes semánticos', () => {
  assert.equal(valorVariable('exito'), '#15803d');
  assert.equal(valorVariable('exito-hover'), '#166534');
  assert.equal(valorVariable('acierto-fondo'), '#dcfce7');
  assert.equal(valorVariable('bandera-corregida'), 'var(--exito)');

  assert.match(regla('.badge--acierto', componentes), /color:\s*var\(--exito-hover\)/);
  assert.match(regla('.opcion--correcta', componentes), /border-color:\s*var\(--exito\)/);
  assert.match(regla('.resultado-panel.apto', componentes), /color:\s*var\(--exito-hover\)/);
  assert.match(regla('.repaso-btn-confianza.btn-easy', componentes), /background:\s*var\(--exito\)/);
  assert.match(regla('.anki-mant-msg.ok', index), /color:\s*var\(--exito\)/);
});

test('el resumen del bloque de diez preguntas usa los acentos azules de marca', () => {
  const icono = regla('.repaso-bloque-resumen .repaso-final-icono', componentes);
  const etiqueta = regla('.repaso-bloque-encabezado > .badge', componentes);
  const puntuacion = regla('.repaso-bloque-puntuacion', componentes);

  assert.match(icono, /background:\s*var\(--primario-fondo\)/);
  assert.match(icono, /color:\s*var\(--primario\)/);
  assert.match(etiqueta, /background:\s*var\(--primario-fondo\)/);
  assert.match(etiqueta, /color:\s*var\(--primario\)/);
  assert.match(puntuacion, /color:\s*var\(--primario\)/);
});
