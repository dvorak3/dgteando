/**
 * @module
 * @remarks Construcción pura de colas de repaso Anki.
 */

import { SIN_CATEGORIA } from "./estadisticas.js";
import { normalizarCategoriaDGT } from "./categorias.js";

/**
 * Baraja una lista in situ mediante Fisher–Yates.
 * @template T
 * @param {T[]} arr Elementos que se mezclarán.
 * @param {() => number} azar Fuente de valores aleatorios.
 * @returns {T[]} La misma lista ya barajada.
 */
function barajarListaAnki(arr, azar) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Baraja tarjetas procurando alternar tests consecutivos cuando hay variedad.
 * @param {Object[]} lista Tarjetas que se ordenarán.
 * @param {?number} [testPrevio=null] Test de la tarjeta anterior a la secuencia.
 * @param {() => number} azar Fuente de valores aleatorios.
 * @returns {Object[]} Copia barajada con variedad de tests.
 */
function barajarEvitandoMismoTest(lista, testPrevio = null, azar) {
  const resto = barajarListaAnki([...lista], azar);
  const salida = [];
  let previo = testPrevio;
  while (resto.length) {
    let idx = resto.findIndex((t) => t.testId !== previo);
    if (idx === -1) idx = 0;
    const [t] = resto.splice(idx, 1);
    salida.push(t);
    previo = t.testId;
  }
  return salida;
}

/**
 * Selecciona tarjetas aleatoriamente sin reemplazo, ponderando cada candidata.
 * @param {Object[]} candidatas Tarjetas candidatas.
 * @param {number} cantidad Máximo de tarjetas que seleccionar.
 * @param {(tarjeta: Object) => number} pesoBase Peso específico de cada tarjeta.
 * @param {?number} testPrevio Test de la última tarjeta anterior a la muestra.
 * @param {number} maxNuevas Máximo de tarjetas nuevas; Infinity no limita.
 * @param {() => number} azar Fuente de valores aleatorios.
 * @returns {Object[]} Tarjetas elegidas.
 */
function muestrearPonderado(candidatas, cantidad, pesoBase, testPrevio, maxNuevas, azar) {
  const pool = [...candidatas];
  const elegidas = [];
  let previo = testPrevio;
  let nuevasUsadas = 0;

  while (elegidas.length < cantidad && pool.length) {
    const pesos = new Array(pool.length);
    let total = 0;
    for (let i = 0; i < pool.length; i++) {
      const t = pool[i];
      if (t.madurez === "nueva" && nuevasUsadas >= maxNuevas) { pesos[i] = 0; continue; }
      pesos[i] = pesoBase(t) + (t.testId !== previo ? 0.25 : 0);
      total += pesos[i];
    }
    if (total <= 0) break;

    let r = azar() * total;
    let k = -1;
    for (let i = 0; i < pool.length; i++) {
      if (pesos[i] <= 0) continue;
      k = i;
      r -= pesos[i];
      if (r <= 0) break;
    }
    const [t] = pool.splice(k, 1);
    elegidas.push(t);
    previo = t.testId;
    if (t.madurez === "nueva") nuevasUsadas++;
  }
  return elegidas;
}

/**
 * Construye la cola de hoy considerando vencimientos, configuración, cuotas y categorías.
 * @param {Array<Object>} entradas Tarjetas con su clave persistente.
 * @param {Object} config Configuración Anki normalizada.
 * @param {number} diasRestantes Días hasta el examen, con mínimo uno.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {Object<string, Object>} estadisticas Estadísticas por categoría.
 * @param {() => number} azar Fuente de valores aleatorios.
 * @returns {Object} Cola de tarjetas y resumen de madurez, cuota y días hasta el examen.
 */
function obtenerColaRepasoHoy(entradas, config, diasRestantes, hoy, estadisticas, azar) {
  const porMadurez = { nueva: 0, aprendiendo: 0, joven: 0, madura: 0 };
  entradas.forEach((t) => {
    if (porMadurez[t.madurez] !== undefined) porMadurez[t.madurez]++;
  });

  const noMaduras = entradas.filter((t) => t.madurez !== "madura");
  const cuotaBase = Math.ceil(noMaduras.length / Math.max(1, diasRestantes));

  const pesoBase = (t) => {
    const c = estadisticas[t.categoria || SIN_CATEGORIA];
    return 1 + (c ? c.tasaFallo : 0) * 3;
  };

  const vencidasNoNuevas = entradas.filter((t) => t.madurez !== "nueva" && t.proximaRevision <= hoy);
  const aprendiendo = vencidasNoNuevas.filter((t) => t.madurez === "aprendiendo");
  const repasosConRetraso = vencidasNoNuevas.filter((t) => t.madurez !== "aprendiendo" && t.proximaRevision < hoy);
  const repasosDeHoy = vencidasNoNuevas.filter((t) => t.madurez !== "aprendiendo" && t.proximaRevision >= hoy);
  const nuevas = entradas.filter((t) => t.madurez === "nueva" && t.proximaRevision <= hoy);

  const introducidasHoy = entradas.filter((t) => t.introducida === hoy);
  const forzadasAntiguas = [...aprendiendo, ...repasosConRetraso].filter((t) => t.introducida !== hoy);
  const hechasHoy = entradas.filter((t) => t.ultimaRevision === hoy && t.proximaRevision > hoy).length;

  const maxNuevas = config.limiteNuevas > 0
    ? Math.max(0, config.limiteNuevas - introducidasHoy.length)
    : Infinity;

  let huecos;
  if (config.modoLimite === "ilimitado") {
    huecos = Infinity;
  } else {
    const objetivo = config.modoLimite === "personalizado" ? config.limiteDiario : cuotaBase;
    huecos = Math.max(0, objetivo - forzadasAntiguas.length - introducidasHoy.length);
  }

  const aprendiendoOrd = barajarEvitandoMismoTest(aprendiendo, null, azar);
  const testTrasAprendiendo = aprendiendoOrd.length ? aprendiendoOrd[aprendiendoOrd.length - 1].testId : null;
  const retrasoOrd = barajarEvitandoMismoTest(repasosConRetraso, testTrasAprendiendo, azar);
  const ultimaForzada = retrasoOrd.length ? retrasoOrd[retrasoOrd.length - 1] : aprendiendoOrd[aprendiendoOrd.length - 1];

  const elegidas = muestrearPonderado(
    [...nuevas, ...repasosDeHoy],
    huecos,
    pesoBase,
    ultimaForzada ? ultimaForzada.testId : null,
    maxNuevas,
    azar
  );

  let colaHoy = [...aprendiendoOrd, ...retrasoOrd, ...elegidas];

  if (config.orden === "aleatorio") {
    colaHoy = barajarEvitandoMismoTest(colaHoy, null, azar);
  } else if (config.orden === "nuevas_primero") {
    const rango = (t) => (t.madurez === "nueva" ? 0 : t.madurez === "aprendiendo" ? 1 : 2);
    colaHoy = colaHoy.map((t, i) => ({ t, i })).sort((a, b) => rango(a.t) - rango(b.t) || a.i - b.i).map((x) => x.t);
  }

  if (config.modoLimite === "personalizado" && config.limiteEstricto) {
    colaHoy = colaHoy.slice(0, Math.max(0, config.limiteDiario - hechasHoy));
  }

  return {
    totalMazo: entradas.length,
    nuevas: porMadurez.nueva,
    aprendiendo: porMadurez.aprendiendo,
    jovenes: porMadurez.joven,
    maduras: porMadurez.madura,
    cuotaDiaria: colaHoy.length,
    cuotaBase,
    diasRestantes,
    modoLimite: config.modoLimite,
    colaHoy
  };
}

/**
 * Obtiene una cola temática sin modificar las tarjetas.
 * @param {Object<string, Object>} tarjetas Tarjetas indexadas por clave.
 * @param {string} categoriaMatch Categoría normalizada usada para filtrar.
 * @param {string} hoy Fecha de referencia AAAA-MM-DD.
 * @param {() => number} azar Fuente de valores aleatorios.
 * @returns {Array<Object>} Tarjetas del tema con su clave persistente.
 */
function obtenerColaPorTema(tarjetas, categoriaMatch, hoy, azar) {
  const lista = Object.entries(tarjetas)
    .map(([clave, tarjeta]) => tarjeta && typeof tarjeta === "object" ? { ...tarjeta, clave } : null)
    .filter(Boolean)
    .filter((tarjeta) => tarjeta.categoria
      && normalizarCategoriaDGT(tarjeta.categoria).includes(categoriaMatch));

  const esVencida = (tarjeta) => tarjeta.madurez !== "nueva" && tarjeta.proximaRevision <= hoy;
  const prioritarias = lista
    .filter((tarjeta) => esVencida(tarjeta) || Number(tarjeta.fallos) > 0)
    .sort((a, b) =>
      Number(esVencida(b)) - Number(esVencida(a))
      || Number(b.fallos || 0) - Number(a.fallos || 0)
      || String(a.proximaRevision || "").localeCompare(String(b.proximaRevision || ""))
    );
  const resto = lista.filter((tarjeta) => !esVencida(tarjeta) && !(Number(tarjeta.fallos) > 0));
  return [...prioritarias, ...barajarEvitandoMismoTest(resto, null, azar)];
}

export {
  barajarListaAnki,
  barajarEvitandoMismoTest,
  muestrearPonderado,
  obtenerColaRepasoHoy,
  obtenerColaPorTema
};
