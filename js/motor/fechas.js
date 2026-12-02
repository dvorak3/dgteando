/**
 * @module
 * @remarks Utilidades puras para trabajar con fechas locales y fechas ISO de calendario.
 */

// Fecha local en formato "YYYY-MM-DD"
/**
 * Formatea una fecha local como AAAA-MM-DD sin convertirla a UTC.
 * @param {Date} d Fecha local.
 * @returns {string} Fecha ISO local.
 */
export function fechaISOLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dia}`;
}

/**
 * Obtiene la fecha local actual con formato AAAA-MM-DD.
 * @returns {string} Fecha actual.
 */
export function hoyISO(ahora = new Date()) {
  return fechaISOLocal(ahora);
}

/**
 * Suma días de calendario a una fecha ISO.
 * @param {string} iso Fecha inicial AAAA-MM-DD.
 * @param {number} dias Cantidad de días que sumar.
 * @returns {string} Nueva fecha AAAA-MM-DD.
 */
export function sumarDiasISO(iso, dias) {
  const [y, m, d] = iso.split("-").map(Number);
  return fechaISOLocal(new Date(y, m - 1, d + dias));
}

// Días de "desde" a "hasta" (ambas "YYYY-MM-DD"); negativo si hasta es anterior
/**
 * Calcula la diferencia entre dos fechas ISO en días de calendario.
 * @param {string} desde Fecha inicial.
 * @param {string} hasta Fecha final.
 * @returns {number} Días de diferencia; puede ser negativo.
 */
export function diasEntreISO(desde, hasta) {
  const [y1, m1, d1] = desde.split("-").map(Number);
  const [y2, m2, d2] = hasta.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/**
 * Formatea una fecha local como clave DD/MM/AAAA para la actividad de estudio.
 * @param {Date} dateObj Fecha local.
 * @returns {string} Fecha normalizada.
 */
export function formatearFechaActividad(dateObj) {
  const d = String(dateObj.getDate()).padStart(2, "0");
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const y = dateObj.getFullYear();
  return `${d}/${m}/${y}`;
}
