/**
 * @module
 * @remarks Utilidades compartidas para interactuar con el DOM y preparar texto para HTML.
 */

/**
 * Busca un elemento por su ID dentro del documento.
 * @param {string} id ID del elemento.
 * @returns {?HTMLElement} Elemento encontrado o null.
 */
export function el(id) {
  return document.getElementById(id);
}

/**
 * Escapa caracteres especiales para interpolar texto en HTML.
 * @param {*} valor Valor que se convertirá en texto.
 * @returns {string} Texto con caracteres HTML escapados.
 */
export function escaparHTML(valor) {
  return String(valor).replace(/[&<>"']/g, (caracter) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[caracter]));
}

/**
 * Comprueba si el usuario ha solicitado reducir las animaciones.
 * @returns {boolean} true si el sistema solicita reducir el movimiento.
 */
export function prefiereMovimientoReducido() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
