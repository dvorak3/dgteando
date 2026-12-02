/**
 * Crea el estado inicial de una sesión de repaso.
 * @returns {Object} Estado de sesión con todas sus propiedades inicializadas.
 */
export function nuevaSesionRepaso() {
  return {
    pendientes: [],
    siguientes: [],
    total: 0,
    hechas: 0,
    numeroBloque: 1,
    respondidasBloque: 0,
    correctasBloque: 0,
    contadores: { hard: 0, medium: 0, easy: 0, again: 0 },
    repetidas: new Set(),
    racha: 0,
    rachaMax: 0,
    vistas: new Set(),
    comparables: new Set(),
    mejoradas: new Set()
  };
}
