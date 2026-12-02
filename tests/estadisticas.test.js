import assert from 'node:assert/strict';
import test from 'node:test';
import { SIN_CATEGORIA, estadisticasPorCategoria, categoriasDebiles } from '../js/motor/estadisticas.js';
import { rachaEstudio } from '../js/motor/racha.js';

const tarjetasDePrueba = {
  senales_1: { categoria: 'Señales', fallos: 2, aciertosSeguidos: 2, madurez: 'joven' },
  senales_2: { categoria: 'Señales', fallos: 0, aciertosSeguidos: 4, madurez: 'madura' },
  normativa: { categoria: 'Normativa', fallos: 3, aciertosSeguidos: 0, madurez: 'joven' },
  sin_categoria: { fallos: 4, aciertosSeguidos: 1, madurez: 'joven' }
};

test('estadisticasPorCategoria agrupa varias categorías y acumula tasas', () => {
  assert.deepEqual(estadisticasPorCategoria(tarjetasDePrueba), {
    Señales: { categoria: 'Señales', tarjetas: 2, fallos: 2, revisiones: 8, tasaFallo: 0.25 },
    Normativa: { categoria: 'Normativa', tarjetas: 1, fallos: 3, revisiones: 3, tasaFallo: 1 },
    [SIN_CATEGORIA]: { categoria: SIN_CATEGORIA, tarjetas: 1, fallos: 4, revisiones: 5, tasaFallo: 0.8 }
  });
});

test('estadisticasPorCategoria asigna SIN_CATEGORIA a tarjetas sin categoría', () => {
  assert.deepEqual(estadisticasPorCategoria([{ fallos: 1, aciertosSeguidos: 2, madurez: 'joven' }]), {
    [SIN_CATEGORIA]: { categoria: SIN_CATEGORIA, tarjetas: 1, fallos: 1, revisiones: 3, tasaFallo: 1 / 3 }
  });
});

test('estadisticasPorCategoria devuelve un mapa vacío si no hay tarjetas', () => {
  assert.deepEqual(estadisticasPorCategoria({}), {});
});

test('categoriasDebiles ordena por tasa de fallos y excluye SIN_CATEGORIA', () => {
  assert.deepEqual(categoriasDebiles(tarjetasDePrueba), [
    { categoria: 'Normativa', tarjetas: 1, fallos: 3, revisiones: 3, tasaFallo: 1 },
    { categoria: 'Señales', tarjetas: 2, fallos: 2, revisiones: 8, tasaFallo: 0.25 }
  ]);
});

test('categoriasDebiles respeta mínimo de revisiones y cantidad máxima', () => {
  assert.deepEqual(categoriasDebiles(tarjetasDePrueba, 1, 4), [
    { categoria: 'Señales', tarjetas: 2, fallos: 2, revisiones: 8, tasaFallo: 0.25 }
  ]);
});

test('categoriasDebiles no devuelve resultados si el mapa está vacío', () => {
  assert.deepEqual(categoriasDebiles({}), []);
});

test('rachaEstudio cuenta actividad de hoy', () => {
  assert.deepEqual(rachaEstudio({ test_1: { ultimo: '02/12/2026' } }, '2026-12-02'), { dias: 1, practicoHoy: true });
});

test('rachaEstudio conserva la racha iniciada ayer', () => {
  assert.deepEqual(rachaEstudio({ test_1: { ultimo: '01/12/2026' } }, '2026-12-02'), { dias: 1, practicoHoy: false });
});

test('rachaEstudio no conserva una actividad de hace tres días', () => {
  assert.deepEqual(rachaEstudio({ test_1: { ultimo: '29/11/2026' } }, '2026-12-02'), { dias: 0, practicoHoy: false });
});

test('rachaEstudio devuelve cero sin actividad', () => {
  assert.deepEqual(rachaEstudio({}, '2026-12-02'), { dias: 0, practicoHoy: false });
});
