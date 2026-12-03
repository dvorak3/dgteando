/**
 * @module config-anki
 * @remarks Normaliza la configuración pura del mazo Anki.
 */

const ANKI_CONFIG_DEFECTO = Object.freeze({
  modoLimite: "auto",        // "auto" (ajustado al examen) | "personalizado" | "ilimitado"
  limiteDiario: 50,          // solo se usa con modoLimite === "personalizado"
  limiteNuevas: 10,          // máximo de tarjetas nuevas al día
  diasFaciles: Object.freeze(["normal", "normal", "normal", "normal", "normal", "normal", "normal"]),
  requestRetention: 0.9,
  orden: "prioridad",        // "prioridad" | "aleatorio" | "nuevas_primero"
  barajarOpciones: false,    // baraja a/b/c en modo repaso
  limiteEstricto: false      // personalizado: true = respeta el límite exacto aunque haya más vencidas
});
const ANKI_MODOS_LIMITE = ["auto", "personalizado", "ilimitado"];
const ANKI_ORDENES = ["prioridad", "aleatorio", "nuevas_primero"];

/**
 * Valida y completa una configuración Anki usando los valores predeterminados.
 * @param {*} cruda Configuración posiblemente incompleta o corrupta.
 * @returns {Object} Configuración normalizada para el mazo.
 */
function normalizarConfigAnki(cruda) {
  const c = cruda && typeof cruda === "object" ? cruda : {};
  const D = ANKI_CONFIG_DEFECTO;
  const diasFaciles = Array.isArray(c.diasFaciles) ? c.diasFaciles : [];
  const estadosDiaFacil = ["normal", "suave", "minimo"];
  /**
   * Normaliza un valor entero acotándolo al rango permitido.
   * @param {*} v Valor de entrada.
   * @param {number} def Valor por defecto.
   * @param {number} min Límite inferior.
   * @param {number} max Límite superior.
   * @returns {number} Valor entero validado.
   */
  const entero = (v, def, min, max) => {
    if (v === null || v === undefined || v === "") return def;
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const retencion = Number(c.requestRetention);
  const limiteNuevas = Number(c.limiteNuevas) > 0
    ? entero(c.limiteNuevas, D.limiteNuevas, 1, 200)
    : D.limiteNuevas;
  return {
    modoLimite: ANKI_MODOS_LIMITE.includes(c.modoLimite) ? c.modoLimite : D.modoLimite,
    limiteDiario: entero(c.limiteDiario, D.limiteDiario, 1, 999),
    limiteNuevas,
    diasFaciles: Array.from({ length: 7 }, (_, indice) =>
      estadosDiaFacil.includes(diasFaciles[indice])
        ? diasFaciles[indice]
        : D.diasFaciles[indice]
    ),
    requestRetention: Number.isFinite(retencion) && retencion > 0 && retencion <= 1
      ? retencion
      : D.requestRetention,
    orden: ANKI_ORDENES.includes(c.orden) ? c.orden : D.orden,
    barajarOpciones: c.barajarOpciones === true,
    limiteEstricto: c.limiteEstricto === true
  };
}

export { normalizarConfigAnki };
