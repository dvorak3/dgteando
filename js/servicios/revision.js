/**
 * @module
 * @remarks
 * Calificación, estadísticas y selección de tarjetas para repaso.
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

import { hoyISO } from "../motor/fechas.js";
import {
  calcularProgresoRegistrarFallosEnMazo
} from "../motor/mazo.js";
import {
  calcularRetencionHastaExamen,
  calcularNuevoEstadoTarjeta,
  calcularProgresoCalificarTarjetaAnki
} from "../motor/srs.js";
import { crearAzarSembrado } from "../motor/azar.js";
import {
  estadisticasPorCategoria,
  categoriasDebiles
} from "../motor/estadisticas.js";
import {
  barajarListaAnki as barajarListaAnkiPuro,
  barajarEvitandoMismoTest as barajarEvitandoMismoTestPuro,
  muestrearPonderado as muestrearPonderadoPuro,
  obtenerColaRepasoHoy as calcularColaRepasoHoy,
  obtenerTarjetasDeTema as calcularTarjetasDeTema,
  obtenerColaPorTema as calcularColaPorTema
} from "../motor/cola-repaso.js";
import { normalizarCategoriaDGT, obtenerTemaDGT } from "../motor/categorias.js";
import { obtenerProgreso, guardarProgreso } from "../infra/almacen-local.js";
import { calcularSiguienteEstadoFsrs } from "../infra/fsrs.js";
import { obtenerConfigAnki, calcularDiasHastaExamen } from "./progreso.js";
import { categoriaDePregunta, obtenerTarjetas } from "./mazo.js";

/**
 * Crea el contexto reproducible compartido por la previsualización y la calificación.
 * @param {string} clave Clave estable de la tarjeta.
 * @param {'again'|'hard'|'medium'|'easy'} nivel Calificación que se previsualiza o guarda.
 * @param {string} hoy Fecha local ISO de la operación.
 * @param {Object<string, *>} tarjetas Estado actual del mazo.
 * @param {Object<string, *>} config Configuración Anki normalizada.
 * @param {number} diasRestantes Días naturales hasta el examen.
 * @param {Date} [ahora] Instante que usa FSRS para programar pasos intradiarios.
 * @returns {Object<string, *>} Opciones de planificación con retención ajustada y azar sembrado.
 */
function contextoProgramacionDiaFacil(clave, nivel, hoy, tarjetas, config, diasRestantes, ahora = new Date()) {
  const tarjeta = tarjetas[clave];
  const revisiones = tarjeta ? Number(tarjeta.revisiones) || 0 : 0;
  return {
    diasFaciles: config.diasFaciles,
    tarjetas,
    clave,
    ahora,
    azar: crearAzarSembrado(`${clave}|${revisiones}|${hoy}|${nivel}`),
    ...(Number.isFinite(config.requestRetention)
      ? { requestRetention: calcularRetencionHastaExamen(config.requestRetention, diasRestantes) }
      : {})
  };
}

/**
 * Calcula los intervalos que mostrarían los botones de confianza para una tarjeta.
 * @param {string} clave Clave de tarjeta.
 * @returns {Object<string, number>|null} Intervalos por nivel o null si no existe.
 * @remarks Usa el mismo FSRS, retención dinámica, tope preexamen y distribución por días fáciles que la calificación.
 */
function previsualizarIntervalosTarjeta(clave) {
  const tarjetas = obtenerTarjetas();
  const tarjeta = tarjetas[clave];
  if (!tarjeta) return null;
  const ahora = new Date();
  const hoy = hoyISO(ahora);
  const dias = calcularDiasHastaExamen();
  const config = obtenerConfigAnki();
  const resultado = {};
  ["hard", "medium", "easy", "again"].forEach((nivel) => {
    const contexto = contextoProgramacionDiaFacil(clave, nivel, hoy, tarjetas, config, dias, ahora);
    resultado[nivel] = calcularNuevoEstadoTarjeta(
      tarjeta,
      nivel,
      dias,
      hoy,
      contexto,
      calcularSiguienteEstadoFsrs
    ).intervaloDias;
  });
  return resultado;
}

/**
 * Aplica la calificación Anki, actualiza sus estadísticas y guarda el progreso localmente.
 * @param {string} clave Clave de tarjeta.
 * @param {'again'|'hard'|'medium'|'easy'} nivelConfianza Nivel elegido.
 * @param {*} tiempoSegundos Duración de la respuesta en segundos.
 * @param {boolean} [acierto] Si la respuesta fue correcta, para el récord de tiempo.
 * @returns {TarjetaAnki} Estado actualizado.
 * @throws {Error} Si la tarjeta no existe o el nivel no es válido.
 */
function calificarTarjetaAnki(clave, nivelConfianza, tiempoSegundos, acierto) {
  const progreso = obtenerProgreso();
  const ahora = new Date();
  const hoy = hoyISO(ahora);
  const config = obtenerConfigAnki();
  const diasRestantes = calcularDiasHastaExamen();
  const contexto = contextoProgramacionDiaFacil(
    clave, nivelConfianza, hoy, progreso._tarjetas || {}, config, diasRestantes, ahora
  );
  const nuevoProgreso = calcularProgresoCalificarTarjetaAnki(
    progreso,
    clave,
    nivelConfianza,
    tiempoSegundos,
    acierto,
    diasRestantes,
    hoy,
    config,
    contexto.azar,
    calcularSiguienteEstadoFsrs,
    contexto.ahora
  );
  guardarProgreso(nuevoProgreso);
  return nuevoProgreso._tarjetas[clave];
}

/**
 * Marca como «again» las preguntas falladas de un test dentro del progreso en memoria.
 * @param {ProgresoUsuario} progreso Progreso que se modifica sin persistir.
 * @param {number} testId Identificador del test.
 * @param {number[]} indicesFallados Índices de preguntas falladas desde cero.
 * @param {PreguntaDatos[]|null} [preguntas] Preguntas para asignar la categoría.
 * @returns {void}
 */
function registrarFallosEnMazo(progreso, testId, indicesFallados, preguntas = null) {
  if (!indicesFallados || !indicesFallados.length) return;
  if (!progreso._tarjetas || typeof progreso._tarjetas !== "object") progreso._tarjetas = {};
  const tarjetasActuales = progreso._tarjetas;
  const hoy = hoyISO();
  const dias = calcularDiasHastaExamen();
  /** @type {Object<string, string>} */
  const categoriasPorIndice = {};
  indicesFallados.forEach((idx) => {
    const pregunta = Array.isArray(preguntas) ? preguntas[idx] : null;
    if (pregunta) categoriasPorIndice[idx] = categoriaDePregunta(pregunta);
  });
  const nuevoProgreso = calcularProgresoRegistrarFallosEnMazo(
    progreso,
    testId,
    indicesFallados,
    preguntas,
    hoy,
    dias,
    categoriasPorIndice,
    calcularSiguienteEstadoFsrs
  );
  Object.assign(tarjetasActuales, nuevoProgreso._tarjetas);
}

/**
 * Agrupa fallos, tarjetas y revisiones por categoría.
 * @param {TarjetaAnki[]|null} tarjetas Lista opcional; por defecto usa todo el mazo.
 * @returns {Object<string, {categoria: string, tarjetas: number, fallos: number, revisiones: number, tasaFallo: number}>} Estadísticas por categoría.
 */
function calcularEstadisticasCategorias(tarjetas) {
  return estadisticasPorCategoria(Array.isArray(tarjetas) ? tarjetas : obtenerTarjetas());
}

/**
 * Devuelve las categorías con mayor tasa de fallos que cumplen el mínimo de datos.
 * @param {number} [max=3] Cantidad máxima de categorías.
 * @param {number} [minRevisiones=3] Revisiones mínimas para incluir una categoría.
 * @returns {Array<{categoria: string, tarjetas: number, fallos: number, revisiones: number, tasaFallo: number}>} Categorías ordenadas por debilidad.
 */
function obtenerCategoriasDebiles(max = 3, minRevisiones = 3) {
  return categoriasDebiles(obtenerTarjetas(), max, minRevisiones);
}

/**
 * Baraja una lista in situ mediante Fisher–Yates.
 * @template T
 * @param {T[]} arr Elementos que se mezclarán.
 * @returns {T[]} La misma lista ya barajada.
 */
function barajarListaAnki(arr) {
  return barajarListaAnkiPuro(arr, Math.random);
}

/**
 * Baraja tarjetas procurando alternar tests consecutivos cuando hay variedad.
 * @param {TarjetaAnki[]} lista Tarjetas a ordenar.
 * @param {?number} [testPrevio=null] Test de la tarjeta anterior a la secuencia.
 * @returns {TarjetaAnki[]} Copia barajada con variedad de tests.
 */
function barajarEvitandoMismoTest(lista, testPrevio = null) {
  return barajarEvitandoMismoTestPuro(lista, testPrevio, Math.random);
}

/**
 * Selecciona tarjetas aleatoriamente sin reemplazo, ponderando cada candidata.
 * @param {TarjetaAnki[]} candidatas Tarjetas candidatas.
 * @param {number} cantidad Máximo de tarjetas que seleccionar.
 * @param {(tarjeta: TarjetaAnki) => number} pesoBase Peso específico de cada tarjeta.
 * @param {?number} testPrevio Test de la última tarjeta anterior a la muestra.
 * @param {number} maxNuevas Máximo de tarjetas nuevas; Infinity no limita.
 * @returns {TarjetaAnki[]} Tarjetas elegidas.
 */
function muestrearPonderado(candidatas, cantidad, pesoBase, testPrevio, maxNuevas) {
  return muestrearPonderadoPuro(candidatas, cantidad, pesoBase, testPrevio, maxNuevas, Math.random);
}

/**
 * Construye la cola de hoy considerando vencimientos, configuración, cuotas y categorías débiles.
 * @returns {Object} Cola de tarjetas y resumen de madurez, cuota y días hasta el examen.
 * @mermaid
 * ```mermaid
 * flowchart TD
 *   A[Leer mazo y configuración] --> B[Separar vencidas y nuevas]
 *   B --> C[Incluir tarjetas urgentes]
 *   C --> D[Muestrear por categoría y prioridad]
 *   D --> E[Aplicar orden y límite diario]
 *   E --> F[Devolver cola y estadísticas]
 * ```
 */
function obtenerColaRepasoHoy() {
  const ahora = new Date();
  const hoy = hoyISO(ahora);
  const diasRestantes = calcularDiasHastaExamen();
  const config = obtenerConfigAnki();
  const entradas = Object.entries(obtenerTarjetas()).map(([clave, t]) => ({ clave, ...t }));
  const estadisticas = calcularEstadisticasCategorias(entradas);
  return calcularColaRepasoHoy(
    entradas, config, diasRestantes, hoy, estadisticas, Math.random, ahora.toISOString()
  );
}

/**
 * Devuelve todas las tarjetas clasificadas en un tema, también las que siguen en cooldown.
 * @param {string} temaId Identificador del tema activo.
 * @returns {Array<TarjetaAnki & {clave: string}>} Todas las tarjetas del tema.
 * @throws {Error} Si el tema no existe o no está activo.
 */
function obtenerTarjetasDeTema(temaId) {
  const tema = obtenerTemaDGT(temaId);
  if (!tema) throw new Error(`El tema "${temaId}" no existe o no está activo.`);
  const categoriaMatch = normalizarCategoriaDGT(tema.categoriaMatch);
  return calcularTarjetasDeTema(obtenerTarjetas(), categoriaMatch);
}

/**
 * Obtiene una cola temática sin modificar el progreso local.
 * Incluye tarjetas nuevas y vencidas; las restantes quedan fuera hasta su vencimiento.
 * @param {string} temaId Identificador del tema activo.
 * @returns {Array<TarjetaAnki & {clave: string}>} Tarjetas del tema con su clave persistente.
 * @throws {Error} Si el tema no está definido o no está activo.
 */
function obtenerColaPorTema(temaId) {
  const tema = obtenerTemaDGT(temaId);
  if (!tema) throw new Error(`El tema "${temaId}" no existe o no está activo.`);

  const categoriaMatch = normalizarCategoriaDGT(tema.categoriaMatch);
  const ahora = new Date();
  return calcularColaPorTema(
    obtenerTarjetas(), categoriaMatch, hoyISO(ahora), Math.random, ahora.toISOString()
  );
}

export {
  previsualizarIntervalosTarjeta,
  calificarTarjetaAnki,
  registrarFallosEnMazo,
  calcularEstadisticasCategorias,
  obtenerCategoriasDebiles,
  barajarListaAnki,
  barajarEvitandoMismoTest,
  muestrearPonderado,
  obtenerColaRepasoHoy,
  obtenerTarjetasDeTema,
  obtenerColaPorTema
};
