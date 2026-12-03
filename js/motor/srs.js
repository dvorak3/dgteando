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
 * @property {string} proximaRevision Fecha ISO de próxima revisión.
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
 */

import { sumarDiasISO } from "./fechas.js";
import { tarjetaDesdeJSON } from "../datos/tarjeta.js";

const RANGOS_FUZZ_REVIEW = [
  { inicio: 2.5, fin: 7, factor: 0.15 },
  { inicio: 7, fin: 20, factor: 0.1 },
  { inicio: 20, fin: Infinity, factor: 0.05 }
];
const PESOS_DIA_FACIL = { normal: 1, suave: 0.5, minimo: 0 };

// Intervalo en días según confianza, acotado para no programar más allá del examen
/**
 * Calcula el intervalo nominal para una calificación antes de limitarlo al examen.
 * @param {'hard'|'medium'|'easy'|'again'} nivel Nivel de confianza.
 * @param {number} diasRestantes Días que faltan para el examen.
 * @returns {number} Intervalo nominal en días.
 */
function intervaloPorConfianza(nivel, diasRestantes) {
  if (nivel === "medium") {
    return Math.min(3, Math.max(2, Math.floor(diasRestantes / 3)));
  }
  if (nivel === "easy") {
    return Math.min(5, Math.max(3, Math.floor(diasRestantes / 2)));
  }
  return 0;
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
    const esReview = tarjeta && (tarjeta.madurez === "joven" || tarjeta.madurez === "madura");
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
 * @param {number} diasRestantes Días que faltan para el examen.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {ContextoDiasFaciles|null} [contextoDiasFaciles=null] Configuración y estado para balancear Reviews.
 * @returns {TarjetaAnki} Copia actualizada de la tarjeta.
 * @throws {Error} Si el nivel de confianza no está admitido.
 */
function calcularNuevoEstadoTarjeta(tarjeta, nivelConfianza, diasRestantes, hoy, contextoDiasFaciles = null) {
  const asi = Number(tarjeta.aciertosSeguidos) || 0;
  const nueva = { ...tarjeta };

  switch (nivelConfianza) {
    case "again":
      nueva.fallos = (Number(tarjeta.fallos) || 0) + 1;
      nueva.aciertosSeguidos = 0;
      nueva.intervaloDias = 0;
      nueva.madurez = "aprendiendo";
      nueva.proximaRevision = hoy;
      break;

    case "hard":
      nueva.aciertosSeguidos = Math.max(1, asi);
      nueva.intervaloDias = 1;
      nueva.madurez = "aprendiendo";
      nueva.proximaRevision = sumarDiasISO(hoy, 1);
      break;

    case "medium":
      nueva.aciertosSeguidos = asi + 1;
      nueva.intervaloDias = Math.max(1, Math.min(intervaloPorConfianza("medium", diasRestantes), diasRestantes));
      nueva.madurez = nueva.aciertosSeguidos >= 2 ? "joven" : "aprendiendo";
      nueva.proximaRevision = sumarDiasISO(hoy, nueva.intervaloDias);
      break;

    case "easy":
      nueva.aciertosSeguidos = asi + 2;
      nueva.intervaloDias = Math.max(1, Math.min(intervaloPorConfianza("easy", diasRestantes), diasRestantes));
      nueva.madurez = nueva.aciertosSeguidos >= 3 ? "madura" : "joven";
      nueva.proximaRevision = sumarDiasISO(hoy, nueva.intervaloDias);
      break;

    default:
      throw new Error(`Nivel de confianza no válido: ${nivelConfianza}`);
  }

  const esReview = tarjeta.madurez === "joven" || tarjeta.madurez === "madura";
  if (contextoDiasFaciles && esReview && nueva.intervaloDias >= 3) {
    const { diasFaciles, tarjetas, clave, azar } = contextoDiasFaciles;
    const { min_ivl, max_ivl } = limitesFuzzReview(nueva.intervaloDias, 1, diasRestantes);
    nueva.intervaloDias = elegirIntervaloDiaFacil(
      min_ivl,
      max_ivl,
      hoy,
      diasFaciles,
      tarjetas,
      clave,
      azar
    );
    nueva.proximaRevision = sumarDiasISO(hoy, nueva.intervaloDias);
  }

  if (!tarjeta.introducida && tarjeta.madurez === "nueva") nueva.introducida = hoy; // día en que se estudió por 1ª vez
  nueva.ultimaRevision = hoy;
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
 * @param {number} diasRestantes Días que faltan para el examen.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {Object<string, *> | null} [config=null] Configuración Anki actual.
 * @param {(() => number) | null} [azar=null] Fuente de azar inyectada.
 * @returns {Object<string, *>} Copia actualizada del progreso.
 * @throws {Error} Si la tarjeta no existe o el nivel no es válido.
 */
function calcularProgresoCalificarTarjetaAnki(progreso, clave, nivelConfianza, tiempoSegundos, acierto, diasRestantes, hoy, config = null, azar = null) {
  const tarjeta = progreso._tarjetas && progreso._tarjetas[clave];
  if (!tarjeta) throw new Error(`La tarjeta ${clave} no existe en el mazo`);

  const contextoDiasFaciles = config
    ? { diasFaciles: config.diasFaciles, tarjetas: progreso._tarjetas, clave, azar }
    : null;
  const nueva = calcularNuevoEstadoTarjeta(tarjeta, nivelConfianza, diasRestantes, hoy, contextoDiasFaciles);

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
  intervaloPorConfianza,
  limitesFuzzReview,
  elegirIntervaloDiaFacil,
  calcularNuevoEstadoTarjeta,
  normalizarTiempoSeg,
  calcularProgresoCalificarTarjetaAnki,
  revisionesDeTarjeta
};
