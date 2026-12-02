import assert from 'node:assert/strict';
import test from 'node:test';
import {
  elegirUltimaCorreccion,
  esPreguntaNueva,
  nombreImagen,
  validar
} from '../scripts/correcciones.js';

const filaValida = {
  test_id: 7,
  pregunta_idx: 0,
  pregunta_id: 'p1',
  enunciado: 'Texto',
  opciones: ['A', 'B'],
  correcta: 0
};

test('esPreguntaNueva reconoce la marca explícita', () => {
  assert.equal(esPreguntaNueva({ ...filaValida, es_nueva: true, pregunta_idx: 2 }, undefined, 2), true);
});

test('esPreguntaNueva reconoce una pregunta ausente al final', () => {
  assert.equal(esPreguntaNueva({ ...filaValida, pregunta_idx: 2 }, null, 2), true);
});

test('esPreguntaNueva no reconoce una pregunta ausente antes del final', () => {
  assert.equal(esPreguntaNueva({ ...filaValida, pregunta_idx: 1 }, undefined, 2), false);
});

test('esPreguntaNueva requiere que la marca explícita sea true', () => {
  assert.equal(esPreguntaNueva({ ...filaValida, es_nueva: 1, pregunta_idx: 2 }, {}, 2), false);
});

test('validar acepta una corrección válida para una pregunta existente', () => {
  assert.equal(validar({ ...filaValida }, { id: 'p1' }, 1), null);
});

test('validar acepta una pregunta nueva añadida al final', () => {
  assert.equal(validar({ ...filaValida, pregunta_idx: 2 }, undefined, 2), null);
});

test('validar rechaza un enunciado vacío', () => {
  assert.equal(validar({ ...filaValida, enunciado: '  ' }, { id: 'p1' }, 1), 'enunciado vacío');
});

test('validar rechaza una respuesta correcta fuera de rango', () => {
  assert.equal(validar({ ...filaValida, correcta: 2 }, { id: 'p1' }, 1), 'respuesta correcta fuera de rango');
});

test('nombreImagen usa relleno, índice de pregunta y hash estable para JPEG', () => {
  assert.equal(
    nombreImagen(7, 0, 'preguntas/a.jpg', 'image/jpeg'),
    'test_007_pregunta_1_b77e2744860d.jpg'
  );
});

test('nombreImagen conserva el tipo WebP y acepta IDs en formato string', () => {
  assert.equal(
    nombreImagen('2', 4, 'folder/imagen.webp', 'image/webp'),
    'test_002_pregunta_5_e909d19eb4ae.webp'
  );
});

test('nombreImagen conserva IDs de más de tres cifras y la extensión PNG', () => {
  assert.equal(
    nombreImagen(1234, 1, 'same/path.png', 'image/png'),
    'test_1234_pregunta_2_56d7ceac2d5d.png'
  );
});

test('elegirUltimaCorreccion agrupa IDs y elige la fecha más reciente', () => {
  const filas = [
    { id: 'old', pregunta_id: 'p1', updated_at: '2025-01-01' },
    { id: 'new', pregunta_id: 'p1', updated_at: '2025-02-01' },
    { id: 'other', pregunta_id: 'p2', updated_at: '2025-01-15' }
  ];
  assert.deepEqual(elegirUltimaCorreccion(filas), [
    { ganadora: filas[1], ids: ['new', 'old'] },
    { ganadora: filas[2], ids: ['other'] }
  ]);
});

test('elegirUltimaCorreccion conserva el primer elemento cuando las fechas empatan', () => {
  const filas = [
    { id: 'first', pregunta_id: 'p1', updated_at: '2025-01-01' },
    { id: 'tie', pregunta_id: 'p1', updated_at: '2025-01-01' }
  ];
  assert.deepEqual(elegirUltimaCorreccion(filas), [
    { ganadora: filas[0], ids: ['first', 'tie'] }
  ]);
});

test('elegirUltimaCorreccion devuelve una lista vacía sin filas', () => {
  assert.deepEqual(elegirUltimaCorreccion([]), []);
});
