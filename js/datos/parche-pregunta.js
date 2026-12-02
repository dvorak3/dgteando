/**
 * @module parche-pregunta
 * @remarks Valida y normaliza correcciones de preguntas sin dependencias externas.
 */

/**
 * @typedef {Object} ParchePregunta
 * @property {number} testId
 * @property {number} preguntaIdx
 * @property {string} enunciado
 * @property {string[]} opciones
 * @property {number} correcta
 * @property {boolean} esNueva
 * @property {string} explicacion
 * @property {string} nota
 * @property {string} imagen
 * @property {string} imagenStoragePath
 * @property {string} creadoEn
 * @property {string} actualizadoEn
 * @property {boolean} sincronizado
 */

/**
 * Valida y normaliza una corrección procedente del almacenamiento local o remoto.
 * @param {*} crudo Datos sin validar.
 * @returns {ParchePregunta|null} Parche normalizado o null si el contenido es inválido.
 */
function normalizarParchePregunta(crudo) {
  if (!crudo || typeof crudo !== "object") return null;
  /**
   * Convierte un valor textual a cadena recortada o a cadena vacía.
   * @param {*} valor Valor que se normaliza.
   * @returns {string} Texto limpio.
   */
  const texto = (valor) => (typeof valor === "string" ? valor.trim() : "");
  const enunciado = texto(crudo.enunciado);
  const opciones = Array.isArray(crudo.opciones) ? crudo.opciones.map(texto) : [];
  const { correcta, testId, preguntaIdx } = crudo;

  if (!enunciado || opciones.length < 2 || opciones.length > 3 || opciones.some((opcion) => !opcion)) return null;
  if (!Number.isInteger(correcta) || correcta < 0 || correcta >= opciones.length) return null;
  if (!Number.isInteger(testId) || testId < 1 || !Number.isInteger(preguntaIdx) || preguntaIdx < 0) return null;

  return {
    testId,
    preguntaIdx,
    enunciado,
    opciones,
    correcta,
    esNueva: crudo.esNueva === true,
    explicacion: texto(crudo.explicacion),
    nota: texto(crudo.nota),
    imagen: texto(crudo.imagen),
    imagenStoragePath: texto(crudo.imagenStoragePath),
    creadoEn: typeof crudo.creadoEn === "string" ? crudo.creadoEn : "",
    actualizadoEn: typeof crudo.actualizadoEn === "string" ? crudo.actualizadoEn : "",
    sincronizado: crudo.sincronizado === true
  };
}

export { normalizarParchePregunta };
