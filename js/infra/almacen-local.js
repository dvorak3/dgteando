/**
 * @module
 * @remarks
 * Persistencia local y sincronización del progreso con Supabase.
 */

import { SUPABASE_KEY, SUPABASE_URL, supabaseClient } from "./supabase.js";

/**
 * Progreso serializable guardado en localStorage y sincronizado como JSON en Supabase.
 * @typedef {Object<string, *>} ProgresoUsuario
 */

const STORAGE_KEY = "progreso_tests";
const STORAGE_SYNC_KEY = "progreso_tests_ultima_sincronizacion";
const STORAGE_PENDING_KEY = "progreso_tests_pendiente";
const USER_ROW_ID = "mi_progreso";
const DEBOUNCE_MS = 10_000;
let fusionarProgresoConfigurado = null;

/**
 * Configura la fusión de dominio desde el punto de composición de la aplicación.
 * @param {(local: ProgresoUsuario, nube: ProgresoUsuario) => ProgresoUsuario} fusionar
 * @returns {void}
 */
function configurarFusionProgreso(fusionar) {
  if (typeof fusionar !== "function") {
    throw new TypeError("La fusión del progreso debe ser una función.");
  }
  fusionarProgresoConfigurado = fusionar;
}

/**
 * Crea la persistencia del progreso con dependencias sustituibles para su validación.
 * @param {Object} deps Dependencias de almacenamiento, reloj y red.
 */
function crearAlmacenLocal({
  getSupabaseClient = () => supabaseClient,
  getLocalStorage = () => globalThis.localStorage,
  getFetch = () => globalThis.fetch,
  getNow = () => Date.now(),
  setTimer = (callback, delay) => globalThis.setTimeout(callback, delay),
  clearTimer = (timer) => globalThis.clearTimeout(timer),
  getDocument = () => globalThis.document,
  getWindow = () => globalThis.window,
  getFusionarProgreso = () => fusionarProgresoConfigurado,
  onSyncState = () => {},
  logError = (...args) => console.error(...args)
} = {}) {
  let ultimaSincronizacionOk = true;
  let temporizador = null;
  let revision = 0;
  let hayPendiente = false;
  let sincronizacionEnCurso = null;
  let sincronizacionNubeEnCurso = null;
  let promesasPendientes = [];

  function marcarEstadoSincronizacion(ok) {
    ultimaSincronizacionOk = ok;
    onSyncState(ok);
  }

  function leerAlmacen() {
    return getLocalStorage();
  }

  function leerLocal() {
    const almacen = leerAlmacen();
    const texto = almacen.getItem(STORAGE_KEY);
    if (texto === null) return { progreso: {}, existe: false };
    try {
      return { progreso: JSON.parse(texto) || {}, existe: true };
    } catch {
      return { progreso: {}, existe: false };
    }
  }

  function guardarLocal(progreso) {
    leerAlmacen().setItem(STORAGE_KEY, JSON.stringify(progreso));
  }

  function guardarMarcaSincronizacion(marca) {
    if (marca) leerAlmacen().setItem(STORAGE_SYNC_KEY, marca);
  }

  function marcarPendientePersistido() {
    leerAlmacen().setItem(STORAGE_PENDING_KEY, "true");
  }

  function limpiarPendientePersistido() {
    const almacen = leerAlmacen();
    if (typeof almacen.removeItem === "function") {
      almacen.removeItem(STORAGE_PENDING_KEY);
    } else {
      almacen.setItem(STORAGE_PENDING_KEY, "");
    }
  }

  function programarSubida() {
    if (temporizador !== null) clearTimer(temporizador);
    temporizador = setTimer(() => {
      temporizador = null;
      void vaciarProgreso().catch((error) => {
        logError("Error guardando en Supabase:", error);
      });
    }, DEBOUNCE_MS);
  }

  function restaurarPendiente() {
    if (hayPendiente || leerAlmacen().getItem(STORAGE_PENDING_KEY) !== "true") return;
    hayPendiente = true;
    revision += 1;
    programarSubida();
  }

  function marcaEsMasNueva(marcaNube, marcaLocal) {
    const tiempoNube = Date.parse(marcaNube);
    const tiempoLocal = Date.parse(marcaLocal || "");
    return Number.isFinite(tiempoNube)
      && (!Number.isFinite(tiempoLocal) || tiempoNube > tiempoLocal);
  }

  function nuevaMarcaSincronizacion() {
    const marcaLocal = leerAlmacen().getItem(STORAGE_SYNC_KEY);
    const tiempoLocal = Date.parse(marcaLocal || "");
    const siguienteMs = Number.isFinite(tiempoLocal) ? tiempoLocal + 1 : 0;
    return new Date(Math.max(getNow(), siguienteMs)).toISOString();
  }

  async function consultarMarcaNube() {
    const { data, error } = await getSupabaseClient()
      .from("progreso")
      .select("updated_at")
      .eq("id", USER_ROW_ID)
      .maybeSingle();
    if (error) throw error;
    return data ? data.updated_at : null;
  }

  async function descargarFilaNube() {
    const { data, error } = await getSupabaseClient()
      .from("progreso")
      .select("datos, updated_at")
      .eq("id", USER_ROW_ID)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function fusionarFilaNube(fila) {
    if (!fila || !fila.datos || typeof fila.datos !== "object") return false;
    const local = leerLocal();
    const fusionar = getFusionarProgreso();
    if (local.existe && !fusionar) return false;
    const fusionado = fusionar
      ? fusionar(local.progreso, fila.datos)
      : fila.datos;
    guardarLocal(fusionado);
    guardarMarcaSincronizacion(fila.updated_at);
    return true;
  }

  /**
   * Consulta la marca ligera y descarga el progreso completo solo si hace falta.
   * @returns {Promise<boolean>} Si se descargó y fusionó el documento remoto.
   */
  function sincronizarDesdeNube() {
    restaurarPendiente();
    if (sincronizacionNubeEnCurso) return sincronizacionNubeEnCurso;
    const tarea = (async () => {
      try {
        const { existe } = leerLocal();
        if (!existe) {
          const fila = await descargarFilaNube();
          return await fusionarFilaNube(fila);
        }

        const marcaNube = await consultarMarcaNube();
        const marcaLocal = leerAlmacen().getItem(STORAGE_SYNC_KEY);
        if (!marcaNube || !marcaEsMasNueva(marcaNube, marcaLocal)) return false;
        if (!getFusionarProgreso()) return false;
        const fila = await descargarFilaNube();
        return await fusionarFilaNube(fila);
      } catch (error) {
        logError("Error leyendo progreso de Supabase:", error);
        return false;
      }
    })();
    const operacion = tarea.finally(() => {
      if (sincronizacionNubeEnCurso === operacion) sincronizacionNubeEnCurso = null;
    });
    sincronizacionNubeEnCurso = operacion;
    return operacion;
  }

  function obtenerProgreso() {
    const { progreso } = leerLocal();
    void sincronizarDesdeNube();
    return progreso;
  }

  async function obtenerSesion() {
    const { data, error } = await getSupabaseClient().auth.getSession();
    if (error) throw error;
    if (!data || !data.session || !data.session.access_token) {
      throw new Error("No hay sesión autenticada para subir el progreso.");
    }
    return data.session;
  }

  async function subirConKeepalive(progreso, marca, accessToken) {
    const respuesta = await getFetch()(
      `${SUPABASE_URL}/rest/v1/progreso?on_conflict=id`,
      {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal"
        },
        body: JSON.stringify({
          id: USER_ROW_ID,
          datos: progreso,
          updated_at: marca
        }),
        keepalive: true
      }
    );
    if (!respuesta.ok) {
      throw new Error(`Error subiendo el progreso (${respuesta.status}).`);
    }
  }

  async function subir(progreso, keepalive, marca) {
    if (keepalive) {
      const sesion = await obtenerSesion();
      await subirConKeepalive(progreso, marca, sesion.access_token);
      return;
    }

    const { error } = await getSupabaseClient()
      .from("progreso")
      .upsert({
        id: USER_ROW_ID,
        datos: progreso,
        updated_at: marca
      });
    if (error) throw error;
  }

  async function prepararSubida() {
    const marcaNube = await consultarMarcaNube();
    const marcaLocal = leerAlmacen().getItem(STORAGE_SYNC_KEY);
    if (!marcaNube || !marcaEsMasNueva(marcaNube, marcaLocal)) {
      return leerLocal().progreso;
    }

    const fusionar = getFusionarProgreso();
    if (!fusionar) {
      throw new Error("No se puede fusionar el progreso remoto sin una función de fusión.");
    }
    const fila = await descargarFilaNube();
    if (!await fusionarFilaNube(fila)) {
      throw new Error("No se pudo fusionar el progreso remoto.");
    }
    return leerLocal().progreso;
  }

  async function ejecutarSubida(keepalive) {
    let fallo = false;
    while (hayPendiente) {
      const revisionEnviada = revision;
      let marca;
      try {
        let progreso = await prepararSubida();
        marca = nuevaMarcaSincronizacion();
        guardarLocal(progreso);
        try {
          await subir(progreso, keepalive, marca);
        } catch (errorSubida) {
          const marcaNube = await consultarMarcaNube();
          const marcaLocal = leerAlmacen().getItem(STORAGE_SYNC_KEY);
          if (!marcaEsMasNueva(marcaNube, marcaLocal)) throw errorSubida;
          const fila = await descargarFilaNube();
          if (!await fusionarFilaNube(fila)) {
            throw new Error("No se pudo fusionar el progreso remoto tras el conflicto.");
          }
          progreso = leerLocal().progreso;
          marca = nuevaMarcaSincronizacion();
          guardarLocal(progreso);
          await subir(progreso, keepalive, marca);
        }

        guardarMarcaSincronizacion(marca);
        if (revisionEnviada === revision) {
          hayPendiente = false;
          limpiarPendientePersistido();
        } else {
          break;
        }
      } catch (error) {
        logError("Error guardando en Supabase:", error);
        marcarEstadoSincronizacion(false);
        fallo = true;
        hayPendiente = true;
        break;
      }
    }

    if (!hayPendiente) marcarEstadoSincronizacion(true);
    if (fallo || !hayPendiente) {
      promesasPendientes.splice(0).forEach((resolver) => resolver(!fallo));
    }
    return !fallo;
  }

  function vaciarProgreso({ keepalive = false } = {}) {
    restaurarPendiente();
    if (temporizador !== null) {
      clearTimer(temporizador);
      temporizador = null;
    }
    if (sincronizacionEnCurso) {
      return sincronizacionEnCurso.then((resultado) => (
        resultado && hayPendiente
          ? vaciarProgreso({ keepalive })
          : resultado
      ));
    }
    if (!hayPendiente) return Promise.resolve(true);

    const tarea = ejecutarSubida(keepalive);
    const operacion = tarea.finally(() => {
      if (sincronizacionEnCurso === operacion) sincronizacionEnCurso = null;
    });
    sincronizacionEnCurso = operacion;
    return operacion;
  }

  function guardarProgreso(progreso) {
    guardarLocal(progreso);
    marcarPendientePersistido();
    hayPendiente = true;
    revision += 1;
    const promesa = new Promise((resolve) => promesasPendientes.push(resolve));
    programarSubida();
    return promesa;
  }

  function esperarGuardadoProgreso() {
    return vaciarProgreso();
  }

  function vaciarAlSalir() {
    const documento = getDocument();
    if (documento && documento.visibilityState === "hidden") {
      void vaciarProgreso({ keepalive: true }).catch((error) => {
        logError("Error guardando el progreso al salir:", error);
      });
    }
  }

  const documento = getDocument();
  const ventana = getWindow();
  if (documento && typeof documento.addEventListener === "function") {
    documento.addEventListener("visibilitychange", vaciarAlSalir);
  }
  if (ventana && typeof ventana.addEventListener === "function") {
    ventana.addEventListener("pagehide", () => {
      void vaciarProgreso({ keepalive: true }).catch((error) => {
        logError("Error guardando el progreso al salir:", error);
      });
    });
  }

  return {
    obtenerProgreso,
    guardarProgreso,
    esperarGuardadoProgreso,
    sincronizarDesdeNube,
    vaciarProgreso,
    get ultimaSincronizacionOk() {
      return ultimaSincronizacionOk;
    }
  };
}

let ultimaSincronizacionOk = true;
const almacenLocal = crearAlmacenLocal({
  onSyncState: (ok) => {
    ultimaSincronizacionOk = ok;
  }
});

function obtenerProgreso() {
  return almacenLocal.obtenerProgreso();
}

function guardarProgreso(progreso) {
  return almacenLocal.guardarProgreso(progreso);
}

function esperarGuardadoProgreso() {
  return almacenLocal.esperarGuardadoProgreso();
}

function sincronizarDesdeNube() {
  return almacenLocal.sincronizarDesdeNube();
}

export {
  STORAGE_KEY,
  STORAGE_SYNC_KEY,
  STORAGE_PENDING_KEY,
  USER_ROW_ID,
  DEBOUNCE_MS,
  crearAlmacenLocal,
  configurarFusionProgreso,
  obtenerProgreso,
  guardarProgreso,
  esperarGuardadoProgreso,
  sincronizarDesdeNube,
  ultimaSincronizacionOk
};
