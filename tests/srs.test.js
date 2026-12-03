import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calcularProgresoCalificarTarjetaAnki,
  calcularNuevoEstadoTarjeta,
  elegirIntervaloDiaFacil,
  intervaloPorConfianza,
  limitesFuzzReview,
  normalizarTiempoSeg,
  revisionesDeTarjeta
} from '../js/motor/srs.js';
import { crearAzarSembrado } from '../js/motor/azar.js';

const HOY = '2026-12-02';

function assertTarjetaJSON(actual, esperado) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), esperado);
}

test('normalizarTiempoSeg rechaza valores ausentes y negativos', () => {
  assert.equal(normalizarTiempoSeg(null), null);
  assert.equal(normalizarTiempoSeg(undefined), null);
  assert.equal(normalizarTiempoSeg(-1), null);
});

test('normalizarTiempoSeg convierte y redondea a una décima', () => {
  assert.equal(normalizarTiempoSeg('1.26'), 1.3);
});

test('normalizarTiempoSeg limita los valores al tope de estadísticas', () => {
  assert.equal(normalizarTiempoSeg(75), 60);
});

test('revisionesDeTarjeta respeta revisiones almacenadas y como mínimo los fallos', () => {
  assert.equal(revisionesDeTarjeta({
    revisiones: 2,
    fallos: 4,
    aciertosSeguidos: 9,
    madurez: 'madura'
  }), 4);
});

test('revisionesDeTarjeta estima revisiones a partir de fallos y aciertos seguidos', () => {
  assert.equal(revisionesDeTarjeta({ fallos: 2, aciertosSeguidos: 3, madurez: 'joven' }), 5);
});

test('revisionesDeTarjeta asigna una revisión mínima a una tarjeta existente', () => {
  assert.equal(revisionesDeTarjeta({ fallos: 0, aciertosSeguidos: 0, madurez: 'madura' }), 1);
});

test('revisionesDeTarjeta no inventa revisiones para una tarjeta nueva', () => {
  assert.equal(revisionesDeTarjeta({ fallos: 0, aciertosSeguidos: 0, madurez: 'nueva' }), 0);
});

test('intervalo medium near exam', () => {
  assert.equal(intervaloPorConfianza('medium', 2), 2);
});

test('intervalo medium far from exam', () => {
  assert.equal(intervaloPorConfianza('medium', 9), 3);
});

test('intervalo easy near exam', () => {
  assert.equal(intervaloPorConfianza('easy', 4), 3);
});

test('intervalo easy far from exam', () => {
  assert.equal(intervaloPorConfianza('easy', 20), 5);
});

test('intervalo again is zero', () => {
  assert.equal(intervaloPorConfianza('again', 20), 0);
});

test('fuzz de Review aplica los rangos estándar y no mueve intervalos de uno o dos días', () => {
  assert.deepEqual(limitesFuzzReview(1), { min_ivl: 1, max_ivl: 1 });
  assert.deepEqual(limitesFuzzReview(2), { min_ivl: 2, max_ivl: 2 });
  assert.deepEqual(limitesFuzzReview(3), { min_ivl: 2, max_ivl: 4 });
  assert.deepEqual(limitesFuzzReview(17), { min_ivl: 14, max_ivl: 20 });
});

test('fuzz limita el máximo al intervalo disponible antes del examen', () => {
  assert.deepEqual(limitesFuzzReview(5, 1, 3), { min_ivl: 2, max_ivl: 3 });
  assert.deepEqual(limitesFuzzReview(5, 1, 5), { min_ivl: 4, max_ivl: 5 });
});

test('días mínimos se omiten si hay alternativas y la carga pondera los días restantes', () => {
  const tarjetas = {
    actual: { madurez: 'madura', proximaRevision: '2026-12-04' },
    review: { madurez: 'madura', proximaRevision: '2026-12-04' },
    learning: { madurez: 'aprendiendo', proximaRevision: '2026-12-04' },
    nueva: { madurez: 'nueva', proximaRevision: '2026-12-04' }
  };
  const diasFaciles = ['normal', 'normal', 'normal', 'normal', 'normal', 'minimo', 'suave'];

  assert.equal(
    elegirIntervaloDiaFacil(2, 4, HOY, diasFaciles, tarjetas, 'actual', () => 0.3),
    2
  );
});

test('un día suave pesa la mitad que un día normal', () => {
  const diasFaciles = ['normal', 'normal', 'normal', 'normal', 'suave', 'minimo', 'normal'];
  assert.equal(
    elegirIntervaloDiaFacil(2, 4, HOY, diasFaciles, {}, 'actual', () => 0.4),
    4
  );
});

test('si todos los días candidatos son mínimos, elige el de menor carga', () => {
  const tarjetas = {
    'review-a': { madurez: 'madura', proximaRevision: '2026-12-04' },
    'review-b': { madurez: 'joven', proximaRevision: '2026-12-04' },
    'review-c': { madurez: 'madura', proximaRevision: '2026-12-05' }
  };

  assert.equal(
    elegirIntervaloDiaFacil(2, 4, HOY, Array(7).fill('minimo'), tarjetas, 'actual', () => 0.5),
    4
  );
});

test('la fuente de azar sembrada es reproducible para previsualizar y guardar el mismo intervalo', () => {
  const primera = crearAzarSembrado('007_01|4|2026-12-02|easy');
  const segunda = crearAzarSembrado('007_01|4|2026-12-02|easy');
  assert.deepEqual(Array.from({ length: 4 }, primera), Array.from({ length: 4 }, segunda));
});

test('programa Review en día fácil sin alterar estabilidad ni dificultad FSRS', () => {
  const tarjeta = {
    testId: 7,
    preguntaIdx: 0,
    madurez: 'madura',
    fallos: 2,
    aciertosSeguidos: 4,
    intervaloDias: 5,
    estabilidad: 8.5,
    dificultad: 6.2,
    proximaRevision: HOY,
    revisiones: 4
  };
  const progreso = { _tarjetas: { '007_01': tarjeta } };
  const config = { diasFaciles: ['normal', 'normal', 'normal', 'normal', 'minimo', 'suave', 'normal'] };
  const nuevoProgreso = calcularProgresoCalificarTarjetaAnki(
    progreso, '007_01', 'medium', null, true, 30, HOY, config, () => 0.99
  );
  const actualizada = nuevoProgreso._tarjetas['007_01'];

  assert.equal(actualizada.intervaloDias, 4);
  assert.equal(actualizada.proximaRevision, '2026-12-06');
  assert.equal(actualizada.estabilidad, tarjeta.estabilidad);
  assert.equal(actualizada.dificultad, tarjeta.dificultad);
  assert.deepEqual(progreso._tarjetas['007_01'], tarjeta);
});

test('no aplica días fáciles a tarjetas en aprendizaje y nunca supera la fecha de examen', () => {
  const tarjeta = {
    testId: 7,
    preguntaIdx: 0,
    madurez: 'aprendiendo',
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 1,
    proximaRevision: HOY
  };
  const contexto = {
    diasFaciles: Array(7).fill('minimo'),
    tarjetas: { '007_01': tarjeta },
    clave: '007_01',
    azar: () => 0.99
  };
  const aprendizaje = calcularNuevoEstadoTarjeta(tarjeta, 'easy', 30, HOY, contexto);
  assert.equal(aprendizaje.intervaloDias, 5);
  assert.equal(aprendizaje.proximaRevision, '2026-12-07');

  const review = { ...tarjeta, madurez: 'madura', aciertosSeguidos: 4 };
  const hastaExamen = calcularNuevoEstadoTarjeta(
    review,
    'easy',
    4,
    HOY,
    { ...contexto, tarjetas: { '007_01': review } }
  );
  assert.equal(hastaExamen.intervaloDias, 4);
  assert.equal(hastaExamen.proximaRevision, '2026-12-06');
});

test('a new card failure is scheduled for today', () => {
  assertTarjetaJSON(
    calcularNuevoEstadoTarjeta(
      { madurez: 'nueva', fallos: 0, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: '2026-12-02' },
      'again',
      3,
      '2026-12-02'
    ),
    {
      madurez: 'aprendiendo',
      fallos: 1,
      aciertosSeguidos: 0,
      intervaloDias: 0,
      proximaRevision: '2026-12-02',
      introducida: '2026-12-02',
      ultimaRevision: '2026-12-02'
    }
  );
});

test('a new card hard success gets one day', () => {
  assertTarjetaJSON(
    calcularNuevoEstadoTarjeta(
      { madurez: 'nueva', fallos: 0, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: '2026-12-02' },
      'hard',
      3,
      '2026-12-02'
    ),
    {
      madurez: 'aprendiendo',
      fallos: 0,
      aciertosSeguidos: 1,
      intervaloDias: 1,
      proximaRevision: '2026-12-03',
      introducida: '2026-12-02',
      ultimaRevision: '2026-12-02'
    }
  );
});

test('a young card medium success is capped by a near exam', () => {
  assertTarjetaJSON(
    calcularNuevoEstadoTarjeta(
      { madurez: 'joven', fallos: 1, aciertosSeguidos: 1, intervaloDias: 1, proximaRevision: '2026-12-02', introducida: '2026-12-01' },
      'medium',
      1,
      '2026-12-02'
    ),
    {
      madurez: 'joven',
      fallos: 1,
      aciertosSeguidos: 2,
      intervaloDias: 1,
      proximaRevision: '2026-12-03',
      introducida: '2026-12-01',
      ultimaRevision: '2026-12-02'
    }
  );
});

test('a mature card medium success uses the far-exam interval', () => {
  assertTarjetaJSON(
    calcularNuevoEstadoTarjeta(
      { madurez: 'madura', fallos: 2, aciertosSeguidos: 4, intervaloDias: 5, proximaRevision: '2026-12-02', introducida: '2026-11-01' },
      'medium',
      30,
      '2026-12-02'
    ),
    {
      madurez: 'joven',
      fallos: 2,
      aciertosSeguidos: 5,
      intervaloDias: 3,
      proximaRevision: '2026-12-05',
      introducida: '2026-11-01',
      ultimaRevision: '2026-12-02'
    }
  );
});

test('a mature card easy success remains mature', () => {
  assertTarjetaJSON(
    calcularNuevoEstadoTarjeta(
      { madurez: 'madura', fallos: 2, aciertosSeguidos: 4, intervaloDias: 5, proximaRevision: '2026-12-02', introducida: '2026-11-01' },
      'easy',
      30,
      '2026-12-02'
    ),
    {
      madurez: 'madura',
      fallos: 2,
      aciertosSeguidos: 6,
      intervaloDias: 5,
      proximaRevision: '2026-12-07',
      introducida: '2026-11-01',
      ultimaRevision: '2026-12-02'
    }
  );
});

test('calificar devuelve la misma forma con y sin tiempo medido', () => {
  const tarjeta = {
    testId: 7,
    preguntaIdx: 0,
    madurez: 'nueva',
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    proximaRevision: '2026-12-02'
  };
  const progreso = { _tarjetas: { '007_01': tarjeta } };
  const conTiempo = calcularProgresoCalificarTarjetaAnki(
    progreso, '007_01', 'easy', 2, true, 8, '2026-12-02'
  );
  const sinTiempo = calcularProgresoCalificarTarjetaAnki(
    progreso, '007_01', 'easy', null, true, 8, '2026-12-02'
  );

  assert.deepStrictEqual(
    Object.keys(conTiempo._tarjetas['007_01']),
    Object.keys(sinTiempo._tarjetas['007_01'])
  );
});
