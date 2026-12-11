/**
 * @module
 * @remarks Lógica pura de repetición espaciada para el mazo Anki.
 */

/**
 * @typedef {Object} TarjetaAnki Estado de repetición de una pregunta.
 * @property {number} testId Test de origen.
 * @property {number} preguntaIdx Índice de pregunta desde cero.
 * @property {'nueva'|'aprendiendo'|'joven'|'madura'} madurez Nivel actual.
 * @property {number} fallos Número acumulado de fallos.
 * @property {number} aciertosSeguidos Número de aciertos consecutivos.
 * @property {number} intervaloDias Intervalo actual en días.
 * @property {number} [estabilidad] Estado FSRS S, conservado si está presente.
 * @property {number} [dificultad] Estado FSRS D, conservado si está presente.
 * @property {number} stability Estado FSRS S.
 * @property {number} difficulty Estado FSRS D.
 * @property {number} elapsed_days Días transcurridos desde la última revisión.
 * @property {number} scheduled_days Intervalo FSRS en días.
 * @property {number} reps Revisiones según FSRS.
 * @property {number} lapses Olvidos durante Review según FSRS.
 * @property {number} learning_steps Paso actual de aprendizaje.
 * @property {'New'|'Learning'|'Review'|'Relearning'} state Estado FSRS.
 * @property {string|undefined} last_review Fecha ISO de última revisión.
 * @property {string} proximaRevision Fecha AAAA-MM-DD o instante ISO de próxima revisión.
 * @property {string} [categoria] Categoría DGT.
 * @property {string} [introducida] Fecha ISO de primera revisión.
 * @property {string} [ultimaRevision] Fecha ISO de última revisión.
 * @property {number} [revisiones] Número de revisiones.
 * @property {number} [ultimoTiempoSeg] Último tiempo de respuesta.
 * @property {number} [tiempoMedioSeg] Tiempo medio de respuesta.
 * @property {number} [nTiempos] Número de tiempos medidos.
 * @property {number} [mejorTiempoSeg] Mejor tiempo de respuesta acertada.
 */

/**
 * @typedef {Object} ContextoDiasFaciles
 * @property {Array<'normal'|'suave'|'minimo'>} diasFaciles Pesos de lunes a domingo.
 * @property {Object<string, TarjetaAnki>} tarjetas Tarjetas actuales del mazo.
 * @property {string} clave Clave de la tarjeta reprogramada.
 * @property {() => number} azar Fuente de azar reproducible.
 * @property {Date} [ahora] Instante de la respuesta, necesario para pasos de aprendizaje cortos.
 * @property {number} [requestRetention] Retención efectiva de FSRS, ajustada según los días hasta el examen.
 */

import { diasEntreISO, sumarDiasISO } from "./fechas.js";
import { tarjetaDesdeJSON } from "../datos/tarjeta.js";

const RANGOS_FUZZ_REVIEW = [
  { inicio: 2.5, fin: 7, factor: 0.15 },
  { inicio: 7, fin: 20, factor: 0.1 },
  { inicio: 20, fin: Infinity, factor: 0.05 }
];
const PESOS_DIA_FACIL = { normal: 1, suave: 0.5, minimo: 0 };
const RETENCION_FSRS_POR_DEFECTO = 0.9;
const RETENCION_FSRS_PREEXAMEN = 0.99;
const DIAS_RAMP_RETENCION_EXAMEN = 30;

function fechaFsrs(fecha) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    const [anio, mes, dia] = fecha.split("-").map(Number);
    const resultado = new Date(anio, mes - 1, dia, 12);
    if (resultado.getFullYear() === anio && resultado.getMonth() === mes - 1 && resultado.getDate() === dia) {
      return resultado;
    }
    throw new Error(`Fecha FSRS no válida: ${fecha}`);
  }
  const resultado = new Date(fecha);
  if (Number.isFinite(resultado.getTime())) return resultado;
  throw new Error(`Fecha FSRS no válida: ${fecha}`);
}

function fechaProgramadaFsrs(valor, respaldo) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(valor)) {
    return fechaFsrs(respaldo);
  }
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(valor)
    ? new Date(`${valor}T12:00:00`)
    : new Date(valor);
  return Number.isFinite(fecha.getTime()) ? fechaFsrs(valor) : fechaFsrs(respaldo);
}

function estadoReview(tarjeta) {
  return tarjeta.state === "Review"
    || (!tarjeta.state && (tarjeta.madurez === "joven" || tarjeta.madurez === "madura"));
}

/**
 * Aumenta gradualmente la retención deseada de FSRS durante los 30 días previos al examen.
 * @param {number} retencionBase Retención base configurada, entre 0 y 1.
 * @param {number} diasRestantes Días naturales restantes hasta el examen.
 * @returns {number} Retención objetivo para programar la siguiente revisión.
 * @throws {Error} Si la retención base o los días restantes no son válidos.
 * @remarks Conserva la retención base con 30 o más días y llega a max(retencionBase, 0.99) el día previo.
 */
function calcularRetencionHastaExamen(retencionBase, diasRestantes) {
  if (!Number.isFinite(retencionBase) || retencionBase <= 0 || retencionBase > 1) {
    throw new Error("La retención base de FSRS debe estar entre 0 y 1.");
  }
  if (!Number.isFinite(diasRestantes)) {
    throw new Error("Los días restantes hasta el examen deben ser un número finito.");
  }
  const dias = Math.max(1, Math.floor(diasRestantes));
  const progreso = Math.min(1, Math.max(0, (DIAS_RAMP_RETENCION_EXAMEN - dias) / (DIAS_RAMP_RETENCION_EXAMEN - 1)));
  const objetivo = Math.max(retencionBase, RETENCION_FSRS_PREEXAMEN);
  return retencionBase + (objetivo - retencionBase) * progreso;
}

/**
 * Calcula los límites inclusivos de fuzz de Review, acotados por el examen.
 * @param {number} intervalo Intervalo óptimo calculado por el scheduler.
 * @param {number} [minimo=1] Intervalo mínimo permitido.
 * @param {number} [maximo=36500] Intervalo máximo permitido.
 * @returns {{min_ivl: number, max_ivl: number}} Rango de intervalos candidatos.
 */
function limitesFuzzReview(intervalo, minimo = 1, maximo = 36500) {
  if (![intervalo, minimo, maximo].every((valor) => Number.isFinite(Number(valor)))) {
    throw new Error("Los límites de fuzz de Review deben ser números finitos.");
  }
  const maxPermitido = Math.max(1, Math.floor(Number(maximo)));
  const minPermitido = Math.min(maxPermitido, Math.max(1, Math.floor(Number(minimo))));
  const ivl = Math.min(maxPermitido, Math.max(minPermitido, Number(intervalo)));

  if (ivl < 2.5) {
    const fijo = Math.max(minPermitido, Math.min(maxPermitido, Math.round(ivl)));
    return { min_ivl: fijo, max_ivl: fijo };
  }

  const delta = RANGOS_FUZZ_REVIEW.reduce(
    (total, rango) => total + rango.factor * Math.max(0, Math.min(ivl, rango.fin) - rango.inicio),
    1
  );
  let min_ivl = Math.max(minPermitido, Math.min(maxPermitido, Math.round(ivl - delta)));
  let max_ivl = Math.max(minPermitido, Math.min(maxPermitido, Math.round(ivl + delta)));

  if (max_ivl === min_ivl && max_ivl > 2 && max_ivl < maxPermitido) max_ivl++;
  return { min_ivl, max_ivl };
}

/**
 * Cuenta las tarjetas Review ya programadas para una fecha.
 * @param {Object<string, TarjetaAnki>} tarjetas Tarjetas del mazo.
 * @param {string} claveActual Tarjeta que se está reprogramando.
 * @returns {Map<string, number>} Carga Review agrupada por fecha ISO.
 */
function contarReviewsPorFecha(tarjetas, claveActual) {
  const cargaPorFecha = new Map();
  Object.entries(tarjetas).forEach(([clave, tarjeta]) => {
    const esReview = tarjeta && estadoReview(tarjeta);
    if (clave === claveActual || !esReview || typeof tarjeta.proximaRevision !== "string") return;
    cargaPorFecha.set(tarjeta.proximaRevision, (cargaPorFecha.get(tarjeta.proximaRevision) || 0) + 1);
  });
  return cargaPorFecha;
}

/**
 * Obtiene el índice semanal lunes-domingo a partir de una fecha ISO local.
 * @param {string} fecha Fecha ISO.
 * @returns {number} Índice de lunes a domingo.
 */
function indiceDiaSemanaISO(fecha) {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  return (new Date(anio, mes - 1, dia).getDay() + 6) % 7;
}

/**
 * Valida una muestra de azar y la limita al rango semiabierto [0, 1).
 * @param {() => number} azar Fuente de azar inyectada.
 * @returns {number} Muestra válida.
 */
function muestraAzar(azar) {
  if (typeof azar !== "function") throw new Error("Se requiere una fuente de azar para elegir el intervalo.");
  const muestra = azar();
  if (!Number.isFinite(muestra) || muestra < 0 || muestra > 1) {
    throw new Error("La fuente de azar debe devolver un número entre 0 y 1.");
  }
  return Math.min(muestra, 1 - Number.EPSILON);
}

/**
 * Redistribuye un intervalo dentro de su rango de fuzz según días fáciles y carga.
 * @param {number} min_ivl Primer intervalo candidato.
 * @param {number} max_ivl Último intervalo candidato.
 * @param {string} hoy Fecha de respuesta.
 * @param {Array<'normal'|'suave'|'minimo'>} diasFaciles Pesos lunes-domingo.
 * @param {Object<string, TarjetaAnki>} tarjetas Estado actual del mazo.
 * @param {string} claveActual Clave de la tarjeta reprogramada.
 * @param {() => number} azar Fuente de azar inyectada.
 * @returns {number} Intervalo elegido.
 */
function elegirIntervaloDiaFacil(min_ivl, max_ivl, hoy, diasFaciles, tarjetas, claveActual, azar) {
  if (!Array.isArray(diasFaciles) || diasFaciles.length !== 7) {
    throw new Error("La configuración de días fáciles debe tener siete estados.");
  }
  if (!tarjetas || typeof tarjetas !== "object") {
    throw new Error("Se requiere el estado del mazo para redistribuir los repasos.");
  }

  const candidatos = [];
  const cargaPorFecha = contarReviewsPorFecha(tarjetas, claveActual);
  for (let intervalo = min_ivl; intervalo <= max_ivl; intervalo++) {
    const fecha = sumarDiasISO(hoy, intervalo);
    const estado = diasFaciles[indiceDiaSemanaISO(fecha)];
    const peso = PESOS_DIA_FACIL[estado];
    if (peso === undefined) throw new Error(`Estado de día fácil no válido: ${estado}`);
    candidatos.push({
      intervalo,
      peso,
      carga: cargaPorFecha.get(fecha) || 0
    });
  }

  const diasPermitidos = candidatos.filter((candidato) => candidato.peso > 0);
  if (!diasPermitidos.length) {
    const menorCarga = Math.min(...candidatos.map((candidato) => candidato.carga));
    const menosCargados = candidatos.filter((candidato) => candidato.carga === menorCarga);
    return menosCargados[Math.floor(muestraAzar(azar) * menosCargados.length)].intervalo;
  }

  const pesos = diasPermitidos.map((candidato) => candidato.peso / (candidato.carga + 1));
  const pesoTotal = pesos.reduce((total, peso) => total + peso, 0);
  let seleccion = muestraAzar(azar) * pesoTotal;
  for (let indice = 0; indice < diasPermitidos.length; indice++) {
    seleccion -= pesos[indice];
    if (seleccion < 0) return diasPermitidos[indice].intervalo;
  }
  return diasPermitidos[diasPermitidos.length - 1].intervalo;
}

// Función pura: devuelve el nuevo estado de la tarjeta sin modificar la original
/**
 * Calcula el próximo estado de una tarjeta sin mutar el objeto original.
 * @param {TarjetaAnki} tarjeta Estado actual.
 * @param {'again'|'hard'|'medium'|'easy'} nivelConfianza Calificación elegida.
 * @param {number} diasRestantes Días naturales que faltan para el examen; las revisiones nuevas se limitan al día anterior.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {ContextoDiasFaciles|null} [contextoDiasFaciles=null] Configuración para FSRS y balance de Reviews.
 * @param {(tarjeta: Object<string, *>, ahora: Date, nivel: string, requestRetention: number) => Object<string, *>} calcularSiguienteEstadoFsrs Adaptador FSRS inyectado.
 * @returns {TarjetaAnki} Copia actualizada de la tarjeta.
 * @throws {Error} Si el nivel de confianza no está admitido.
 */
function calcularNuevoEstadoTarjeta(tarjeta, nivelConfianza, diasRestantes, hoy, contextoDiasFaciles = null, calcularSiguienteEstadoFsrs) {
  if (!["again", "hard", "medium", "easy"].includes(nivelConfianza)) {
    throw new Error(`Nivel de confianza no válido: ${nivelConfianza}`);
  }
  if (typeof calcularSiguienteEstadoFsrs !== "function") {
    throw new Error("Se requiere inyectar el adaptador de FSRS.");
  }

  const original = tarjetaDesdeJSON(tarjeta);
  const asi = Number(tarjeta.aciertosSeguidos) || 0;
  const ultimaRevisionInferida = original.last_review
    || (original.intervaloDias > 0 && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(original.proximaRevision)
      ? sumarDiasISO(original.proximaRevision.slice(0, 10), -original.intervaloDias)
      : original.introducida);
  const due = fechaProgramadaFsrs(original.proximaRevision, hoy);
  const ahora = contextoDiasFaciles?.ahora instanceof Date
    && Number.isFinite(contextoDiasFaciles.ahora.getTime())
    ? contextoDiasFaciles.ahora
    : fechaFsrs(hoy);
  const tarjetaFsrs = calcularSiguienteEstadoFsrs({
    due,
    stability: original.stability,
    difficulty: original.difficulty,
    elapsed_days: ultimaRevisionInferida ? Math.max(0, diasEntreISO(ultimaRevisionInferida, hoy)) : original.elapsed_days,
    scheduled_days: original.scheduled_days,
    learning_steps: original.learning_steps,
    reps: original.reps,
    lapses: original.lapses,
    state: original.state,
    last_review: ultimaRevisionInferida ? fechaFsrs(ultimaRevisionInferida) : undefined
  }, ahora, nivelConfianza, contextoDiasFaciles?.requestRetention ?? RETENCION_FSRS_POR_DEFECTO);
  const estadoFsrs = tarjetaFsrs.state;
  const dias = Number(diasRestantes);
  const maximoPreExamen = Number.isFinite(dias) ? Math.max(0, Math.floor(dias) - 1) : 36500;
  let intervaloFinal = Math.min(maximoPreExamen, Math.max(0, tarjetaFsrs.scheduled_days));
  const pasoIntradiario = ["Learning", "Relearning"].includes(estadoFsrs)
    && Number(tarjetaFsrs.scheduled_days) === 0;
  let proximaRevision = pasoIntradiario
    ? tarjetaFsrs.dueAt
    : sumarDiasISO(hoy, intervaloFinal);

  const nueva = {
    ...original,
    estabilidad: tarjetaFsrs.stability,
    dificultad: tarjetaFsrs.difficulty,
    stability: tarjetaFsrs.stability,
    difficulty: tarjetaFsrs.difficulty,
    elapsed_days: 0,
    scheduled_days: intervaloFinal,
    reps: tarjetaFsrs.reps,
    lapses: tarjetaFsrs.lapses,
    learning_steps: tarjetaFsrs.learning_steps,
    state: estadoFsrs,
    last_review: hoy,
    fallos: (Number(tarjeta.fallos) || 0) + (nivelConfianza === "again" ? 1 : 0),
    aciertosSeguidos: nivelConfianza === "again"
      ? 0
      : nivelConfianza === "hard"
        ? Math.max(1, asi)
        : nivelConfianza === "easy"
          ? asi + 2
          : asi + 1,
    intervaloDias: intervaloFinal,
    proximaRevision
  };
  nueva.madurez = estadoFsrs === "Review"
    ? (original.state === "Review" && original.madurez === "madura" ? "madura" : "joven")
    : "aprendiendo";

  if (contextoDiasFaciles && estadoFsrs === "Review" && intervaloFinal >= 3) {
    const { diasFaciles, tarjetas, clave, azar } = contextoDiasFaciles;
    const { min_ivl, max_ivl } = limitesFuzzReview(intervaloFinal, 1, maximoPreExamen);
    intervaloFinal = elegirIntervaloDiaFacil(
      min_ivl,
      max_ivl,
      hoy,
      diasFaciles,
      tarjetas,
      clave,
      azar
    );
    nueva.intervaloDias = intervaloFinal;
    nueva.scheduled_days = intervaloFinal;
    nueva.proximaRevision = sumarDiasISO(hoy, intervaloFinal);
    proximaRevision = nueva.proximaRevision;
  }

  if (!tarjeta.introducida && tarjeta.madurez === "nueva") nueva.introducida = hoy; // día en que se estudió por 1ª vez
  nueva.ultimaRevision = hoy;
  nueva.proximaRevision = proximaRevision;
  return tarjetaDesdeJSON(nueva);
}

const ANKI_TOPE_TIEMPO_SEG = 60; // tope para estadísticas (ausencias, pausas...)

// Tiempo válido (segundos, con tope y 1 decimal) o null si no es un número utilizable
/**
 * Valida y limita un tiempo de respuesta para estadísticas.
 * @param {*} tiempoSegundos Valor recibido.
 * @returns {?number} Tiempo normalizado o null si no es utilizable.
 */
function normalizarTiempoSeg(tiempoSegundos) {
  const t = Number(tiempoSegundos);
  if (tiempoSegundos === null || tiempoSegundos === undefined || !Number.isFinite(t) || t < 0) return null;
  return Math.round(Math.min(ANKI_TOPE_TIEMPO_SEG, t) * 10) / 10;
}

/**
 * Calcula una calificación de tarjeta y devuelve el progreso actualizado sin mutar el original.
 * @param {Object<string, *>} progreso Estado completo previo.
 * @param {string} clave Clave de tarjeta.
 * @param {'again'|'hard'|'medium'|'easy'} nivelConfianza Nivel elegido.
 * @param {*} tiempoSegundos Duración de la respuesta en segundos.
 * @param {boolean|undefined} acierto Si la respuesta fue correcta.
 * @param {number} diasRestantes Días naturales que faltan para el examen.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {Object<string, *> | null} [config=null] Configuración Anki actual.
 * @param {(() => number) | null} [azar=null] Fuente de azar inyectada.
 * @param {(tarjeta: Object<string, *>, ahora: Date, nivel: string, requestRetention: number) => Object<string, *>} calcularSiguienteEstadoFsrs Adaptador FSRS inyectado.
 * @param {Date|null} [ahora=null] Instante de la respuesta para pasos de aprendizaje intradiarios.
 * @returns {Object<string, *>} Copia actualizada del progreso.
 * @throws {Error} Si la tarjeta no existe o el nivel, los días o la configuración son inválidos.
 */
function calcularProgresoCalificarTarjetaAnki(progreso, clave, nivelConfianza, tiempoSegundos, acierto, diasRestantes, hoy, config = null, azar = null, calcularSiguienteEstadoFsrs, ahora = null) {
  const tarjeta = progreso._tarjetas && progreso._tarjetas[clave];
  if (!tarjeta) throw new Error(`La tarjeta ${clave} no existe en el mazo`);

  const contextoDiasFaciles = config
    ? {
      diasFaciles: config.diasFaciles,
      tarjetas: progreso._tarjetas,
      clave,
      azar,
      ...(ahora instanceof Date && Number.isFinite(ahora.getTime()) ? { ahora } : {}),
      ...(Number.isFinite(config.requestRetention)
        ? { requestRetention: calcularRetencionHastaExamen(config.requestRetention, diasRestantes) }
        : {})
    }
    : null;
  const nueva = calcularNuevoEstadoTarjeta(
    tarjeta,
    nivelConfianza,
    diasRestantes,
    hoy,
    contextoDiasFaciles,
    calcularSiguienteEstadoFsrs
  );

  const revisionesPrevias = Number(tarjeta.revisiones) || 0;
  nueva.revisiones = revisionesPrevias + 1;

  const t = normalizarTiempoSeg(tiempoSegundos);
  if (t !== null) {
    const mediaPrevia = Number(tarjeta.tiempoMedioSeg);
    const nPrevias = Number(tarjeta.nTiempos) || (mediaPrevia > 0 ? revisionesPrevias : 0);

    nueva.ultimoTiempoSeg = t;
    nueva.tiempoMedioSeg = nPrevias > 0 && mediaPrevia > 0
      ? Math.round(((mediaPrevia * nPrevias + t) / (nPrevias + 1)) * 100) / 100
      : t;
    nueva.nTiempos = nPrevias + 1;

    const fueAcierto = acierto === undefined ? nivelConfianza !== "again" : acierto === true;
    if (fueAcierto) {
      const mejorPrevio = Number(tarjeta.mejorTiempoSeg);
      nueva.mejorTiempoSeg = mejorPrevio > 0 ? Math.min(mejorPrevio, t) : t;
    }
  }

  const tarjetas = Array.isArray(progreso._tarjetas)
    ? Object.assign([...progreso._tarjetas], progreso._tarjetas)
    : { ...progreso._tarjetas };
  tarjetas[clave] = tarjetaDesdeJSON(nueva);

  return {
    ...progreso,
    _tarjetas: tarjetas
  };
}

// Revisiones de una tarjeta (con estimación para tarjetas antiguas sin el campo "revisiones")
/**
 * Obtiene el número de revisiones, estimándolo para tarjetas de versiones antiguas.
 * @param {TarjetaAnki} t Tarjeta que se consulta.
 * @returns {number} Revisiones estimadas o almacenadas.
 */
function revisionesDeTarjeta(t) {
  const fallos = Number(t.fallos) || 0;
  const rev = Number(t.revisiones);
  if (rev > 0) return Math.max(rev, fallos);
  return Math.max(fallos + (Number(t.aciertosSeguidos) || 0), fallos, t.madurez !== "nueva" ? 1 : 0);
}

export {
  limitesFuzzReview,
  elegirIntervaloDiaFacil,
  calcularNuevoEstadoTarjeta,
  calcularRetencionHastaExamen,
  normalizarTiempoSeg,
  calcularProgresoCalificarTarjetaAnki,
  revisionesDeTarjeta
};
