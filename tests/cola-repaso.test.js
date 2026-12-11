import assert from "node:assert/strict";
import test from "node:test";
import {
  obtenerColaPorTema,
  obtenerColaRepasoHoy
} from "../js/motor/cola-repaso.js";

const HOY = "2026-12-02";

function secuencia(...valores) {
  let indice = 0;
  return () => valores[indice++ % valores.length];
}

function tarjeta(testId, preguntaIdx, madurez, proximaRevision, extra = {}) {
  return {
    clave: `${String(testId).padStart(3, "0")}_${String(preguntaIdx + 1).padStart(2, "0")}`,
    testId,
    preguntaIdx,
    madurez,
    fallos: 0,
    aciertosSeguidos: madurez === "nueva" ? 0 : 1,
    intervaloDias: 1,
    proximaRevision,
    ...extra
  };
}

test("la cola vacía conserva el resumen actual y la cuota en cero", () => {
  assert.deepStrictEqual(
    obtenerColaRepasoHoy([], {
      modoLimite: "auto",
      limiteDiario: 50,
      limiteNuevas: 0,
      orden: "prioridad",
      limiteEstricto: false
    }, 8, HOY, {}, secuencia(0.1)),
    {
      totalMazo: 0,
      nuevas: 0,
      aprendiendo: 0,
      jovenes: 0,
      maduras: 0,
      cuotaDiaria: 0,
      cuotaBase: 0,
      diasRestantes: 8,
      modoLimite: "auto",
      colaHoy: []
    }
  );
});

test("incluye todas las tarjetas vencidas y alterna tests cuando puede", () => {
  const entradas = [
    tarjeta(1, 0, "aprendiendo", "2026-12-01"),
    tarjeta(2, 0, "aprendiendo", "2026-12-01"),
    tarjeta(1, 1, "joven", "2026-11-30", { fallos: 2, revisiones: 3, ultimaRevision: "2026-12-01" }),
    tarjeta(3, 0, "madura", "2026-12-01", { fallos: 1, revisiones: 2 })
  ];
  const cola = obtenerColaRepasoHoy(
    entradas,
    { modoLimite: "auto", limiteDiario: 50, limiteNuevas: 0, orden: "prioridad", limiteEstricto: false },
    8,
    HOY,
    {},
    secuencia(0.25, 0.75)
  );

  assert.deepStrictEqual(cola.colaHoy, [
    { ...entradas[1] },
    { ...entradas[0] },
    { ...entradas[3] },
    { ...entradas[2] }
  ]);
  assert.equal(cola.cuotaDiaria, 4);
  assert.equal(cola.cuotaBase, 1);
});

test("los días mínimos no ocultan tarjetas que ya vencen hoy", () => {
  const vencida = tarjeta(1, 0, "madura", HOY);
  const cola = obtenerColaRepasoHoy(
    [vencida],
    {
      modoLimite: "ilimitado",
      limiteDiario: 50,
      limiteNuevas: 0,
      diasFaciles: Array(7).fill("minimo"),
      orden: "prioridad",
      limiteEstricto: false
    },
    8,
    HOY,
    {},
    secuencia(0.5)
  );

  assert.deepStrictEqual(cola.colaHoy, [vencida]);
});

test("respeta el máximo de nuevas al muestrear categorías y tests distintos", () => {
  const entradas = [
    tarjeta(1, 0, "nueva", HOY, { categoria: "Velocidad" }),
    tarjeta(2, 0, "nueva", HOY, { categoria: "Velocidad" }),
    tarjeta(3, 0, "nueva", HOY, { categoria: "Señales y marcas viales" }),
    tarjeta(4, 0, "joven", HOY, { categoria: "Velocidad", fallos: 2, revisiones: 4 }),
    tarjeta(5, 0, "madura", "2026-12-04", { categoria: "Velocidad" })
  ];
  const cola = obtenerColaRepasoHoy(
    entradas,
    { modoLimite: "ilimitado", limiteDiario: 50, limiteNuevas: 1, orden: "prioridad", limiteEstricto: false },
    8,
    HOY,
    { Velocidad: { tasaFallo: 0.4 } },
    secuencia(0.2, 0.5)
  );

  assert.deepStrictEqual(cola.colaHoy, [entradas[0], entradas[3]]);
  assert.equal(cola.cuotaDiaria, 2);
  assert.equal(cola.cuotaBase, 1);
  assert.equal(cola.modoLimite, "ilimitado");
});

test("la cola temática prioriza vencidas y fallidas, y mezcla el resto", () => {
  const tarjetas = {
    "070_01": tarjeta(70, 0, "joven", "2026-11-30", { categoria: "Velocidad", fallos: 2 }),
    "071_01": tarjeta(71, 0, "nueva", HOY, { categoria: "Velocidad" }),
    "072_01": tarjeta(72, 0, "madura", "2026-12-04", { categoria: "Velocidad", fallos: 1 }),
    "073_01": tarjeta(73, 0, "joven", "2026-12-04", { categoria: "Señales y marcas viales" }),
    "074_01": tarjeta(74, 0, "joven", "2026-12-04", { categoria: "Velocidad" })
  };
  const cola = obtenerColaPorTema(tarjetas, "velocidad", HOY, secuencia(0.8));

  assert.deepStrictEqual(cola.map(({ clave, testId }) => [clave, testId]), [
    ["070_01", 70],
    ["071_01", 71]
  ]);
});

test("la cola temática incluye nuevas y vencidas, pero no tarjetas todavía en cooldown", () => {
  const tarjetas = {
    "070_01": tarjeta(70, 0, "joven", "2026-12-01T10:00:00.000Z", { categoria: "Velocidad" }),
    "071_01": tarjeta(71, 0, "nueva", "2026-12-20", { categoria: "Velocidad" }),
    "072_01": tarjeta(72, 0, "aprendiendo", "2026-12-02T12:01:00.000Z", {
      categoria: "Velocidad",
      fallos: 4
    }),
    "073_01": tarjeta(73, 0, "madura", "2026-12-03", { categoria: "Velocidad", fallos: 3 }),
    "074_01": tarjeta(74, 0, "joven", "2026-12-02", { categoria: "Velocidad" }),
    "075_01": tarjeta(75, 0, "aprendiendo", "2026-12-02T12:00:00.000Z", { categoria: "Velocidad" })
  };
  const cola = obtenerColaPorTema(
    tarjetas,
    "velocidad",
    HOY,
    secuencia(0.5),
    "2026-12-02T12:00:00.000Z"
  );

  assert.deepStrictEqual(cola.map(({ clave }) => clave), ["070_01", "074_01", "075_01", "071_01"]);
});

test("la cola diaria respeta la hora de vencimiento de los pasos cortos", () => {
  const tarjetas = [
    tarjeta(1, 0, "aprendiendo", "2026-12-02T12:01:00.000Z"),
    tarjeta(2, 0, "aprendiendo", "2026-12-02T11:59:00.000Z"),
    tarjeta(3, 0, "aprendiendo", "2026-12-02T12:00:00.000Z")
  ];
  const cola = obtenerColaRepasoHoy(
    tarjetas,
    { modoLimite: "ilimitado", limiteDiario: 50, limiteNuevas: 0, orden: "prioridad", limiteEstricto: false },
    8,
    HOY,
    {},
    secuencia(0.5),
    "2026-12-02T12:00:00.000Z"
  );

  assert.deepStrictEqual(
    cola.colaHoy.map(({ clave }) => clave).sort(),
    [tarjetas[1].clave, tarjetas[2].clave].sort()
  );
});
