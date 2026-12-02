import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calcularNuevoEstadoTarjeta,
  intervaloPorConfianza
} from '../js/motor/srs.js';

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
  assert.deepEqual(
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
  assert.deepEqual(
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
  assert.deepEqual(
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
  assert.deepEqual(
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
  assert.deepEqual(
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
