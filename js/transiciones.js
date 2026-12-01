const CLASE_ENTRADA_PENDIENTE = 'transicion-entrada-pendiente';

function respetaMovimientoReducido() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function convertirAMilisegundos(valor) {
  const numero = parseFloat(valor);
  return valor.trim().endsWith('ms') ? numero : numero * 1000;
}

function duracionTransicion(elemento) {
  const estilo = getComputedStyle(elemento);
  const duraciones = estilo.transitionDuration.split(',').map(convertirAMilisegundos);
  const retrasos = estilo.transitionDelay.split(',').map(convertirAMilisegundos);
  return Math.max(...duraciones) + Math.max(...retrasos) + 80;
}

export function iniciarTransicionEntrada(elemento) {
  elemento.classList.add('transicion-vista');
  elemento.classList.remove('es-saliendo', 'es-visible');

  if (respetaMovimientoReducido()) {
    elemento.classList.add('es-visible');
    return;
  }

  void elemento.offsetWidth;
  requestAnimationFrame(() => elemento.classList.add('es-visible'));
}

export function iniciarTransicionEntradaPendiente(elemento) {
  const raiz = document.documentElement;
  if (!raiz.classList.contains(CLASE_ENTRADA_PENDIENTE)) return false;

  iniciarTransicionEntrada(elemento);
  raiz.classList.remove(CLASE_ENTRADA_PENDIENTE);
  return true;
}

export function transicionarSalida(elemento, alCompletar) {
  elemento.classList.add('transicion-vista');

  if (respetaMovimientoReducido()) {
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
