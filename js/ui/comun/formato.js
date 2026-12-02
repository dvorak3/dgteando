/**
 * @module
 * @remarks Utilidades puras para formatear y validar valores de presentación.
 */

/**
 * Formatea el número de veces que se ha realizado un test.
 * @param {number} n Número de intentos.
 * @returns {string} Número con su unidad, o un guion si no hay intentos.
 */
export function formatearVeces(n) {
  if (!n || n <= 0) return '-';
  return n === 1 ? '1 vez' : `${n} veces`;
}

/**
 * Convierte una fecha ISO `AAAA-MM-DD` a una fecha abreviada en español.
 * @param {string} fechaISO Fecha con formato ISO.
 * @returns {string} Fecha formateada; si el formato no es válido, devuelve la entrada.
 */
export function formatearFechaEspanol(fechaISO) {
  const partes = fechaISO.split('-');
  if (partes.length !== 3) return fechaISO;
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const anio = partes[0];
  const mesIdx = parseInt(partes[1], 10) - 1;
  const dia = parseInt(partes[2], 10);
  return `${dia} ${meses[mesIdx] || partes[1]} ${anio}`;
}

/**
 * Valida y convierte un valor en un entero positivo dentro del rango admitido.
 * @param {string|number} valor Valor que se desea convertir.
 * @returns {number|null} Entero entre 1 y 999, o `null` si no es válido.
 */
export function enteroPositivo(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : null;
}
