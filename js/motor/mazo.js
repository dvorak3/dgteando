/**
 * @module
 * @remarks Cálculos puros de las tarjetas de repetición espaciada.
 */

import { claveTarjeta } from "../datos/tarjeta.js";
import { calcularNuevoEstadoTarjeta } from "./srs.js";

/**
 * @typedef {Object} TarjetaAnki Estado de repetición de una pregunta.
 * @property {number} testId
 * @property {number} preguntaIdx
 * @property {string} madurez
 * @property {number} fallos
 * @property {number} aciertosSeguidos
 * @property {number} intervaloDias
 * @property {string} proximaRevision
 * @property {string} [categoria]
 */

/**
 * @typedef {Object<string, *>} ProgresoUsuario
 */

/**
 * Devuelve una copia del progreso con los fallos marcados como «again».
 * @param {ProgresoUsuario} progreso Estado completo previo.
 * @param {number} testId Identificador del test.
 * @param {number[]} indicesFallados Índices de preguntas falladas desde cero.
 * @param {Object[]|null} preguntas Preguntas que pueden aportar categoría.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {number} diasRestantes Días que faltan para el examen.
 * @param {Object<string, string>} categoriasPorIndice Categorías calculadas fuera del motor.
 * @returns {ProgresoUsuario} Copia actualizada del progreso.
 */
function calcularProgresoRegistrarFallosEnMazo(progreso, testId, indicesFallados, preguntas, hoy, diasRestantes, categoriasPorIndice) {
  if (!indicesFallados || !indicesFallados.length) return { ...progreso };

  const tarjetasActuales = progreso._tarjetas && typeof progreso._tarjetas === "object"
    ? progreso._tarjetas
    : {};
  const tarjetas = Array.isArray(tarjetasActuales)
    ? Object.assign([...tarjetasActuales], tarjetasActuales)
    : { ...tarjetasActuales };

  indicesFallados.forEach((idx) => {
    const clave = claveTarjeta(testId, idx);
    const pregunta = Array.isArray(preguntas) ? preguntas[idx] : null;
    const categoria = pregunta ? categoriasPorIndice[idx] : null;
    let tarjeta = tarjetas[clave];

    if (!tarjeta) {
      tarjeta = {
        testId: Number(testId),
        preguntaIdx: Number(idx),
        madurez: "nueva",
        fallos: 0,
        aciertosSeguidos: 0,
        intervaloDias: 0,
        proximaRevision: hoy
      };
      if (categoria) tarjeta.categoria = categoria;
    } else if (!tarjeta.categoria && pregunta) {
      tarjeta = { ...tarjeta, categoria };
    }

    tarjetas[clave] = calcularNuevoEstadoTarjeta(tarjeta, "again", diasRestantes, hoy);
  });

  return { ...progreso, _tarjetas: tarjetas };
}

export { calcularProgresoRegistrarFallosEnMazo };
