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

function hslDeHex(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map((parte) => parseInt(parte, 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;

  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }

  return { hue, saturation, lightness };
}

function hslDeVariable(nombre) {
  const coincidencia = valorVariable(nombre).match(
    /^hsl\(([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\)$/
  );
  assert.ok(coincidencia, `--${nombre} debe ser un color HSL`);
  return {
    hue: Number(coincidencia[1]),
    saturation: Number(coincidencia[2]) / 100,
    lightness: Number(coincidencia[3]) / 100
  };
}

function assertMismaSaturacionYLuminosidad(nombre, verdeOriginal) {
  const original = hslDeHex(verdeOriginal);
  const nuevo = hslDeVariable(nombre);
  assert.equal(nuevo.hue, 220);
  assert.ok(Math.abs(nuevo.saturation - original.saturation) < 1e-12);
  assert.ok(Math.abs(nuevo.lightness - original.lightness) < 1e-12);
}

function regla(selector, css) {
  const escapado = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const coincidencia = css.match(new RegExp(`${escapado}\\s*\\{([^}]*)\\}`));
  assert.ok(coincidencia, `No se encontró el selector ${selector}`);
  return coincidencia[1];
}

test('el primario azul conserva la saturación y luminosidad HSL de los verdes originales', () => {
  assertMismaSaturacionYLuminosidad('primario', '#15803d');
  assertMismaSaturacionYLuminosidad('primario-hover', '#166534');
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
