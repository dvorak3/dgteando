import assert from 'node:assert/strict';
import test from 'node:test';
import * as puente from '../js/categorias.js';
import * as motor from '../js/motor/categorias.js';

test('normalizarTextoDGT conserva los resultados actuales', () => {
  assert.deepEqual([
    puente.normalizarTextoDGT('Árbol y SEÑALES'),
    puente.normalizarTextoDGT('  LUCES DE CRUCE  '),
    puente.normalizarTextoDGT(''),
    puente.normalizarTextoDGT(null),
    puente.normalizarTextoDGT(undefined),
    puente.normalizarTextoDGT('XyZ_   45')
  ], [
    'arbol y senales',
    ' luz corta ',
    '',
    '',
    '',
    'xyz_ 45'
  ]);
});

test('normalizarCategoriaDGT conserva los resultados actuales', () => {
  assert.deepEqual([
    puente.normalizarCategoriaDGT('Velocidád'),
    puente.normalizarCategoriaDGT('  SEÑALES Y MARCAS VIALES  '),
    puente.normalizarCategoriaDGT(''),
    puente.normalizarCategoriaDGT(null),
    puente.normalizarCategoriaDGT(undefined),
    puente.normalizarCategoriaDGT('Categoría desconocida')
  ], [
    'velocidad',
    'senales y marcas viales',
    '',
    '',
    '',
    'categoria desconocida'
  ]);
});

test('obtenerTemaDGT conserva los resultados actuales', () => {
  assert.deepEqual([
    puente.obtenerTemaDGT('senales'),
    puente.obtenerTemaDGT('velocidad'),
    puente.obtenerTemaDGT('prioridad-cruces'),
    puente.obtenerTemaDGT('otras-normas'),
    puente.obtenerTemaDGT('desconocido'),
    puente.obtenerTemaDGT('')
  ], [
    {
      id: 'senales',
      titulo: 'Señales',
      descripcion: 'Señales verticales, marcas viales, agentes y semáforos.',
      categoriaMatch: 'señales',
      activo: true
    },
    {
      id: 'velocidad',
      titulo: 'Velocidad',
      descripcion: 'Límites, distancias de seguridad y conducción a distintas velocidades.',
      categoriaMatch: 'velocidad',
      activo: true
    },
    {
      id: 'prioridad-cruces',
      titulo: 'Prioridad y cruces',
      descripcion: 'Prioridades de paso, intersecciones, glorietas y pasos a nivel.',
      categoriaMatch: 'prioridad y cruces',
      activo: true
    },
    {
      id: 'otras-normas',
      titulo: 'Otras normas',
      descripcion: 'Otras normas y preguntas generales de circulación.',
      categoriaMatch: 'otras normas',
      activo: true
    },
    undefined,
    undefined
  ]);
});

test('clasificarCategoriaDGT conserva los resultados actuales', () => {
  assert.deepEqual([
    puente.clasificarCategoriaDGT('¿Qué indican las señales de tráfico?'),
    puente.clasificarCategoriaDGT('¿Cuál es la velocidad máxima?'),
    puente.clasificarCategoriaDGT('¿Qué documentación hay que llevar?'),
    puente.clasificarCategoriaDGT('', null, null),
    puente.clasificarCategoriaDGT('Pregunta desconocida sin coincidencias xyz'),
    puente.clasificarCategoriaDGT('Ignora enunciado', '  Categoría explícita  ', ['velocidad'])
  ], [
    'Señales y marcas viales',
    'Velocidad',
    'Documentación y normativa',
    'Otras normas',
    'Otras normas',
    'Categoría explícita'
  ]);
});

test('obtenerCategoriasDGT conserva el orden actual', () => {
  assert.deepEqual(puente.obtenerCategoriasDGT(), [
    'Señales y marcas viales',
    'Velocidad',
    'Prioridad y cruces',
    'Maniobras',
    'Alumbrado y visibilidad',
    'Alcohol, drogas y fatiga',
    'Seguridad y sistemas',
    'Accidentes y primeros auxilios',
    'Documentación y normativa',
    'Mecánica y mantenimiento',
    'Otras normas'
  ]);
});

test('los catálogos exportados conservan sus datos actuales', () => {
  assert.equal(puente.CATEGORIA_POR_DEFECTO, 'Otras normas');
  assert.deepEqual(puente.CATEGORIAS_DGT.map(({ nombre, patrones }) => [nombre, patrones.length]), [
    ['Señales y marcas viales', 15],
    ['Velocidad', 8],
    ['Prioridad y cruces', 13],
    ['Maniobras', 17],
    ['Alumbrado y visibilidad', 16],
    ['Alcohol, drogas y fatiga', 14],
    ['Seguridad y sistemas', 23],
    ['Accidentes y primeros auxilios', 19],
    ['Documentación y normativa', 26],
    ['Mecánica y mantenimiento', 26]
  ]);
  assert.deepEqual(puente.TEMAS_DGT, [
    {
      id: 'senales',
      titulo: 'Señales',
      descripcion: 'Señales verticales, marcas viales, agentes y semáforos.',
      categoriaMatch: 'señales',
      activo: true
    },
    {
      id: 'velocidad',
      titulo: 'Velocidad',
      descripcion: 'Límites, distancias de seguridad y conducción a distintas velocidades.',
      categoriaMatch: 'velocidad',
      activo: true
    },
    {
      id: 'prioridad-cruces',
      titulo: 'Prioridad y cruces',
      descripcion: 'Prioridades de paso, intersecciones, glorietas y pasos a nivel.',
      categoriaMatch: 'prioridad y cruces',
      activo: true
    },
    {
      id: 'maniobras',
      titulo: 'Maniobras',
      descripcion: 'Adelantamientos, cambios de dirección, estacionamiento e incorporaciones.',
      categoriaMatch: 'maniobras',
      activo: true
    },
    {
      id: 'alumbrado-visibilidad',
      titulo: 'Alumbrado y visibilidad',
      descripcion: 'Luces, visibilidad, condiciones meteorológicas y conducción nocturna.',
      categoriaMatch: 'alumbrado y visibilidad',
      activo: true
    },
    {
      id: 'alcohol-drogas-fatiga',
      titulo: 'Alcohol, drogas y fatiga',
      descripcion: 'Efectos del alcohol, las drogas, los medicamentos y el cansancio.',
      categoriaMatch: 'alcohol, drogas y fatiga',
      activo: true
    },
    {
      id: 'seguridad-sistemas',
      titulo: 'Seguridad y sistemas',
      descripcion: 'Seguridad activa y pasiva, cinturón, casco y sistemas de asistencia.',
      categoriaMatch: 'seguridad y sistemas',
      activo: true
    },
    {
      id: 'accidentes-primeros-auxilios',
      titulo: 'Accidentes y primeros auxilios',
      descripcion: 'Actuación en accidentes, señalización de emergencias y primeros auxilios.',
      categoriaMatch: 'accidentes y primeros auxilios',
      activo: true
    },
    {
      id: 'documentacion-normativa',
      titulo: 'Documentación y normativa',
      descripcion: 'Permisos, documentación del vehículo, normativa y sanciones.',
      categoriaMatch: 'documentación y normativa',
      activo: true
    },
    {
      id: 'mecanica-mantenimiento',
      titulo: 'Mecánica y mantenimiento',
      descripcion: 'Elementos del vehículo, mantenimiento, neumáticos y averías.',
      categoriaMatch: 'mecánica y mantenimiento',
      activo: true
    },
    {
      id: 'otras-normas',
      titulo: 'Otras normas',
      descripcion: 'Otras normas y preguntas generales de circulación.',
      categoriaMatch: 'otras normas',
      activo: true
    }
  ]);
});

test('el puente reexporta los mismos nombres y valores que el motor', () => {
  assert.deepEqual(Object.keys(puente).sort(), Object.keys(motor).sort());
  for (const nombre of Object.keys(motor)) {
    assert.strictEqual(puente[nombre], motor[nombre]);
  }
});
