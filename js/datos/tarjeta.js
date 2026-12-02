/**
 * @module tarjeta
 * @remarks Construye identificadores estables para tarjetas Anki.
 */

// Clave de tarjeta: "070_04" = test 70, pregunta nº 4 (preguntaIdx 3)
/**
 * Construye la clave estable de una tarjeta a partir de sus índices.
 * @param {number|string} testId Identificador del test.
 * @param {number} preguntaIdx Índice de pregunta desde cero.
 * @returns {string} Clave normalizada, por ejemplo 070_04.
 */
function claveTarjeta(testId, preguntaIdx) {
  return `${String(testId).padStart(3, "0")}_${String(preguntaIdx + 1).padStart(2, "0")}`;
}

export { claveTarjeta };
