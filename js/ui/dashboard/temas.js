/**
 * @module
 * @remarks Renderiza el catálogo de temas y coordina las transiciones del panel.
 */

import { escaparHTML } from '../comun/dom.js';

/**
 * @param {{
 *   temasDGT: Array<{id: string, activo: boolean, titulo: string, descripcion: string}>,
 *   sincronizarDesdeNube: () => Promise<*>,
 *   asegurarCategoriasDGT: () => Promise<{totalMazo: number}>,
 *   obtenerColaPorTema: (tema: string) => Array<*>,
 *   obtenerTarjetas: () => Record<string, *>,
 *   iniciarTransicionEntrada: (elemento: HTMLElement) => void,
 *   transicionarSalida: (elemento: HTMLElement, alCompletar: () => void) => () => void
 * }} dependencias
 */
export function crearTemas({
  temasDGT,
  sincronizarDesdeNube,
  asegurarCategoriasDGT,
  obtenerColaPorTema,
  obtenerTarjetas,
  iniciarTransicionEntrada,
  transicionarSalida
}) {
  const MODO_TEST_STORAGE_KEY = 'modo_test_preferido';
  const MODOS_TEST_VALIDOS = new Set(['estudio', 'examen']);

  /**
   * Lee el modo seleccionado en el formulario de la página.
   * @returns {string} Modo seleccionado o `examen` si no hay ninguna opción marcada.
   */
  function obtenerModoSeleccionado() {
    const sel = document.querySelector('input[name="modo"]:checked');
    return sel ? sel.value : 'examen';
  }

  /** Restaura la última opción del selector guardada en este dispositivo. */
  function restaurarModoTest() {
    try {
      const modoGuardado = localStorage.getItem(MODO_TEST_STORAGE_KEY);
      if (!MODOS_TEST_VALIDOS.has(modoGuardado)) return;
      const radio = document.querySelector(`input[name="modo"][value="${modoGuardado}"]`);
      if (radio) radio.checked = true;
    } catch (error) {
      console.error('No se pudo restaurar el modo de test guardado en este dispositivo:', error);
    }
  }

  function guardarModoSeleccionado(modo) {
    try {
      localStorage.setItem(MODO_TEST_STORAGE_KEY, modo);
    } catch (error) {
      console.error('No se pudo guardar el modo de test en este dispositivo:', error);
    }
  }

  restaurarModoTest();

  const dashboardPrincipal = document.getElementById('dashboardPrincipal');
  const vistaTemas = document.getElementById('vista-temas');
  const listaTemas = document.getElementById('listaTemas');
  const estadoTemas = document.getElementById('estadoTemas');
  const btnAbrirTemas = document.getElementById('btnAbrirTemas');
  const btnVolverPanel = document.getElementById('btnVolverPanel');
  const ICONOS_TEMA = Object.freeze({
    senales: '<path d="M5 21V4"/><path d="M5 5h14l-2 3 2 3H5"/>',
    velocidad: '<path d="M4.9 19a9 9 0 1 1 14.2 0"/><path d="m12 13 4-4"/><path d="M8 21h8"/>',
    'prioridad-cruces': '<path d="M12 22V12"/><path d="m12 12-6-6"/><path d="m12 12 6-6"/><path d="M5 12h14"/>',
    maniobras: '<path d="M19 21v-5a4 4 0 0 0-4-4H5"/><path d="m10 7-5 5 5 5"/>',
    'alumbrado-visibilidad': '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M8.2 14.5a6 6 0 1 1 7.6 0c-.8.6-1.3 1.5-1.3 2.5h-5c0-1-.5-1.9-1.3-2.5Z"/>',
    'alcohol-drogas-fatiga': '<path d="M7 3h10l-1 8a4 4 0 0 1-8 0L7 3Z"/><path d="M12 15v6"/><path d="M9 21h6"/>',
    'seguridad-sistemas': '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
    'accidentes-primeros-auxilios': '<path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z"/><path d="M12 8v8"/><path d="M8 12h8"/>',
    'documentacion-normativa': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h8"/>',
    'mecanica-mantenimiento': '<path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4L14 12l-2-2 2.7-3.7Z"/>',
    'otras-normas': '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  });
  let cargaTemasEnCurso = null;
  let renderTemasEnCurso = null;
  let secuenciaTransicionVista = 0;
  let cancelarFinTransicionVista = null;
  let navegacionTestEnCurso = false;

  /**
   * Renderiza las tarjetas temáticas y actualiza sus contadores después de migrar el mazo.
   * @returns {Promise<void>}
   */
  function renderTemas() {
    if (!renderTemasEnCurso) {
      renderTemasEnCurso = prepararTemas().finally(() => {
        renderTemasEnCurso = null;
      });
    }
    return renderTemasEnCurso;
  }

  async function prepararTemas() {
    const temas = temasDGT.filter((tema) => tema.activo);
    listaTemas.hidden = true;
    listaTemas.setAttribute('aria-busy', 'true');
    listaTemas.classList.remove('temas-grid--preparando');
    estadoTemas.setAttribute('aria-busy', 'true');
    estadoTemas.classList.add('estado-temas-cargando');
    estadoTemas.textContent = 'Cargando temas y preparando tarjetas…';
    listaTemas.innerHTML = `
      <a class="card tema-card tema-card--fallos" href="test.html?modo=falladas" data-fallos-frecuentes aria-label="Tus fallos más frecuentes">
        <div class="tema-card-superior">
          <div class="widget-icon-green widget-icon-fallo tema-card-icono optical-left-soft" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="m12 3 9 16H3l9-16Z"/><path d="M12 9v4"/><circle cx="12" cy="17" r="1"/></svg>
          </div>
          <div class="tema-card-accesorios">
            <svg class="tema-card-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 6 15 12 9 18"></polyline></svg>
          </div>
        </div>
        <h3 class="tema-card-titulo">Tus fallos más frecuentes</h3>
        <p class="tema-card-descripcion">Repasa primero las preguntas que más veces has fallado.</p>
        <div class="tema-card-pie">
          <div class="tema-card-metricas">
            <span class="badge badge--contorno badge--sm tema-card-contador optical-left" data-fallos-frecuentes-contador>Cargando…</span>
          </div>
        </div>
      </a>
      ${temas.map((tema) => `
      <a class="card tema-card" href="test.html?modo=tema&amp;tema=${encodeURIComponent(tema.id)}" data-tema-id="${escaparHTML(tema.id)}" aria-label="${escaparHTML(tema.titulo)}">
        <div class="tema-card-superior">
          <div class="widget-icon-green tema-card-icono optical-left-soft" aria-hidden="true">
            <svg viewBox="0 0 24 24">${ICONOS_TEMA[tema.id] || ICONOS_TEMA['otras-normas']}</svg>
          </div>
          <div class="tema-card-accesorios">
            <span class="badge badge--aviso badge--sm tema-card-punto-debil" data-tema-punto-debil="${escaparHTML(tema.id)}" hidden>Tu punto débil</span>
            <svg class="tema-card-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 6 15 12 9 18"></polyline></svg>
          </div>
        </div>
        <h3 class="tema-card-titulo">${escaparHTML(tema.titulo)}</h3>
        <p class="tema-card-descripcion">${escaparHTML(tema.descripcion)}</p>
        <div class="tema-card-pie">
          <div class="tema-card-metricas">
            <span class="badge badge--contorno badge--sm tema-card-contador optical-left" data-tema-contador="${escaparHTML(tema.id)}">Cargando…</span>
            <span class="tema-card-fallos" data-tema-fallos="${escaparHTML(tema.id)}" hidden></span>
          </div>
          <div class="tema-card-progreso" data-tema-progreso="${escaparHTML(tema.id)}" hidden>
            <progress class="tema-card-progreso-barra optical-left" data-tema-progreso-barra="${escaparHTML(tema.id)}" max="100" value="0" aria-hidden="true"></progress>
            <span class="tema-card-progreso-valor" data-tema-progreso-valor="${escaparHTML(tema.id)}">0%</span>
          </div>
        </div>
      </a>
    `).join('')}
    `;

    try {
      if (!cargaTemasEnCurso) {
        cargaTemasEnCurso = (async () => {
          await sincronizarDesdeNube();
          const migracion = await asegurarCategoriasDGT();
          if (!migracion.totalMazo) throw new Error('No se pudieron cargar preguntas para clasificar.');
          return migracion;
        })();
      }
      await cargaTemasEnCurso;
      const resumenes = temas.map((tema) => {
        const tarjetas = obtenerColaPorTema(tema.id);
        return {
          tema,
          total: tarjetas.length,
          fallos: tarjetas.filter((tarjeta) =>
            tarjeta.madurez === 'aprendiendo' && Number(tarjeta.fallos) > 0
          ).length,
          consolidadas: tarjetas.filter((tarjeta) =>
            tarjeta.madurez === 'joven' || tarjeta.madurez === 'madura'
          ).length
        };
      });
      const maxFallos = Math.max(0, ...resumenes.map((resumen) => resumen.fallos));
      const temaDebil = maxFallos > 0
        ? resumenes.find((resumen) => resumen.fallos === maxFallos)?.tema.id
        : null;
      const formatoNumero = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
      const totalFalladas = Object.values(obtenerTarjetas())
        .filter((tarjeta) => tarjeta && Number(tarjeta.fallos) > 0)
        .length;
      const contadorFalladas = listaTemas.querySelector('[data-fallos-frecuentes-contador]');
      const tarjetaFalladas = listaTemas.querySelector('[data-fallos-frecuentes]');
      if (contadorFalladas) contadorFalladas.textContent = `${formatoNumero.format(totalFalladas)} preguntas falladas`;
      if (tarjetaFalladas) {
        tarjetaFalladas.setAttribute(
          'aria-label',
          `Tus fallos más frecuentes, ${formatoNumero.format(totalFalladas)} preguntas falladas`
        );
      }

      resumenes.forEach(({ tema, total, fallos, consolidadas }) => {
        const enlace = listaTemas.querySelector(`[data-tema-id="${tema.id}"]`);
        const contador = listaTemas.querySelector(`[data-tema-contador="${tema.id}"]`);
        const indicadorFallos = listaTemas.querySelector(`[data-tema-fallos="${tema.id}"]`);
        const indicadorDebil = listaTemas.querySelector(`[data-tema-punto-debil="${tema.id}"]`);
        const progreso = listaTemas.querySelector(`[data-tema-progreso="${tema.id}"]`);
        if (contador) contador.textContent = `${formatoNumero.format(total)} preguntas`;
        if (fallos > 0 && indicadorFallos) {
          indicadorFallos.textContent = `${fallos} ${fallos === 1 ? 'fallo' : 'fallos'}`;
          indicadorFallos.hidden = false;
        }
        if (indicadorDebil && tema.id === temaDebil) indicadorDebil.hidden = false;
        if (total > 0 && progreso) {
          const porcentaje = Math.round((consolidadas / total) * 100);
          const barra = listaTemas.querySelector(`[data-tema-progreso-barra="${tema.id}"]`);
          const valor = listaTemas.querySelector(`[data-tema-progreso-valor="${tema.id}"]`);
          progreso.hidden = false;
          if (barra) barra.value = porcentaje;
          if (valor) valor.textContent = `${porcentaje}%`;
        }
        if (enlace) {
          const etiqueta = [`${tema.titulo}`, `${formatoNumero.format(total)} preguntas`];
          if (fallos > 0) {
            etiqueta.push(fallos === 1 ? '1 fallo pendiente' : `${fallos} fallos pendientes`);
          }
          enlace.setAttribute('aria-label', etiqueta.join(', '));
        }
      });
      await Promise.all(
        [...listaTemas.querySelectorAll('img')]
          .filter((imagen) =>
            imagen.hasAttribute('src') ||
            imagen.hasAttribute('srcset') ||
            Boolean(imagen.closest('picture')?.querySelector('source[srcset]'))
          )
          .map((imagen) => imagen.decode())
      );
      listaTemas.classList.add('temas-grid--preparando');
      listaTemas.hidden = false;
      void listaTemas.offsetHeight;
      await new Promise((resolver) => requestAnimationFrame(resolver));
      listaTemas.classList.remove('temas-grid--preparando');
      listaTemas.setAttribute('aria-busy', 'false');
      estadoTemas.setAttribute('aria-busy', 'false');
      estadoTemas.classList.remove('estado-temas-cargando');
      estadoTemas.textContent = '';
    } catch (error) {
      console.error('Error preparando el catálogo de temas:', error);
      listaTemas.setAttribute('aria-busy', 'false');
      estadoTemas.setAttribute('aria-busy', 'false');
      estadoTemas.classList.remove('estado-temas-cargando');
      estadoTemas.textContent = 'No se pudieron cargar las preguntas de los temas. Vuelve a intentarlo.';
      cargaTemasEnCurso = null;
    }
  }

  /**
   * Cambia entre el Dashboard y el catálogo de temas con una transición reversible.
   * @param {boolean} mostrarTemas Indica si se debe mostrar el catálogo.
   * @returns {void}
   */
  function cambiarVistaTemas(mostrarTemas) {
    const saliente = mostrarTemas ? dashboardPrincipal : vistaTemas;
    const entrante = mostrarTemas ? vistaTemas : dashboardPrincipal;
    if (entrante.hidden === false && saliente.hidden) return;
    cancelarFinTransicionVista?.();
    cancelarFinTransicionVista = null;
    const secuencia = ++secuenciaTransicionVista;

    entrante.hidden = false;
    entrante.classList.add('transicion-vista');
    entrante.setAttribute('aria-hidden', 'false');
    saliente.classList.add('transicion-vista');
    saliente.setAttribute('aria-hidden', 'true');
    void entrante.offsetWidth;
    requestAnimationFrame(() => {
      if (secuencia !== secuenciaTransicionVista) return;
      iniciarTransicionEntrada(entrante);
      (mostrarTemas ? btnVolverPanel : btnAbrirTemas).focus();

      const cancelar = transicionarSalida(saliente, () => {
        if (secuencia !== secuenciaTransicionVista) return;
        cancelarFinTransicionVista = null;
        saliente.classList.remove('es-saliendo');
        saliente.hidden = true;
      });
      cancelarFinTransicionVista = cancelar;
    });
  }

  /**
   * Navega a un test tras animar la salida del panel cuando es posible.
   * @param {string} url URL de destino del test.
   * @returns {void}
   */
  function navegarATest(url) {
    if (navegacionTestEnCurso) return;
    const app = document.querySelector('.app-shell');
    if (!app || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      window.location.assign(url);
      return;
    }

    try {
      sessionStorage.setItem('dgt_transicion_entrada_test', '1');
    } catch (error) {
      console.error('No se pudo preparar la transición de entrada al test:', error);
      window.location.assign(url);
      return;
    }

    navegacionTestEnCurso = true;
    cancelarFinTransicionVista?.();
    const secuencia = ++secuenciaTransicionVista;
    const cancelar = transicionarSalida(app, () => {
      if (secuencia !== secuenciaTransicionVista) return;
      cancelarFinTransicionVista = null;
      window.location.assign(url);
    });
    cancelarFinTransicionVista = cancelar;
  }

  btnAbrirTemas.addEventListener('click', () => {
    cambiarVistaTemas(true);
    if (!cargaTemasEnCurso || estadoTemas.textContent) renderTemas();
  });
  btnVolverPanel.addEventListener('click', () => cambiarVistaTemas(false));
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;
    const enlace = event.target.closest('a[href]');
    if (!enlace || enlace.hasAttribute('download') || (enlace.target && enlace.target !== '_self')) return;
    const url = new URL(enlace.href, window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.endsWith('/test.html')) return;
    event.preventDefault();
    navegarATest(url.href);
  });
  document.querySelectorAll('.practica-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (chip.dataset.practica === 'falladas') {
        navegarATest('test.html?modo=falladas');
        return;
      }
      btnAbrirTemas.click();
    });
  });

  return {
    renderTemas,
    cambiarVistaTemas,
    navegarATest,
    obtenerModoSeleccionado,
    guardarModoSeleccionado
  };
}
