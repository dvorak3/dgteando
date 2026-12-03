import assert from 'node:assert/strict';
import test from 'node:test';
import { nuevaTarjeta, tarjetaDesdeJSON } from '../js/datos/tarjeta.js';
import { nuevoResultadoTest, resultadoTestDesdeJSON } from '../js/datos/resultado-test.js';

const propiedadesTarjeta = [
  'testId',
  'preguntaIdx',
  'madurez',
  'fallos',
  'aciertosSeguidos',
  'intervaloDias',
  'estabilidad',
  'dificultad',
  'proximaRevision',
  'categoria',
  'introducida',
  'ultimaRevision',
  'revisiones',
  'ultimoTiempoSeg',
  'tiempoMedioSeg',
  'nTiempos',
  'mejorTiempoSeg',
  'nota',
  'notaActualizadaEn'
];

test('tarjetaDesdeJSON conserva tarjetas completas al serializarlas', () => {
  const tarjeta = {
    testId: 7,
    preguntaIdx: 2,
    madurez: 'joven',
    fallos: 1,
    aciertosSeguidos: 3,
    intervaloDias: 4,
    estabilidad: 8.5,
    dificultad: 6.2,
    proximaRevision: '2026-12-06',
    categoria: 'Señales',
    introducida: '2026-11-29',
    ultimaRevision: '2026-12-02',
    revisiones: 4,
    ultimoTiempoSeg: 5.2,
    tiempoMedioSeg: 6.1,
    nTiempos: 5,
    mejorTiempoSeg: 3.8
  };

  assert.deepStrictEqual(JSON.parse(JSON.stringify(tarjetaDesdeJSON(tarjeta))), tarjeta);
});

test('tarjetaDesdeJSON conserva tarjetas antiguas sin campos opcionales', () => {
  const tarjeta = {
    testId: 7,
    preguntaIdx: 2,
    madurez: 'nueva',
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    proximaRevision: '2026-12-02'
  };

  assert.deepStrictEqual(JSON.parse(JSON.stringify(tarjetaDesdeJSON(tarjeta))), tarjeta);
  assert.deepStrictEqual(Object.keys(tarjetaDesdeJSON(tarjeta)), propiedadesTarjeta);
});

test('todas las tarjetas exponen las mismas propiedades en el mismo orden', () => {
  const primera = nuevaTarjeta(7, 0, '2026-12-02');
  const segunda = nuevaTarjeta(12, 3, '2026-12-03', 'Señales');

  assert.deepStrictEqual(Object.keys(primera), propiedadesTarjeta);
  assert.deepStrictEqual(Object.keys(segunda), propiedadesTarjeta);
  assert.deepStrictEqual(Object.keys(primera), Object.keys(segunda));
});

test('nuevaTarjeta usa los valores iniciales de crearTarjeta', () => {
  assert.deepStrictEqual(nuevaTarjeta('7', '2', '2026-12-02', null), {
    testId: 7,
    preguntaIdx: 2,
    madurez: 'nueva',
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    estabilidad: undefined,
    dificultad: undefined,
    proximaRevision: '2026-12-02',
    categoria: undefined,
    introducida: undefined,
    ultimaRevision: undefined,
    revisiones: undefined,
    ultimoTiempoSeg: undefined,
    tiempoMedioSeg: undefined,
    nTiempos: undefined,
    mejorTiempoSeg: undefined,
    nota: undefined,
    notaActualizadaEn: undefined
  });
});

test('nuevoResultadoTest crea un resultado vacío con historial', () => {
  assert.deepStrictEqual(nuevoResultadoTest(), {
    intentos: 0,
    aciertos: 0,
    fallos: 0,
    total: 0,
    ultimo: undefined,
    historial: []
  });
});

test('resultadoTestDesdeJSON conserva resultados con historial al serializarlos', () => {
  const resultado = {
    intentos: 3,
    aciertos: 27,
    fallos: 3,
    total: 30,
    ultimo: '02/12/2026',
    historial: [{ fecha: '02/12/2026', fallos: 3 }]
  };

  assert.deepStrictEqual(JSON.parse(JSON.stringify(resultadoTestDesdeJSON(resultado))), resultado);
});

test('resultadoTestDesdeJSON completa historial ausente en resultados antiguos', () => {
  const resultadoAntiguo = {
    intentos: 2,
    aciertos: 25,
    fallos: 5,
    total: 30,
    ultimo: '01/12/2026'
  };

  assert.deepStrictEqual(resultadoTestDesdeJSON(resultadoAntiguo), {
    ...resultadoAntiguo,
    historial: []
  });
});
