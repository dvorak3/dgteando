import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aplicarParcheAPregunta,
  aplicarParchesATest,
  normalizarImagen
} from '../js/motor/parches.js';

test('aplica una corrección y conserva los campos opcionales sin valor', () => {
  const pregunta = {
    texto: 'old',
    opciones: ['x'],
    explicacion: 'old',
    imagen: 'old',
    _imagenStoragePath: 'old',
    correcta_detectada: 1
  };
  const opciones = ['a', 'b'];

  const resultado = aplicarParcheAPregunta(pregunta, {
    enunciado: 'new',
    opciones,
    correcta: 1,
    explicacion: '',
    imagen: '',
    imagenStoragePath: ''
  });

  assert.equal(resultado, pregunta);
  assert.deepEqual(pregunta, {
    texto: 'new',
    opciones: ['a', 'b'],
    imagen: 'old',
    _imagenStoragePath: 'old',
    correcta: 1,
    corregida: true
  });
  assert.notEqual(pregunta.opciones, opciones);
  assert.equal(aplicarParcheAPregunta(null, { enunciado: 'x' }), null);
});

test('aplica parches pendientes, respeta los sincronizados distintos y agrega preguntas nuevas', () => {
  const data = {
    preguntas: [
      { texto: 'remote', opciones: ['a'], correcta: 0 },
      { texto: 'synced old', opciones: ['x'], correcta: 0 }
    ]
  };
  const parches = {
    one: { testId: 7, preguntaIdx: 0, enunciado: 'local', opciones: ['b'], correcta: 0, esNueva: false },
    two: { testId: 7, preguntaIdx: 1, enunciado: 'synced new', opciones: ['y'], correcta: 1, esNueva: false, sincronizado: true },
    three: {
      testId: 7,
      preguntaIdx: 2,
      enunciado: 'added',
      opciones: ['c', 'd'],
      correcta: 1,
      esNueva: true,
      explicacion: 'why',
      imagen: '../img.png',
      imagenStoragePath: 'store/path'
    }
  };

  const resultado = aplicarParchesATest(7, data, parches);

  assert.equal(resultado, data);
  assert.deepEqual(data.preguntas, [
    { texto: 'local', opciones: ['b'], correcta: 0, corregida: true },
    { texto: 'synced old', opciones: ['x'], correcta: 0 },
    {
      id: '007_03',
      texto: 'added',
      opciones: ['c', 'd'],
      correcta: 1,
      corregida: true,
      _localNueva: true,
      explicacion: 'why',
      imagen: '../img.png',
      _imagenStoragePath: 'store/path'
    }
  ]);
  assert.equal(aplicarParchesATest(7, { invalid: true }, parches).invalid, true);
});

test('aplica un parche sincronizado cuando coincide con el JSON remoto', () => {
  const pregunta = { texto: 'same', opciones: ['a'], correcta: 0 };
  const data = [pregunta];

  aplicarParchesATest(7, data, {
    one: {
      testId: 7,
      preguntaIdx: 0,
      enunciado: 'same',
      opciones: ['a'],
      correcta: 0,
      sincronizado: true,
      esNueva: false
    }
  });

  assert.deepEqual(pregunta, { texto: 'same', opciones: ['a'], correcta: 0, corregida: true });
});

test('normaliza rutas de imagen heredadas', () => {
  assert.equal(normalizarImagen('../img/foto.png'), 'img/foto.png');
  assert.equal(normalizarImagen('foto.png'), 'foto.png');
  assert.equal(normalizarImagen(42), '42');
  assert.equal(normalizarImagen(0), '');
});
