import assert from 'node:assert/strict';
import test from 'node:test';
import { calcularProgresoCalificarTarjetaAnki } from '../js/motor/srs.js';
import { calcularProgresoRegistrarFallosEnMazo } from '../js/motor/mazo.js';
import { calcularSiguienteEstadoFsrs } from '../js/infra/fsrs.js';
import {
  calcularProgresoActualizarResultadoTest,
  calcularProgresoGuardarResultadoTest
} from '../js/motor/resultados.js';

const HOY = '2026-12-02';
const DIAS_EXAMEN = 8;

function sinProgramacionFsrs(progreso) {
  const normalizado = JSON.parse(JSON.stringify(progreso));
  Object.values(normalizado._tarjetas || {}).forEach((tarjeta) => {
    [
      'intervaloDias',
      'proximaRevision',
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
      'last_review'
    ].forEach((campo) => delete tarjeta[campo]);
  });
  return normalizado;
}

function assertResultadoDeReferencia(actual, referencia) {
  assert.deepStrictEqual(sinProgramacionFsrs(actual), sinProgramacionFsrs(JSON.parse(referencia)));
}

function assertProgresoJSON(actual, esperado) {
  assert.deepStrictEqual(sinProgramacionFsrs(actual), sinProgramacionFsrs(JSON.parse(esperado)));
}

function entradaCalificacion(extra = {}) {
  return {
    antes: 1,
    _tarjetas: {
      '070_01': {
        testId: 70,
        preguntaIdx: 0,
        madurez: 'joven',
        fallos: 2,
        aciertosSeguidos: 1,
        intervaloDias: 2,
        proximaRevision: '2026-12-04',
        introducida: '2026-11-28',
        ...extra
      }
    }
  };
}

function ejecutarCalificacion(entrada, nivel, tiempo, acierto) {
  const original = structuredClone(entrada);
  const actual = calcularProgresoCalificarTarjetaAnki(
    entrada,
    '070_01',
    nivel,
    tiempo,
    acierto,
    DIAS_EXAMEN,
    HOY,
    null,
    null,
    calcularSiguienteEstadoFsrs
  );
  assert.deepStrictEqual(entrada, original);
  return actual;
}

test('calificar tarjeta conserva orden y estadísticas al actualizar el tiempo medio', () => {
  const entrada = entradaCalificacion({
    revisiones: 3,
    nTiempos: 2,
    tiempoMedioSeg: 3,
    mejorTiempoSeg: 2
  });
  const esperado = '{"antes":1,"_tarjetas":{"070_01":{"testId":70,"preguntaIdx":0,"madurez":"joven","fallos":2,"aciertosSeguidos":2,"intervaloDias":2,"proximaRevision":"2026-12-04","introducida":"2026-11-28","revisiones":4,"nTiempos":3,"tiempoMedioSeg":2.8,"mejorTiempoSeg":2,"ultimaRevision":"2026-12-02","ultimoTiempoSeg":2.4}}}';
  assertResultadoDeReferencia(ejecutarCalificacion(entrada, 'medium', '2.36', true), esperado);
});

test('calificar again sin tiempo conserva las estadísticas previas', () => {
  const entrada = entradaCalificacion({ revisiones: 4, tiempoMedioSeg: 0 });
  const esperado = '{"antes":1,"_tarjetas":{"070_01":{"testId":70,"preguntaIdx":0,"madurez":"aprendiendo","fallos":3,"aciertosSeguidos":0,"intervaloDias":0,"proximaRevision":"2026-12-02","introducida":"2026-11-28","revisiones":5,"tiempoMedioSeg":0,"ultimaRevision":"2026-12-02"}}}';
  assertResultadoDeReferencia(ejecutarCalificacion(entrada, 'again', null, false), esperado);
});

test('calificar easy ignora tiempos inválidos y registra el intervalo', () => {
  const entrada = entradaCalificacion({ madurez: 'madura', aciertosSeguidos: 5, revisiones: 6 });
  const esperado = '{"antes":1,"_tarjetas":{"070_01":{"testId":70,"preguntaIdx":0,"madurez":"madura","fallos":2,"aciertosSeguidos":7,"intervaloDias":4,"proximaRevision":"2026-12-06","introducida":"2026-11-28","revisiones":7,"ultimaRevision":"2026-12-02"}}}';
  assertResultadoDeReferencia(ejecutarCalificacion(entrada, 'easy', -1, false), esperado);
});

test('calificar hard usa el respaldo de tiempos cronometrados antiguos', () => {
  const entrada = entradaCalificacion({ revisiones: 0, tiempoMedioSeg: 2, mejorTiempoSeg: 1 });
  const esperado = '{"antes":1,"_tarjetas":{"070_01":{"testId":70,"preguntaIdx":0,"madurez":"joven","fallos":2,"aciertosSeguidos":1,"intervaloDias":1,"proximaRevision":"2026-12-03","introducida":"2026-11-28","revisiones":1,"tiempoMedioSeg":2,"mejorTiempoSeg":1,"ultimaRevision":"2026-12-02","ultimoTiempoSeg":2,"nTiempos":1}}}';
  assertResultadoDeReferencia(ejecutarCalificacion(entrada, 'hard', 2, undefined), esperado);
});

function ejecutarRegistro(entrada, testId, indices, preguntas, categorias) {
  const original = structuredClone(entrada);
  const actual = calcularProgresoRegistrarFallosEnMazo(
    entrada,
    testId,
    indices,
    preguntas,
    HOY,
    DIAS_EXAMEN,
    categorias,
    calcularSiguienteEstadoFsrs
  );
  assert.deepStrictEqual(entrada, original);
  return actual;
}

test('registrar fallos sin índices devuelve el progreso intacto', () => {
  const entrada = { existente: 1 };
  const esperado = '{"existente":1}';
  const actual = ejecutarRegistro(entrada, 70, [], null, {});
  assert.notStrictEqual(actual, entrada);
  assertProgresoJSON(actual, esperado);
});

test('registrar fallos crea tarjetas categorizadas en el orden original', () => {
  const entrada = { marca: true };
  const esperado = '{"marca":true,"_tarjetas":{"070_01":{"testId":70,"preguntaIdx":0,"madurez":"aprendiendo","fallos":1,"aciertosSeguidos":0,"intervaloDias":0,"proximaRevision":"2026-12-02","categoria":"Velocidad","introducida":"2026-12-02","ultimaRevision":"2026-12-02"},"070_03":{"testId":70,"preguntaIdx":2,"madurez":"aprendiendo","fallos":1,"aciertosSeguidos":0,"intervaloDias":0,"proximaRevision":"2026-12-02","categoria":"Señales","introducida":"2026-12-02","ultimaRevision":"2026-12-02"}}}';
  const actual = ejecutarRegistro(
    entrada,
    70,
    [0, 2],
    [{ texto: 'pregunta' }, null, { texto: 'otra' }],
    { 0: 'Velocidad', 2: 'Señales' }
  );
  assertProgresoJSON(actual, esperado);
});

test('registrar fallos completa la categoría ausente de una tarjeta existente', () => {
  const entrada = {
    _tarjetas: {
      '070_01': {
        testId: 70,
        preguntaIdx: 0,
        madurez: 'joven',
        fallos: 2,
        aciertosSeguidos: 1,
        intervaloDias: 2,
        proximaRevision: '2026-12-04',
        introducida: '2026-11-28',
        categoria: undefined
      }
    }
  };
  const esperado = '{"_tarjetas":{"070_01":{"testId":70,"preguntaIdx":0,"madurez":"aprendiendo","fallos":3,"aciertosSeguidos":0,"intervaloDias":0,"proximaRevision":"2026-12-02","introducida":"2026-11-28","categoria":"Velocidad","ultimaRevision":"2026-12-02"}}}';
  const actual = ejecutarRegistro(entrada, 70, [0], [{ texto: 'pregunta' }], { 0: 'Velocidad' });
  assertProgresoJSON(actual, esperado);
});

test('registrar fallos conserva la categoría ya guardada', () => {
  const entrada = {
    _tarjetas: {
      '070_01': {
        testId: 70,
        preguntaIdx: 0,
        madurez: 'joven',
        fallos: 2,
        aciertosSeguidos: 1,
        intervaloDias: 2,
        proximaRevision: '2026-12-04',
        introducida: '2026-11-28',
        categoria: 'Original'
      }
    }
  };
  const esperado = '{"_tarjetas":{"070_01":{"testId":70,"preguntaIdx":0,"madurez":"aprendiendo","fallos":3,"aciertosSeguidos":0,"intervaloDias":0,"proximaRevision":"2026-12-02","introducida":"2026-11-28","categoria":"Original","ultimaRevision":"2026-12-02"}}}';
  const actual = ejecutarRegistro(entrada, 70, [0], [{ texto: 'pregunta' }], { 0: 'Velocidad' });
  assertProgresoJSON(actual, esperado);
});

function ejecutarResultado(entrada, claveTest, aciertos, fallos, total, indices, preguntas, categorias, fechaActividad = '02/12/2026') {
  const original = structuredClone(entrada);
  const actual = calcularProgresoGuardarResultadoTest(
    entrada,
    claveTest,
    aciertos,
    fallos,
    total,
    indices,
    preguntas,
    HOY,
    DIAS_EXAMEN,
    categorias,
    calcularSiguienteEstadoFsrs,
    fechaActividad
  );
  assert.deepStrictEqual(entrada, original);
  return actual;
}

test('guardar resultado añade el primer intento sin reordenar otros datos', () => {
  const entrada = { _meta: { fechaExamen: '2026-12-10' } };
  const esperado = '{"_meta":{"fechaExamen":"2026-12-10"},"test_070":{"intentos":1,"aciertos":25,"fallos":5,"total":30,"ultimo":"02/12/2026","historial":[{"fecha":"02/12/2026","fallos":5}]}}';
  const actual = ejecutarResultado(entrada, 'test_070', 25, 5, 30, null, null, {});
  assertProgresoJSON(actual, esperado);
});

test('guardar resultado convierte el historial antiguo en una entrada compatible', () => {
  const entrada = {
    test_070: {
      intentos: 2,
      aciertos: 20,
      fallos: 10,
      total: 30,
      ultimo: '01/12/2026'
    }
  };
  const esperado = '{"test_070":{"intentos":3,"aciertos":21,"fallos":9,"total":30,"ultimo":"02/12/2026","historial":[{"fecha":"01/12/2026","fallos":10},{"fecha":"02/12/2026","fallos":9}]}}';
  const actual = ejecutarResultado(entrada, 'test_070', 21, 9, 30, null, null, {});
  assertProgresoJSON(actual, esperado);
});

test('guardar resultado registra fallos del test usando la misma fecha', () => {
  const entrada = {
    test_070: {
      intentos: 1,
      historial: [{ fecha: '01/12/2026', fallos: 2 }]
    },
    _tarjetas: {}
  };
  const esperado = '{"test_070":{"intentos":2,"aciertos":28,"fallos":2,"total":30,"ultimo":"02/12/2026","historial":[{"fecha":"01/12/2026","fallos":2},{"fecha":"02/12/2026","fallos":2}]},"_tarjetas":{"070_02":{"testId":70,"preguntaIdx":1,"madurez":"aprendiendo","fallos":1,"aciertosSeguidos":0,"intervaloDias":0,"proximaRevision":"2026-12-02","categoria":"Velocidad","introducida":"2026-12-02","ultimaRevision":"2026-12-02"}}}';
  const actual = ejecutarResultado(
    entrada,
    'test_070',
    28,
    2,
    30,
    [1],
    [null, { categoria: 'Velocidad', texto: 'señal' }],
    { 1: 'Velocidad' }
  );
  assertProgresoJSON(actual, esperado);
});

test('guardar resultado con clave no numérica no registra fallos en el mazo', () => {
  const entrada = { test_foo: { intentos: 1, historial: [] } };
  const esperado = '{"test_foo":{"intentos":2,"aciertos":1,"fallos":2,"total":3,"ultimo":"02/12/2026","historial":[{"fecha":"02/12/2026","fallos":2}]}}';
  const actual = ejecutarResultado(
    entrada,
    'test_foo',
    1,
    2,
    3,
    [0],
    [{ categoria: 'Velocidad', texto: 'luz' }],
    { 0: 'Velocidad' }
  );
  assertProgresoJSON(actual, esperado);
});

test('guardar resultados mantiene la misma forma con o sin historial previo', () => {
  const sinHistorial = ejecutarResultado(
    {}, 'test_070', 25, 5, 30, null, null, {}
  );
  const conHistorial = ejecutarResultado(
    { test_070: { intentos: 1, historial: [{ fecha: '01/12/2026', fallos: 4 }] } },
    'test_070', 25, 5, 30, null, null, {}
  );

  assert.deepStrictEqual(
    Object.keys(sinHistorial.test_070),
    Object.keys(conHistorial.test_070)
  );
});

test('actualizar resultado corrige el último intento sin duplicarlo y registra los nuevos fallos Anki', () => {
  const entrada = {
    test_070: {
      intentos: 2,
      aciertos: 29,
      fallos: 1,
      total: 30,
      ultimo: '02/12/2026',
      historial: [
        { fecha: '01/12/2026', fallos: 4 },
        { fecha: '02/12/2026', fallos: 1 }
      ]
    }
  };
  const original = structuredClone(entrada);
  const actual = calcularProgresoActualizarResultadoTest(
    entrada,
    'test_070',
    28,
    2,
    30,
    [1, 4],
    [null, { categoria: 'Velocidad' }, null, null, { categoria: 'Señales' }],
    HOY,
    DIAS_EXAMEN,
    { 1: 'Velocidad', 4: 'Señales' },
    calcularSiguienteEstadoFsrs
  );

  assert.equal(actual.test_070.intentos, 2);
  assert.equal(actual.test_070.aciertos, 28);
  assert.equal(actual.test_070.fallos, 2);
  assert.deepStrictEqual(actual.test_070.historial, [
    { fecha: '01/12/2026', fallos: 4 },
    { fecha: '02/12/2026', fallos: 2 }
  ]);
  assert.equal(actual._tarjetas['070_02'].madurez, 'aprendiendo');
  assert.equal(actual._tarjetas['070_05'].madurez, 'aprendiendo');
  assert.deepStrictEqual(entrada, original);
});
