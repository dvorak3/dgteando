/**
 * @module
 * @remarks Cálculos puros de estadísticas de tarjetas por categoría.
 */

import { revisionesDeTarjeta } from "./srs.js";

export const SIN_CATEGORIA = "Sin clasificar";

/**
 * Agrupa fallos, tarjetas y revisiones por categoría.
 * @param {Object<string, *> | Array<*> | null} tarjetas Mapa o lista de tarjetas.
 * @returns {Object<string, {categoria: string, tarjetas: number, fallos: number, revisiones: number, tasaFallo: number}>} Estadísticas por categoría.
 */
export function estadisticasPorCategoria(tarjetas) {
  const lista = Array.isArray(tarjetas) ? tarjetas : Object.values(tarjetas || {});
  const stats = {};
  lista.forEach((tarjeta) => {
    const nombre = tarjeta.categoria || SIN_CATEGORIA;
    if (!stats[nombre]) stats[nombre] = { categoria: nombre, tarjetas: 0, fallos: 0, revisiones: 0, tasaFallo: 0 };
    stats[nombre].tarjetas++;
    stats[nombre].fallos += Number(tarjeta.fallos) || 0;
    stats[nombre].revisiones += revisionesDeTarjeta(tarjeta);
  });
  Object.values(stats).forEach((categoria) => {
    categoria.tasaFallo = Math.min(1, Math.max(0, categoria.fallos / Math.max(1, categoria.revisiones)));
  });
  return stats;
}

/**
 * Devuelve las categorías con mayor tasa de fallos que cumplen el mínimo de datos.
 * @param {Object<string, *> | Array<*> | null} tarjetas Mapa o lista de tarjetas.
 * @param {number} [max=3] Cantidad máxima de categorías.
 * @param {number} [minRevisiones=3] Revisiones mínimas para incluir una categoría.
 * @returns {Array<{categoria: string, tarjetas: number, fallos: number, revisiones: number, tasaFallo: number}>} Categorías ordenadas por debilidad.
 */
export function categoriasDebiles(tarjetas, max = 3, minRevisiones = 3) {
  return Object.values(estadisticasPorCategoria(tarjetas))
    .filter((categoria) => categoria.categoria !== SIN_CATEGORIA
      && categoria.revisiones >= minRevisiones
      && categoria.fallos > 0)
    .sort((a, b) => b.tasaFallo - a.tasaFallo || b.fallos - a.fallos || b.revisiones - a.revisiones)
    .slice(0, max);
}
