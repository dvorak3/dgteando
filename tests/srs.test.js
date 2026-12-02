import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calcularProgresoCalificarTarjetaAnki,
  calcularNuevoEstadoTarjeta,
  intervaloPorConfianza,
  normalizarTiempoSeg,
  revisionesDeTarjeta
} from '../js/motor/srs.js';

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
