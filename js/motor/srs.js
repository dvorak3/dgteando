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

import { sumarDiasISO } from "./fechas.js";
import { tarjetaDesdeJSON } from "../datos/tarjeta.js";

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

// Función pura: devuelve el nuevo estado de la tarjeta sin modificar la original
/**
 * Calcula el próximo estado de una tarjeta sin mutar el objeto original.
 * @param {TarjetaAnki} tarjeta Estado actual.
 * @param {'again'|'hard'|'medium'|'easy'} nivelConfianza Calificación elegida.
 * @param {number} diasRestantes Días que faltan para el examen.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @returns {TarjetaAnki} Copia actualizada de la tarjeta.
 * @throws {Error} Si el nivel de confianza no está admitido.
 */
function calcularNuevoEstadoTarjeta(tarjeta, nivelConfianza, diasRestantes, hoy) {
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
 * @returns {Object<string, *>} Copia actualizada del progreso.
 * @throws {Error} Si la tarjeta no existe o el nivel no es válido.
 */
function calcularProgresoCalificarTarjetaAnki(progreso, clave, nivelConfianza, tiempoSegundos, acierto, diasRestantes, hoy) {
  const tarjeta = progreso._tarjetas && progreso._tarjetas[clave];
  if (!tarjeta) throw new Error(`La tarjeta ${clave} no existe en el mazo`);

  const nueva = calcularNuevoEstadoTarjeta(tarjeta, nivelConfianza, diasRestantes, hoy);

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
  calcularNuevoEstadoTarjeta,
  normalizarTiempoSeg,
  calcularProgresoCalificarTarjetaAnki,
  revisionesDeTarjeta
};
