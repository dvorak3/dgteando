/**
 * @module
 * @remarks
 * Renderiza el panel principal de tests y las interfaces de seguimiento del examen y configuración de repaso Anki.
 * Importa explícitamente sus dependencias de storage.js.
 *
 * @typedef {Object} ResumenRachaEstudio
 * @property {number} dias Días de práctica en la racha vigente.
 * @property {boolean} practicoHoy Indica si se ha practicado durante el día actual.
 * @typedef {Object} ResumenColaAnki
 * @property {number} cuotaDiaria Tarjetas pendientes para la sesión de hoy.
 * @property {number} totalMazo Total de preguntas incluidas en el mazo.
 * @property {number} nuevas Tarjetas nuevas del mazo.
 * @property {number} aprendiendo Tarjetas en fase de aprendizaje.
 * @property {number} jovenes Tarjetas con intervalos de repaso cortos.
 * @property {number} maduras Tarjetas con intervalos de repaso largos.
 * @typedef {Object} HistorialIntentoTest
 * @property {number} [intento] Número de intento registrado.
 * @property {string} [fecha] Fecha legible del intento.
 * @property {number|string} fallos Número de fallos del intento.
 * @typedef {Object} ConfiguracionAnkiFormulario
 * @property {string} modoLimite Modo de cálculo del límite diario.
 * @property {number} limiteDiario Máximo de tarjetas diarias.
 * @property {number} limiteNuevas Máximo de tarjetas nuevas; cero significa sin límite.
 * @property {string} orden Criterio de orden de las tarjetas.
 * @property {boolean} barajarOpciones Indica si se barajan las opciones.
 * @property {boolean} limiteEstricto Indica si se aplica estrictamente el límite diario.
 */

import {
  borrarProgreso,
  asegurarCategoriasDGT,
  calcularRachaEstudio,
  exportarJSON,
  guardarConfigAnki,
  guardarFechaExamen,
  importarJSON,
  necesitaInicializarMazo,
  obtenerColaRepasoHoy,
  obtenerColaPorTema,
  obtenerConfigAnki,
  obtenerFechaExamen,
  obtenerHistorialTest,
  obtenerProgreso,
  obtenerTarjetas,
  reiniciarProgresoAnki,
  sincronizarDesdeNube,
  sincronizarNuevosTestsAlMazo,
  sincronizarTestsSiToca
} from './storage.js';
import { TEMAS_DGT } from './categorias.js';
import { iniciarTransicionEntrada, transicionarSalida } from './transiciones.js';

/** @type {number} Número total de tests mostrados en el panel. */
const TOTAL_TESTS = 90;
const MODO_TEST_STORAGE_KEY = 'modo_test_preferido';
const MODOS_TEST_VALIDOS = new Set(['estudio', 'examen']);
/** @type {import('chart.js').Chart|null} Instancia activa de la gráfica de evolución de fallos. */
let chartInstancia = null;
/** @type {Promise<typeof import('chart.js/auto').default>|null} */
let chartLibraryPromise = null;

/**
 * Formatea el número de veces que se ha realizado un test.
 * @param {number} n Número de intentos.
 * @returns {string} Número con su unidad, o un guion si no hay intentos.
 */
function formatearVeces(n) {
  if (!n || n <= 0) return '-';
  return n === 1 ? '1 vez' : `${n} veces`;
}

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

restaurarModoTest();

/* ================= RENDER DE WIDGETS LATERALES ================= */
/**
 * Convierte una fecha ISO `AAAA-MM-DD` a una fecha abreviada en español.
 * @param {string} fechaISO Fecha con formato ISO.
 * @returns {string} Fecha formateada; si el formato no es válido, devuelve la entrada.
 */
function formatearFechaEspanol(fechaISO) {
  const partes = fechaISO.split('-');
  if (partes.length !== 3) return fechaISO;
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const anio = partes[0];
  const mesIdx = parseInt(partes[1], 10) - 1;
  const dia = parseInt(partes[2], 10);
  return `${dia} ${meses[mesIdx] || partes[1]} ${anio}`;
}

/**
 * Actualiza el contador y la fecha del examen en el panel.
 * @returns {void}
 */
function renderContadorExamen() {
  const fechaISO = obtenerFechaExamen();
  const inputFecha = document.getElementById('inputFechaExamen');
  if (inputFecha && document.activeElement !== inputFecha) {
    inputFecha.value = fechaISO;
  }

  const [anio, mes, dia] = fechaISO.split('-').map(Number);
  const fechaObjetivo = new Date(anio, mes - 1, dia);
  fechaObjetivo.setHours(0, 0, 0, 0);

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  const diffMs = fechaObjetivo.getTime() - hoy.getTime();
  const diffDias = Math.round(diffMs / (1000 * 60 * 60 * 24));

  const diasNum = document.getElementById('examenDiasNum');
  const diasEtiqueta = document.getElementById('examenDiasEtiqueta');
  const subFecha = document.getElementById('examenFechaFormateada');
  const btnFecha = document.getElementById('btnFechaExamen');

  if (diffDias > 0) {
    diasNum.textContent = diffDias;
    diasEtiqueta.textContent = diffDias === 1 ? 'día restante' : 'días restantes';
  } else if (diffDias === 0) {
    diasNum.textContent = '¡Hoy!';
    diasEtiqueta.textContent = 'es el examen';
  } else {
    diasNum.textContent = 'Examen';
    diasEtiqueta.textContent = 'finalizado';
  }

  subFecha.textContent = formatearFechaEspanol(fechaISO);
  btnFecha.setAttribute('aria-label', `Cambiar fecha del examen: ${subFecha.textContent}`);
}

/**
 * Actualiza el indicador de días consecutivos de estudio.
 * @returns {void}
 */
function renderRachaEstudio() {
  /** @type {ResumenRachaEstudio} */
  const { dias, practicoHoy } = calcularRachaEstudio();
  const rachaTexto = document.getElementById('rachaDiasTexto');
  const rachaContexto = document.getElementById('rachaContexto');
  const rachaUnidad = document.getElementById('rachaUnidad');
  const rachaMensaje = document.getElementById('rachaMensaje');
  const rachaBadge = document.getElementById('rachaBadge');
  rachaTexto.textContent = dias;
  rachaUnidad.textContent = dias === 1 ? 'día' : 'días';
  const descripcion = dias === 0
    ? 'Sin racha activa'
    : `${dias} ${dias === 1 ? 'día' : 'días'} de racha${practicoHoy ? ', con práctica hoy' : ''}`;
  rachaContexto.setAttribute('aria-label', descripcion);
  rachaContexto.title = descripcion;

  if (dias === 0) {
    rachaMensaje.textContent = 'Completa un test o responde 10 preguntas de repaso inteligente para iniciar tu racha.';
    rachaBadge.textContent = 'Sin racha activa';
    rachaBadge.classList.remove('completado');
  } else if (practicoHoy) {
    rachaMensaje.textContent = '¡Gran ritmo! Ya has sumado práctica en el día de hoy.';
    rachaBadge.textContent = 'Objetivo de hoy cumplido';
    rachaBadge.classList.add('completado');
  } else {
    rachaMensaje.textContent = 'Completa un test o responde 10 preguntas de repaso inteligente para avanzar; la racha solo se pierde tras dos días seguidos sin actividad.';
    rachaBadge.textContent = 'Pendiente hoy';
    rachaBadge.classList.remove('completado');
  }
}

/* ================= REPASO INTELIGENTE (ANKI) ================= */
/**
 * Actualiza el resumen del mazo Anki y el acceso al repaso de hoy.
 * No realiza cambios si el almacenamiento Anki no está disponible en la página.
 * @returns {void}
 */
function renderAnki() {
  if (typeof obtenerColaRepasoHoy !== 'function') return;

  /** @type {ResumenColaAnki} */
  const estado = obtenerColaRepasoHoy();
  const num = document.getElementById('ankiCuotaNum');
  const etiqueta = document.getElementById('ankiCuotaEtiqueta');
  const total = document.getElementById('ankiTotalSeguimiento');
  const desglose = document.getElementById('ankiDesglose');
  const btnDetalle = document.getElementById('btnVerDetalle');
  const btn = document.getElementById('btnRepasoAnki');
  const badge = document.getElementById('ankiBadgeAlDia');
  if (!num || !etiqueta || !total || !desglose || !btnDetalle || !btn || !badge) return;

  const n = estado.cuotaDiaria;
  num.textContent = n;
  etiqueta.textContent = n === 1 ? 'tarjeta para hoy' : 'tarjetas para hoy';
  total.textContent = estado.totalMazo === 1
    ? '1 en seguimiento'
    : `${estado.totalMazo} en seguimiento`;
  desglose.textContent = estado.totalMazo
    ? `${estado.nuevas} nuevas · ${estado.aprendiendo} aprendiendo · ${estado.jovenes} jóvenes · ${estado.maduras} maduras`
    : '';
  btnDetalle.hidden = estado.totalMazo === 0;

  btn.href = 'test.html?modo=repaso';

  if (estado.totalMazo === 0 || necesitaInicializarMazo()) {
    // Mazo sin crear: el primer repaso carga los tests de data/ y lo inicializa
    btn.textContent = 'Iniciar mazo Anki (cargar tests)';
    btn.hidden = false;
    badge.hidden = true;
  } else if (n > 0) {
    btn.textContent = `Repasar ${n} ${n === 1 ? 'tarjeta' : 'tarjetas'} hoy`;
    btn.hidden = false;
    badge.hidden = true;
  } else {
    btn.hidden = true;
    badge.textContent = '¡Al día! 0 tarjetas pendientes';
    badge.hidden = false;
  }
}

/**
 * Renderiza todos los componentes principales del panel.
 * @returns {void}
 */
function renderDashboard() {
  renderTabla();
  renderContadorExamen();
  renderRachaEstudio();
  renderAnki();
}

/* ================= VISTA DE TEMAS ================= */
const dashboardPrincipal = document.getElementById('dashboardPrincipal');
const vistaTemas = document.getElementById('vista-temas');
const listaTemas = document.getElementById('listaTemas');
const estadoTemas = document.getElementById('estadoTemas');
const btnAbrirTemas = document.getElementById('btnAbrirTemas');
const btnVolverPanel = document.getElementById('btnVolverPanel');
let cargaTemasEnCurso = null;
let secuenciaTransicionVista = 0;
let cancelarFinTransicionVista = null;
let navegacionTestEnCurso = false;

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

/**
 * Escapa texto del catálogo antes de interpolarlo en el HTML de la vista.
 * @param {*} valor Valor del catálogo.
 * @returns {string} Texto seguro para HTML.
 */
function escaparHTML(valor) {
  return String(valor).replace(/[&<>"']/g, (caracter) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[caracter]));
}

/**
 * Renderiza las tarjetas temáticas y actualiza sus contadores después de migrar el mazo.
 * @returns {Promise<void>}
 */
async function renderTemas() {
  const temas = TEMAS_DGT.filter((tema) => tema.activo);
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
  estadoTemas.textContent = 'Actualizando categorías del mazo…';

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
    estadoTemas.textContent = '';
  } catch (error) {
    console.error('Error preparando el catálogo de temas:', error);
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

const btnVerDetalle = document.getElementById('btnVerDetalle');
const ankiDetalleWrap = document.getElementById('ankiDetalleWrap');
btnVerDetalle.addEventListener('click', () => {
  const expandido = btnVerDetalle.getAttribute('aria-expanded') !== 'true';
  btnVerDetalle.setAttribute('aria-expanded', String(expandido));
  btnVerDetalle.textContent = expandido ? 'Ocultar detalle' : 'Ver detalle';
  ankiDetalleWrap.setAttribute('aria-hidden', String(!expandido));
  ankiDetalleWrap.classList.toggle('abierto', expandido);
});

/* ================= INTERACCIÓN EDITOR FECHA EXAMEN ================= */
const editorInline = document.getElementById('examenEditorInline');
const btnFechaExamen = document.getElementById('btnFechaExamen');
const btnGuardarFecha = document.getElementById('btnGuardarFecha');
const inputFechaExamen = document.getElementById('inputFechaExamen');

/**
 * Abre o cierra el editor de la fecha del examen.
 * @param {boolean} [forzarEstado] Si se proporciona, fuerza la apertura (`true`) o el cierre (`false`).
 * @returns {void}
 */
function toggleEditorFecha(forzarEstado) {
  const abrir = typeof forzarEstado === 'boolean'
    ? forzarEstado
    : !editorInline.classList.contains('abierto');

  if (abrir) {
    inputFechaExamen.value = obtenerFechaExamen();
    editorInline.classList.add('abierto');
    btnFechaExamen.setAttribute('aria-expanded', 'true');
    setTimeout(() => inputFechaExamen.focus(), 30);
  } else {
    editorInline.classList.remove('abierto');
    btnFechaExamen.setAttribute('aria-expanded', 'false');
  }
}

btnFechaExamen.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleEditorFecha();
});

btnGuardarFecha.addEventListener('click', async (e) => {
  e.stopPropagation();
  const val = inputFechaExamen.value;
  if (!val) return;
  await guardarFechaExamen(val);
  renderContadorExamen();
  toggleEditorFecha(false);
});

/* ================= RENDER DE LA TABLA DE TESTS ================= */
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
  abrirGraficaTest(fila.dataset.num);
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

/* ================= MODAL Y CHART.JS ================= */
/** @type {Object} Plugin que dibuja el umbral de aprobado. */
const lineaLimitePlugin = {
  id: 'lineaLimiteAprobado',
  /**
   * Dibuja en la gráfica la línea horizontal que marca el máximo de fallos aprobado.
   * @param {import('chart.js').Chart} chart Instancia de Chart.js que se está dibujando.
   * @returns {void}
   */
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
    if (!y) return;
    const yPos = y.getPixelForValue(3);

    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(107, 114, 128, 0.7)';
    ctx.moveTo(left, yPos);
    ctx.lineTo(right, yPos);
    ctx.stroke();
    ctx.restore();
  }
};

/**
 * Abre la gráfica de evolución de fallos de un test.
 * @param {string} numStr Número de test con el formato usado en sus claves de progreso.
 * @returns {void}
 */
async function abrirGraficaTest(numStr) {
  const clave = `test_${numStr}`;
  /** @type {HistorialIntentoTest[]} */
  const historial = typeof obtenerHistorialTest === 'function' ? obtenerHistorialTest(clave) : [];

  document.getElementById('modalTitulo').textContent = `Evolución Test ${numStr}`;
  const modal = document.getElementById('modalGrafica');
  modal.classList.add('activo');
  const chartError = document.getElementById('chartError');
  const chartLoading = document.getElementById('chartLoading');
  const chartWrapper = document.getElementById('chartWrapper');
  chartError.hidden = true;

  let Chart;
  if (!chartLibraryPromise) {
    chartLoading.hidden = false;
    chartWrapper.setAttribute('aria-busy', 'true');
    chartLibraryPromise = import('chart.js/auto').then((module) => module.default);
  }

  try {
    Chart = await chartLibraryPromise;
  } catch (error) {
    chartLibraryPromise = null;
    chartLoading.hidden = true;
    chartWrapper.removeAttribute('aria-busy');
    chartError.hidden = false;
    chartError.textContent = 'No se pudo cargar la gráfica. Comprueba tu conexión e inténtalo de nuevo.';
    console.error('No se pudo cargar Chart.js:', error);
    return;
  }
  chartLoading.hidden = true;
  chartWrapper.removeAttribute('aria-busy');

  const etiquetas = historial.map((item, idx) => {
    const numIntento = item.intento || (idx + 1);
    const fecha = item.fecha || '';
    return fecha ? `#${numIntento} (${fecha})` : `#${numIntento}`;
  });

  const valoresFallos = historial.map(item => Number(item.fallos) || 0);

  const coloresPuntos = valoresFallos.map(f => f <= 3 ? '#8bc34a' : '#f66e6e');
  const bordesPuntos = valoresFallos.map(f => f <= 3 ? '#558b2f' : '#d32f2f');

  const maxFallos = valoresFallos.length ? Math.max(...valoresFallos) : 0;
  const sugeridoMax = Math.max(5, maxFallos + 1);

  if (chartInstancia) {
    chartInstancia.destroy();
    chartInstancia = null;
  }

  const ctx = document.getElementById('canvasEvolucion').getContext('2d');
  chartInstancia = new Chart(ctx, {
    type: 'line',
    data: {
      labels: etiquetas,
      datasets: [{
        label: 'Fallos',
        data: valoresFallos,
        borderColor: '#367cb8',
        backgroundColor: 'rgba(54, 124, 184, 0.12)',
        borderWidth: 2,
        tension: 0.25,
        fill: true,
        pointBackgroundColor: coloresPuntos,
        pointBorderColor: bordesPuntos,
        pointBorderWidth: 2,
        pointRadius: 6,
        pointHoverRadius: 8,
        pointHitRadius: 16
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
      interaction: {
        mode: 'nearest',
        intersect: false
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          enabled: true,
          backgroundColor: 'rgba(31, 41, 55, 0.95)',
          titleFont: { size: 13, weight: '600' },
          bodyFont: { size: 13 },
          padding: 10,
          cornerRadius: 6,
          displayColors: true,
          callbacks: {
            /**
             * Obtiene el título del tooltip a partir de la etiqueta del punto.
             * @param {Array<{label: string}>} context Elementos de contexto del tooltip.
             * @returns {string} Etiqueta del punto seleccionado.
             */
            title(context) {
              return context[0].label;
            },
            /**
             * Describe los fallos y el resultado del punto del tooltip.
             * @param {{parsed: {y: number}}} context Contexto del punto del tooltip.
             * @returns {string} Texto con el número de fallos y el estado del test.
             */
            label(context) {
              const val = context.parsed.y;
              const estado = val <= 3 ? 'Aprobado' : 'Suspenso';
              return ` Fallos: ${val} (${estado})`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: {
            display: false
          },
          ticks: {
            color: '#6b7280',
            font: { size: 11 },
            maxRotation: 35,
            minRotation: 0
          }
        },
        y: {
          beginAtZero: true,
          suggestedMax: sugeridoMax,
          ticks: {
            stepSize: 1,
            precision: 0,
            color: '#6b7280',
            font: { size: 12 }
          },
          grid: {
            color: '#f3f4f6'
          }
        }
      }
    },
    plugins: [lineaLimitePlugin]
  });
}

/**
 * Cierra el modal de evolución de la gráfica.
 * @returns {void}
 */
function cerrarModalGrafica() {
  document.getElementById('modalGrafica').classList.remove('activo');
}

document.getElementById('btnCerrarModal').addEventListener('click', cerrarModalGrafica);

document.getElementById('modalGrafica').addEventListener('click', (e) => {
  if (e.target.id === 'modalGrafica') {
    cerrarModalGrafica();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('modalGrafica').classList.contains('activo')) {
    cerrarModalGrafica();
  }
});

/* ================= MODAL CONFIGURACIÓN ANKI ================= */
const modalAnki = document.getElementById('modalAnki');
const btnConfigAnki = document.getElementById('btnConfigAnki');
const ankiRadiosModo = document.querySelectorAll('input[name="ankiModoLimite"]');
const ankiCampoPersonalizado = document.getElementById('ankiCampoPersonalizado');
const ankiInputLimiteDiario = document.getElementById('ankiLimiteDiario');
const ankiChkEstricto = document.getElementById('ankiLimiteEstricto');
const ankiInputNuevas = document.getElementById('ankiLimiteNuevas');
const ankiChkSinLimiteNuevas = document.getElementById('ankiNuevasSinLimite');
const ankiSelectOrden = document.getElementById('ankiOrden');
const ankiChkBarajar = document.getElementById('ankiBarajar');
const ankiAyudaModo = document.getElementById('ankiAyudaModo');
const ankiMantMsg = document.getElementById('ankiMantMsg');
const ankiEstadoGuardado = document.getElementById('ankiEstadoGuardado');
const btnAnkiGuardar = document.getElementById('btnAnkiGuardar');
const btnAnkiCancelar = document.getElementById('btnAnkiCancelar');
const btnAnkiSync = document.getElementById('btnAnkiSync');
const btnAnkiReset = document.getElementById('btnAnkiReset');

/** @type {Object<string, string>} Textos de ayuda para los modos de límite Anki. */
const AYUDA_MODO_ANKI = {
  auto: 'Reparte el mazo para llegar al examen con todo repasado.',
  personalizado: 'Fijas tú cuántas tarjetas quieres cada día.',
  ilimitado: 'Hoy entran todas las tarjetas vencidas y todas las nuevas (salvo el tope de nuevas).'
};

/** @type {boolean} Evita solapar o cerrar acciones de mantenimiento en curso. */
let ankiOcupado = false; // evita cerrar/lanzar acciones solapadas mientras se guarda o se mantiene el mazo

/**
 * Lee el modo de límite Anki seleccionado.
 * @returns {string} Modo marcado o `auto` si no hay selección.
 */
function modoAnkiSeleccionado() {
  const sel = document.querySelector('input[name="ankiModoLimite"]:checked');
  return sel ? sel.value : 'auto';
}

/**
 * Sincroniza los campos visibles y habilitados con el modo Anki seleccionado.
 * @returns {void}
 */
function actualizarCamposAnki() {
  const modo = modoAnkiSeleccionado();
  ankiCampoPersonalizado.hidden = modo !== 'personalizado';
  ankiAyudaModo.textContent = AYUDA_MODO_ANKI[modo] || '';
  ankiInputNuevas.disabled = ankiChkSinLimiteNuevas.checked;
}

/**
 * Muestra un mensaje de resultado en el panel de mantenimiento del mazo.
 * @param {string} texto Texto del mensaje.
 * @param {string} [tipo] Clase de estado opcional, por ejemplo `ok` o `error`.
 * @returns {void}
 */
function mostrarMensajeMant(texto, tipo) {
  ankiMantMsg.textContent = texto || '';
  ankiMantMsg.className = 'anki-mant-msg' + (tipo ? ` ${tipo}` : '');
}

/**
 * Carga en el formulario los valores de la configuración Anki guardada.
 * @returns {void}
 */
function rellenarFormularioAnki() {
  const cfg = obtenerConfigAnki();
  ankiRadiosModo.forEach(r => { r.checked = r.value === cfg.modoLimite; });
  ankiInputLimiteDiario.value = cfg.limiteDiario;
  ankiChkEstricto.checked = cfg.limiteEstricto;
  ankiChkSinLimiteNuevas.checked = cfg.limiteNuevas === 0;
  ankiInputNuevas.value = cfg.limiteNuevas > 0 ? cfg.limiteNuevas : 10;
  ankiSelectOrden.value = cfg.orden;
  ankiChkBarajar.checked = cfg.barajarOpciones;
  ankiInputLimiteDiario.classList.remove('invalido');
  ankiInputNuevas.classList.remove('invalido');
  ankiEstadoGuardado.textContent = '';
  mostrarMensajeMant('');
  actualizarCamposAnki();
}

/**
 * Prepara y muestra el modal de configuración Anki.
 * @returns {void}
 */
function abrirModalAnki() {
  rellenarFormularioAnki();
  modalAnki.classList.add('activo');
  setTimeout(() => {
    const marcado = document.querySelector('input[name="ankiModoLimite"]:checked');
    if (marcado) marcado.focus();
  }, 30);
}

/**
 * Cierra el modal de configuración si no hay una operación en curso.
 * @returns {void}
 */
function cerrarModalAnki() {
  if (ankiOcupado) return;
  modalAnki.classList.remove('activo');
}

/**
 * Valida y convierte un valor en un entero positivo dentro del rango admitido.
 * @param {string|number} valor Valor que se desea convertir.
 * @returns {number|null} Entero entre 1 y 999, o `null` si no es válido.
 */
function enteroPositivo(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : null;
}

/**
 * Valida y guarda los cambios del formulario de configuración Anki.
 * Mantiene abierto el modal si la validación o la sincronización no se completan.
 * @returns {Promise<void>}
 */
async function guardarCambiosAnki() {
  if (ankiOcupado) return;
  /** @type {ConfiguracionAnkiFormulario} */
  const previa = obtenerConfigAnki();
  const modo = modoAnkiSeleccionado();
  ankiInputLimiteDiario.classList.remove('invalido');
  ankiInputNuevas.classList.remove('invalido');
  ankiEstadoGuardado.textContent = '';

  let limiteDiario = previa.limiteDiario;
  if (modo === 'personalizado') {
    const n = enteroPositivo(ankiInputLimiteDiario.value);
    if (n === null) {
      ankiInputLimiteDiario.classList.add('invalido');
      ankiEstadoGuardado.textContent = 'Introduce un límite diario entre 1 y 999.';
      ankiInputLimiteDiario.focus();
      return;
    }
    limiteDiario = n;
  } else {
    limiteDiario = enteroPositivo(ankiInputLimiteDiario.value) || previa.limiteDiario;
  }

  let limiteNuevas = 0;
  if (!ankiChkSinLimiteNuevas.checked) {
    const n = enteroPositivo(ankiInputNuevas.value);
    if (n === null) {
      ankiInputNuevas.classList.add('invalido');
      ankiEstadoGuardado.textContent = 'El máximo de nuevas debe estar entre 1 y 999 (o marca «Sin límite»).';
      ankiInputNuevas.focus();
      return;
    }
    limiteNuevas = n;
  }

  /** @type {ConfiguracionAnkiFormulario} */
  const nuevaConfig = {
    modoLimite: modo,
    limiteDiario,
    limiteNuevas,
    orden: ankiSelectOrden.value,
    barajarOpciones: ankiChkBarajar.checked,
    limiteEstricto: ankiChkEstricto.checked
  };

  ankiOcupado = true;
  btnAnkiGuardar.disabled = true;
  btnAnkiGuardar.textContent = 'Guardando…';
  let sincronizado = true;
  try {
    sincronizado = await guardarConfigAnki(nuevaConfig);
  } catch (err) {
    console.error('Error guardando la configuración de Anki:', err);
    sincronizado = false;
  }
  ankiOcupado = false;
  btnAnkiGuardar.disabled = false;
  btnAnkiGuardar.textContent = 'Guardar cambios';

  renderAnki(); // el contador "Repasar X tarjetas hoy" se actualiza al instante

  if (sincronizado === false) {
    ankiEstadoGuardado.textContent = 'Guardado en este dispositivo, pero no se pudo sincronizar con la nube. Pulsa «Guardar cambios» para reintentar.';
    return;
  }
  cerrarModalAnki();
}

/**
 * Busca tests nuevos y añade sus preguntas al mazo Anki.
 * @returns {Promise<void>}
 */
async function buscarNuevosTestsAnki() {
  if (ankiOcupado) return;
  ankiOcupado = true;
  btnAnkiSync.disabled = true;
  btnAnkiReset.disabled = true;
  const textoOriginal = btnAnkiSync.textContent;
  btnAnkiSync.textContent = 'Buscando…';
  mostrarMensajeMant('');
  try {
    const r = await sincronizarNuevosTestsAlMazo();
    if (r.anadidas > 0) {
      const t = r.testsNuevos === 1 ? '1 test nuevo' : `${r.testsNuevos} tests nuevos`;
      mostrarMensajeMant(
        `Se añadieron ${r.anadidas} ${r.anadidas === 1 ? 'tarjeta nueva' : 'tarjetas nuevas'} (${t}). Mazo: ${r.totalMazo} tarjetas.` +
        (r.omitidas > 0 ? ` ${r.omitidas} preguntas omitidas por no tener "correcta".` : '') +
        (r.sincronizado === false ? ' Guardado solo en este dispositivo (sin conexión con la nube).' : ''),
        r.sincronizado === false ? 'error' : 'ok'
      );
    } else {
      mostrarMensajeMant('No hay tests nuevos en data/: el mazo ya está al día (0 tarjetas añadidas).');
    }
    renderAnki();
  } catch (err) {
    console.error('Error buscando nuevos tests:', err);
    mostrarMensajeMant('No se pudo leer data/. Comprueba tu conexión e inténtalo de nuevo.', 'error');
  }
  btnAnkiSync.textContent = textoOriginal;
  btnAnkiSync.disabled = false;
  btnAnkiReset.disabled = false;
  ankiOcupado = false;
}

/**
 * Solicita confirmación y reinicia el progreso de las tarjetas Anki.
 * @returns {Promise<void>}
 */
async function reiniciarAnki() {
  if (ankiOcupado) return;
  if (!confirm('¿Seguro que quieres reiniciar TODO el progreso de Anki?\n\nSe borrará el estado de las tarjetas (fallos, intervalos y madurez) y el mazo volverá a empezar con todas las preguntas como nuevas. Tus resultados de tests y tu configuración no se tocan.')) {
    return;
  }
  ankiOcupado = true;
  btnAnkiSync.disabled = true;
  btnAnkiReset.disabled = true;
  const textoOriginal = btnAnkiReset.textContent;
  btnAnkiReset.textContent = 'Reiniciando…';
  mostrarMensajeMant('');
  try {
    const r = await reiniciarProgresoAnki();
    mostrarMensajeMant(`Progreso reiniciado: mazo recreado con ${r.totalMazo} tarjetas nuevas.`, 'ok');
    renderAnki();
  } catch (err) {
    console.error('Error reiniciando Anki:', err);
    mostrarMensajeMant('No se pudo reiniciar el mazo. Inténtalo de nuevo.', 'error');
    renderAnki();
  }
  btnAnkiReset.textContent = textoOriginal;
  btnAnkiSync.disabled = false;
  btnAnkiReset.disabled = false;
  ankiOcupado = false;
}

btnConfigAnki.addEventListener('click', (e) => {
  e.stopPropagation();
  abrirModalAnki();
});
document.getElementById('btnCerrarModalAnki').addEventListener('click', cerrarModalAnki);
btnAnkiCancelar.addEventListener('click', cerrarModalAnki);
btnAnkiGuardar.addEventListener('click', guardarCambiosAnki);
btnAnkiSync.addEventListener('click', buscarNuevosTestsAnki);
btnAnkiReset.addEventListener('click', reiniciarAnki);
ankiRadiosModo.forEach(r => r.addEventListener('change', actualizarCamposAnki));
ankiChkSinLimiteNuevas.addEventListener('change', () => {
  actualizarCamposAnki();
  if (!ankiChkSinLimiteNuevas.checked) ankiInputNuevas.focus();
});
modalAnki.addEventListener('click', (e) => {
  if (e.target.id === 'modalAnki') cerrarModalAnki();
});
modalAnki.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('input[type="number"]')) {
    e.preventDefault();
    guardarCambiosAnki();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalAnki.classList.contains('activo')) {
    cerrarModalAnki();
  }
});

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

document.getElementById('btnExportarJSON').addEventListener('click', exportarJSON);
document.querySelectorAll('input[name="modo"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    try {
      localStorage.setItem(MODO_TEST_STORAGE_KEY, radio.value);
    } catch (error) {
      console.error('No se pudo guardar el modo de test en este dispositivo:', error);
    }
    actualizarEnlaces();
  });
});
document.getElementById('btnBorrarResultados').addEventListener('click', confirmarBorrado);

document.getElementById('inputJson').addEventListener('change', (e) => {
  if (e.target.files[0]) {
    importarJSON(e.target.files[0], renderDashboard);
  }
});

// Pinta al instante con lo local y luego actualiza desde Supabase
renderDashboard();
const raizPanel = document.documentElement;
if (raizPanel.classList.contains('home-skeleton-loading')) {
  const pesosFuente = [400, 500, 600, 700, 800];
  const textoMuestraFuente = 'dgt-eando Tu panel de preparación teórica 0123456789 áéíóú';
  const cargasFuente = pesosFuente.map((peso) =>
    document.fonts.load(`${peso} 16px "Bricolage Grotesque"`, textoMuestraFuente)
  );
  Promise.allSettled(cargasFuente).then((resultados) => {
    resultados
      .filter((resultado) => resultado.status === 'rejected')
      .forEach((resultado) => console.error('No se pudo cargar un peso de Bricolage Grotesque:', resultado.reason));
    return document.fonts.ready;
  }).then(() => {
    raizPanel.classList.add('home-skeleton-atomic-update');
    raizPanel.classList.remove('home-skeleton-loading');
    raizPanel.removeAttribute('aria-busy');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => raizPanel.classList.remove('home-skeleton-atomic-update'));
    });
  });
}
sincronizarDesdeNube()
  .then(() => { renderDashboard(); return sincronizarTestsSiToca(); })
  .then((r) => { if (r && r.anadidas > 0) renderDashboard(); });
