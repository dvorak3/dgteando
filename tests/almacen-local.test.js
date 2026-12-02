import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
globalThis.WebSocket = require("ws");
const {
  crearAlmacenLocal,
  DEBOUNCE_MS,
  STORAGE_KEY,
  STORAGE_PENDING_KEY,
  STORAGE_SYNC_KEY
} = await import("../js/infra/almacen-local.js");

function crearAlmacenMemoria(datos = {}) {
  const valores = new Map(Object.entries(datos));
  return {
    getItem(clave) {
      return valores.has(clave) ? valores.get(clave) : null;
    },
    setItem(clave, valor) {
      valores.set(clave, String(valor));
    },
    removeItem(clave) {
      valores.delete(clave);
    }
  };
}

function crearReloj(inicial = Date.parse("2026-12-02T12:00:00.000Z")) {
  let ahora = inicial;
  let siguienteId = 0;
  const tareas = new Map();
  return {
    getNow: () => ahora,
    setTimer(callback, delay) {
      const id = ++siguienteId;
      tareas.set(id, { callback, vence: ahora + delay });
      return id;
    },
    clearTimer(id) {
      tareas.delete(id);
    },
    avanzar(ms) {
      ahora += ms;
      const vencidas = [...tareas.entries()]
        .filter(([, tarea]) => tarea.vence <= ahora)
        .sort(([, primera], [, segunda]) => primera.vence - segunda.vence);
      vencidas.forEach(([id, tarea]) => {
        tareas.delete(id);
        tarea.callback();
      });
    }
  };
}

function crearEventos() {
  const listeners = new Map();
  return {
    visibilityState: "visible",
    addEventListener(tipo, listener) {
      listeners.set(tipo, listener);
    },
    emitir(tipo) {
      const listener = listeners.get(tipo);
      if (listener) listener();
    }
  };
}

function crearCliente({
  fila = null,
  erroresSubida = [],
  alFallarSubida = () => {},
  antesDeSubir = async () => {}
} = {}) {
  const consultas = [];
  const subidas = [];
  const cliente = {
    auth: {
      async getSession() {
        return { data: { session: { access_token: "token-test" } }, error: null };
      }
    },
    from(tabla) {
      let seleccion = "";
      return {
        select(columnas) {
          seleccion = columnas;
          return this;
        },
        eq(columna, valor) {
          assert.equal(tabla, "progreso");
          assert.equal(columna, "id");
          assert.equal(valor, "mi_progreso");
          return this;
        },
        async maybeSingle() {
          consultas.push(seleccion);
          if (seleccion === "updated_at") {
            return { data: fila ? { updated_at: fila.updated_at } : null, error: null };
          }
          return { data: fila, error: null };
        },
        async upsert(datos) {
          subidas.push(datos);
          await antesDeSubir(datos, subidas.length);
          const error = erroresSubida.shift();
          if (error) {
            alFallarSubida(error, datos, (nuevaFila) => {
              fila = nuevaFila;
            });
            return { error };
          }
          fila = datos;
          return { error: null };
        }
      };
    }
  };
  return {
    cliente,
    consultas,
    subidas,
    obtenerFila: () => fila,
    reemplazarFila: (nuevaFila) => {
      fila = nuevaFila;
    }
  };
}

function crearPrueba({
  datosLocales = {},
  filaNube = null,
  erroresSubida = [],
  alFallarSubida,
  antesDeSubir,
  getFusionarProgreso
} = {}) {
  const almacen = crearAlmacenMemoria(datosLocales);
  const reloj = crearReloj();
  const nube = crearCliente({ fila: filaNube, erroresSubida, alFallarSubida, antesDeSubir });
  const documento = crearEventos();
  const ventana = crearEventos();
  const solicitudesKeepalive = [];
  const errores = [];
  const api = crearAlmacenLocal({
    getSupabaseClient: () => nube.cliente,
    getLocalStorage: () => almacen,
    getFetch: () => async (url, opciones) => {
      solicitudesKeepalive.push({ url, opciones });
      return { ok: true, status: 204 };
    },
    getNow: reloj.getNow,
    setTimer: reloj.setTimer,
    clearTimer: reloj.clearTimer,
    getDocument: () => documento,
    getWindow: () => ventana,
    getFusionarProgreso,
    logError: (...args) => errores.push(args)
  });
  return { almacen, reloj, nube, documento, ventana, api, solicitudesKeepalive, errores };
}

async function asentarPromesas() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

function datosLocales(progreso, marca = "2026-12-02T12:00:00.000Z") {
  return {
    [STORAGE_KEY]: JSON.stringify(progreso),
    [STORAGE_SYNC_KEY]: marca
  };
}

test("varios guardados seguidos suben una vez al vencer los 10 segundos", async () => {
  const prueba = crearPrueba({
    datosLocales: datosLocales({ valor: 0 }),
    filaNube: { updated_at: "2026-12-02T12:00:00.000Z", datos: {} }
  });
  const promesaPrimera = prueba.api.guardarProgreso({ valor: 1 });
  prueba.reloj.avanzar(5_000);
  const promesaSegunda = prueba.api.guardarProgreso({ valor: 2 });
  prueba.reloj.avanzar(DEBOUNCE_MS - 1);
  await asentarPromesas();
  assert.equal(prueba.nube.subidas.length, 0);

  prueba.reloj.avanzar(1);
  await Promise.all([promesaPrimera, promesaSegunda]);
  assert.equal(prueba.nube.subidas.length, 1);
  assert.deepEqual(prueba.nube.subidas[0].datos, { valor: 2 });
});

test("cada guardado reinicia el temporizador de debounce", async () => {
  const prueba = crearPrueba({
    datosLocales: datosLocales({ valor: 0 }),
    filaNube: { updated_at: "2026-12-02T12:00:00.000Z", datos: {} }
  });
  const promesa = prueba.api.guardarProgreso({ valor: 1 });
  prueba.reloj.avanzar(DEBOUNCE_MS - 1);
  prueba.api.guardarProgreso({ valor: 2 });
  prueba.reloj.avanzar(1);
  await asentarPromesas();
  assert.equal(prueba.nube.subidas.length, 0);
  prueba.reloj.avanzar(DEBOUNCE_MS - 1);
  await promesa;
  assert.equal(prueba.nube.subidas.length, 1);
});

test("esperarGuardadoProgreso vacía inmediatamente el debounce pendiente", async () => {
  const prueba = crearPrueba({
    datosLocales: datosLocales({}),
    filaNube: { updated_at: "2026-12-02T12:00:00.000Z", datos: {} }
  });
  const guardado = prueba.api.guardarProgreso({ valor: "pendiente" });
  const espera = prueba.api.esperarGuardadoProgreso();

  assert.equal(await espera, true);
  assert.equal(await guardado, true);
  assert.equal(prueba.nube.subidas.length, 1);
  prueba.reloj.avanzar(DEBOUNCE_MS);
  assert.equal(prueba.nube.subidas.length, 1);
});

test("una marca local pendiente se reintenta tras recrear el almacenamiento", async () => {
  const prueba = crearPrueba({
    datosLocales: {
      ...datosLocales({ valor: "guardado local" }),
      [STORAGE_PENDING_KEY]: "true"
    },
    filaNube: { updated_at: "2026-12-02T12:00:00.000Z", datos: {} }
  });

  assert.equal(await prueba.api.esperarGuardadoProgreso(), true);
  assert.deepEqual(prueba.nube.subidas[0].datos, { valor: "guardado local" });
  assert.equal(prueba.almacen.getItem(STORAGE_PENDING_KEY), null);
});

test("un guardado durante una subida respeta su propio debounce", async () => {
  let liberarPrimeraSubida;
  const primeraSubidaBloqueada = new Promise((resolve) => {
    liberarPrimeraSubida = resolve;
  });
  const prueba = crearPrueba({
    datosLocales: datosLocales({}),
    filaNube: { updated_at: "2026-12-02T12:00:00.000Z", datos: {} },
    antesDeSubir: async (_datos, numero) => {
      if (numero === 1) await primeraSubidaBloqueada;
    }
  });
  const primerGuardado = prueba.api.guardarProgreso({ valor: 1 });
  prueba.reloj.avanzar(DEBOUNCE_MS);
  await asentarPromesas();
  const segundoGuardado = prueba.api.guardarProgreso({ valor: 2 });
  prueba.reloj.avanzar(DEBOUNCE_MS);
  await asentarPromesas();
  assert.equal(prueba.nube.subidas.length, 1);

  liberarPrimeraSubida();
  await Promise.all([primerGuardado, segundoGuardado]);
  assert.equal(prueba.nube.subidas.length, 2);
  assert.deepEqual(prueba.nube.subidas[1].datos, { valor: 2 });
});

test("visibilitychange hidden vacía lo pendiente con una petición keepalive", async () => {
  const prueba = crearPrueba({
    datosLocales: datosLocales({}),
    filaNube: { updated_at: "2026-12-02T12:00:00.000Z", datos: {} }
  });
  const guardado = prueba.api.guardarProgreso({ valor: "local" });
  prueba.documento.visibilityState = "hidden";
  prueba.documento.emitir("visibilitychange");
  await guardado;

  assert.equal(prueba.solicitudesKeepalive.length, 1);
  assert.equal(prueba.solicitudesKeepalive[0].opciones.keepalive, true);
  assert.equal(JSON.parse(prueba.solicitudesKeepalive[0].opciones.body).datos.valor, "local");
});

test("sin progreso local descarga y guarda el documento remoto", async () => {
  const fila = {
    updated_at: "2026-12-02T11:00:00.000Z",
    datos: { valor: "nube" }
  };
  const prueba = crearPrueba({ filaNube: fila });
  assert.deepEqual(prueba.api.obtenerProgreso(), {});
  await prueba.api.sincronizarDesdeNube();
  assert.deepEqual(prueba.nube.consultas, ["datos, updated_at"]);
  assert.deepEqual(JSON.parse(prueba.almacen.getItem(STORAGE_KEY)), fila.datos);
  assert.equal(prueba.almacen.getItem(STORAGE_SYNC_KEY), fila.updated_at);
});

test("una marca remota más reciente descarga y fusiona las notas", async () => {
  const local = {
    _tarjetas: {
      "001_01": { testId: 1, preguntaIdx: 0, nota: "local", notaActualizadaEn: 30 }
    },
    marcaLocal: true
  };
  const fila = {
    updated_at: "2026-12-02T13:00:00.000Z",
    datos: {
      _tarjetas: {
        "001_01": { testId: 1, preguntaIdx: 0, nota: "nube", notaActualizadaEn: 20 }
      },
      marcaNube: true
    }
  };
  let fusiones = 0;
  const prueba = crearPrueba({
    datosLocales: datosLocales(local, "2026-12-02T12:00:00.000Z"),
    filaNube: fila,
    getFusionarProgreso: () => (progresoLocal, progresoNube) => {
      fusiones += 1;
      return {
        ...progresoNube,
        _tarjetas: { ...progresoNube._tarjetas, ...progresoLocal._tarjetas }
      };
    }
  });

  await prueba.api.sincronizarDesdeNube();

  assert.deepEqual(prueba.nube.consultas, ["updated_at", "datos, updated_at"]);
  assert.equal(
    JSON.parse(prueba.almacen.getItem(STORAGE_KEY))._tarjetas["001_01"].nota,
    "local"
  );
  assert.equal(fusiones, 1);
  assert.equal(prueba.almacen.getItem(STORAGE_SYNC_KEY), fila.updated_at);
});

test("una marca remota igual o más antigua evita descargar el documento completo", async () => {
  for (const marca of ["2026-12-02T12:00:00.000Z", "2026-12-02T11:00:00.000Z"]) {
    const prueba = crearPrueba({
      datosLocales: datosLocales({ valor: "local" }),
      filaNube: { updated_at: marca, datos: { valor: "nube" } }
    });
    await prueba.api.sincronizarDesdeNube();
    assert.deepEqual(prueba.nube.consultas, ["updated_at"]);
    assert.deepEqual(JSON.parse(prueba.almacen.getItem(STORAGE_KEY)), { valor: "local" });
  }
});

test("sin función de fusión conserva lo local y no descarga ni pisa el documento", async () => {
  const local = { valor: "local" };
  const prueba = crearPrueba({
    datosLocales: datosLocales(local, "2026-12-02T12:00:00.000Z"),
    filaNube: {
      updated_at: "2026-12-02T13:00:00.000Z",
      datos: { valor: "nube" }
    }
  });

  await prueba.api.sincronizarDesdeNube();

  assert.deepEqual(prueba.nube.consultas, ["updated_at"]);
  assert.deepEqual(JSON.parse(prueba.almacen.getItem(STORAGE_KEY)), local);
});

test("un fallo de red conserva el progreso local y marca la sincronización fallida", async () => {
  const prueba = crearPrueba({
    datosLocales: datosLocales({ valor: 0 }),
    filaNube: { updated_at: "2026-12-02T12:00:00.000Z", datos: {} },
    erroresSubida: [new Error("sin red")]
  });
  const guardado = prueba.api.guardarProgreso({ valor: "pendiente" });
  prueba.reloj.avanzar(DEBOUNCE_MS);

  assert.equal(await guardado, false);
  assert.equal(prueba.api.ultimaSincronizacionOk, false);
  assert.deepEqual(JSON.parse(prueba.almacen.getItem(STORAGE_KEY)), { valor: "pendiente" });
});

test("un cambio concurrente al fallar la subida se fusiona y reintenta una vez", async () => {
  const nuevaFila = {
    updated_at: "2026-12-02T12:01:00.000Z",
    datos: { valorNube: "más reciente" }
  };
  const prueba = crearPrueba({
    datosLocales: datosLocales({ valorLocal: "conservar" }),
    filaNube: {
      updated_at: "2026-12-02T12:00:00.000Z",
      datos: {}
    },
    erroresSubida: [new Error("conflicto")],
    alFallarSubida: (_error, _datos, reemplazarFila) => reemplazarFila(nuevaFila),
    getFusionarProgreso: () => (local, nube) => ({ ...nube, ...local })
  });
  const guardado = prueba.api.guardarProgreso({ valorLocal: "conservar" });
  prueba.reloj.avanzar(DEBOUNCE_MS);

  assert.equal(await guardado, true);
  assert.equal(prueba.nube.subidas.length, 2);
  assert.deepEqual(prueba.nube.subidas[1].datos, {
    valorNube: "más reciente",
    valorLocal: "conservar"
  });
  assert.ok(Date.parse(prueba.nube.subidas[1].updated_at) > Date.parse(nuevaFila.updated_at));
});
