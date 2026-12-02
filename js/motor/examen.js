/**
 * @module
 * @remarks Utilidades puras para calcular medianas y referencias de tiempo del examen.
 */

/**
 * Calcula la mediana de una colección numérica sin modificarla.
 * @param {number[]} valores Valores de entrada.
 * @returns {number} Mediana o cero si no hay valores.
 */
export function calcularMediana(valores) {
  if (!valores.length) return 0;
  const orden = [...valores].sort((a, b) => a - b);
  const mitad = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[mitad] : (orden[mitad - 1] + orden[mitad]) / 2;
}

/**
 * Combina el historial de la tarjeta con el ritmo reciente de la sesión.
 * @param {number[]} tiemposPrevios Tiempos de respuesta anteriores de esta sesión.
 * @param {number} tiempoMedioTarjeta Media histórica de la tarjeta, si existe.
 * @returns {{real: boolean, medianaHoy: number, hist: boolean, esperado: number}} Referencia calculada.
 */
export function calcularReferencia(tiemposPrevios, tiempoMedioTarjeta) {
  const real = tiemposPrevios.length >= 3;
  const medianaHoy = real ? calcularMediana(tiemposPrevios) : 10;
  const hist = Number(tiempoMedioTarjeta) > 0;
  const esperado = hist ? (0.65 * Number(tiempoMedioTarjeta)) + (0.35 * medianaHoy) : medianaHoy;
  return { real, medianaHoy, hist, esperado };
}
