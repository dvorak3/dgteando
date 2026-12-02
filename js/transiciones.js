/**
 * @module
 * @remarks Controla las transiciones de entrada y salida respetando las preferencias de movimiento reducido.
 */
import { prefiereMovimientoReducido } from './ui/comun/dom.js';

const CLASE_ENTRADA_PENDIENTE = 'transicion-entrada-pendiente';

/**
 * Convierte una duración CSS a milisegundos.
 * @param {string} valor Duración, en milisegundos o segundos.
 * @returns {number} Duración en milisegundos.
 */
function convertirAMilisegundos(valor) {
  const numero = parseFloat(valor);
  return valor.trim().endsWith('ms') ? numero : numero * 1000;
}

/**
 * Calcula cuánto esperar para que terminen las transiciones del elemento.
 * @param {HTMLElement} elemento Elemento cuya duración CSS se consulta.
 * @returns {number} Duración máxima, incluidos los retrasos, más el margen de seguridad.
 */
function duracionTransicion(elemento) {
  const estilo = getComputedStyle(elemento);
  const duraciones = estilo.transitionDuration.split(',').map(convertirAMilisegundos);
  const retrasos = estilo.transitionDelay.split(',').map(convertirAMilisegundos);
  return Math.max(...duraciones) + Math.max(...retrasos) + 80;
}

/**
 * Prepara y activa la animación de entrada de una vista.
 * @param {HTMLElement} elemento Vista que se mostrará.
 * @returns {void}
 */
export function iniciarTransicionEntrada(elemento) {
  elemento.classList.add('transicion-vista');
  elemento.classList.remove('es-saliendo', 'es-visible');

  if (prefiereMovimientoReducido()) {
    elemento.classList.add('es-visible');
    return;
  }

  void elemento.offsetWidth;
  requestAnimationFrame(() => elemento.classList.add('es-visible'));
}

/**
 * Inicia la animación de entrada si la página marca una transición pendiente.
 * @param {HTMLElement} elemento Vista que se mostrará.
 * @returns {boolean} true si se inició la transición pendiente.
 */
export function iniciarTransicionEntradaPendiente(elemento) {
  const raiz = document.documentElement;
  if (!raiz.classList.contains(CLASE_ENTRADA_PENDIENTE)) return false;

  iniciarTransicionEntrada(elemento);
  raiz.classList.remove(CLASE_ENTRADA_PENDIENTE);
  return true;
}

/**
 * Anima la salida de una vista y devuelve una función para cancelar el cierre.
 * @param {HTMLElement} elemento Vista que se ocultará.
 * @param {() => void} alCompletar Acción que se ejecuta al terminar la transición.
 * @returns {() => void} Función que cancela la transición si sigue activa.
 */
export function transicionarSalida(elemento, alCompletar) {
  elemento.classList.add('transicion-vista');

  if (prefiereMovimientoReducido()) {
    const frame = requestAnimationFrame(alCompletar);
    return () => cancelAnimationFrame(frame);
  }

  if (!elemento.classList.contains('es-visible')) {
    elemento.classList.add('es-visible');
    void elemento.offsetWidth;
  }

  let temporizador;
  let finalizada = false;
  const limpiar = () => {
    clearTimeout(temporizador);
    elemento.removeEventListener('transitionend', alTerminar);
  };
  const terminar = () => {
    if (finalizada) return;
    finalizada = true;
    limpiar();
    alCompletar();
  };
  const alTerminar = (event) => {
    if (event.target === elemento && event.propertyName === 'opacity') terminar();
  };

  elemento.addEventListener('transitionend', alTerminar);
  elemento.classList.remove('es-visible');
  elemento.classList.add('es-saliendo');
  temporizador = setTimeout(terminar, duracionTransicion(elemento));

  return () => {
    if (finalizada) return;
    finalizada = true;
    limpiar();
  };
}
