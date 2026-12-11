/**
 * @module
 * @remarks Cálculos puros de las tarjetas de repetición espaciada.
 */

import { claveTarjeta, nuevaTarjeta, tarjetaDesdeJSON } from "../datos/tarjeta.js";
import { preguntasDeDatosTest } from "../datos/pregunta.js";
import { calcularNuevoEstadoTarjeta } from "./srs.js";

/**
 * @typedef {Object} TarjetaAnki Estado de repetición de una pregunta.
 * @property {number} testId
 * @property {number} preguntaIdx
 * @property {string} madurez
 * @property {number} fallos
 * @property {number} aciertosSeguidos
 * @property {number} intervaloDias
 * @property {string} proximaRevision Fecha AAAA-MM-DD o instante ISO de próxima revisión.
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
 * @param {(tarjeta: Object<string, *>, ahora: Date, nivel: string, requestRetention: number) => Object<string, *>} calcularSiguienteEstadoFsrs Adaptador FSRS inyectado.
 * @returns {ProgresoUsuario} Copia actualizada del progreso.
 */
function calcularProgresoRegistrarFallosEnMazo(progreso, testId, indicesFallados, preguntas, hoy, diasRestantes, categoriasPorIndice, calcularSiguienteEstadoFsrs) {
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

    tarjetas[clave] = calcularNuevoEstadoTarjeta(
      tarjeta,
      "again",
      diasRestantes,
      hoy,
      null,
      calcularSiguienteEstadoFsrs
    );
  });

  return { ...progreso, _tarjetas: tarjetas };
}

/**
 * Crea el estado inicial de una tarjeta y omite sus propiedades opcionales indefinidas.
 * @param {number|string} testId Test de origen.
 * @param {number} preguntaIdx Índice de pregunta desde cero.
 * @param {string} hoy Fecha ISO de próxima revisión.
 * @param {?string} [categoria] Categoría opcional.
 * @returns {TarjetaAnki} Tarjeta nueva, aún no estudiada.
 */
function crearTarjeta(testId, preguntaIdx, hoy, categoria = null) {
  return tarjetaDesdeJSON(nuevaTarjeta(testId, preguntaIdx, hoy, categoria));
}

/**
 * Añade tarjetas ausentes y completa categorías sin cambiar su historial de estudio.
 * @param {ProgresoUsuario} progreso Estado que se modifica en memoria.
 * @param {Array<{n: number, data: *}>} cargas Tests descargados.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {Array<Array<string>|null>} categoriasPorCarga Categorías ya resueltas por test e índice.
 * @returns {{testsCargados: number, anadidas: number, testsNuevos: number, omitidas: number, categorizadas: number}} Resumen de cambios.
 */
function incorporarPreguntasAlMazo(progreso, cargas, hoy, categoriasPorCarga) {
  const r = { testsCargados: 0, anadidas: 0, testsNuevos: 0, omitidas: 0, categorizadas: 0 };

  cargas.forEach(({ n, data }, cargaIdx) => {
    const preguntas = preguntasDeDatosTest(data);
    if (!preguntas) return;
    r.testsCargados++;
    let anadidasTest = 0;
    preguntas.forEach((p, idx) => {
      if (!p || typeof p.correcta !== "number") { r.omitidas++; return; }
      const clave = claveTarjeta(n, idx);
      const existente = progreso._tarjetas[clave];
      if (!existente) {
        progreso._tarjetas[clave] = crearTarjeta(n, idx, hoy, categoriasPorCarga[cargaIdx][idx]);
        anadidasTest++;
      } else if (!existente.categoria) {
        progreso._tarjetas[clave] = tarjetaDesdeJSON({
          ...existente,
          categoria: categoriasPorCarga[cargaIdx][idx]
        });
        r.categorizadas++;
      }
    });
    if (anadidasTest > 0) r.testsNuevos++;
    r.anadidas += anadidasTest;
  });
  return r;
}

export {
  calcularProgresoRegistrarFallosEnMazo,
  crearTarjeta,
  incorporarPreguntasAlMazo
};
