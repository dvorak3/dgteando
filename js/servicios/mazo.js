/**
 * @module
 * @remarks
 * Inicialización, lectura y sincronización de tarjetas del mazo Anki.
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
 * @typedef {Object} TarjetaAnki Estado de repetición de una pregunta.
 * @property {number} testId Test de origen.
 * @property {number} preguntaIdx Índice de pregunta desde cero.
 * @property {'nueva'|'aprendiendo'|'joven'|'madura'} madurez Nivel actual.
 * @property {number} fallos Número acumulado de fallos.
 * @property {number} aciertosSeguidos Número de aciertos consecutivos.
 * @property {number} intervaloDias Intervalo actual en días.
 * @property {string} proximaRevision Fecha AAAA-MM-DD o instante ISO de próxima revisión.
 * @property {string} [categoria] Categoría DGT.
 * @property {string} [introducida] Fecha ISO de primera revisión.
 * @property {string} [ultimaRevision] Fecha ISO de última revisión.
 * @property {number} [revisiones] Número de revisiones.
 * @property {number} [ultimoTiempoSeg] Último tiempo de respuesta.
 * @property {number} [tiempoMedioSeg] Tiempo medio de respuesta.
 * @property {number} [nTiempos] Número de tiempos medidos.
 * @property {number} [mejorTiempoSeg] Mejor tiempo de respuesta acertada.
 */

/**
 * Progreso serializable guardado localmente y sincronizado con Supabase al salir.
 * @typedef {Object<string, *>} ProgresoUsuario
 */

import { preguntasDeDatosTest } from "../datos/pregunta.js";
import {
  crearTarjeta as crearTarjetaPura,
  incorporarPreguntasAlMazo as incorporarPreguntasAlMazoPuro
} from "../motor/mazo.js";
import { hoyISO } from "../motor/fechas.js";
import { categoriaDePregunta } from "./progreso.js";
import {
  obtenerProgreso,
  guardarProgreso
} from "../infra/almacen-local.js";
import { descargarTodosLosTests } from "../infra/tests-remotos.js";
import { tarjetaDesdeJSON } from "../datos/tarjeta.js";

/**
 * Crea el estado inicial de una tarjeta Anki.
 * @param {number|string} testId Test de origen.
 * @param {number} preguntaIdx Índice de pregunta desde cero.
 * @param {string} [hoy] Fecha ISO que se usará como próxima revisión.
 * @param {?string} [categoria] Categoría opcional.
 * @returns {TarjetaAnki} Tarjeta nueva, aún no estudiada.
 */
function crearTarjeta(testId, preguntaIdx, hoy = hoyISO(), categoria = null) {
  return crearTarjetaPura(testId, preguntaIdx, hoy, categoria);
}

/**
 * Devuelve el mapa de tarjetas Anki guardado en el progreso.
 * @returns {Object<string, TarjetaAnki>} Tarjetas indexadas por clave.
 */
function obtenerTarjetas() {
  const progreso = obtenerProgreso();
  const originales = progreso._tarjetas && typeof progreso._tarjetas === "object" ? progreso._tarjetas : {};
  const tarjetas = Object.fromEntries(Object.entries(originales).map(([clave, tarjeta]) => [
    clave,
    tarjeta && typeof tarjeta === "object" ? tarjetaDesdeJSON(tarjeta) : tarjeta
  ]));
  if (JSON.stringify(tarjetas) !== JSON.stringify(originales)) {
    void guardarProgreso({ ...progreso, _tarjetas: tarjetas });
  }
  return tarjetas;
}

/**
 * Indica si el mazo debe inicializarse o reconstruirse desde los tests disponibles.
 * @returns {boolean} true si faltan tarjetas o el indicador de inicialización.
 */
function necesitaInicializarMazo() {
  const progreso = obtenerProgreso();
  const hayTarjetas = progreso._tarjetas && Object.keys(progreso._tarjetas).length > 0;
  const inicializado = Boolean(progreso._meta && progreso._meta.ankiInicializado);
  return !hayTarjetas || !inicializado;
}

/**
 * Añade tarjetas ausentes y completa categorías sin cambiar su historial de estudio.
 * @param {ProgresoUsuario} progreso Estado que se modifica en memoria.
 * @param {Array<{n: number, data: *}>} cargas Tests descargados.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @returns {{testsCargados: number, anadidas: number, testsNuevos: number, omitidas: number, categorizadas: number}} Resumen de cambios.
 */
function incorporarPreguntasAlMazo(progreso, cargas, hoy) {
  const categoriasPorCarga = cargas.map(({ data }) => {
    const preguntas = preguntasDeDatosTest(data);
    return preguntas ? preguntas.map((pregunta) => categoriaDePregunta(pregunta)) : null;
  });
  return incorporarPreguntasAlMazoPuro(progreso, cargas, hoy, categoriasPorCarga);
}

/**
 * Inicializa el mazo con todas las preguntas que incluyen respuesta correcta.
 * @returns {Promise<{testsCargados: number, anadidas: number, categorizadas: number, totalMazo: number}>} Resumen.
 */
async function inicializarMazoAnkiDesdeTests() {
  const cargas = await descargarTodosLosTests();

  // Se lee el progreso DESPUÉS de las descargas para no pisar cambios hechos mientras tanto
  const progreso = obtenerProgreso();
  if (!progreso._tarjetas || typeof progreso._tarjetas !== "object") progreso._tarjetas = {};
  if (!progreso._meta || typeof progreso._meta !== "object") progreso._meta = {};

  const r = incorporarPreguntasAlMazo(progreso, cargas, hoyISO());

  if (Object.keys(progreso._tarjetas).length > 0) {
    progreso._meta.ankiInicializado = true;
  }

  await guardarProgreso(progreso);
  return { testsCargados: r.testsCargados, anadidas: r.anadidas, categorizadas: r.categorizadas, totalMazo: Object.keys(progreso._tarjetas).length };
}

/**
 * Busca tests y preguntas nuevas y las incorpora sin reiniciar tarjetas existentes.
 * @returns {Promise<{testsCargados: number, anadidas: number, testsNuevos: number, omitidas: number, categorizadas: number, totalMazo: number, guardadoLocal: boolean}>} Resumen de incorporación.
 */
async function sincronizarNuevosTestsAlMazo() {
  const cargas = await descargarTodosLosTests();

  // Se lee el progreso DESPUÉS de las descargas para no pisar cambios hechos mientras tanto
  const progreso = obtenerProgreso();
  if (!progreso._tarjetas || typeof progreso._tarjetas !== "object") progreso._tarjetas = {};
  if (!progreso._meta || typeof progreso._meta !== "object") progreso._meta = {};

  const r = incorporarPreguntasAlMazo(progreso, cargas, hoyISO());

  const marcarInicializado = Object.keys(progreso._tarjetas).length > 0 && !progreso._meta.ankiInicializado;
  if (marcarInicializado) progreso._meta.ankiInicializado = true;

  let guardadoLocal = true;
  if (r.anadidas > 0 || r.categorizadas > 0 || marcarInicializado) guardadoLocal = await guardarProgreso(progreso);

  return {
    testsCargados: r.testsCargados,
    anadidas: r.anadidas,
    testsNuevos: r.testsNuevos,
    omitidas: r.omitidas,
    categorizadas: r.categorizadas,
    totalMazo: Object.keys(progreso._tarjetas).length,
    guardadoLocal
  };
}

/**
 * Inicializa el mazo si aún no existe o completa categorías y preguntas nuevas.
 * @returns {Promise<Object>} Resumen de la migración del mazo.
 */
async function asegurarCategoriasDGT() {
  if (necesitaInicializarMazo()) {
    const resultado = await inicializarMazoAnkiDesdeTests();
    if (!resultado.testsCargados) throw new Error("No se pudieron cargar los tests para clasificar el mazo.");
    sessionStorage.setItem("anki_sync_tests", "1");
    return resultado;
  }

  const tarjetas = obtenerTarjetas();
  const hayCategoriasPendientes = Object.values(tarjetas)
    .some((tarjeta) => !tarjeta || !tarjeta.categoria);
  if (sessionStorage.getItem("anki_sync_tests") === "1" && !hayCategoriasPendientes) {
    return { totalMazo: Object.keys(tarjetas).length, categorizadas: 0, anadidas: 0 };
  }

  const resultado = await sincronizarNuevosTestsAlMazo();
  if (!resultado.testsCargados) throw new Error("No se pudieron cargar los tests para clasificar el mazo.");
  sessionStorage.setItem("anki_sync_tests", "1");
  return resultado;
}

/**
 * Sincroniza los tests nuevos como máximo una vez por pestaña, omitiendo fallos reintentables.
 * @returns {Promise<Object|null>} Resumen de sincronización o null si no se ejecutó.
 */
async function sincronizarTestsSiToca() {
  try {
    if (necesitaInicializarMazo()) return null;
    if (sessionStorage.getItem("anki_sync_tests") === "1") return null;
    const resultado = await sincronizarNuevosTestsAlMazo();
    sessionStorage.setItem("anki_sync_tests", "1"); // solo se marca si terminó (si se cierra la página a medias, se reintenta)
    return resultado;
  } catch (err) {
    console.error("Error sincronizando nuevos tests:", err);
    return null;
  }
}

/**
 * Borra el estado del mazo y lo inicializa de nuevo con los datos actuales.
 * @returns {Promise<Object>} Resumen del mazo recién creado.
 */
async function reiniciarProgresoAnki() {
  const progreso = obtenerProgreso();
  progreso._tarjetas = {};
  if (progreso._meta && typeof progreso._meta === "object") delete progreso._meta.ankiInicializado;
  await guardarProgreso(progreso);
  return await inicializarMazoAnkiDesdeTests();
}

export {
  categoriaDePregunta,
  crearTarjeta,
  obtenerTarjetas,
  necesitaInicializarMazo,
  incorporarPreguntasAlMazo,
  inicializarMazoAnkiDesdeTests,
  sincronizarNuevosTestsAlMazo,
  asegurarCategoriasDGT,
  sincronizarTestsSiToca,
  reiniciarProgresoAnki
};
