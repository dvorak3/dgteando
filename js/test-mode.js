/**
 * @module
 */
/**
 * Activa el layout inmersivo antes de cargar las hojas de estilo.
 * @returns {void}
 */
(function activarLayoutInmersivo() {
  const modoInicial = new URLSearchParams(window.location.search).get('modo');
  if (['repaso', 'falladas', 'tema'].includes(modoInicial)) {
    document.documentElement.classList.add(`modo-${modoInicial}`);
  } else {
    document.documentElement.classList.add('modo-test-inicializando');
  }
})();
