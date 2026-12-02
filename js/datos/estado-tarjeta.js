/**
 * @module
 * @remarks
 * Define el estado mutable de la tarjeta activa durante una sesión de repaso.
 */

/**
 * Estado de la tarjeta actual del repaso.
 * @typedef {Object} EstadoTarjeta
 * @property {string|null} claveActual Clave de la tarjeta activa.
 * @property {*} pregActual Pregunta asociada a la tarjeta activa.
 * @property {number} numOpciones Número de opciones de la pregunta.
 * @property {number} bloqueoHasta Instante hasta el que se bloquean acciones rápidas.
 * @property {number} correctaVisual Índice visible de la respuesta correcta.
 * @property {number|null} inicioTarjeta Instante de inicio del cronómetro.
 * @property {number} tiempoActual Tiempo de respuesta congelado, en segundos.
 * @property {string} nivelSugerido Nivel de confianza sugerido.
 * @property {boolean} aciertoActual Si la respuesta actual fue correcta.
 * @property {number[]} ordenVisual Orden de las opciones en pantalla.
 * @property {number} seleccionVisual Índice de la opción seleccionada en pantalla.
 * @property {number} rachaPrevia Racha antes de responder esta tarjeta.
 * @property {number} rachaMaxPrevia Racha máxima antes de responder esta tarjeta.
 * @property {number[]} tiemposPrevios Tiempos de respuesta anteriores de la sesión.
 * @property {boolean} primeraVezActual Si esta tarjeta se responde por primera vez.
 * @property {number|null} pausaCorreccion Instante en que se abrió la corrección.
 */

/**
 * Crea el estado de tarjeta con los valores iniciales del repaso.
 * @returns {EstadoTarjeta}
 */
export function nuevoEstadoTarjeta() {
  return {
    claveActual: null,
    pregActual: null,
    numOpciones: 0,
    bloqueoHasta: 0,
    correctaVisual: -1,
    inicioTarjeta: null,
    tiempoActual: 0,
    nivelSugerido: '',
    aciertoActual: false,
    ordenVisual: [],
    seleccionVisual: -1,
    rachaPrevia: 0,
    rachaMaxPrevia: 0,
    tiemposPrevios: [],
    primeraVezActual: false,
    pausaCorreccion: null
  };
}
