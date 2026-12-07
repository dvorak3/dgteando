/**
 * @module
 * @remarks
 * Guardado local y operaciones de progreso del usuario.
 */

/**
 * @typedef {Object} PreguntaDatos Pregunta de un archivo data/test_XXX.json.
 * @property {string} [texto] Enunciado.
 * @property {string[]} [opciones] Respuestas disponibles.
 * @property {number} [correcta] Índice de la respuesta válida.
 * @property {string} [categoria] Categoría explícita.
 * @property {string} [imagen] Ruta de imagen.
 */

/**
 * Progreso serializable guardado localmente y sincronizado con Supabase al salir.
 * @typedef {Object<string, *>} ProgresoUsuario
 */

import {
  clasificarCategoriaDGT,
  normalizarCategoriaDGT,
  obtenerTemaDGT
} from "../motor/categorias.js";
import { normalizarConfigAnki } from "../datos/config-anki.js";
import { normalizarParchePregunta } from "../datos/parche-pregunta.js";
import { claveTarjeta } from "../datos/tarjeta.js";
import { diasEntreISO, formatearFechaActividad, hoyISO } from "../motor/fechas.js";
import { rachaEstudio } from "../motor/racha.js";
import {
  calcularProgresoActualizarResultadoTest,
  calcularProgresoGuardarResultadoTest,
  fusionarResultadosTests
} from "../motor/resultados.js";
import { fusionarNotasEnProgreso } from "../motor/notas.js";
import { conservarParchesLocalesMasRecientes } from "./parches.js";
import {
  configurarFusionProgreso,
  obtenerProgreso,
  guardarProgreso
} from "../infra/almacen-local.js";
import { calcularSiguienteEstadoFsrs } from "../infra/fsrs.js";

const FECHA_EXAMEN_DEFECTO = "2026-12-10";
/**
 * Combina resultados, notas y parches locales con el progreso remoto.
 * @param {ProgresoUsuario} local Progreso guardado en el dispositivo.
 * @param {ProgresoUsuario} nube Progreso descargado de Supabase.
 * @param {boolean} preferirLocal Si se deben priorizar cambios locales pendientes en empates.
 * @returns {ProgresoUsuario} Progreso fusionado.
 */
function fusionarProgreso(local, nube, preferirLocal) {
  const conResultados = fusionarResultadosTests(local, nube, preferirLocal);
  const conNotas = fusionarNotasEnProgreso(local, conResultados);
  return conservarParchesLocalesMasRecientes(conNotas, local);
}
configurarFusionProgreso(fusionarProgreso);

/**
 * Obtiene la fecha de examen configurada, validándola como AAAA-MM-DD.
 * @returns {string} Fecha ISO guardada o la fecha por defecto.
 */
function obtenerFechaExamen() {
  const progreso = obtenerProgreso();
  if (progreso._meta && typeof progreso._meta.fechaExamen === "string" && /^\d{4}-\d{2}-\d{2}$/.test(progreso._meta.fechaExamen)) {
    return progreso._meta.fechaExamen;
  }
  return FECHA_EXAMEN_DEFECTO;
}

/**
 * Actualiza la fecha de examen en los metadatos y la guarda localmente.
 * @param {string} nuevaFechaISO Fecha de examen con formato AAAA-MM-DD.
 * @returns {Promise<void>}
 */
async function guardarFechaExamen(nuevaFechaISO) {
  const progreso = obtenerProgreso();
  if (!progreso._meta || typeof progreso._meta !== "object") {
    progreso._meta = {};
  }
  progreso._meta.fechaExamen = nuevaFechaISO;
  await guardarProgreso(progreso);
}

/**
 * Lee la configuración del mazo y devuelve su forma normalizada.
 * @returns {Object} Configuración Anki válida.
 */
function obtenerConfigAnki() {
  const progreso = obtenerProgreso();
  const guardada = progreso._meta && typeof progreso._meta === "object" ? progreso._meta.ankiConfig : null;
  return normalizarConfigAnki(guardada);
}

/**
 * Fusiona y guarda localmente la configuración Anki en los metadatos.
 * @param {Object} nuevaConfig Valores de configuración a actualizar.
 * @returns {Promise<boolean>} true si se guardó localmente.
 */
async function guardarConfigAnki(nuevaConfig) {
  const progreso = obtenerProgreso();
  if (!progreso._meta || typeof progreso._meta !== "object") progreso._meta = {};
  progreso._meta.ankiConfig = normalizarConfigAnki({ ...obtenerConfigAnki(), ...(nuevaConfig || {}) });
  return await guardarProgreso(progreso);
}

/**
 * Calcula la racha de estudio a partir de los intentos y las sesiones de repaso inteligente.
 * @returns {{dias: number, practicoHoy: boolean}} Días practicados en la racha vigente y actividad de hoy.
 */
function calcularRachaEstudio() {
  return rachaEstudio(obtenerProgreso(), hoyISO());
}

/**
 * Registra un día de práctica tras completar diez preguntas de repaso inteligente.
 * @returns {Promise<boolean>} true si se guardó localmente.
 */
async function registrarActividadRepasoInteligente() {
  const progreso = obtenerProgreso();
  if (!progreso._meta || typeof progreso._meta !== "object") progreso._meta = {};

  const fechas = Array.isArray(progreso._meta.diasRepasoInteligente)
    ? progreso._meta.diasRepasoInteligente
    : [];
  const hoy = formatearFechaActividad(new Date());
  if (!fechas.includes(hoy)) progreso._meta.diasRepasoInteligente = [...fechas, hoy];
  return await guardarProgreso(progreso);
}

/**
 * Calcula los días restantes hasta el examen, con mínimo de un día.
 * @returns {number} Días restantes.
 */
function calcularDiasHastaExamen() {
  return Math.max(1, diasEntreISO(hoyISO(), obtenerFechaExamen()));
}

// Categoría de una pregunta del JSON: respeta su campo "categoria" y, si no, la calcula.
const CATEGORIA_FALLBACK = "Normativa general"; // respaldo si no puede obtenerse una categoría

/**
 * Obtiene la categoría explícita o calculada de una pregunta.
 * @param {PreguntaDatos} pregunta Pregunta de origen.
 * @returns {string} Categoría clasificada o valor de respaldo.
 */
function categoriaDePregunta(pregunta) {
  if (!pregunta || typeof pregunta !== "object") return CATEGORIA_FALLBACK;
  const explicita = typeof pregunta.categoria === "string" ? pregunta.categoria.trim() : "";
  if (typeof clasificarCategoriaDGT === "function") {
    return clasificarCategoriaDGT(pregunta.texto, explicita, pregunta.opciones);
  }
  return explicita || CATEGORIA_FALLBACK;
}

/* =====================================================================
 *  GUARDA RESULTADOS Y OPERACIONES DE PROGRESO
 * ===================================================================== */

/**
 * Guarda el resultado de un test, agrega historial y registra sus fallos en el mazo.
 * @param {string} claveTest Clave del test en progreso, por ejemplo test_070.
 * @param {number} aciertos Cantidad de respuestas correctas.
 * @param {number} fallos Cantidad de respuestas incorrectas.
 * @param {number} [total=30] Preguntas totales.
 * @param {number[]|null} [indicesFallados=null] Índices 0-based de preguntas incorrectas.
 * @param {PreguntaDatos[]|null} [preguntas=null] Preguntas para registrar su categoría.
 * @param {boolean} actualizar Si debe recalcularse el último intento existente.
 * @returns {Promise<boolean>} true si se guardó localmente.
 */
async function persistirResultadoTest(claveTest, aciertos, fallos, total, indicesFallados, preguntas, actualizar) {
  const progreso = obtenerProgreso();
  const fechaActividad = formatearFechaActividad(new Date());
  const testId = parseInt(String(claveTest).replace(/\D/g, ""), 10);
  const hayFallosRegistrables = Number.isFinite(testId) && indicesFallados && indicesFallados.length;
  const hoy = hoyISO();
  const dias = hayFallosRegistrables ? calcularDiasHastaExamen() : 1;
  /** @type {Object<string, string>} */
  const categoriasPorIndice = {};
  if (hayFallosRegistrables) {
    indicesFallados.forEach((idx) => {
      const pregunta = Array.isArray(preguntas) ? preguntas[idx] : null;
      if (pregunta) categoriasPorIndice[idx] = categoriaDePregunta(pregunta);
    });
  }
  const nuevoProgreso = actualizar
    ? calcularProgresoActualizarResultadoTest(
      progreso,
      claveTest,
      aciertos,
      fallos,
      total,
      indicesFallados,
      preguntas,
      hoy,
      dias,
      categoriasPorIndice,
      calcularSiguienteEstadoFsrs
    )
    : calcularProgresoGuardarResultadoTest(
      progreso,
      claveTest,
      aciertos,
      fallos,
      total,
      indicesFallados,
      preguntas,
      hoy,
      dias,
      categoriasPorIndice,
      calcularSiguienteEstadoFsrs,
      fechaActividad
    );
  return await guardarProgreso(nuevoProgreso);
}

/**
 * Guarda un intento nuevo y registra sus fallos en el mazo.
 * @param {string} claveTest Clave del test en progreso.
 * @param {number} aciertos Cantidad de respuestas correctas.
 * @param {number} fallos Cantidad de respuestas incorrectas.
 * @param {number} [total=30] Preguntas totales.
 * @param {number[]|null} [indicesFallados=null] Índices 0-based de preguntas incorrectas.
 * @param {PreguntaDatos[]|null} [preguntas=null] Preguntas para registrar su categoría.
 * @returns {Promise<boolean>} true si se guardó localmente.
 */
async function guardarResultadoTest(claveTest, aciertos, fallos, total = 30, indicesFallados = null, preguntas = null) {
  return await persistirResultadoTest(claveTest, aciertos, fallos, total, indicesFallados, preguntas, false);
}

/**
 * Recalcula y guarda localmente el último intento tras editar una respuesta.
 * @param {string} claveTest Clave del test en progreso.
 * @param {number} aciertos Cantidad de respuestas correctas.
 * @param {number} fallos Cantidad de respuestas incorrectas.
 * @param {number} [total=30] Preguntas totales.
 * @param {number[]|null} [indicesFallados=null] Índices 0-based de preguntas incorrectas.
 * @param {PreguntaDatos[]|null} [preguntas=null] Preguntas para registrar su categoría.
 * @returns {Promise<boolean>} true si se guardó localmente.
 */
async function actualizarResultadoTest(claveTest, aciertos, fallos, total = 30, indicesFallados = null, preguntas = null) {
  return await persistirResultadoTest(claveTest, aciertos, fallos, total, indicesFallados, preguntas, true);
}

/**
 * Obtiene el historial de intentos, convirtiendo el formato antiguo cuando sea necesario.
 * @param {string} claveTest Clave del test.
 * @returns {Array<{fecha: string, fallos: number}>} Historial de fallos.
 */
function obtenerHistorialTest(claveTest) {
  const progreso = obtenerProgreso();
  const datos = progreso[claveTest];

  if (!datos) {
    return [];
  }

  if (Array.isArray(datos.historial)) {
    return datos.historial;
  }

  if ((datos.intentos || 0) > 0) {
    return [
      {
        fecha: datos.ultimo || "Anterior",
        fallos: Number(datos.fallos ?? 0)
      }
    ];
  }

  return [];
}

/**
 * Descarga un archivo JSON con el progreso local completo.
 * @returns {void}
 */
function exportarJSON() {
  const datos = JSON.stringify(obtenerProgreso(), null, 2);
  const blob = new Blob([datos], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "resultados_tests.json";
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Lee un archivo JSON de progreso, lo guarda y ejecuta el callback de refresco.
 * @param {File} archivo Archivo JSON elegido por el usuario.
 * @param {() => void} [callback] Callback tras guardar correctamente.
 * @returns {void}
 */
function importarJSON(archivo, callback) {
  const lector = new FileReader();
  lector.onload = async (e) => {
    try {
      const datos = JSON.parse(e.target.result);
      await guardarProgreso(datos);
      if (callback) callback();
      alert("Progreso cargado en este dispositivo; se sincronizará al salir.");
    } catch (err) {
      alert("El archivo JSON no tiene un formato válido.");
      console.error(err);
    }
  };
  lector.readAsText(archivo);
}

/**
 * Borra resultados y tarjetas conservando metadatos y correcciones de preguntas.
 * @returns {Promise<void>}
 */
async function borrarProgreso() {
  const actual = obtenerProgreso();
  const nuevoEstado = {};
  if (actual._meta) {
    const meta = { ...actual._meta };
    delete meta.ankiInicializado;
    nuevoEstado._meta = meta;
  }
  if (actual._parchesPreguntas && typeof actual._parchesPreguntas === "object") {
    nuevoEstado._parchesPreguntas = actual._parchesPreguntas;
  }
  await guardarProgreso(nuevoEstado);
}

export {
  obtenerFechaExamen,
  guardarFechaExamen,
  obtenerConfigAnki,
  guardarConfigAnki,
  calcularRachaEstudio,
  registrarActividadRepasoInteligente,
  calcularDiasHastaExamen,
  categoriaDePregunta,
  guardarResultadoTest,
  actualizarResultadoTest,
  obtenerHistorialTest,
  exportarJSON,
  importarJSON,
  borrarProgreso
};
