import assert from 'node:assert/strict';
import test from 'node:test';
import { nuevaSesionRepaso } from '../js/datos/sesion-repaso.js';

test('nuevaSesionRepaso inicializa todas las propiedades en orden estable', () => {
  const sesion = nuevaSesionRepaso();
  assert.deepEqual(Object.keys(sesion), [
    'pendientes',
    'siguientes',
    'total',
    'hechas',
    'numeroBloque',
    'respondidasBloque',
    'correctasBloque',
    'contadores',
    'repetidas',
    'racha',
    'rachaMax',
    'vistas',
    'comparables',
    'mejoradas'
  ]);
  assert.deepEqual(sesion, {
    pendientes: [],
    siguientes: [],
    total: 0,
    hechas: 0,
    numeroBloque: 1,
    respondidasBloque: 0,
    correctasBloque: 0,
    contadores: { hard: 0, medium: 0, easy: 0, again: 0 },
    repetidas: new Set(),
    racha: 0,
    rachaMax: 0,
    vistas: new Set(),
    comparables: new Set(),
    mejoradas: new Set()
  });
});

test('nuevaSesionRepaso no comparte colecciones mutables entre sesiones', () => {
  const primera = nuevaSesionRepaso();
  const segunda = nuevaSesionRepaso();
  primera.pendientes.push('tarjeta');
  primera.contadores.again++;
  primera.repetidas.add('tarjeta');
  primera.vistas.add('tarjeta');
  assert.deepEqual(segunda.pendientes, []);
  assert.equal(segunda.contadores.again, 0);
  assert.equal(segunda.repetidas.size, 0);
  assert.equal(segunda.vistas.size, 0);
});
