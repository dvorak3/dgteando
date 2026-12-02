/**
 * @module
 * @remarks Utilidades puras para leer preguntas de los datos de tests.
 */

/**
 * @typedef {Object} PreguntaDatos Pregunta de un archivo data/test_XXX.json.
 * @property {string} [texto] Enunciado.
 * @property {string[]} [opciones] Respuestas disponibles.
 * @property {number} [correcta] Índice de la respuesta válida.
 * @property {string} [categoria] Categoría explícita.
 * @property {string} [imagen] Ruta de imagen.
 */

/**
 * Extrae el array de preguntas tanto de JSON en array como de objetos con propiedad preguntas.
 * @param {*} data JSON decodificado del test.
 * @returns {PreguntaDatos[]|null} Preguntas del test o null si la forma no es válida.
 */
function preguntasDeDatosTest(data) {
  if (Array.isArray(data)) return data;
  return data && Array.isArray(data.preguntas) ? data.preguntas : null;
}

export { preguntasDeDatosTest };
