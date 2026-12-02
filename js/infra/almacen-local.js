/**
 * @module
 * @remarks
 * Persistencia local y sincronización del progreso con Supabase.
 */

import { supabaseClient } from './supabase.js';

/**
 * Progreso serializable guardado en localStorage y sincronizado como JSON en Supabase.
 * @typedef {Object<string, *>} ProgresoUsuario
 */

const STORAGE_KEY = "progreso_tests";
const USER_ROW_ID = "mi_progreso";

// Resultado de la última subida a Supabase (la UI lo consulta para avisar si solo quedó guardado en local)
let ultimaSincronizacionOk = true;
let ultimaOperacionGuardarProgreso = Promise.resolve(true);

/**
 * Lee y decodifica el progreso guardado localmente.
 * @returns {ProgresoUsuario} Progreso local o un objeto vacío si no existe o no se puede leer.
 */
function obtenerProgreso() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

/**
 * Persiste el progreso local de inmediato y encola una subida ordenada a Supabase.
 * @param {ProgresoUsuario} progreso Estado completo a guardar.
 * @returns {Promise<boolean>} true si Supabase confirmó la escritura.
 */
function guardarProgreso(progreso) {
  const serializado = JSON.stringify(progreso);
  localStorage.setItem(STORAGE_KEY, serializado);
  const datosNube = JSON.parse(serializado);

  const operacion = ultimaOperacionGuardarProgreso.then(async () => {
    try {
      const { error } = await supabaseClient
        .from("progreso")
        .upsert({
          id: USER_ROW_ID,
          datos: datosNube,
          updated_at: new Date().toISOString()
        });

      if (error) {
        console.error("Error guardando en Supabase:", error);
        ultimaSincronizacionOk = false;
        return false;
      }
    } catch (err) {
      console.error("Error guardando en Supabase:", err);
      ultimaSincronizacionOk = false;
      return false;
    }

    ultimaSincronizacionOk = true;
    return true;
  });
  ultimaOperacionGuardarProgreso = operacion;
  return operacion;
}

/**
 * Devuelve la promesa de la última escritura remota encolada.
 * @returns {Promise<boolean>} Resultado de la última sincronización.
 */
function esperarGuardadoProgreso() {
  return ultimaOperacionGuardarProgreso;
}

export {
  STORAGE_KEY,
  USER_ROW_ID,
  obtenerProgreso,
  guardarProgreso,
  esperarGuardadoProgreso,
  ultimaSincronizacionOk
};
