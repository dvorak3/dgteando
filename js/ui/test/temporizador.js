/**
 * @module
 * @remarks
 * Gestiona la cuenta atrás del temporizador del examen y su estado visual.
 */

/**
 * Crea el temporizador regresivo de un examen.
 * @param {Object} opciones Configuración del temporizador.
 * @param {?HTMLElement} opciones.contenedor Elemento que muestra el temporizador.
 * @param {?HTMLElement} opciones.valor Elemento que muestra el tiempo restante.
 * @param {number} opciones.duracionSegundos Duración inicial en segundos.
 * @param {number} opciones.umbralAvisoSegundos Umbral para mostrar el aviso visual.
 * @param {() => void} opciones.alAgotarse Callback cuando se agota el tiempo.
 * @returns {{ iniciar: () => void, detener: () => void }} Controles del temporizador.
 */
export function crearTemporizadorExamen({
  contenedor,
  valor,
  duracionSegundos,
  umbralAvisoSegundos,
  alAgotarse
}) {
  let intervaloTemporizadorExamen = null;

  /**
   * Detiene el temporizador del examen si está activo.
   * @returns {void}
   */
  function detener() {
    if (intervaloTemporizadorExamen === null) return;
    window.clearInterval(intervaloTemporizadorExamen);
    intervaloTemporizadorExamen = null;
  }

  /**
   * Inicia el contador regresivo del examen y autocorrige al llegar a cero.
   * @returns {void}
   */
  function iniciar() {
    if (!contenedor || !valor) return;
    contenedor.hidden = false;
    const fin = Date.now() + duracionSegundos * 1000;

    const actualizar = () => {
      const restantes = Math.max(0, Math.ceil((fin - Date.now()) / 1000));
      const minutos = Math.floor(restantes / 60);
      const segundos = restantes % 60;
      valor.textContent = `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
      contenedor.setAttribute('aria-label', `Tiempo restante: ${minutos} minutos y ${segundos} segundos`);
      contenedor.classList.toggle('temporizador-examen--urgente', restantes <= umbralAvisoSegundos);

      if (restantes === 0) {
        detener();
        alAgotarse();
      }
    };

    actualizar();
    intervaloTemporizadorExamen = window.setInterval(actualizar, 1000);
  }

  return { iniciar, detener };
}
