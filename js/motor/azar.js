/**
 * @module
 * @remarks Utilidades puras de aleatoriedad para el motor de examen.
 */

/**
 * Baraja un array in situ mediante Fisher–Yates.
 * @template T
 * @param {T[]} arr Elementos que se mezclarán.
 * @param {() => number} azar Fuente de valores aleatorios.
 * @returns {T[]} El mismo array, ya barajado.
 */
export function barajarEnSitio(arr, azar = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Crea una fuente de azar reproducible a partir de una semilla.
 * @param {string|number} semilla Valor estable que identifica la respuesta.
 * @returns {() => number} Fuente que devuelve valores en [0, 1).
 */
export function crearAzarSembrado(semilla) {
  let estado = 2166136261;
  for (const caracter of String(semilla)) {
    estado = Math.imul(estado ^ caracter.charCodeAt(0), 16777619) >>> 0;
  }

  return () => {
    estado = (estado + 0x6D2B79F5) >>> 0;
    let valor = estado;
    valor = Math.imul(valor ^ (valor >>> 15), valor | 1);
    valor ^= valor + Math.imul(valor ^ (valor >>> 7), valor | 61);
    return ((valor ^ (valor >>> 14)) >>> 0) / 4294967296;
  };
}
