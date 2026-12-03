/**
 * @module
 * @remarks Adaptador de infraestructura entre el dominio y ts-fsrs.
 */

import { fsrs, generatorParameters, Rating, State } from "ts-fsrs";

const CALIFICACION_FSRS = {
  again: Rating.Again,
  hard: Rating.Hard,
  medium: Rating.Good,
  easy: Rating.Easy
};
const NOMBRE_ESTADO_FSRS = {
  [State.New]: "New",
  [State.Learning]: "Learning",
  [State.Review]: "Review",
  [State.Relearning]: "Relearning"
};

/**
 * Calcula una transición del scheduler oficial con fuzz desactivado.
 * @param {Object<string, *>} tarjeta Estado de FSRS ya normalizado.
 * @param {Date} ahora Fecha de respuesta.
 * @param {'again'|'hard'|'medium'|'easy'} nivel Calificación de la aplicación.
 * @param {number} requestRetention Retención deseada entre 0 y 1.
 * @returns {Object<string, *>} Estado FSRS resultante.
 */
function calcularSiguienteEstadoFsrs(tarjeta, ahora, nivel, requestRetention) {
  const rating = CALIFICACION_FSRS[nivel];
  if (rating === undefined) throw new Error(`Nivel de confianza no válido: ${nivel}`);
  if (!Number.isFinite(requestRetention) || requestRetention <= 0 || requestRetention > 1) {
    throw new Error("La retención deseada de FSRS debe estar entre 0 y 1.");
  }

  const scheduler = fsrs(generatorParameters({
    request_retention: requestRetention,
    enable_fuzz: false
  }));
  const resultado = scheduler.next(tarjeta, ahora, rating).card;
  return {
    ...resultado,
    state: NOMBRE_ESTADO_FSRS[resultado.state]
  };
}

export { calcularSiguienteEstadoFsrs };
