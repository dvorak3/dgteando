/**
 * @module
 * @remarks
 * Funciones puras para validar y seleccionar correcciones de preguntas.
 */
'use strict';

/**
 * Fila de corrección pendiente de la tabla de flags.
 * @typedef {Object} FlagPregunta
 * @property {string} id Identificador de la fila.
 * @property {string} pregunta_id Identificador de la pregunta.
 * @property {number} test_id Identificador del test.
 * @property {number} pregunta_idx Índice de la pregunta en el JSON.
 * @property {string} enunciado Texto corregido de la pregunta.
 * @property {string[]} opciones Opciones corregidas.
 * @property {number} correcta Índice de la respuesta correcta.
 * @property {string} [explicacion] Explicación opcional de la respuesta.
 * @property {string} [nota] Nota opcional asociada a la corrección.
 * @property {boolean} [es_nueva] Indica si la fila añade una pregunta nueva.
 * @property {string} [imagen_storage_path] Ruta de la imagen en Storage.
 * @property {string} updated_at Fecha de última actualización.
 */

/**
 * Pregunta serializada en un archivo de test.
 * @typedef {Object} PreguntaJSON
 * @property {string} [id] Identificador de la pregunta.
 * @property {string} [texto] Enunciado de la pregunta.
 * @property {string[]} [opciones] Opciones de respuesta.
 * @property {number} [correcta] Índice de la respuesta correcta.
 * @property {string} [explicacion] Explicación de la respuesta.
 * @property {string} [imagen] Ruta relativa a la imagen de la pregunta.
 * @property {boolean} [corregida] Indica si la pregunta ha sido corregida.
 * @property {*} [correcta_detectada] Respuesta detectada previamente.
 */

/**
 * Corrección ganadora para una pregunta y los IDs de las filas agrupadas.
 * @typedef {Object} CorreccionAgrupada
 * @property {FlagPregunta} ganadora Corrección más reciente.
 * @property {string[]} ids IDs de todas las filas de esa pregunta.
 */

import crypto from 'node:crypto';

/**
 * Determina si la fila representa una pregunta nueva al final de la lista.
 * @param {FlagPregunta} fila Corrección que se evalúa.
 * @param {PreguntaJSON|undefined|null} pregunta Pregunta que ocupa el índice indicado.
 * @param {number} cantidadPreguntas Número actual de preguntas del test.
 * @returns {boolean} {@code true} si la fila corresponde a una pregunta nueva.
 */
export function esPreguntaNueva(fila, pregunta, cantidadPreguntas) {
  return fila.es_nueva === true || (!pregunta && fila.pregunta_idx === cantidadPreguntas);
}

/**
 * Valida una corrección y su destino, incluyendo el caso de preguntas nuevas.
 * @param {FlagPregunta} fila Corrección que se va a validar.
 * @param {PreguntaJSON|undefined|null} pregunta Pregunta en el índice indicado, si existe.
 * @param {number} cantidadPreguntas Número actual de preguntas del test.
 * @returns {string|null} Motivo de rechazo, o {@code null} si la fila es válida.
 */
export function validar(fila, pregunta, cantidadPreguntas) {
  if (esPreguntaNueva(fila, pregunta, cantidadPreguntas)) {
    const yaAplicada = pregunta && String(pregunta.id) === String(fila.pregunta_id);
    if (!yaAplicada && fila.pregunta_idx !== cantidadPreguntas) {
      return `la pregunta nueva debe añadirse al final (índice esperado ${cantidadPreguntas})`;
    }
  } else if (!pregunta) {
    return `la pregunta nº ${fila.pregunta_idx + 1} no existe en el JSON`;
  }
  if (typeof fila.enunciado !== 'string' || !fila.enunciado.trim()) return 'enunciado vacío';
  if (!Array.isArray(fila.opciones) || fila.opciones.length < 2 || fila.opciones.length > 3) {
    return 'debe haber 2 o 3 opciones';
  }
  if (fila.opciones.some((opcion) => typeof opcion !== 'string' || !opcion.trim())) {
    return 'hay opciones vacías';
  }
  if (!Number.isInteger(fila.correcta) || fila.correcta < 0 || fila.correcta >= fila.opciones.length) {
    return 'respuesta correcta fuera de rango';
  }
  if (!Number.isInteger(fila.test_id) || fila.test_id < 1
      || !Number.isInteger(fila.pregunta_idx) || fila.pregunta_idx < 0) {
    return 'identificador de test o índice no válido';
  }
  return null;
}

/**
 * Genera un nombre de archivo estable para la imagen de una pregunta.
 * @param {number|string} testId Identificador del test.
 * @param {number} preguntaIdx Índice de la pregunta.
 * @param {string} storagePath Ruta de origen de la imagen en Storage.
 * @param {string} tipo Tipo MIME de la imagen.
 * @returns {string} Nombre de archivo con extensión y hash de la ruta.
 */
export function nombreImagen(testId, preguntaIdx, storagePath, tipo) {
  const hash = crypto.createHash('sha256').update(storagePath).digest('hex').slice(0, 12);
  const extension = tipo === 'image/jpeg' ? 'jpg' : tipo.split('/')[1];
  return `test_${String(testId).padStart(3, '0')}_pregunta_${preguntaIdx + 1}_${hash}.${extension}`;
}

/**
 * Agrupa filas por pregunta y selecciona la corrección más reciente de cada grupo.
 * @param {FlagPregunta[]} filas Filas de correcciones pendientes.
 * @returns {CorreccionAgrupada[]} Correcciones ganadoras junto con todos sus IDs.
 */
export function elegirUltimaCorreccion(filas) {
  const porPregunta = new Map();
  for (const fila of filas) {
    if (!porPregunta.has(fila.pregunta_id)) porPregunta.set(fila.pregunta_id, []);
    porPregunta.get(fila.pregunta_id).push(fila);
  }
  return [...porPregunta.values()].map((grupo) => {
    grupo.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    return { ganadora: grupo[0], ids: grupo.map((fila) => fila.id) };
  });
}
