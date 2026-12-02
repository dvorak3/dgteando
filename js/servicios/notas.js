/**
 * @module
 * @remarks Guarda notas personales en las tarjetas del progreso local.
 */

import { NOTA_MAX } from "../datos/tarjeta.js";
import { conNota } from "../motor/notas.js";
import { obtenerProgreso, guardarProgreso } from "../infra/almacen-local.js";
import { obtenerTarjetas } from "./mazo.js";

/**
 * Crea el caso de uso de guardar o borrar notas en tarjetas existentes.
 * @param {{
 *   obtenerTarjetas: () => Object<string, *>,
 *   obtenerProgreso: () => Object<string, *>,
 *   guardarProgreso: (progreso: Object<string, *>) => Promise<*>,
 *   ahora: () => number
 * }} dependencias Lectores y persistencia del progreso.
 * @returns {(claveTarjeta: string, texto: string) => Promise<{nota: string|undefined, notaActualizadaEn: number}>} Caso de uso.
 */
function crearGuardarNotaTarjeta(dependencias) {
  const { obtenerTarjetas: leerTarjetas, obtenerProgreso: leerProgreso, guardarProgreso: persistirProgreso, ahora } = dependencias;
  return async function guardarNotaTarjeta(claveTarjeta, texto) {
    const tarjeta = leerTarjetas()[claveTarjeta];
    if (!tarjeta || typeof tarjeta !== "object") {
      throw new Error(`No existe la tarjeta "${claveTarjeta}".`);
    }

    const tarjetaActualizada = conNota(tarjeta, texto, ahora());
    const progreso = leerProgreso();
    progreso._tarjetas = {
      ...progreso._tarjetas,
      [claveTarjeta]: tarjetaActualizada
    };
    await persistirProgreso(progreso);

    return {
      nota: tarjetaActualizada.nota,
      notaActualizadaEn: tarjetaActualizada.notaActualizadaEn
    };
  };
}

const guardarNotaTarjeta = crearGuardarNotaTarjeta({
  obtenerTarjetas,
  obtenerProgreso,
  guardarProgreso,
  ahora: () => Date.now()
});

export { NOTA_MAX, crearGuardarNotaTarjeta, guardarNotaTarjeta };
