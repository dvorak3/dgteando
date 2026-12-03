/**
 * @module tarjeta
 * @remarks Construye identificadores estables para tarjetas Anki.
 */

// Clave de tarjeta: "070_04" = test 70, pregunta nº 4 (preguntaIdx 3)
const NOTA_MAX = 1000;

/**
 * Construye la clave estable de una tarjeta a partir de sus índices.
 * @param {number|string} testId Identificador del test.
 * @param {number} preguntaIdx Índice de pregunta desde cero.
 * @returns {string} Clave normalizada, por ejemplo 070_04.
 */
function claveTarjeta(testId, preguntaIdx) {
  return `${String(testId).padStart(3, "0")}_${String(preguntaIdx + 1).padStart(2, "0")}`;
}

/**
 * Crea una tarjeta Anki con el estado inicial esperado por el sistema de progreso.
 * @param {number|string} testId Identificador del test.
 * @param {number|string} preguntaIdx Índice de pregunta desde cero.
 * @param {string} hoy Fecha ISO de próxima revisión.
 * @param {?string} [categoria] Categoría opcional.
 * @returns {import('./tipos.js').Tarjeta}
 */
function nuevaTarjeta(testId, preguntaIdx, hoy, categoria) {
  return tarjetaDesdeJSON({
    testId: Number(testId),
    preguntaIdx: Number(preguntaIdx),
    madurez: "nueva",
    fallos: 0,
    aciertosSeguidos: 0,
    intervaloDias: 0,
    estabilidad: undefined,
    dificultad: undefined,
    proximaRevision: hoy,
    categoria: categoria || undefined,
    introducida: undefined,
    ultimaRevision: undefined,
    revisiones: undefined,
    ultimoTiempoSeg: undefined,
    tiempoMedioSeg: undefined,
    nTiempos: undefined,
    mejorTiempoSeg: undefined
  });
}

/**
 * Normaliza una tarjeta guardada al esquema de propiedades estable.
 * @param {Object<string, *>} cruda Tarjeta leída del progreso.
 * @returns {import('./tipos.js').Tarjeta}
 */
function tarjetaDesdeJSON(cruda) {
  const tarjeta = {
    testId: cruda.testId,
    preguntaIdx: cruda.preguntaIdx,
    madurez: cruda.madurez,
    fallos: cruda.fallos,
    aciertosSeguidos: cruda.aciertosSeguidos,
    intervaloDias: cruda.intervaloDias,
    estabilidad: cruda.estabilidad,
    dificultad: cruda.dificultad,
    proximaRevision: cruda.proximaRevision,
    categoria: cruda.categoria,
    introducida: cruda.introducida,
    ultimaRevision: cruda.ultimaRevision,
    revisiones: cruda.revisiones,
    ultimoTiempoSeg: cruda.ultimoTiempoSeg,
    tiempoMedioSeg: cruda.tiempoMedioSeg,
    nTiempos: cruda.nTiempos,
    mejorTiempoSeg: cruda.mejorTiempoSeg,
    nota: cruda.nota,
    notaActualizadaEn: cruda.notaActualizadaEn
  };
  return tarjeta;
}

export { NOTA_MAX, claveTarjeta, nuevaTarjeta, tarjetaDesdeJSON };
