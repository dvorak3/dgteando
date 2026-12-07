/**
 * @module
 * @remarks
 * Persistencia local del progreso y sincronización explícita con Supabase.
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
let fusionarProgresoConfigurado = null;

/**
 * Configura la fusión de dominio desde el punto de composición de la aplicación.
 * @param {(local: ProgresoUsuario, nube: ProgresoUsuario, preferirLocal: boolean) => ProgresoUsuario} fusionar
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
 * @returns {Object} Operaciones de lectura, guardado y sincronización.
 */
function crearAlmacenLocal({
  getSupabaseClient = () => supabaseClient,
  getLocalStorage = () => globalThis.localStorage,
  getFetch = () => globalThis.fetch,
  getNow = () => Date.now(),
  getWindow = () => globalThis.window,
  getFusionarProgreso = () => fusionarProgresoConfigurado,
  onSyncState = () => {},
  logError = (...args) => console.error(...args)
} = {}) {
  let ultimaSincronizacionOk = true;
  let revision = 0;
  let hayPendiente = false;
  let sincronizacionEnCurso = null;
  let sincronizacionNubeEnCurso = null;

  /**
   * Actualiza el estado de sincronización y notifica a la interfaz.
   * @param {boolean} ok Indica si la última sincronización terminó correctamente.
   * @returns {void}
   */
  function marcarEstadoSincronizacion(ok) {
    ultimaSincronizacionOk = ok;
    onSyncState(ok);
  }

  /**
   * Obtiene el almacenamiento local inyectado.
   * @returns {Storage} Almacenamiento del navegador.
   */
  function leerAlmacen() {
    return getLocalStorage();
  }

  /**
   * Lee y analiza el progreso local si existe.
   * @returns {{progreso: ProgresoUsuario, existe: boolean}} Progreso y estado de existencia.
   */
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

  /**
   * Serializa y guarda el progreso local.
   * @param {ProgresoUsuario} progreso Estado que se persistirá.
   * @returns {void}
   */
  function guardarLocal(progreso) {
    leerAlmacen().setItem(STORAGE_KEY, JSON.stringify(progreso));
  }

  /**
   * Guarda la marca temporal de la última sincronización.
   * @param {string|null} marca Marca ISO de sincronización.
   * @returns {void}
   */
  function guardarMarcaSincronizacion(marca) {
    if (marca) leerAlmacen().setItem(STORAGE_SYNC_KEY, marca);
  }

  /**
   * Marca el progreso local como pendiente de sincronización.
   * @returns {void}
   */
  function marcarPendientePersistido() {
    leerAlmacen().setItem(STORAGE_PENDING_KEY, "true");
  }

  /**
   * Elimina la marca persistida de cambios pendientes.
   * @returns {void}
   */
  function limpiarPendientePersistido() {
    const almacen = leerAlmacen();
    if (typeof almacen.removeItem === "function") {
      almacen.removeItem(STORAGE_PENDING_KEY);
    } else {
      almacen.setItem(STORAGE_PENDING_KEY, "");
    }
  }

  /**
   * Restaura el estado pendiente desde el almacenamiento al iniciar.
   * @returns {boolean} Si se restauró un cambio pendiente.
   */
  function restaurarPendiente() {
    if (hayPendiente || leerAlmacen().getItem(STORAGE_PENDING_KEY) !== "true") return false;
    hayPendiente = true;
    revision += 1;
    return true;
  }

  /**
   * Comprueba si la marca remota es posterior a la marca local.
   * @param {string|null} marcaNube Marca remota.
   * @param {string|null} marcaLocal Marca local.
   * @returns {boolean} Si la marca remota es válida y más nueva.
   */
  function marcaEsMasNueva(marcaNube, marcaLocal) {
    const tiempoNube = Date.parse(marcaNube);
    const tiempoLocal = Date.parse(marcaLocal || "");
    return Number.isFinite(tiempoNube)
      && (!Number.isFinite(tiempoLocal) || tiempoNube > tiempoLocal);
  }

  /**
   * Genera una marca ISO posterior a la marca local y al reloj actual.
   * @returns {string} Nueva marca temporal.
   */
  function nuevaMarcaSincronizacion() {
    const marcaLocal = leerAlmacen().getItem(STORAGE_SYNC_KEY);
    const tiempoLocal = Date.parse(marcaLocal || "");
    const siguienteMs = Number.isFinite(tiempoLocal) ? tiempoLocal + 1 : 0;
    return new Date(Math.max(getNow(), siguienteMs)).toISOString();
  }

  /**
   * Consulta la marca temporal del progreso remoto.
   * @returns {Promise<string|null>} Marca remota o null si aún no hay fila.
   * @throws {Error} Si falla la consulta remota.
   */
  async function consultarMarcaNube() {
    const { data, error } = await getSupabaseClient()
      .from("progreso")
      .select("updated_at")
      .eq("id", USER_ROW_ID)
      .maybeSingle();
    if (error) throw error;
    return data ? data.updated_at : null;
  }

  /**
   * Descarga la fila completa de progreso remoto.
   * @returns {Promise<Object|null>} Fila remota o null si no existe.
   * @throws {Error} Si falla la descarga.
   */
  async function descargarFilaNube() {
    const { data, error } = await getSupabaseClient()
      .from("progreso")
      .select("datos, updated_at")
      .eq("id", USER_ROW_ID)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  /**
   * Fusiona una fila remota con el estado local y actualiza la marca de sincronización.
   * @param {Object|null} fila Fila descargada desde Supabase.
   * @returns {Promise<boolean>} Si se fusionó y guardó la fila.
   */
  async function fusionarFilaNube(fila) {
    if (!fila || !fila.datos || typeof fila.datos !== "object") return false;
    const local = leerLocal();
    const fusionar = getFusionarProgreso();
    if (local.existe && !fusionar) return false;
    const fusionado = fusionar
      ? fusionar(local.progreso, fila.datos, hayPendiente)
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

  /**
   * Devuelve el progreso local actual.
   * @returns {ProgresoUsuario} Progreso guardado en el dispositivo.
   */
  function obtenerProgreso() {
    const { progreso } = leerLocal();
    return progreso;
  }

  /**
   * Obtiene la sesión autenticada necesaria para la petición keepalive.
   * @returns {Promise<Object>} Sesión autenticada.
   * @throws {Error} Si no hay sesión o falla su lectura.
   */
  async function obtenerSesion() {
    const { data, error } = await getSupabaseClient().auth.getSession();
    if (error) throw error;
    if (!data || !data.session || !data.session.access_token) {
      throw new Error("No hay sesión autenticada para subir el progreso.");
    }
    return data.session;
  }

  /**
   * Envía el progreso usando Fetch keepalive al cerrar la página.
   * @param {ProgresoUsuario} progreso Progreso que se enviará.
   * @param {string} marca Marca ISO que acompaña al progreso.
   * @param {string} accessToken Token de acceso de la sesión.
   * @returns {Promise<void>}
   * @throws {Error} Si el servidor rechaza la petición.
   */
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

  /**
   * Envía el progreso por la API de Supabase o mediante keepalive.
   * @param {ProgresoUsuario} progreso Progreso que se enviará.
   * @param {boolean} keepalive Si debe utilizarse la petición keepalive.
   * @param {string} marca Marca ISO que acompaña al progreso.
   * @returns {Promise<void>}
   * @throws {Error} Si falla la petición.
   */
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

  /**
   * Fusiona cambios remotos recientes antes de iniciar una subida.
   * @returns {Promise<ProgresoUsuario>} Progreso que debe enviarse.
   * @throws {Error} Si el progreso remoto no puede fusionarse.
   */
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

  /**
   * Envía los cambios pendientes hasta sincronizar la revisión más reciente.
   * @param {boolean} keepalive Si debe utilizarse la petición keepalive.
   * @returns {Promise<boolean>} Si se sincronizaron todos los cambios.
   */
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
    return !fallo;
  }

  /**
   * Vacía la cola de cambios pendientes, reutilizando una sincronización activa.
   * @param {{keepalive?: boolean}} [opciones] Opciones de envío.
   * @returns {Promise<boolean>} Si no quedan cambios pendientes.
   */
  function vaciarProgreso({ keepalive = false } = {}) {
    restaurarPendiente();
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

  /**
   * Guarda el progreso localmente y deja pendiente la sincronización remota.
   * @param {ProgresoUsuario} progreso Estado que se persistirá.
   * @returns {Promise<boolean>} true cuando se guardó localmente.
   */
  function guardarProgreso(progreso) {
    guardarLocal(progreso);
    marcarPendientePersistido();
    hayPendiente = true;
    revision += 1;
    return Promise.resolve(true);
  }

  /**
   * Espera a que el progreso pendiente se sincronice con la nube.
   * @returns {Promise<boolean>} Si la sincronización terminó correctamente.
   */
  function esperarGuardadoProgreso() {
    return vaciarProgreso();
  }

  const ventana = getWindow();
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

/**
 * Devuelve el progreso local actual desde el almacén compartido.
 * @returns {ProgresoUsuario} Progreso guardado en el dispositivo.
 */
function obtenerProgreso() {
  return almacenLocal.obtenerProgreso();
}

/**
 * Guarda el progreso en el almacén compartido y lo marca para sincronizar.
 * @param {ProgresoUsuario} progreso Estado que se persistirá.
 * @returns {Promise<boolean>} Si se guardó localmente.
 */
function guardarProgreso(progreso) {
  return almacenLocal.guardarProgreso(progreso);
}

/**
 * Espera a que se envíen los cambios pendientes del almacén compartido.
 * @returns {Promise<boolean>} Si se sincronizaron correctamente.
 */
function esperarGuardadoProgreso() {
  return almacenLocal.esperarGuardadoProgreso();
}

/**
 * Sincroniza el progreso compartido desde Supabase si hay una versión más reciente.
 * @returns {Promise<boolean>} Si se descargó y fusionó el progreso remoto.
 */
function sincronizarDesdeNube() {
  return almacenLocal.sincronizarDesdeNube();
}

export {
  STORAGE_KEY,
  STORAGE_SYNC_KEY,
  STORAGE_PENDING_KEY,
  USER_ROW_ID,
  crearAlmacenLocal,
  configurarFusionProgreso,
  obtenerProgreso,
  guardarProgreso,
  esperarGuardadoProgreso,
  sincronizarDesdeNube,
  ultimaSincronizacionOk
};
