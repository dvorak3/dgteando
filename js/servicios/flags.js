/**
 * @module
 * @remarks
 * Gestión local y remota de flags y correcciones de preguntas.
 */

import { normalizarParchePregunta } from "../datos/parche-pregunta.js";
import { claveTarjeta } from "../datos/tarjeta.js";
import { SUPABASE_KEY, SUPABASE_URL, supabaseClient } from "./../infra/supabase.js";
import { STORAGE_KEY, obtenerProgreso } from "./../infra/almacen-local.js";

/**
 * @typedef {import("../datos/parche-pregunta.js").ParchePregunta} ParchePregunta
 */

const FLAGS_COLA_KEY = "flags_sesion_pendientes";
const TABLA_FLAGS = "flags_preguntas";
const FLAG_CONFLICTO = "user_id,pregunta_id";
const TABLA_LOTES_FLAGS = "flags_sesiones";
const BUCKET_IMAGENES_FLAGS = "preguntas-pendientes";
const MAX_TAMANO_IMAGEN_FLAG = 5 * 1024 * 1024;
const TIPOS_IMAGEN_FLAG = Object.freeze({
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp"
});
let colaFlagsSesionMemoria = null;
let sesionFlagsPromise = null;
let sincronizacionFlagsEnCurso = null;

/**
 * Convierte un parche normalizado en la fila que acepta la tabla flags_preguntas.
 * @param {ParchePregunta} parche Corrección a serializar.
 * @param {string} userId ID del usuario autenticado.
 * @returns {Object} Fila Supabase con nombres de columna de la tabla.
 */
function filaFlagDesdeParche(parche, userId) {
  return {
    user_id: userId,
    pregunta_id: claveTarjeta(parche.testId, parche.preguntaIdx),
    test_id: parche.testId,
    pregunta_idx: parche.preguntaIdx,
    enunciado: parche.enunciado,
    opciones: parche.opciones,
    correcta: parche.correcta,
    explicacion: parche.explicacion || null,
    nota: parche.nota || null,
    ...(parche.esNueva ? { es_nueva: true } : {}),
    ...(parche.imagenStoragePath ? { imagen_storage_path: parche.imagenStoragePath } : {})
  };
}

/**
 * Genera un UUID v4 para identificar de forma idempotente un lote de flags.
 * @returns {string} Identificador UUID.
 */
function nuevoIdLoteFlags() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Lee y valida la cola de flags desde memoria o localStorage.
 * @returns {{id: string, flags: ParchePregunta[]}|null} Lote pendiente o null si está vacío.
 * @throws {Error} Si la cola persistida tiene formato inválido.
 */
function leerColaFlagsSesion() {
  if (colaFlagsSesionMemoria) return colaFlagsSesionMemoria;
  const serializada = localStorage.getItem(FLAGS_COLA_KEY);
  if (!serializada) return null;
  const cola = JSON.parse(serializada);
  if (!cola || typeof cola.id !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cola.id)
      || !Array.isArray(cola.flags)) {
    throw new Error("La cola local de correcciones tiene un formato no válido.");
  }
  const flags = cola.flags.map(normalizarParchePregunta);
  if (flags.some((flag) => !flag)) {
    throw new Error("La cola local contiene una corrección no válida.");
  }
  cola.flags = flags;
  colaFlagsSesionMemoria = cola;
  return cola;
}

/**
 * Actualiza la cola en memoria y la persiste o elimina de localStorage.
 * @param {{id: string, flags: ParchePregunta[]}|null} cola Cola pendiente o null para vaciarla.
 * @returns {void}
 */
function guardarColaFlagsSesion(cola) {
  colaFlagsSesionMemoria = cola;
  if (cola) localStorage.setItem(FLAGS_COLA_KEY, JSON.stringify(cola));
  else localStorage.removeItem(FLAGS_COLA_KEY);
}

/**
 * Añade o reemplaza una corrección en el lote activo de la sesión.
 * @param {*} payload Datos de la corrección que se validarán.
 * @returns {string} ID del lote que contiene la corrección.
 * @throws {Error} Si los datos no forman un parche válido.
 */
function encolarFlagSesion(payload) {
  const parche = normalizarParchePregunta(payload);
  if (!parche) throw new Error("No se puede encolar una corrección no válida.");
  const clave = claveTarjeta(parche.testId, parche.preguntaIdx);
  const cola = leerColaFlagsSesion() || { id: nuevoIdLoteFlags(), flags: [] };
  const existentes = cola.flags.filter((flag) =>
    claveTarjeta(flag.testId, flag.preguntaIdx) !== clave
  );
  existentes.push(parche);
  cola.flags = existentes;
  guardarColaFlagsSesion(cola);
  return cola.id;
}

/**
 * Obtiene la sesión Supabase activa sin crear una nueva.
 * @returns {Promise<Object|null>} Sesión autenticada o null.
 * @throws {Error} Si Supabase devuelve un error.
 */
async function obtenerSesionExistente() {
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) throw error;
  return data && data.session ? data.session : null;
}

/**
 * Reutiliza una sesión existente o crea una sesión anónima para sincronizar flags.
 * @returns {Promise<Object>} Sesión Supabase con usuario.
 * @throws {Error} Si no se puede crear u obtener una sesión válida.
 */
async function iniciarSesionAnonimaSiHaceFalta() {
  const sesion = await obtenerSesionExistente();
  if (sesion && sesion.user) return sesion;

  const { data, error } = await supabaseClient.auth.signInAnonymously();
  if (error) throw error;
  if (!data || !data.session || !data.user) {
    throw new Error("Supabase no devolvió una sesión anónima válida.");
  }
  return data.session;
}

/**
 * Comparte la promesa de preparación de sesión para evitar inicios simultáneos.
 * @returns {Promise<Object>} Sesión autenticada que se utilizará para los flags.
 */
function prepararSesionFlags() {
  if (!sesionFlagsPromise) {
    sesionFlagsPromise = iniciarSesionAnonimaSiHaceFalta();
  }
  const tarea = sesionFlagsPromise;
  return tarea.finally(() => {
    if (sesionFlagsPromise === tarea) sesionFlagsPromise = null;
  });
}

/**
 * Persiste un parche de pregunta en la propiedad _parchesPreguntas de localStorage.
 * @param {ParchePregunta} parche Corrección ya normalizada.
 * @returns {void}
 */
function guardarParcheLocal(parche) {
  const progreso = obtenerProgreso();
  if (!progreso._parchesPreguntas || typeof progreso._parchesPreguntas !== "object") {
    progreso._parchesPreguntas = {};
  }
  const clave = claveTarjeta(parche.testId, parche.preguntaIdx);
  progreso._parchesPreguntas[clave] = parche;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progreso));
}

/**
 * Guarda una corrección local, la añade al lote de sesión y opcionalmente sube su imagen.
 * @param {Object} payload Datos de la corrección, incluyendo imagenArchivo opcional.
 * @returns {Object|Promise<Object>} Resultado local inmediato o promesa si se sube una imagen.
 * @throws {Error} Si la corrección o la imagen no es válida.
 * @mermaid
 * ```mermaid
 * sequenceDiagram
 *   participant UI as Modal de corrección
 *   participant Local as localStorage
 *   participant Queue as Cola de sesión
 *   participant Auth as Supabase Auth
 *   UI->>Local: validar y guardar parche
 *   Local->>Queue: encolar corrección
 *   opt Imagen adjunta
 *     Queue->>Auth: preparar sesión
 *     Auth-->>Queue: sesión anónima o existente
 *     Queue->>Queue: subir imagen a Storage
 *   end
 *   Queue-->>UI: parche guardado localmente
 * ```
 */
function guardarFlagPregunta(payload) {
  const base = normalizarParchePregunta(payload);
  if (!base) {
    throw new Error("Corrección no válida: revisa el enunciado, las opciones (2 o 3) y la respuesta correcta.");
  }
  /**
   * Completa el guardado local con la URL de imagen si se subió.
   * @param {{url: string, path: string}|null} [imagenSubida=null] Datos de imagen remota.
   * @returns {{ok: true, parche: ParchePregunta, nube: string, loteId: string}} Resultado guardado.
   */
  const guardar = (imagenSubida = null) => {
    const clave = claveTarjeta(base.testId, base.preguntaIdx);
    const ahora = new Date().toISOString();
    const progreso = obtenerProgreso();
    const previo = normalizarParchePregunta(progreso._parchesPreguntas && progreso._parchesPreguntas[clave]);
    const parche = {
      ...base,
      ...(imagenSubida ? {
        imagen: imagenSubida.url,
        imagenStoragePath: imagenSubida.path
      } : {}),
      creadoEn: (previo && previo.creadoEn) || ahora,
      actualizadoEn: ahora,
      sincronizado: false
    };
    guardarParcheLocal(parche);
    const loteId = encolarFlagSesion(parche);
    prepararSesionFlags().catch((err) => {
      console.error("No se pudo preparar la sesión de Supabase para las correcciones:", err);
    });
    return { ok: true, parche, nube: "pendiente", loteId };
  };

  const archivo = payload && payload.imagenArchivo;
  if (!archivo) return guardar();
  if (typeof archivo.arrayBuffer !== "function" || !TIPOS_IMAGEN_FLAG[archivo.type]) {
    throw new Error("La imagen debe ser JPG, PNG o WebP.");
  }
  if (!Number.isFinite(archivo.size) || archivo.size <= 0 || archivo.size > MAX_TAMANO_IMAGEN_FLAG) {
    throw new Error("La imagen debe ocupar entre 1 byte y 5 MB.");
  }

  return prepararSesionFlags().then(async (sesion) => {
    if (!sesion || !sesion.user || !sesion.user.id) {
      throw new Error("No hay sesión autenticada para subir la imagen.");
    }
    const extension = TIPOS_IMAGEN_FLAG[archivo.type];
    const ruta = `${sesion.user.id}/${base.testId}/${base.preguntaIdx + 1}-${nuevoIdLoteFlags()}.${extension}`;
    const { error } = await supabaseClient.storage
      .from(BUCKET_IMAGENES_FLAGS)
      .upload(ruta, archivo, { contentType: archivo.type, upsert: false });
    if (error) throw new Error(`No se pudo subir la imagen: ${error.message || error}`);
    const { data } = supabaseClient.storage.from(BUCKET_IMAGENES_FLAGS).getPublicUrl(ruta);
    if (!data || !data.publicUrl) throw new Error("Supabase no devolvió la URL pública de la imagen.");
    return guardar({ url: data.publicUrl, path: ruta });
  });
}

/**
 * Envía filas y marcador de lote con fetch keepalive para cierres de página.
 * @param {Object[]} filas Filas de flags_preguntas.
 * @param {Object} marcador Registro idempotente del lote.
 * @param {string} accessToken Token de sesión Supabase.
 * @returns {Promise<void>}
 * @throws {Error} Si cualquiera de las peticiones HTTP falla.
 */
async function upsertFlagsConKeepalive(filas, marcador, accessToken) {
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=minimal"
  };
  const respuestaFlags = await fetch(
    `${SUPABASE_URL}/rest/v1/${TABLA_FLAGS}?on_conflict=${encodeURIComponent(FLAG_CONFLICTO)}`,
    { method: "POST", headers, body: JSON.stringify(filas), keepalive: true }
  );
  if (!respuestaFlags.ok) {
    throw new Error(`Error subiendo el lote de correcciones (${respuestaFlags.status}).`);
  }

  const respuestaMarcador = await fetch(
    `${SUPABASE_URL}/rest/v1/${TABLA_LOTES_FLAGS}?on_conflict=id`,
    {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify(marcador),
      keepalive: true
    }
  );
  if (!respuestaMarcador.ok) {
    throw new Error(`Error registrando el lote de correcciones (${respuestaMarcador.status}).`);
  }
}

/**
 * Inicia una sola sincronización concurrente del lote activo de flags.
 * @param {{keepalive?: boolean}} [opciones] Usa fetch keepalive para beforeunload.
 * @returns {Promise<{ok: boolean, enviados: number, sinCambios?: boolean, loteId?: string}>} Resultado.
 * @mermaid
 * ```mermaid
 * flowchart TD
 *   A[Solicitar sincronización] --> B{¿Hay una petición en curso?}
 *   B -- Sí --> C[Reutilizar promesa activa]
 *   B -- No --> D[Ejecutar envío del lote]
 *   D --> E[Upsert de flags y marcador]
 *   E --> F[Marcar parches locales sincronizados]
 *   F --> G[Retirar solo las correcciones enviadas]
 * ```
 */
function sincronizarFlagsSesion({ keepalive = false } = {}) {
  if (sincronizacionFlagsEnCurso) return sincronizacionFlagsEnCurso;
  const tarea = ejecutarSincronizacionFlagsSesion(keepalive);
  sincronizacionFlagsEnCurso = tarea;
  return tarea.finally(() => {
    if (sincronizacionFlagsEnCurso === tarea) sincronizacionFlagsEnCurso = null;
  });
}

/**
 * Sube el lote completo, marca sus parches sincronizados y conserva cambios nuevos concurrentes.
 * @param {boolean} keepalive Indica si la página se está cerrando.
 * @returns {Promise<{ok: boolean, enviados: number, sinCambios?: boolean, loteId?: string}>} Resultado.
 * @throws {Error} Si no hay sesión o Supabase rechaza la sincronización.
 */
async function ejecutarSincronizacionFlagsSesion(keepalive) {
  const cola = leerColaFlagsSesion();
  if (!cola || !cola.flags.length) return { ok: true, enviados: 0, sinCambios: true };

  let sesion;
  if (keepalive) {
    sesion = sesionFlagsPromise ? await sesionFlagsPromise : await obtenerSesionExistente();
  } else {
    sesion = await prepararSesionFlags();
  }
  if (!sesion || !sesion.user || !sesion.access_token) {
    throw new Error("No hay sesión autenticada para subir las correcciones.");
  }

  const enviados = cola.flags.map((parche) => filaFlagDesdeParche(parche, sesion.user.id));
  const marcador = { id: cola.id, user_id: sesion.user.id, flags_count: enviados.length };
  if (keepalive) {
    await upsertFlagsConKeepalive(enviados, marcador, sesion.access_token);
  } else {
    const { error: errorFlags } = await supabaseClient
      .from(TABLA_FLAGS)
      .upsert(enviados, { onConflict: FLAG_CONFLICTO });
    if (errorFlags) throw errorFlags;

    const { error: errorMarcador } = await supabaseClient
      .from(TABLA_LOTES_FLAGS)
      .upsert(marcador, { onConflict: "id", ignoreDuplicates: true });
    if (errorMarcador) throw errorMarcador;
  }

  const progreso = obtenerProgreso();
  const actualizacionesPorClave = new Map(cola.flags.map((parche) => [
    claveTarjeta(parche.testId, parche.preguntaIdx),
    parche.actualizadoEn
  ]));
  enviados.forEach((fila) => {
    const parche = progreso._parchesPreguntas
      && progreso._parchesPreguntas[fila.pregunta_id];
    if (parche && parche.actualizadoEn === actualizacionesPorClave.get(fila.pregunta_id)) {
      parche.sincronizado = true;
    }
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progreso));

  const colaActual = leerColaFlagsSesion();
  const clavesEnviadas = new Set(cola.flags.map((parche) =>
    `${claveTarjeta(parche.testId, parche.preguntaIdx)}:${parche.actualizadoEn}`
  ));
  const restantes = colaActual.flags.filter((parche) =>
    !clavesEnviadas.has(`${claveTarjeta(parche.testId, parche.preguntaIdx)}:${parche.actualizadoEn}`)
  );
  guardarColaFlagsSesion(restantes.length ? { id: nuevoIdLoteFlags(), flags: restantes } : null);
  return { ok: true, enviados: enviados.length, loteId: cola.id };
}

export {
  filaFlagDesdeParche,
  nuevoIdLoteFlags,
  leerColaFlagsSesion,
  guardarColaFlagsSesion,
  encolarFlagSesion,
  obtenerSesionExistente,
  iniciarSesionAnonimaSiHaceFalta,
  prepararSesionFlags,
  guardarParcheLocal,
  guardarFlagPregunta,
  upsertFlagsConKeepalive,
  sincronizarFlagsSesion,
  ejecutarSincronizacionFlagsSesion
};
