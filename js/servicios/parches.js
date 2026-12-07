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
import { sincronizarDesdeNube as sincronizarProgresoDesdeNube } from "../infra/almacen-local.js";
import {
  obtenerProgreso
} from "../infra/almacen-local.js";

/**
 * Sincroniza el progreso remoto mediante el almacenamiento, que gestiona marcas y cambios pendientes.
 * @returns {Promise<boolean>} Si se descargó y fusionó el documento remoto.
 */
async function sincronizarDesdeNube() {
  return await sincronizarProgresoDesdeNube();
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
 * @param {ProgresoUsuario} datosNube Progreso descargado.
 * @param {ProgresoUsuario} [progresoLocal=obtenerProgreso()] Progreso local que se fusionará.
 * @returns {ProgresoUsuario} Progreso con parches locales preservados.
 */
function conservarParchesLocalesMasRecientes(datosNube, progresoLocal = obtenerProgreso()) {
  const locales = progresoLocal._parchesPreguntas;
  if (!locales || typeof locales !== "object") return datosNube;

  let fusionado = datosNube;
  Object.entries(locales).forEach(([clave, local]) => {
    const parcheLocal = normalizarParchePregunta(local);
    if (!parcheLocal) return;
    const parchesNube = fusionado._parchesPreguntas;
    const parcheNube = normalizarParchePregunta(parchesNube && parchesNube[clave]);
    if (!parcheNube || parcheNube.actualizadoEn < parcheLocal.actualizadoEn) {
      if (fusionado === datosNube) fusionado = { ...datosNube };
      if (!parchesNube || typeof parchesNube !== "object") {
        fusionado._parchesPreguntas = {};
      }
      if (fusionado._parchesPreguntas === parchesNube) {
        fusionado._parchesPreguntas = { ...parchesNube };
      }
      fusionado._parchesPreguntas[clave] = local;
    }
  });
  return fusionado;
}

export {
  sincronizarDesdeNube,
  obtenerParchesPreguntas,
  obtenerParchePregunta,
  conservarParchesLocalesMasRecientes
};
