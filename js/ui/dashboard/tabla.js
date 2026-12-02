/**
 * @module
 * @remarks Renderiza la tabla de tests y registra sus listeners.
 */

import { formatearVeces } from '../comun/formato.js';

/**
 * @param {{
 *   obtenerProgreso: () => Record<string, {intentos: number, fallos: number, ultimo: string}>,
 *   obtenerHistorialTest: (numero: string) => *,
 *   borrarProgreso: () => Promise<*>,
 *   obtenerModoSeleccionado: () => string,
 *   guardarModoSeleccionado: (modo: string) => void,
 *   renderDashboard: () => void,
 *   abrirGraficaTest: (numero: string, obtenerHistorial: (numero: string) => *) => void
 * }} dependencias
 */
export function crearTabla({
  obtenerProgreso,
  obtenerHistorialTest,
  borrarProgreso,
  obtenerModoSeleccionado,
  guardarModoSeleccionado,
  renderDashboard,
  abrirGraficaTest
}) {
  const TOTAL_TESTS = 90;

  /**
   * Construye la lista de tests con su estado, resultados y enlace al modo actual.
   * @returns {void}
   */
  function renderTabla() {
    const progreso = obtenerProgreso();
    const modo = obtenerModoSeleccionado();
    const contenedor = document.getElementById('listaTests');
    const filasExistentes = Array.from(contenedor.querySelectorAll('.fila-test'));

    for (let i = 1; i <= TOTAL_TESTS; i++) {
      const numStr = String(i).padStart(3, '0');
      const clave = `test_${numStr}`;
      const datos = progreso[clave];

      const realizado = datos ? datos.intentos : 0;
      const fallos = realizado > 0 ? datos.fallos : '-';
      const ultimo = realizado > 0 ? datos.ultimo : '-';

      let claseEstado = 'estado-pendiente';
      if (realizado > 0) {
        claseEstado = datos.fallos <= 3 ? 'estado-aprobado' : 'estado-suspenso';
      }

      const enlace = filasExistentes[i - 1] || document.createElement('a');
      enlace.className = 'fila-test';
      enlace.dataset.num = numStr;
      enlace.href = `test.html?id=${numStr}&modo=${modo}`;
      enlace.removeAttribute('aria-hidden');
      enlace.removeAttribute('tabindex');

      if (enlace.children.length !== 6) {
        enlace.innerHTML = `
          <div class="celda-num"></div>
          <div class="celda-estado"><span class="cuadro-estado"></span></div>
          <div class="celda-fallos"></div>
          <div></div>
          <div></div>
          <div class="celda-flecha">
            <svg viewBox="0 0 24 24"><polyline points="9 6 15 12 9 18"></polyline></svg>
          </div>
        `;
      }

      const [celdaNum, celdaEstado, celdaFallos, celdaIntentos, celdaUltimo] = enlace.children;
      celdaNum.textContent = numStr;
      celdaEstado.querySelector('.cuadro-estado').className = `cuadro-estado ${claseEstado}`;
      celdaIntentos.textContent = formatearVeces(realizado);
      celdaUltimo.textContent = ultimo;
      celdaFallos.className = `celda-fallos${realizado > 0 ? ' clickable' : ''}`;
      celdaFallos.title = realizado > 0 ? 'Ver evolución de fallos' : '';
      if (realizado > 0) {
        celdaFallos.innerHTML = `
          <span class="fallos-valor">
            ${fallos}
            <svg class="icono-grafica" viewBox="0 0 24 24">
              <polyline points="3 17 9 11 13 15 21 7"></polyline>
              <polyline points="14 7 21 7 21 14"></polyline>
            </svg>
          </span>
        `;
      } else {
        celdaFallos.textContent = '-';
      }

      if (enlace.parentElement !== contenedor || contenedor.children[i - 1] !== enlace) {
        contenedor.insertBefore(enlace, contenedor.children[i - 1] || null);
      }
    }

    filasExistentes.slice(TOTAL_TESTS).forEach((fila) => fila.remove());
  }

  document.getElementById('listaTests').addEventListener('click', (e) => {
    const celdaFallos = e.target.closest('.celda-fallos.clickable');
    if (!celdaFallos) return;

    const fila = celdaFallos.closest('.fila-test');
    if (!fila) return;

    e.preventDefault();
    e.stopPropagation();
    abrirGraficaTest(fila.dataset.num, obtenerHistorialTest);
  });

  /**
   * Actualiza los enlaces de cada test para que reflejen el modo seleccionado.
   * @returns {void}
   */
  function actualizarEnlaces() {
    const modo = obtenerModoSeleccionado();
    document.querySelectorAll('.fila-test').forEach(a => {
      a.href = `test.html?id=${a.dataset.num}&modo=${modo}`;
    });
  }

  /**
   * Solicita confirmación y borra todos los resultados guardados.
   * @returns {Promise<void>}
   * @throws {Error} Si la operación de borrado rechaza su promesa.
   */
  async function confirmarBorrado() {
    if (confirm('¿Seguro que quieres borrar todos tus resultados guardados?')) {
      await borrarProgreso();
      renderDashboard();
    }
  }

  document.querySelectorAll('input[name="modo"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      guardarModoSeleccionado(radio.value);
      actualizarEnlaces();
    });
  });
  document.getElementById('btnBorrarResultados').addEventListener('click', confirmarBorrado);

  return { renderTabla, actualizarEnlaces, confirmarBorrado };
}
