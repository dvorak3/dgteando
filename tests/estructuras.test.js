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
  'stability',
  'difficulty',
  'elapsed_days',
  'scheduled_days',
  'reps',
  'lapses',
  'learning_steps',
  'state',
  'last_review',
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
    stability: 8.5,
    difficulty: 6.2,
    elapsed_days: 3,
    scheduled_days: 4,
    reps: 4,
    lapses: 1,
    learning_steps: 0,
    state: 'Review',
    last_review: '2026-12-02',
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

test('tarjetaDesdeJSON migra tarjetas nuevas antiguas a un estado FSRS New', () => {
  const tarjeta = {
    testId: 7,
    preguntaIdx: 2,
    madurez: 'nueva',
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    proximaRevision: '2026-12-02'
  };

  const normalizada = tarjetaDesdeJSON(tarjeta);
  assert.equal(normalizada.state, 'New');
  assert.equal(normalizada.stability, 0);
  assert.equal(normalizada.difficulty, 0);
  assert.equal(normalizada.reps, 0);
  assert.equal(normalizada.lapses, 0);
  assert.deepStrictEqual(Object.keys(normalizada), propiedadesTarjeta);
});

test('tarjetaDesdeJSON migra historial legado conservando intervalo y revisiones', () => {
  const normalizada = tarjetaDesdeJSON({
    testId: 7,
    preguntaIdx: 2,
    madurez: 'madura',
    fallos: 1,
    aciertosSeguidos: 2,
    intervaloDias: 12,
    proximaRevision: '2026-12-02',
    ultimaRevision: '2026-11-20',
    revisiones: 3
  });

  assert.equal(normalizada.stability, 12);
  assert.equal(normalizada.difficulty, 5);
  assert.equal(normalizada.scheduled_days, 12);
  assert.equal(normalizada.reps, 3);
  assert.equal(normalizada.lapses, 1);
  assert.equal(normalizada.state, 'Review');
  assert.equal(normalizada.last_review, '2026-11-20');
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
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0,
    learning_steps: 0,
    state: 'New',
    last_review: undefined,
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
