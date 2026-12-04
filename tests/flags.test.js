import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
globalThis.WebSocket = require("ws");
const { filaFlagDesdeParche } = await import("../js/servicios/flags.js");

test("filaFlagDesdeParche convierte los campos básicos", () => {
  assert.deepEqual(
    filaFlagDesdeParche({
      testId: 7,
      preguntaIdx: 0,
      enunciado: "Pregunta",
      opciones: [" A ", "B"],
      correcta: 1,
      esNueva: false
    }, "usuario-123"),
    {
      user_id: "usuario-123",
      pregunta_id: "007_01",
      test_id: 7,
      pregunta_idx: 0,
      enunciado: "Pregunta",
      opciones: [" A ", "B"],
      correcta: 1,
      explicacion: null,
      nota: null,
      es_nueva: false
    }
  );
});

test("filaFlagDesdeParche conserva los opcionales y marca preguntas nuevas", () => {
  assert.deepEqual(
    filaFlagDesdeParche({
      testId: 12,
      preguntaIdx: 3,
      enunciado: "Nueva",
      opciones: ["Uno", "Dos", "Tres"],
      correcta: 2,
      esNueva: true,
      explicacion: " Detalle ",
      nota: " Revisar "
    }, "usuario-123"),
    {
      user_id: "usuario-123",
      pregunta_id: "012_04",
      test_id: 12,
      pregunta_idx: 3,
      enunciado: "Nueva",
      opciones: ["Uno", "Dos", "Tres"],
      correcta: 2,
      explicacion: " Detalle ",
      nota: " Revisar ",
      es_nueva: true
    }
  );
});

test("filaFlagDesdeParche incluye la ruta de Storage y convierte opcionales vacíos en null", () => {
  assert.deepEqual(
    filaFlagDesdeParche({
      testId: 4,
      preguntaIdx: 8,
      enunciado: "Con imagen",
      opciones: ["Sí", "No"],
      correcta: 0,
      esNueva: false,
      explicacion: "",
      nota: "",
      imagenStoragePath: "uid/4/9-foto.png"
    }, "usuario-123"),
    {
      user_id: "usuario-123",
      pregunta_id: "004_09",
      test_id: 4,
      pregunta_idx: 8,
      enunciado: "Con imagen",
      opciones: ["Sí", "No"],
      correcta: 0,
      explicacion: null,
      nota: null,
      es_nueva: false,
      imagen_storage_path: "uid/4/9-foto.png"
    }
  );
});
