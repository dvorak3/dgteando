/**
 * @module
 * @remarks Adaptador de infraestructura entre el dominio y ts-fsrs.
 */

import {
  Rating,
  dateChrono,
  defineScheduler,
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerStatsMiddleware
} from "ts-fsrs";
import {
  FSRS5Model,
  FSRS5_DEFAULT_WEIGHTS
} from "ts-fsrs/models/fsrs-5";

const CALIFICACION_FSRS = {
  again: Rating.Again,
  hard: Rating.Hard,
  medium: Rating.Good,
  easy: Rating.Easy
};
const NOMBRE_ESTADO_FSRS = [
  "New",
  "Learning",
  "Review",
  "Relearning"
];
// ts-fsrs accepts only new/learning/review as scheduleStatus; state still preserves Relearning.
const ESTADO_SCHEDULER = ["new", "learning", "review", "learning"];

const scheduler = defineScheduler({
  model: FSRS5Model,
  chrono: dateChrono
})
  .use(schedulerDesiredRetentionMiddleware)
  .use(schedulerLearningStepsMiddleware)
  .use(schedulerScheduledDaysMiddleware)
  .use(schedulerFuzzingMiddleware)
  .use(schedulerMaximumIntervalMiddleware)
  .use(schedulerMonotonicIntervalMiddleware)
  .use(schedulerStatsMiddleware)
  .create({
    config: {
      weights: FSRS5_DEFAULT_WEIGHTS,
      desiredRetention: 0.9,
      enableShortTerm: true,
      fractionalDays: false,
      enableFuzz: false,
      maximumInterval: 36500,
      learningSteps: ["1m", "10m"],
      relearningSteps: ["10m"],
      graduatingInterval: 1
    }
  });

/**
 * Normaliza una fecha de tarjeta a Date sin aceptar fechas inválidas.
 * @param {*} valor Fecha Date o texto ISO guardado en el progreso.
 * @param {?Date} respaldo Fecha usada si el valor no es válido.
 * @returns {?Date} Fecha válida o el respaldo.
 */
function fechaScheduler(valor, respaldo) {
  if (valor instanceof Date && Number.isFinite(valor.getTime())) return valor;
  if (typeof valor === "string") {
    const texto = /^\d{4}-\d{2}-\d{2}$/.test(valor)
      ? `${valor}T12:00:00.000Z`
      : valor;
    const fecha = new Date(texto);
    if (Number.isFinite(fecha.getTime())) return fecha;
  }
  return respaldo;
}

/**
 * Convierte una tarjeta de dominio al esquema de entrada del scheduler ts-fsrs.
 * @param {Object<string, *>} tarjeta Estado normalizado del dominio.
 * @param {Date} ahora Fecha usada como respaldo para una fecha de vencimiento ausente.
 * @returns {Object<string, *>} Estado de tarjeta con los campos que consume ts-fsrs.
 */
function tarjetaScheduler(tarjeta, ahora) {
  const estado = typeof tarjeta.state === "string"
    ? Math.max(0, ["New", "Learning", "Review", "Relearning"].indexOf(tarjeta.state))
    : Number.isFinite(tarjeta.state) ? Number(tarjeta.state) : 0;
  const estadoValido = Number.isInteger(estado) && estado >= 0 && estado <= 3 ? estado : 0;
  const due = fechaScheduler(tarjeta.due, ahora);
  const lastReview = fechaScheduler(tarjeta.last_review, null);
  const testId = Number(tarjeta.testId);
  const preguntaIdx = Number(tarjeta.preguntaIdx);
  const cardId = Number.isFinite(testId) && Number.isFinite(preguntaIdx)
    ? `${String(testId).padStart(3, "0")}_${String(preguntaIdx + 1).padStart(2, "0")}`
    : typeof tarjeta.cardId === "string" ? tarjeta.cardId : "unknown";

  return {
    stability: Number.isFinite(tarjeta.stability) ? tarjeta.stability : 0,
    difficulty: Number.isFinite(tarjeta.difficulty) ? tarjeta.difficulty : 0,
    state: estadoValido,
    scheduleStatus: ESTADO_SCHEDULER[estadoValido],
    dueAt: due,
    lastReviewAt: lastReview,
    cardId,
    reps: Number.isFinite(tarjeta.reps) ? tarjeta.reps : 0,
    lapses: Number.isFinite(tarjeta.lapses) ? tarjeta.lapses : 0,
    scheduledDays: Number.isFinite(tarjeta.scheduled_days) ? tarjeta.scheduled_days : 0,
    learningStep: Number.isFinite(tarjeta.learning_steps) ? tarjeta.learning_steps : 0
  };
}

/**
 * Calcula una transición del scheduler oficial con fuzz desactivado.
 * @param {Object<string, *>} tarjeta Estado de FSRS ya normalizado.
 * @param {Date} ahora Fecha de respuesta.
 * @param {'again'|'hard'|'medium'|'easy'} nivel Calificación de la aplicación.
 * @param {number} requestRetention Retención deseada entre 0 y 1.
 * @returns {Object<string, *>} Estado FSRS resultante, incluido el vencimiento exacto en dueAt.
 * @throws {Error} Si el nivel o la retención no son válidos, o ts-fsrs rechaza el estado de la tarjeta.
 * @remarks Mapea Medium a Rating.Good y adapta Relearning al scheduleStatus learning requerido por ts-fsrs.
 */
function calcularSiguienteEstadoFsrs(tarjeta, ahora, nivel, requestRetention) {
  const rating = CALIFICACION_FSRS[nivel];
  if (rating === undefined) throw new Error(`Nivel de confianza no válido: ${nivel}`);
  if (!Number.isFinite(requestRetention) || requestRetention <= 0 || requestRetention > 1) {
    throw new Error("La retención deseada de FSRS debe estar entre 0 y 1.");
  }

  scheduler.config.desiredRetention = {
    1: requestRetention,
    2: requestRetention,
    3: requestRetention,
    4: requestRetention
  };
  const resultado = scheduler.review({
    card: tarjetaScheduler(tarjeta, ahora),
    grade: rating,
    now: ahora
  }).card;
  if (!(resultado.dueAt instanceof Date) || !Number.isFinite(resultado.dueAt.getTime())) {
    throw new Error("FSRS no devolvió una fecha de vencimiento válida.");
  }
  return {
    stability: resultado.stability,
    difficulty: resultado.difficulty,
    elapsed_days: 0,
    scheduled_days: resultado.scheduledDays,
    reps: resultado.reps,
    lapses: resultado.lapses,
    learning_steps: resultado.learningStep,
    state: NOMBRE_ESTADO_FSRS[resultado.state] ?? "New",
    dueAt: resultado.dueAt.toISOString(),
    last_review: resultado.lastReviewAt instanceof Date
      ? resultado.lastReviewAt.toISOString().slice(0, 10)
      : undefined
  };
}

export { calcularSiguienteEstadoFsrs };
