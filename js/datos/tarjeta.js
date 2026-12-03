/**
 * @module tarjeta
 * @remarks Construye identificadores estables para tarjetas Anki.
 */

// Clave de tarjeta: "070_04" = test 70, pregunta nº 4 (preguntaIdx 3)
const NOTA_MAX = 1000;
const ESTADOS_FSRS = ["New", "Learning", "Review", "Relearning"];

function numeroFinito(valor) {
  const numero = Number(valor);
  return valor !== null && valor !== undefined && Number.isFinite(numero) ? numero : undefined;
}

function fechaISOValida(valor) {
  if (valor instanceof Date && Number.isFinite(valor.getTime())) {
    const anio = valor.getFullYear();
    const mes = String(valor.getMonth() + 1).padStart(2, "0");
    const dia = String(valor.getDate()).padStart(2, "0");
    return `${anio}-${mes}-${dia}`;
  }
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(valor)) {
    return valor.slice(0, 10);
  }
  return undefined;
}

function estadoFSRS(cruda, lapses) {
  if (typeof cruda.state === "string" && ESTADOS_FSRS.includes(cruda.state)) return cruda.state;
  if (Number.isInteger(cruda.state) && ESTADOS_FSRS[cruda.state]) return ESTADOS_FSRS[cruda.state];
  if (cruda.madurez === "joven" || cruda.madurez === "madura") return "Review";
  if (cruda.madurez === "aprendiendo") return lapses > 0 && cruda.ultimaRevision ? "Relearning" : "Learning";
  return "New";
}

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
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0,
    learning_steps: 0,
    state: "New",
    last_review: undefined,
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
  const intervaloDias = numeroFinito(cruda.intervaloDias) ?? 0;
  const fallos = numeroFinito(cruda.fallos) ?? 0;
  const aciertosSeguidos = numeroFinito(cruda.aciertosSeguidos) ?? 0;
  const revisiones = numeroFinito(cruda.revisiones);
  const tieneHistorial = intervaloDias > 0
    || fallos > 0
    || aciertosSeguidos > 0
    || (revisiones ?? 0) > 0
    || (cruda.madurez && cruda.madurez !== "nueva")
    || Boolean(cruda.ultimaRevision || cruda.introducida);
  const stability = numeroFinito(cruda.stability)
    ?? numeroFinito(cruda.estabilidad)
    ?? (tieneHistorial ? Math.max(intervaloDias, 1) : 0);
  const difficulty = numeroFinito(cruda.difficulty)
    ?? numeroFinito(cruda.dificultad)
    ?? (tieneHistorial ? 5 : 0);
  const lapses = numeroFinito(cruda.lapses) ?? fallos;
  const fechaUltimaRevision = fechaISOValida(cruda.last_review)
    ?? fechaISOValida(cruda.ultimaRevision);

  const tarjeta = {
    testId: cruda.testId,
    preguntaIdx: cruda.preguntaIdx,
    madurez: cruda.madurez,
    fallos,
    aciertosSeguidos,
    intervaloDias,
    estabilidad: numeroFinito(cruda.estabilidad) ?? (tieneHistorial ? stability : undefined),
    dificultad: numeroFinito(cruda.dificultad) ?? (tieneHistorial ? difficulty : undefined),
    stability,
    difficulty,
    elapsed_days: numeroFinito(cruda.elapsed_days) ?? 0,
    scheduled_days: numeroFinito(cruda.scheduled_days) ?? intervaloDias,
    reps: numeroFinito(cruda.reps) ?? Math.max(revisiones ?? 0, fallos + aciertosSeguidos),
    lapses,
    learning_steps: numeroFinito(cruda.learning_steps) ?? 0,
    state: estadoFSRS(cruda, lapses),
    last_review: fechaUltimaRevision,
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
