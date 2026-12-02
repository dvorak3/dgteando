/**
 * @module
 * @remarks Cálculo puro de la racha de estudio a partir del progreso y una fecha de referencia.
 */

export const DIAS_SIN_PRACTICA_PARA_PERDER_RACHA = 2;

/**
 * Retrocede un día de calendario en formato DD/MM/AAAA.
 * @param {string} fecha Fecha de actividad.
 * @returns {string} Fecha del día anterior.
 */
function diaAnterior(fecha) {
  let [dia, mes, anio] = fecha.split("/").map(Number);
  if (dia > 1) {
    dia--;
  } else {
    if (mes > 1) {
      mes--;
    } else {
      mes = 12;
      anio--;
    }
    const bisiesto = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
    const diasPorMes = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    dia = diasPorMes[mes - 1];
  }
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${anio}`;
}

/**
 * Calcula la racha vigente y si hubo práctica hoy.
 * @param {Object<string, *>} progreso Estado completo del progreso.
 * @param {string} hoy Fecha de referencia en formato AAAA-MM-DD.
 * @returns {{dias: number, practicoHoy: boolean}} Días practicados en la racha vigente y actividad de hoy.
 */
export function rachaEstudio(progreso, hoy) {
  const fechasUnicas = new Set();
  Object.keys(progreso).forEach((clave) => {
    if (!clave.startsWith("test_")) return;
    const item = progreso[clave];
    if (!item || typeof item !== "object") return;

    if (typeof item.ultimo === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(item.ultimo)) {
      fechasUnicas.add(item.ultimo);
    }

    if (Array.isArray(item.historial)) {
      item.historial.forEach((historial) => {
        if (historial && typeof historial.fecha === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(historial.fecha)) {
          fechasUnicas.add(historial.fecha);
        }
      });
    }
  });

  const actividadRepaso = progreso._meta && Array.isArray(progreso._meta.diasRepasoInteligente)
    ? progreso._meta.diasRepasoInteligente
    : [];
  actividadRepaso.forEach((fecha) => {
    if (typeof fecha === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(fecha)) {
      fechasUnicas.add(fecha);
    }
  });

  const [anio, mes, dia] = hoy.split("-");
  const hoyActividad = `${dia}/${mes}/${anio}`;
  const practicoHoy = fechasUnicas.has(hoyActividad);
  let cursor = hoyActividad;
  let inicioRacha = null;
  for (let diasAtras = 0; diasAtras <= DIAS_SIN_PRACTICA_PARA_PERDER_RACHA; diasAtras++) {
    if (fechasUnicas.has(cursor)) {
      inicioRacha = cursor;
      break;
    }
    cursor = diaAnterior(cursor);
  }

  if (!inicioRacha) {
    return { dias: 0, practicoHoy: false };
  }

  let racha = 0;
  let diasSinPracticar = 0;
  cursor = inicioRacha;

  while (diasSinPracticar < DIAS_SIN_PRACTICA_PARA_PERDER_RACHA) {
    if (fechasUnicas.has(cursor)) {
      racha += 1;
      diasSinPracticar = 0;
    } else {
      diasSinPracticar += 1;
    }
    cursor = diaAnterior(cursor);
  }

  return { dias: racha, practicoHoy };
}
