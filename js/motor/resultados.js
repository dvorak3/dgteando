/**
 * @module
 * @remarks Cálculos puros del historial de resultados de tests.
 */

import { calcularProgresoRegistrarFallosEnMazo } from "./mazo.js";
import { resultadoTestDesdeJSON } from "../datos/resultado-test.js";

/**
 * @typedef {Object<string, *>} ProgresoUsuario
 */

function fechaActividadDesdeISO(hoy) {
  const [anio, mes, dia] = hoy.split("-");
  return `${dia}/${mes}/${anio}`;
}

/**
 * Calcula el progreso resultante de guardar un intento de test, sin mutar la entrada.
 * @param {ProgresoUsuario} progreso Estado completo previo.
 * @param {string} claveTest Clave del test.
 * @param {number} aciertos Cantidad de respuestas correctas.
 * @param {number} fallos Cantidad de respuestas incorrectas.
 * @param {number} total Preguntas totales.
 * @param {number[]|null} indicesFallados Índices de preguntas incorrectas.
 * @param {Object[]|null} preguntas Preguntas para registrar categoría en el mazo.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {number} diasRestantes Días que faltan para el examen.
 * @param {Object<string, string>} categoriasPorIndice Categorías calculadas fuera del motor.
 * @param {(tarjeta: Object<string, *>, ahora: Date, nivel: string, requestRetention: number) => Object<string, *>} calcularSiguienteEstadoFsrs Adaptador FSRS inyectado.
 * @param {string} [fechaActividad] Fecha que se guarda en el historial.
 * @returns {ProgresoUsuario} Copia actualizada del progreso.
 */
function calcularProgresoGuardarResultadoTest(
  progreso,
  claveTest,
  aciertos,
  fallos,
  total,
  indicesFallados,
  preguntas,
  hoy,
  diasRestantes,
  categoriasPorIndice,
  calcularSiguienteEstadoFsrs,
  fechaActividad = fechaActividadDesdeISO(hoy)
) {
  const anterior = progreso[claveTest] || { intentos: 0 };
  let historial = [];

  if (Array.isArray(anterior.historial)) {
    historial = [...anterior.historial];
  } else if ((anterior.intentos || 0) > 0) {
    historial = [
      {
        fecha: anterior.ultimo || "Anterior",
        fallos: Number(anterior.fallos ?? 0)
      }
    ];
  }

  historial.push({
    fecha: fechaActividad,
    fallos: Number(fallos)
  });

  let nuevoProgreso = {
    ...progreso,
    [claveTest]: resultadoTestDesdeJSON({
      intentos: (anterior.intentos || 0) + 1,
      aciertos,
      fallos,
      total,
      ultimo: fechaActividad,
      historial
    })
  };

  const testId = parseInt(String(claveTest).replace(/\D/g, ""), 10);
  if (Number.isFinite(testId)) {
    nuevoProgreso = calcularProgresoRegistrarFallosEnMazo(
      nuevoProgreso,
      testId,
      indicesFallados,
      preguntas,
      hoy,
      diasRestantes,
      categoriasPorIndice,
      calcularSiguienteEstadoFsrs
    );
  }

  return nuevoProgreso;
}

/**
 * Actualiza el último intento tras corregir una respuesta, sin crear otro intento.
 * @param {ProgresoUsuario} progreso Estado completo previo.
 * @param {string} claveTest Clave del test.
 * @param {number} aciertos Cantidad de respuestas correctas.
 * @param {number} fallos Cantidad de respuestas incorrectas.
 * @param {number} total Preguntas totales.
 * @param {number[]|null} indicesFallados Índices de preguntas incorrectas.
 * @param {Object[]|null} preguntas Preguntas para registrar categoría en el mazo.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {number} diasRestantes Días que faltan para el examen.
 * @param {Object<string, string>} categoriasPorIndice Categorías calculadas fuera del motor.
 * @param {(tarjeta: Object<string, *>, ahora: Date, nivel: string, requestRetention: number) => Object<string, *>} calcularSiguienteEstadoFsrs Adaptador FSRS inyectado.
 * @returns {ProgresoUsuario} Copia actualizada del progreso.
 */
function calcularProgresoActualizarResultadoTest(
  progreso,
  claveTest,
  aciertos,
  fallos,
  total,
  indicesFallados,
  preguntas,
  hoy,
  diasRestantes,
  categoriasPorIndice,
  calcularSiguienteEstadoFsrs
) {
  const anterior = progreso[claveTest];
  if (!anterior || !(anterior.intentos > 0)) {
    return calcularProgresoGuardarResultadoTest(
      progreso,
      claveTest,
      aciertos,
      fallos,
      total,
      indicesFallados,
      preguntas,
      hoy,
      diasRestantes,
      categoriasPorIndice,
      calcularSiguienteEstadoFsrs
    );
  }

  let historial = Array.isArray(anterior.historial)
    ? [...anterior.historial]
    : [];
  if (!historial.length) {
    historial = [{
      fecha: anterior.ultimo || "Anterior",
      fallos: Number(anterior.fallos ?? 0)
    }];
  }
  const ultimoIndice = historial.length - 1;
  historial[ultimoIndice] = {
    ...historial[ultimoIndice],
    fallos: Number(fallos)
  };

  let nuevoProgreso = {
    ...progreso,
    [claveTest]: resultadoTestDesdeJSON({
      ...anterior,
      aciertos,
      fallos,
      total,
      historial
    })
  };

  const testId = parseInt(String(claveTest).replace(/\D/g, ""), 10);
  if (Number.isFinite(testId)) {
    nuevoProgreso = calcularProgresoRegistrarFallosEnMazo(
      nuevoProgreso,
      testId,
      indicesFallados,
      preguntas,
      hoy,
      diasRestantes,
      categoriasPorIndice,
      calcularSiguienteEstadoFsrs
    );
  }

  return nuevoProgreso;
}

export {
  calcularProgresoActualizarResultadoTest,
  calcularProgresoGuardarResultadoTest
};
