/**
 * @module
 * @remarks Reglas puras para las notas de tarjetas y su sincronización.
 */

import { NOTA_MAX } from "../datos/tarjeta.js";

/**
 * Limpia y limita una nota de tarjeta.
 * @param {*} nota Valor que se desea normalizar.
 * @returns {string|undefined} Nota válida o undefined si queda vacía.
 */
function normalizarNota(nota) {
  if (typeof nota !== "string") return undefined;
  const normalizada = nota.trim().slice(0, NOTA_MAX);
  return normalizada || undefined;
}

/**
 * Devuelve una tarjeta nueva con su nota y fecha de actualización.
 * @param {import("../datos/tipos.js").Tarjeta} tarjeta Tarjeta original.
 * @param {*} nota Nota nueva o vacía para borrar.
 * @param {string} ahora Fecha de actualización.
 * @returns {import("../datos/tipos.js").Tarjeta} Tarjeta actualizada.
 */
function conNota(tarjeta, nota, ahora) {
  const { nota: notaAnterior, notaActualizadaEn, ...resto } = tarjeta;
  void notaAnterior;
  void notaActualizadaEn;
  return {
    ...resto,
    nota: normalizarNota(nota),
    notaActualizadaEn: ahora
  };
}

function timestampDe(valor) {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor === "string") {
    const fecha = Date.parse(valor);
    if (Number.isFinite(fecha)) return fecha;
    const numero = Number(valor);
    if (Number.isFinite(numero)) return numero;
  }
  return 0;
}

function claveDeterminista(tarjeta) {
  return JSON.stringify(Object.keys(tarjeta).sort().map((clave) => [clave, tarjeta[clave]]));
}

/**
 * Elige la tarjeta con la nota más reciente, resolviendo empates sin depender del orden.
 * @param {import("../datos/tipos.js").Tarjeta} primera Primera tarjeta.
 * @param {import("../datos/tipos.js").Tarjeta} segunda Segunda tarjeta.
 * @returns {import("../datos/tipos.js").Tarjeta} Copia de la tarjeta ganadora.
 */
function fusionarNotas(primera, segunda) {
  const tiempoPrimero = timestampDe(primera.notaActualizadaEn);
  const tiempoSegundo = timestampDe(segunda.notaActualizadaEn);
  let ganadora;

  if (tiempoPrimero !== tiempoSegundo) {
    ganadora = tiempoPrimero > tiempoSegundo ? primera : segunda;
  } else {
    const notaPrimera = normalizarNota(primera.nota);
    const notaSegunda = normalizarNota(segunda.nota);
    if (notaPrimera !== undefined && notaSegunda === undefined) {
      ganadora = primera;
    } else if (notaSegunda !== undefined && notaPrimera === undefined) {
      ganadora = segunda;
    } else if (notaPrimera !== notaSegunda) {
      ganadora = notaPrimera > notaSegunda ? primera : segunda;
    } else {
      ganadora = claveDeterminista(primera) >= claveDeterminista(segunda) ? primera : segunda;
    }
  }

  const { nota: notaAnterior, notaActualizadaEn, ...resto } = ganadora;
  void notaAnterior;
  return {
    ...resto,
    nota: normalizarNota(ganadora.nota),
    notaActualizadaEn: ganadora.notaActualizadaEn
  };
}

/**
 * Fusiona las notas de tarjetas compartidas y conserva tarjetas exclusivas de cualquier lado.
 * El resto de campos de las tarjetas compartidas sigue tomando el valor remoto.
 * @param {Object<string, *>} local Progreso local.
 * @param {Object<string, *>} nube Progreso remoto.
 * @returns {Object<string, *>} Progreso remoto con las tarjetas y notas fusionadas.
 */
function fusionarNotasEnProgreso(local, nube) {
  const tarjetasLocales = local && local._tarjetas && typeof local._tarjetas === "object"
    ? local._tarjetas
    : null;
  const tarjetasNube = nube && nube._tarjetas && typeof nube._tarjetas === "object"
    ? nube._tarjetas
    : null;
  if (!tarjetasLocales && !tarjetasNube) return { ...nube };

  const tarjetas = { ...(tarjetasNube || {}) };
  Object.entries(tarjetasLocales || {}).forEach(([clave, tarjetaLocal]) => {
    if (!Object.hasOwn(tarjetasNube || {}, clave)) {
      tarjetas[clave] = tarjetaLocal;
      return;
    }

    const tarjetaNube = tarjetasNube[clave];
    if (!tarjetaLocal || typeof tarjetaLocal !== "object"
      || !tarjetaNube || typeof tarjetaNube !== "object") return;
    const notaFusionada = fusionarNotas(tarjetaLocal, tarjetaNube);
    const { nota, notaActualizadaEn, ...restoNube } = tarjetaNube;
    void nota;
    void notaActualizadaEn;
    tarjetas[clave] = {
      ...restoNube,
      nota: notaFusionada.nota,
      notaActualizadaEn: notaFusionada.notaActualizadaEn
    };
  });

  return { ...nube, _tarjetas: tarjetas };
}

export { normalizarNota, conNota, fusionarNotas, fusionarNotasEnProgreso };
