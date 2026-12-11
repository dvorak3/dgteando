import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calcularProgresoCalificarTarjetaAnki,
  calcularNuevoEstadoTarjeta,
  calcularRetencionHastaExamen,
  elegirIntervaloDiaFacil,
  limitesFuzzReview,
  normalizarTiempoSeg,
  revisionesDeTarjeta
} from '../js/motor/srs.js';
import { crearAzarSembrado } from '../js/motor/azar.js';
import { calcularSiguienteEstadoFsrs } from '../js/infra/fsrs.js';

const HOY = '2026-12-02';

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

test('FSRS sube linealmente la retención deseada durante los 30 días previos al examen', () => {
  assert.equal(calcularRetencionHastaExamen(0.9, 45), 0.9);
  assert.equal(calcularRetencionHastaExamen(0.9, 30), 0.9);
  assert.ok(Math.abs(calcularRetencionHastaExamen(0.9, 15) - (0.9 + (0.09 * 15 / 29))) < 1e-12);
  assert.equal(calcularRetencionHastaExamen(0.9, 1), 0.99);
  assert.equal(calcularRetencionHastaExamen(0.995, 1), 0.995);

  const tarjeta = {
    due: new Date(`${HOY}T12:00:00.000Z`),
    stability: 10,
    difficulty: 5,
    elapsed_days: 10,
    scheduled_days: 10,
    reps: 5,
    lapses: 0,
    learning_steps: 0,
    state: 'Review',
    last_review: new Date('2026-11-22T12:00:00.000Z')
  };
  const fechaHoy = new Date(`${HOY}T12:00:00.000Z`);
  const intervaloNormal = calcularSiguienteEstadoFsrs(
    tarjeta, fechaHoy, 'medium', calcularRetencionHastaExamen(0.9, 30)
  ).scheduled_days;
  const intervaloPreExamen = calcularSiguienteEstadoFsrs(
    tarjeta, fechaHoy, 'medium', calcularRetencionHastaExamen(0.9, 6)
  ).scheduled_days;
  assert.ok(intervaloPreExamen < intervaloNormal);
});

test('FSRS evoluciona estabilidad y dificultad al recordar y al olvidar', () => {
  const tarjeta = {
    testId: 7,
    preguntaIdx: 0,
    madurez: 'madura',
    fallos: 0,
    aciertosSeguidos: 4,
    intervaloDias: 10,
    estabilidad: 10,
    dificultad: 5,
    stability: 10,
    difficulty: 5,
    elapsed_days: 10,
    scheduled_days: 10,
    reps: 5,
    lapses: 0,
    learning_steps: 0,
    state: 'Review',
    last_review: '2026-11-22',
    proximaRevision: HOY,
    revisiones: 5
  };
  const progreso = { _tarjetas: { '007_01': tarjeta } };
  const acierto = calcularNuevoEstadoTarjeta(tarjeta, 'medium', 30, HOY, null, calcularSiguienteEstadoFsrs);
  const fallo = calcularNuevoEstadoTarjeta(tarjeta, 'again', 30, HOY, null, calcularSiguienteEstadoFsrs);

  assert.ok(acierto.stability > tarjeta.stability);
  assert.notEqual(acierto.difficulty, tarjeta.difficulty);
  assert.equal(acierto.elapsed_days, 0);
  assert.equal(acierto.last_review, HOY);
  assert.equal(fallo.state, 'Relearning');
  assert.equal(fallo.lapses, 1);
  assert.equal(fallo.fallos, 1);
  assert.ok(fallo.stability > 0);
  const recuperacion = calcularNuevoEstadoTarjeta(fallo, 'medium', 30, HOY, null, calcularSiguienteEstadoFsrs);
  assert.ok(Number.isFinite(recuperacion.intervaloDias));
  assert.deepEqual(progreso._tarjetas['007_01'], tarjeta);
});

test('las tarjetas nuevas comienzan FSRS en New y una respuesta Again las pone en Learning', () => {
  const ahora = new Date(`${HOY}T12:00:00.000Z`);
  const nueva = {
    madurez: 'nueva',
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    proximaRevision: HOY
  };
  const resultado = calcularNuevoEstadoTarjeta(
    nueva,
    'again',
    30,
    HOY,
    { ahora },
    calcularSiguienteEstadoFsrs
  );

  assert.equal(resultado.state, 'Learning');
  assert.equal(resultado.reps, 1);
  assert.equal(resultado.intervaloDias, 0);
  assert.equal(Date.parse(resultado.proximaRevision), ahora.getTime() + 60_000);
  assert.ok(resultado.stability > 0);
  assert.ok(resultado.difficulty >= 1 && resultado.difficulty <= 10);
});

test('no programa revisiones el día del examen ni después', () => {
  const tarjeta = {
    madurez: 'madura',
    fallos: 0,
    aciertosSeguidos: 4,
    intervaloDias: 10,
    estabilidad: 10,
    dificultad: 5,
    proximaRevision: HOY,
    ultimaRevision: '2026-11-22',
    revisiones: 5
  };

  const conSeisDias = calcularNuevoEstadoTarjeta(
    tarjeta, 'medium', 6, HOY, null, calcularSiguienteEstadoFsrs
  );
  assert.ok(conSeisDias.intervaloDias <= 5);
  assert.ok(conSeisDias.proximaRevision <= '2026-12-07');

  const examenManana = calcularNuevoEstadoTarjeta(
    tarjeta, 'medium', 1, HOY, null, calcularSiguienteEstadoFsrs
  );
  assert.equal(examenManana.intervaloDias, 0);
  assert.equal(examenManana.proximaRevision, HOY);
});

test('Días fáciles ajusta solo Reviews y respeta el tope de examen sin alterar S ni D', () => {
  const tarjeta = {
    madurez: 'madura',
    fallos: 0,
    aciertosSeguidos: 4,
    intervaloDias: 5,
    estabilidad: 8.5,
    dificultad: 6.2,
    proximaRevision: HOY,
    ultimaRevision: '2026-11-27',
    revisiones: 4
  };
  const contexto = {
    diasFaciles: Array(7).fill('minimo'),
    tarjetas: { actual: tarjeta },
    clave: 'actual',
    azar: () => 0.99
  };
  const base = calcularNuevoEstadoTarjeta(tarjeta, 'medium', 4, HOY, null, calcularSiguienteEstadoFsrs);
  const ajustada = calcularNuevoEstadoTarjeta(
    tarjeta, 'medium', 4, HOY, contexto, calcularSiguienteEstadoFsrs
  );

  assert.equal(ajustada.state, 'Review');
  assert.ok(ajustada.intervaloDias >= 1 && ajustada.intervaloDias <= 3);
  assert.equal(ajustada.scheduled_days, ajustada.intervaloDias);
  assert.equal(ajustada.proximaRevision, `2026-12-${String(2 + ajustada.intervaloDias).padStart(2, '0')}`);
  assert.equal(ajustada.stability, base.stability);
  assert.equal(ajustada.difficulty, base.difficulty);

  const aprendizaje = calcularNuevoEstadoTarjeta(
    { madurez: 'nueva', fallos: 0, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: HOY },
    'medium',
    30,
    HOY,
    contexto,
    calcularSiguienteEstadoFsrs
  );
  assert.equal(aprendizaje.state, 'Learning');
  assert.equal(aprendizaje.intervaloDias, 0);
});

test('previsualizar y calificar con la misma semilla producen los mismos valores FSRS y de intervalo', () => {
  const tarjeta = {
    madurez: 'madura',
    fallos: 1,
    aciertosSeguidos: 3,
    intervaloDias: 8,
    estabilidad: 10,
    dificultad: 5,
    proximaRevision: HOY,
    ultimaRevision: '2026-11-24',
    revisiones: 5
  };
  const progreso = { _tarjetas: { '007_01': tarjeta } };
  const config = { diasFaciles: Array(7).fill('normal') };
  const semilla = '007_01|5|2026-12-02|medium';
  const preview = calcularNuevoEstadoTarjeta(tarjeta, 'medium', 30, HOY, {
    diasFaciles: config.diasFaciles,
    tarjetas: progreso._tarjetas,
    clave: '007_01',
    azar: crearAzarSembrado(semilla)
  }, calcularSiguienteEstadoFsrs);
  const calificada = calcularProgresoCalificarTarjetaAnki(
    progreso,
    '007_01',
    'medium',
    null,
    true,
    30,
    HOY,
    config,
    crearAzarSembrado(semilla),
    calcularSiguienteEstadoFsrs
  )._tarjetas['007_01'];

  assert.equal(preview.intervaloDias, calificada.intervaloDias);
  assert.equal(preview.stability, calificada.stability);
  assert.equal(preview.difficulty, calificada.difficulty);
});
