/**
 * @module
 * @remarks Registra las acciones de copia de seguridad y coordina la sincronización inicial.
 */

/**
 * @param {{
 *   exportarJSON: () => void,
 *   importarJSON: (archivo: File, alCompletar: () => void) => *,
 *   sincronizarDesdeNube: () => Promise<*>,
 *   sincronizarTestsSiToca: () => Promise<*>,
 *   alCambiar: () => void
 * }} dependencias
 */
export function crearCopiaSeguridad({
  exportarJSON,
  importarJSON,
  sincronizarDesdeNube,
  sincronizarTestsSiToca,
  alCambiar
}) {
  document.getElementById('btnExportarJSON').addEventListener('click', exportarJSON);

  document.getElementById('inputJson').addEventListener('change', (e) => {
    if (!(e.target instanceof HTMLInputElement)) return;
    const archivo = e.target.files[0];
    if (archivo) importarJSON(archivo, alCambiar);
  });

  /**
   * Sincroniza los datos y las preguntas nuevas del mazo al iniciar el panel.
   * @returns {Promise<void>}
   */
  function sincronizar() {
    return sincronizarDesdeNube()
      .then(() => {
        alCambiar();
        return sincronizarTestsSiToca();
      })
      .then((r) => {
        if (r && r.anadidas > 0) alCambiar();
      });
  }

  return { sincronizar };
}
