import assert from "node:assert/strict";
import test from "node:test";
import {
  calcularProgresoRegistrarFallosEnMazo,
  crearTarjeta,
  incorporarPreguntasAlMazo
} from "../js/motor/mazo.js";
import { calcularSiguienteEstadoFsrs } from "../js/infra/fsrs.js";

const HOY = "2026-12-02";

test("crearTarjeta conserva exactamente las propiedades actuales", () => {
  assert.deepStrictEqual(crearTarjeta("7", 0, HOY), {
    testId: 7,
    preguntaIdx: 0,
    madurez: "nueva",
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    estabilidad: undefined,
    dificultad: undefined,
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0,
    learning_steps: 0,
    state: "New",
    last_review: undefined,
    proximaRevision: HOY,
    categoria: undefined,
    introducida: undefined,
    ultimaRevision: undefined,
    revisiones: undefined,
    ultimoTiempoSeg: undefined,
    tiempoMedioSeg: undefined,
    nTiempos: undefined,
    mejorTiempoSeg: undefined,
    nota: undefined,
    notaActualizadaEn: undefined
  });
  assert.deepStrictEqual(crearTarjeta(7, 1, HOY, "Velocidad"), {
    testId: 7,
    preguntaIdx: 1,
    madurez: "nueva",
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    estabilidad: undefined,
    dificultad: undefined,
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0,
    learning_steps: 0,
    state: "New",
    last_review: undefined,
    proximaRevision: HOY,
    categoria: "Velocidad",
    introducida: undefined,
    ultimaRevision: undefined,
    revisiones: undefined,
    ultimoTiempoSeg: undefined,
    tiempoMedioSeg: undefined,
    nTiempos: undefined,
    mejorTiempoSeg: undefined,
    nota: undefined,
    notaActualizadaEn: undefined
  });
});

test("tarjetas nuevas y antiguas sin opcionales tienen la misma forma", () => {
  const antigua = {
    testId: 7,
    preguntaIdx: 0,
    madurez: "nueva",
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    proximaRevision: HOY
  };
  const salidaAntigua = calcularProgresoRegistrarFallosEnMazo(
    { _tarjetas: { "007_01": antigua } },
    7,
    [0],
    null,
    HOY,
    8,
    {},
    calcularSiguienteEstadoFsrs
  );

  assert.deepStrictEqual(
    Object.keys(crearTarjeta(7, 0, HOY)),
    Object.keys(salidaAntigua._tarjetas["007_01"])
  );
});

test("incorporarPreguntasAlMazo cuenta como omitidas las preguntas no válidas", () => {
  const progreso = { _tarjetas: {} };
  const resumen = incorporarPreguntasAlMazo(
    progreso,
    [
      { n: 1, data: { preguntas: [{ texto: "no correcta" }, null] } },
      { n: 2, data: { invalido: true } }
    ],
    HOY,
    [["Otras normas", "Otras normas"], null]
  );

  assert.deepStrictEqual(resumen, {
    testsCargados: 1,
    anadidas: 0,
    testsNuevos: 0,
    omitidas: 2,
    categorizadas: 0
  });
  assert.deepStrictEqual(progreso, { _tarjetas: {} });
});

test("incorporarPreguntasAlMazo añade tarjetas, completa categorías y omite respuestas inválidas", () => {
  const progreso = {
    _tarjetas: {
      "070_01": {
        testId: 70,
        preguntaIdx: 0,
        madurez: "joven",
        fallos: 3,
        aciertosSeguidos: 2,
        intervaloDias: 4,
        estabilidad: 4,
        dificultad: 5,
        stability: 4,
        difficulty: 5,
        elapsed_days: 0,
        scheduled_days: 4,
        reps: 5,
        lapses: 3,
        learning_steps: 0,
        state: "Review",
        last_review: undefined,
        proximaRevision: "2026-12-06",
        introducida: "2026-11-20"
      }
    }
  };
  const cargas = [
    {
      n: 70,
      data: {
        preguntas: [
          { texto: "pregunta nueva de velocidad", correcta: 0 },
          { texto: "sin respuesta" },
          { texto: "pregunta nueva de señales", correcta: 1, categoria: "Señales" }
        ]
      }
    },
    {
      n: 71,
      data: [
        { texto: "otra pregunta de velocidad", correcta: 2 },
        null,
        { texto: "sin correcta", correcta: "1" }
      ]
    },
    { n: 72, data: { nope: true } }
  ];

  const resumen = incorporarPreguntasAlMazo(
    progreso,
    cargas,
    HOY,
    [
      ["Velocidad", "Otras normas", "Señales"],
      ["Velocidad", "Otras normas", "Otras normas"],
      null
    ]
  );

  assert.deepStrictEqual(resumen, {
    testsCargados: 2,
    anadidas: 2,
    testsNuevos: 2,
    omitidas: 3,
    categorizadas: 1
  });
  assert.deepStrictEqual(progreso._tarjetas, {
    "070_01": {
      testId: 70,
      preguntaIdx: 0,
      madurez: "joven",
      fallos: 3,
      aciertosSeguidos: 2,
      intervaloDias: 4,
      estabilidad: 4,
      dificultad: 5,
      stability: 4,
      difficulty: 5,
      elapsed_days: 0,
      scheduled_days: 4,
      reps: 5,
      lapses: 3,
      learning_steps: 0,
      state: "Review",
      last_review: undefined,
      proximaRevision: "2026-12-06",
      introducida: "2026-11-20",
      categoria: "Velocidad",
      ultimaRevision: undefined,
      revisiones: undefined,
      ultimoTiempoSeg: undefined,
      tiempoMedioSeg: undefined,
      nTiempos: undefined,
      mejorTiempoSeg: undefined,
      nota: undefined,
      notaActualizadaEn: undefined
    },
    "070_03": {
      testId: 70,
      preguntaIdx: 2,
      madurez: "nueva",
      fallos: 0,
      aciertosSeguidos: 0,
      intervaloDias: 0,
      estabilidad: undefined,
      dificultad: undefined,
      stability: 0,
      difficulty: 0,
      elapsed_days: 0,
      scheduled_days: 0,
      reps: 0,
      lapses: 0,
      learning_steps: 0,
      state: "New",
      last_review: undefined,
      proximaRevision: HOY,
      categoria: "Señales",
      introducida: undefined,
      ultimaRevision: undefined,
      revisiones: undefined,
      ultimoTiempoSeg: undefined,
      tiempoMedioSeg: undefined,
      nTiempos: undefined,
      mejorTiempoSeg: undefined,
      nota: undefined,
      notaActualizadaEn: undefined
    },
    "071_01": {
      testId: 71,
      preguntaIdx: 0,
      madurez: "nueva",
      fallos: 0,
      aciertosSeguidos: 0,
      intervaloDias: 0,
      estabilidad: undefined,
      dificultad: undefined,
      stability: 0,
      difficulty: 0,
      elapsed_days: 0,
      scheduled_days: 0,
      reps: 0,
      lapses: 0,
      learning_steps: 0,
      state: "New",
      last_review: undefined,
      proximaRevision: HOY,
      categoria: "Velocidad",
      introducida: undefined,
      ultimaRevision: undefined,
      revisiones: undefined,
      ultimoTiempoSeg: undefined,
      tiempoMedioSeg: undefined,
      nTiempos: undefined,
      mejorTiempoSeg: undefined,
      nota: undefined,
      notaActualizadaEn: undefined
    }
  });
});

test("incorporarPreguntasAlMazo no reemplaza tarjetas ya categorizadas", () => {
  const progreso = {
    _tarjetas: {
      "001_01": {
        testId: 1,
        preguntaIdx: 0,
        madurez: "joven",
        fallos: 2,
        aciertosSeguidos: 1,
        intervaloDias: 2,
        proximaRevision: "2026-12-03",
        introducida: "2026-11-29",
        categoria: "Velocidad"
      },
      "001_02": {
        testId: 1,
        preguntaIdx: 1,
        madurez: "nueva",
        fallos: 0,
        aciertosSeguidos: 0,
        intervaloDias: 0,
        proximaRevision: HOY,
        categoria: "Señales"
      }
    }
  };
  const resumen = incorporarPreguntasAlMazo(
    progreso,
    [{
      n: 1,
      data: { preguntas: [
        { texto: "v", correcta: 0, categoria: "Nueva categoría" },
        { texto: "s", correcta: 1, categoria: "Otra categoría" }
      ] }
    }],
    HOY,
    [["Nueva categoría", "Otra categoría"]]
  );

  assert.deepStrictEqual(resumen, {
    testsCargados: 1,
    anadidas: 0,
    testsNuevos: 0,
    omitidas: 0,
    categorizadas: 0
  });
  assert.deepStrictEqual(progreso._tarjetas["001_01"], {
    testId: 1,
    preguntaIdx: 0,
    madurez: "joven",
    fallos: 2,
    aciertosSeguidos: 1,
    intervaloDias: 2,
    proximaRevision: "2026-12-03",
    introducida: "2026-11-29",
    categoria: "Velocidad"
  });
});
