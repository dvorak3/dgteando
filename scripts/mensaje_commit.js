/**
 * @module
 * @remarks
 * Construye mensajes de commit descriptivos para las preguntas aplicadas.
 */
'use strict';

/**
 * @typedef {Object} CambioPregunta
 * @property {number} testId Número del test.
 * @property {number} preguntaIdx Índice de la pregunta, empezando en cero.
 * @property {string} enunciado Enunciado que queda guardado.
 * @property {boolean} esNueva Indica si la pregunta se añadió al test.
 * @property {string} [tema] Tema de la pregunta nueva.
 */

/**
 * Construye un mensaje de commit que identifica cada pregunta aplicada.
 * @param {CambioPregunta[]} cambios Preguntas modificadas o añadidas.
 * @returns {string} Asunto y detalle del commit.
 */
export function crearMensajeCommit(cambios) {
  if (!Array.isArray(cambios) || cambios.length === 0) {
    throw new Error('Se necesita al menos un cambio para crear el mensaje del commit.');
  }

  const primero = cambios[0];
  const test = String(primero.testId).padStart(3, '0');
  const asunto = cambios.length > 1
    ? `Actualizar ${cambios.length} preguntas en tests`
    : primero.esNueva
      ? `Añadir pregunta al test ${test} sobre ${primero.tema}`
      : `Corregir pregunta ${primero.preguntaIdx + 1} del test ${test}`;
  const detalles = cambios.map((cambio) => {
    const idTest = String(cambio.testId).padStart(3, '0');
    const pregunta = `«${cambio.enunciado}»`;
    return cambio.esNueva
      ? `- Añadida al test ${idTest} (tema: ${cambio.tema}): ${pregunta}`
      : `- Corregida en el test ${idTest}, pregunta ${cambio.preguntaIdx + 1}: ${pregunta}`;
  });

  return `${asunto}\n\n${detalles.join('\n')}`;
}
