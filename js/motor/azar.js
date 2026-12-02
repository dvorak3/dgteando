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
