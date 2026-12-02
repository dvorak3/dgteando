/**
 * @module
 * @remarks
 * Lectura, fusión y sincronización de parches de preguntas.
 */

/**
 * @typedef {Object} ParchePregunta Corrección local pendiente o enviada a Supabase.
 * @property {number} testId Número del test.
 * @property {number} preguntaIdx Índice de la pregunta desde cero.
 * @property {string} enunciado Enunciado corregido.
 * @property {string[]} opciones Opciones corregidas.
 * @property {number} correcta Índice correcto.
 * @property {boolean} esNueva Si el parche añade una pregunta.
 * @property {string} [explicacion] Explicación revisada.
 * @property {string} [nota] Motivo de la corrección.
 * @property {string} [imagen] URL pública de una imagen.
 * @property {string} [imagenStoragePath] Ruta de la imagen en Storage.
 * @property {string} [creadoEn] Fecha de creación ISO.
 * @property {string} [actualizadoEn] Última actualización ISO.
 * @property {boolean} [sincronizado] Si se confirmó la persistencia en la nube.
 */

/**
 * Progreso serializable guardado en localStorage y sincronizado como JSON en Supabase.
 * @typedef {Object<string, *>} ProgresoUsuario
 */

import { normalizarParchePregunta } from "../datos/parche-pregunta.js";
import { claveTarjeta } from "../datos/tarjeta.js";
import { supabaseClient } from "../infra/supabase.js";
import {
  STORAGE_KEY,
  USER_ROW_ID,
  obtenerProgreso
} from "../infra/almacen-local.js";

/**
 * Descarga el progreso remoto y conserva las notas de tarjetas y parches locales más recientes.
 * @returns {Promise<ProgresoUsuario>} Progreso remoto fusionado o el local si falla la lectura.
 */
async function sincronizarDesdeNube() {
  const { data, error } = await supabaseClient
    .from("progreso")
    .select("datos")
    .eq("id", USER_ROW_ID)
    .maybeSingle();

  if (error) {
    console.error("Error leyendo de Supabase:", error);
    return obtenerProgreso();
  }

  if (data && data.datos) {
    const fusionados = conservarParchesLocalesMasRecientes(data.datos);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fusionados));
    return fusionados;
  }

  return obtenerProgreso();
}

/**
 * Devuelve los parches locales válidos indexados por clave de tarjeta.
 * @returns {Object<string, ParchePregunta>} Mapa de preguntas corregidas.
 */
function obtenerParchesPreguntas() {
  const crudos = obtenerProgreso()._parchesPreguntas;
  const resultado = {};
  if (!crudos || typeof crudos !== "object") return resultado;
  Object.entries(crudos).forEach(([clave, crudo]) => {
    const parche = normalizarParchePregunta(crudo);
    if (parche) resultado[clave] = parche;
  });
  return resultado;
}

/**
 * Obtiene el parche local de una pregunta concreta.
 * @param {number} testId Número del test.
 * @param {number} preguntaIdx Índice de pregunta desde cero.
 * @returns {ParchePregunta|null} Parche normalizado, si existe.
 */
function obtenerParchePregunta(testId, preguntaIdx) {
  const crudos = obtenerProgreso()._parchesPreguntas;
  if (!crudos || typeof crudos !== "object") return null;
  return normalizarParchePregunta(crudos[claveTarjeta(testId, preguntaIdx)]);
}

/**
 * Fusiona las notas de tarjetas y preserva los parches locales más recientes.
 * @param {ProgresoUsuario} datosNube Progreso descargado para mutar y devolver.
 * @returns {ProgresoUsuario} Progreso con parches locales preservados.
 */
function conservarParchesLocalesMasRecientes(datosNube) {
  const progresoLocal = obtenerProgreso();
  const locales = progresoLocal._parchesPreguntas;
  if (!locales || typeof locales !== "object") return datosNube;

  Object.entries(locales).forEach(([clave, local]) => {
    const parcheLocal = normalizarParchePregunta(local);
    if (!parcheLocal) return;
    const parcheNube = normalizarParchePregunta(datosNube._parchesPreguntas && datosNube._parchesPreguntas[clave]);
    if (!parcheNube || parcheNube.actualizadoEn < parcheLocal.actualizadoEn) {
      if (!datosNube._parchesPreguntas || typeof datosNube._parchesPreguntas !== "object") {
        datosNube._parchesPreguntas = {};
      }
      datosNube._parchesPreguntas[clave] = local;
    }
  });
  return datosNube;
}

export {
  sincronizarDesdeNube,
  obtenerParchesPreguntas,
  obtenerParchePregunta,
  conservarParchesLocalesMasRecientes
};
