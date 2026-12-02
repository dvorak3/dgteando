/**
 * @module resultado-test
 * @remarks Crea y normaliza resultados guardados de tests.
 */

/**
 * Crea un resultado de test vacío.
 * @returns {import('./tipos.js').ResultadoTest}
 */
function nuevoResultadoTest() {
  return {
    intentos: 0,
    aciertos: 0,
    fallos: 0,
    total: 0,
    ultimo: undefined,
    historial: []
  };
}

/**
 * Normaliza un resultado guardado, incluidos formatos antiguos sin historial.
 * @param {Object<string, *>} cruda Resultado leído del progreso.
 * @returns {import('./tipos.js').ResultadoTest}
 */
function resultadoTestDesdeJSON(cruda) {
  return {
    intentos: cruda.intentos ?? 0,
    aciertos: cruda.aciertos ?? 0,
    fallos: cruda.fallos ?? 0,
    total: cruda.total ?? 0,
    ultimo: cruda.ultimo,
    historial: Array.isArray(cruda.historial) ? cruda.historial : []
  };
}

export { nuevoResultadoTest, resultadoTestDesdeJSON };
