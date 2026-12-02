/**
 * @module
 * @remarks Renderiza los paneles de fecha de examen, racha de estudio y repaso Anki.
 *
 * @typedef {Object} ResumenRachaEstudio
 * @property {number} dias Días de práctica en la racha vigente.
 * @property {boolean} practicoHoy Indica si se ha practicado durante el día actual.
 *
 * @typedef {Object} ResumenColaAnki
 * @property {number} cuotaDiaria Tarjetas pendientes para la sesión de hoy.
 * @property {number} totalMazo Total de preguntas incluidas en el mazo.
 * @property {number} nuevas Tarjetas nuevas del mazo.
 * @property {number} aprendiendo Tarjetas en fase de aprendizaje.
 * @property {number} jovenes Tarjetas con intervalos de repaso cortos.
 * @property {number} maduras Tarjetas con intervalos de repaso largos.
 *
 * @typedef {Object} DependenciasPaneles
 * @property {() => string} obtenerFechaExamen
 * @property {(fecha: string) => Promise<*>} guardarFechaExamen
 * @property {() => ResumenRachaEstudio} calcularRachaEstudio
 * @property {() => ResumenColaAnki} obtenerColaRepasoHoy
 * @property {() => boolean} necesitaInicializarMazo
 */

import { formatearFechaEspanol } from '../comun/formato.js';

/**
 * Crea los renderizadores de los paneles y registra los listeners del editor de fecha.
 * @param {DependenciasPaneles} dependencias
 * @returns {{
 *   renderContadorExamen: () => void,
 *   renderRachaEstudio: () => void,
 *   renderAnki: () => void
 * }}
 */
export function crearPaneles({
  obtenerFechaExamen,
  guardarFechaExamen,
  calcularRachaEstudio,
  obtenerColaRepasoHoy,
  necesitaInicializarMazo
}) {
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

  return { renderContadorExamen, renderRachaEstudio, renderAnki };
}
