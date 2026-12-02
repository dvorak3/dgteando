import assert from 'node:assert/strict';
import test from 'node:test';
import { barajarEnSitio } from '../js/motor/azar.js';
import { calcularMediana, calcularReferencia } from '../js/motor/examen.js';

test('calcula la mediana preservando el orden de entrada', () => {
  const vacios = [];
  const unitario = [9];
  const impar = [7, 1, 5];
  const par = [8, 2, 4, 6];

  assert.equal(calcularMediana(vacios), 0);
  assert.equal(calcularMediana(unitario), 9);
  assert.equal(calcularMediana(impar), 5);
  assert.equal(calcularMediana(par), 5);
  assert.deepEqual(impar, [7, 1, 5]);
});

test('calcula referencia inicial, histórica y basada en la mediana de sesión', () => {
  assert.deepEqual(calcularReferencia([], undefined), {
    real: false, medianaHoy: 10, hist: false, esperado: 10
  });
  assert.deepEqual(calcularReferencia([4, 8], 20), {
    real: false, medianaHoy: 10, hist: true, esperado: 16.5
  });
  assert.deepEqual(calcularReferencia([9, 3, 6], undefined), {
    real: true, medianaHoy: 6, hist: false, esperado: 6
  });
  assert.deepEqual(calcularReferencia([1, 9, 5, 3], 12), {
    real: true, medianaHoy: 4, hist: true, esperado: 9.200000000000001
  });
});

test('baraja in situ con Fisher–Yates y azar determinista', () => {
  const azarConstante = () => 0.25;
  const vacio = [];
  const unitario = [7];
  const valores = [0, 1, 2, 3, 4];

  assert.equal(barajarEnSitio(vacio, azarConstante), vacio);
  assert.deepEqual(vacio, []);
  assert.deepEqual(barajarEnSitio(unitario, azarConstante), [7]);
  assert.equal(barajarEnSitio(valores, azarConstante), valores);
  assert.deepEqual(valores, [3, 2, 0, 4, 1]);
});
