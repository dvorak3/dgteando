import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enteroPositivo,
  formatearFechaEspanol,
  formatearVeces
} from '../js/ui/comun/formato.js';

test('formatea el número de intentos de un test', () => {
  assert.equal(formatearVeces(0), '-');
  assert.equal(formatearVeces(1), '1 vez');
  assert.equal(formatearVeces(3), '3 veces');
});

test('formatea una fecha ISO en español', () => {
  assert.equal(formatearFechaEspanol('2026-01-05'), '5 ene 2026');
  assert.equal(formatearFechaEspanol('2026-12-31'), '31 dic 2026');
  assert.equal(formatearFechaEspanol('sin-fecha'), 'sin-fecha');
});

test('valida enteros positivos entre 1 y 999', () => {
  assert.equal(enteroPositivo('1'), 1);
  assert.equal(enteroPositivo(999), 999);
  assert.equal(enteroPositivo('1000'), null);
});
