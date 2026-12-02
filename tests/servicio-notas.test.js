import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
globalThis.WebSocket = require("ws");
const { NOTA_MAX, crearGuardarNotaTarjeta } = await import("../js/servicios/notas.js");

function prepararInfraSimulada(progreso, fechas = [123456789]) {
  let progresoGuardado = structuredClone(progreso);
  let escrituras = 0;
  return {
    guardarNotaTarjeta: crearGuardarNotaTarjeta({
      obtenerTarjetas: () => progresoGuardado._tarjetas || {},
      obtenerProgreso: () => structuredClone(progresoGuardado),
      guardarProgreso: async (nuevoProgreso) => {
        escrituras += 1;
        progresoGuardado = structuredClone(nuevoProgreso);
      },
      ahora: () => fechas.shift()
    }),
    obtenerProgresoGuardado: () => structuredClone(progresoGuardado),
    numeroEscrituras: () => escrituras
  };
}

function progresoConTarjeta() {
  return {
    _tarjetas: {
      "007_01": {
        testId: 7,
        preguntaIdx: 0,
        madurez: "nueva",
        fallos: 0,
        aciertosSeguidos: 0,
        intervaloDias: 0,
        proximaRevision: "2026-12-02",
        nota: undefined,
        notaActualizadaEn: undefined
      }
    }
  };
}

test("guardar nota persiste una vez y devuelve el timestamp", async () => {
  const infraestructura = prepararInfraSimulada(progresoConTarjeta(), [123456789]);
  const fecha = 123456789;
  assert.deepStrictEqual(await infraestructura.guardarNotaTarjeta("007_01", "  personal  "), {
    nota: "personal",
    notaActualizadaEn: fecha
  });
  assert.equal(infraestructura.numeroEscrituras(), 1);
  assert.equal(infraestructura.obtenerProgresoGuardado()._tarjetas["007_01"].nota, "personal");
});

test("vaciar la nota persiste el borrado con su timestamp", async () => {
  const progreso = progresoConTarjeta();
  progreso._tarjetas["007_01"].nota = "anterior";
  progreso._tarjetas["007_01"].notaActualizadaEn = 100;
  const infraestructura = prepararInfraSimulada(progreso, [200]);
  const fecha = 200;
  assert.deepStrictEqual(await infraestructura.guardarNotaTarjeta("007_01", " \t "), {
    nota: undefined,
    notaActualizadaEn: fecha
  });
  const guardada = infraestructura.obtenerProgresoGuardado()._tarjetas["007_01"];
  assert.equal(guardada.nota, undefined);
  assert.equal(guardada.notaActualizadaEn, fecha);
});

test("guardar una nota larga la limita a NOTA_MAX", async () => {
  const infraestructura = prepararInfraSimulada(progresoConTarjeta());
  const resultado = await infraestructura.guardarNotaTarjeta("007_01", "x".repeat(NOTA_MAX + 20));

  assert.equal(resultado.nota.length, NOTA_MAX);
});

test("una clave inexistente produce un error y no escribe el progreso", async () => {
  const infraestructura = prepararInfraSimulada(progresoConTarjeta());

  await assert.rejects(
    infraestructura.guardarNotaTarjeta("999_01", "nota"),
    { message: 'No existe la tarjeta "999_01".' }
  );
  assert.equal(infraestructura.numeroEscrituras(), 0);
});

test("dos guardados seguidos no mutan la tarjeta anterior", async () => {
  const progreso = progresoConTarjeta();
  const tarjetaAnterior = structuredClone(progreso._tarjetas["007_01"]);
  const infraestructura = prepararInfraSimulada(progreso, [300, 400]);

  const primera = await infraestructura.guardarNotaTarjeta("007_01", "primera");
  const segunda = await infraestructura.guardarNotaTarjeta("007_01", "segunda");

  assert.deepStrictEqual(progreso._tarjetas["007_01"], tarjetaAnterior);
  assert.deepStrictEqual(primera, { nota: "primera", notaActualizadaEn: 300 });
  assert.deepStrictEqual(segunda, { nota: "segunda", notaActualizadaEn: 400 });
  assert.equal(infraestructura.numeroEscrituras(), 2);
});
