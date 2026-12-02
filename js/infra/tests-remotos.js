/**
 * @module
 * @remarks
 * Descarga de los archivos de tests remotos.
 */

const ANKI_MAX_TEST = 90; // se intenta cargar data/test_001.json ... data/test_090.json

// Carga data/test_XXX.json (con fallback sin cero inicial: test_73.json). Devuelve null si no existe.
/**
 * Descarga un test probando nombres con y sin ceros iniciales.
 * @param {number|string} n Número identificador del test.
 * @returns {Promise<*|null>} JSON del test o null si no se pudo cargar.
 */
async function cargarDatosTest(n) {
  const nombres = [...new Set([String(n).padStart(3, "0"), String(n)])];
  for (const nombre of nombres) {
    try {
      const resp = await fetch(`data/test_${nombre}.json`);
      if (!resp.ok) continue; // 404: ese test no está disponible
      return await resp.json();
    } catch {
      // red o JSON inválido: se prueba el siguiente nombre
    }
  }
  return null;
}

// Descarga en paralelo todos los tests de data/ (1..ANKI_MAX_TEST)
/**
 * Descarga en paralelo los tests configurados para alimentar el mazo.
 * @returns {Promise<Array<{n: number, data: *}>>} Pares de ID de test y contenido descargado.
 */
function descargarTodosLosTests() {
  return Promise.all(
    Array.from({ length: ANKI_MAX_TEST }, (_, i) =>
      cargarDatosTest(i + 1).then((data) => ({ n: i + 1, data }))
    )
  );
}

export { cargarDatosTest, descargarTodosLosTests };
