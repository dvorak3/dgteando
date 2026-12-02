import assert from 'node:assert/strict';
import test from 'node:test';
import {
  diasEntreISO,
  fechaISOLocal,
  formatearFechaActividad,
  hoyISO,
  sumarDiasISO
} from '../js/motor/fechas.js';

test('formatea fechas locales como DD/MM/AAAA', () => {
  assert.equal(formatearFechaActividad(new Date(2026, 0, 5)), '05/01/2026');
});

test('formatea correctamente fin de año', () => {
  assert.equal(formatearFechaActividad(new Date(2026, 11, 31)), '31/12/2026');
});

test('formatea correctamente el día bisiesto', () => {
  assert.equal(formatearFechaActividad(new Date(2024, 1, 29)), '29/02/2024');
});

test('suma días de calendario entre años y años bisiestos', () => {
  assert.equal(sumarDiasISO('2026-12-31', 1), '2027-01-01');
  assert.equal(sumarDiasISO('2024-02-28', 2), '2024-03-01');
  assert.equal(sumarDiasISO('2026-03-01', -1), '2026-02-28');
});

test('calcula diferencias de días con signo y sin efecto del cambio horario', () => {
  assert.equal(diasEntreISO('2026-12-01', '2026-12-10'), 9);
  assert.equal(diasEntreISO('2026-12-10', '2026-12-01'), -9);
  assert.equal(diasEntreISO('2026-03-28', '2026-03-30'), 2);
});

test('formatea fechas locales como ISO', () => {
  assert.equal(fechaISOLocal(new Date(2026, 0, 5)), '2026-01-05');
});

test('obtiene la fecha de la fecha proporcionada', () => {
  assert.equal(hoyISO(new Date(2026, 11, 2)), '2026-12-02');
});
