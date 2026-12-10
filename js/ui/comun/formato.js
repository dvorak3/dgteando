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

/**
 * Formatea segundos con una cifra decimal.
 * @param {number} s Tiempo en segundos.
 * @returns {string} Tiempo formateado con sufijo s.
 */
export function fmtSeg(s) {
  return `${(Math.round(s * 10) / 10).toFixed(1)}s`;
}

/**
 * Formatea una duración estimada en minutos aproximados.
 * @param {number} segundos Duración estimada en segundos.
 * @returns {string} Duración aproximada, con un mínimo de un minuto.
 */
export function fmtDuracionAprox(segundos) {
  return `~${Math.max(1, Math.round(segundos / 60))} min`;
}

/**
 * Formatea una fecha ISO (AAAA-MM-DD) como fecha breve en español.
 * @param {string} iso Fecha ISO.
 * @returns {string} Fecha localizada y abreviada.
 */
export function fechaCortaISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d)
    .toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/\./g, '');
}

/**
 * Convierte el intervalo de repetición en la etiqueta que se muestra en un botón.
 * @param {'hard'|'medium'|'easy'|'again'} nivel Nivel de confianza.
 * @param {number} dias Días hasta la siguiente repetición.
 * @returns {string} Etiqueta localizada del intervalo.
 */
export function etiquetaIntervalo(nivel, dias) {
  if (nivel === 'again' || !(dias > 0)) return 'Hoy';
  return dias === 1 ? '1 día' : `${dias} días`;
}
