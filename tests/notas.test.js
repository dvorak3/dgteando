import assert from "node:assert/strict";
import test from "node:test";
import { nuevaTarjeta, NOTA_MAX, tarjetaDesdeJSON } from "../js/datos/tarjeta.js";
import {
  normalizarNota,
  conNota,
  fusionarNotas,
  fusionarNotasEnProgreso
} from "../js/motor/notas.js";

function tarjeta(nota, notaActualizadaEn, extra = {}) {
  return {
    ...nuevaTarjeta(7, 0, "2026-12-02"),
    nota,
    notaActualizadaEn,
    ...extra
  };
}

test("normalizarNota recorta espacios y limita a 1000 caracteres", () => {
  const larga = "x".repeat(NOTA_MAX + 20);
  assert.equal(normalizarNota(larga).length, 1000);
  assert.equal(normalizarNota("x".repeat(1000)).length, 1000);
  assert.equal(normalizarNota("x".repeat(1001)).length, 1000);
  assert.equal(normalizarNota("   \t "), undefined);
  assert.equal(normalizarNota(42), undefined);
  assert.equal(normalizarNota(""), undefined);
  assert.equal(normalizarNota("  nota personal  "), "nota personal");
});

test("conNota no muta, mantiene orden estable y registra el borrado", () => {
  const original = tarjeta("anterior", "2026-12-01T10:00:00.000Z");
  const copia = structuredClone(original);
  const actualizada = conNota(original, "  nueva  ", "2026-12-02T10:00:00.000Z");

  assert.deepStrictEqual(original, copia);
  assert.deepStrictEqual(Object.keys(actualizada), Object.keys(original));
  assert.equal(actualizada.nota, "nueva");
  assert.equal(actualizada.notaActualizadaEn, "2026-12-02T10:00:00.000Z");

  const borrada = conNota(actualizada, " ", "2026-12-03T10:00:00.000Z");
  assert.equal(borrada.nota, undefined);
  assert.equal(borrada.notaActualizadaEn, "2026-12-03T10:00:00.000Z");
});

test("fusionarNotas gana la nota con timestamp más reciente en ambos órdenes", () => {
  const anterior = tarjeta("anterior", "2026-12-01T10:00:00.000Z");
  const reciente = tarjeta("reciente", "2026-12-02T10:00:00.000Z");

  assert.equal(fusionarNotas(anterior, reciente).nota, "reciente");
  assert.equal(fusionarNotas(reciente, anterior).nota, "reciente");
  assert.deepStrictEqual(fusionarNotas(anterior, reciente), fusionarNotas(reciente, anterior));
});

test("el borrado reciente gana a una edición anterior", () => {
  const editada = tarjeta("texto", "2026-12-01T10:00:00.000Z");
  const borrada = tarjeta(undefined, "2026-12-02T10:00:00.000Z");

  assert.equal(fusionarNotas(editada, borrada).nota, undefined);
  assert.equal(fusionarNotas(editada, borrada).notaActualizadaEn, borrada.notaActualizadaEn);
});

test("una edición reciente gana a un borrado anterior", () => {
  const borrada = tarjeta(undefined, "2026-12-01T10:00:00.000Z");
  const editada = tarjeta("texto", "2026-12-02T10:00:00.000Z");

  assert.equal(fusionarNotas(borrada, editada).nota, "texto");
});

test("el empate es determinista y fusionarNotas es conmutativa", () => {
  const primera = tarjeta("alfa", "2026-12-02T10:00:00.000Z");
  const segunda = tarjeta("beta", "2026-12-02T10:00:00.000Z");

  assert.deepStrictEqual(fusionarNotas(primera, segunda), fusionarNotas(segunda, primera));
  assert.equal(fusionarNotas(primera, segunda).nota, "beta");
});

test("timestamp ausente equivale a cero", () => {
  const sinTimestamp = tarjeta("z", undefined);
  const conCero = tarjeta("a", 0);

  assert.equal(fusionarNotas(sinTimestamp, conCero).nota, "z");
  assert.deepStrictEqual(fusionarNotas(sinTimestamp, conCero), fusionarNotas(conCero, sinTimestamp));
});

test("una tarjeta única se conserva y tarjetas antiguas se fusionan con forma estable", () => {
  const localAntigua = {
    testId: 7,
    preguntaIdx: 0,
    madurez: "nueva",
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    proximaRevision: "2026-12-02"
  };
  const remota = tarjetaDesdeJSON(localAntigua);
  const soloLocal = { ...localAntigua, nota: "solo local" };
  const fusion = fusionarNotasEnProgreso(
    { _tarjetas: { local: soloLocal, compartida: localAntigua } },
    { _tarjetas: { compartida: remota, nube: { testId: 8 } } }
  );

  assert.deepStrictEqual(fusion._tarjetas.local, soloLocal);
  assert.deepStrictEqual(fusion._tarjetas.nube, { testId: 8 });
  assert.deepStrictEqual(Object.keys(remota), Object.keys(nuevaTarjeta(7, 0, "2026-12-02")));
  assert.equal(fusion._tarjetas.compartida.nota, undefined);
  assert.equal(fusion._tarjetas.compartida.notaActualizadaEn, undefined);
});

test("la fusión compartida combina solo las notas y conserva el SRS remoto", () => {
  const fusion = fusionarNotasEnProgreso(
    {
      _tarjetas: {
        "007_01": tarjeta("local", "2026-12-03T10:00:00.000Z", { fallos: 9 })
      }
    },
    {
      _tarjetas: {
        "007_01": tarjeta("nube", "2026-12-02T10:00:00.000Z", { fallos: 5 })
      }
    }
  );

  assert.equal(fusion._tarjetas["007_01"].nota, "local");
  assert.equal(fusion._tarjetas["007_01"].fallos, 5);
});
