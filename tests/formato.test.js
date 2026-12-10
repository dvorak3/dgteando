import assert from 'node:assert/strict';
import test from 'node:test';
import {
  etiquetaIntervalo,
  enteroPositivo,
  fechaCortaISO,
  formatearFechaEspanol,
  formatearVeces,
  fmtDuracionAprox,
  fmtSeg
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

test('formatea tiempos en segundos con una cifra decimal', () => {
  assert.equal(fmtSeg(0), '0.0s');
  assert.equal(fmtSeg(1.26), '1.3s');
  assert.equal(fmtSeg(60), '60.0s');
});

test('formatea duraciones estimadas en minutos aproximados', () => {
  assert.equal(fmtDuracionAprox(45), '~1 min');
  assert.equal(fmtDuracionAprox(89), '~1 min');
  assert.equal(fmtDuracionAprox(90), '~2 min');
});

test('formatea fechas ISO como fecha breve en español', () => {
  assert.equal(fechaCortaISO('2026-01-05'), 'lun, 5 ene');
  assert.equal(fechaCortaISO('2026-12-31'), 'jue, 31 dic');
});

test('convierte niveles e intervalos en etiquetas localizadas', () => {
  assert.equal(etiquetaIntervalo('again', 3), 'Hoy');
  assert.equal(etiquetaIntervalo('hard', 1), '1 día');
  assert.equal(etiquetaIntervalo('easy', 4), '4 días');
  assert.equal(etiquetaIntervalo('easy', 0), 'Hoy');
});
