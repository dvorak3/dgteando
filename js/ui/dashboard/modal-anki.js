/**
 * @module
 * @remarks Gestiona el modal de configuración y mantenimiento del mazo Anki.
 *
 * @typedef {Object} ConfiguracionAnkiFormulario
 * @property {string} modoLimite Modo de cálculo del límite diario.
 * @property {number} limiteDiario Máximo de tarjetas diarias.
 * @property {number} limiteNuevas Máximo de tarjetas nuevas; cero significa sin límite.
 * @property {string} orden Criterio de orden de las tarjetas.
 * @property {boolean} barajarOpciones Indica si se barajan las opciones.
 * @property {boolean} limiteEstricto Indica si se aplica estrictamente el límite diario.
 *
 * @typedef {Object} DependenciasModalAnki
 * @property {() => ConfiguracionAnkiFormulario} obtenerConfigAnki
 * @property {(config: ConfiguracionAnkiFormulario) => Promise<boolean|void>} guardarConfigAnki
 * @property {() => Promise<{anadidas: number, testsNuevos: number, totalMazo: number, omitidas: number, sincronizado?: boolean}>} sincronizarNuevosTestsAlMazo
 * @property {() => Promise<{totalMazo: number}>} reiniciarProgresoAnki
 * @property {() => void} alCambiar
 */

import { enteroPositivo } from '../comun/formato.js';

/**
 * Crea el modal de configuración Anki y registra sus listeners.
 * @param {DependenciasModalAnki} dependencias
 * @returns {{abrir: () => void, cerrar: () => void}}
 */
export function crearModalAnki({
  obtenerConfigAnki,
  guardarConfigAnki,
  sincronizarNuevosTestsAlMazo,
  reiniciarProgresoAnki,
  alCambiar
}) {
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
  /** @type {Object<string, string>} */
  const AYUDA_MODO_ANKI = {
    auto: 'Reparte el mazo para llegar al examen con todo repasado.',
    personalizado: 'Fijas tú cuántas tarjetas quieres cada día.',
    ilimitado: 'Hoy entran todas las tarjetas vencidas y todas las nuevas (salvo el tope de nuevas).'
  };
  let ankiOcupado = false;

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
  function abrir() {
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
  function cerrar() {
    if (ankiOcupado) return;
    modalAnki.classList.remove('activo');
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

    alCambiar();

    if (sincronizado === false) {
      ankiEstadoGuardado.textContent = 'Guardado en este dispositivo, pero no se pudo sincronizar con la nube. Pulsa «Guardar cambios» para reintentar.';
      return;
    }
    cerrar();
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
      alCambiar();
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
      alCambiar();
    } catch (err) {
      console.error('Error reiniciando Anki:', err);
      mostrarMensajeMant('No se pudo reiniciar el mazo. Inténtalo de nuevo.', 'error');
      alCambiar();
    }
    btnAnkiReset.textContent = textoOriginal;
    btnAnkiSync.disabled = false;
    btnAnkiReset.disabled = false;
    ankiOcupado = false;
  }

  btnConfigAnki.addEventListener('click', (e) => {
    e.stopPropagation();
    abrir();
  });
  document.getElementById('btnCerrarModalAnki').addEventListener('click', cerrar);
  btnAnkiCancelar.addEventListener('click', cerrar);
  btnAnkiGuardar.addEventListener('click', guardarCambiosAnki);
  btnAnkiSync.addEventListener('click', buscarNuevosTestsAnki);
  btnAnkiReset.addEventListener('click', reiniciarAnki);
  ankiRadiosModo.forEach(r => r.addEventListener('change', actualizarCamposAnki));
  ankiChkSinLimiteNuevas.addEventListener('change', () => {
    actualizarCamposAnki();
    if (!ankiChkSinLimiteNuevas.checked) ankiInputNuevas.focus();
  });
  modalAnki.addEventListener('click', (e) => {
    if (e.target.id === 'modalAnki') cerrar();
  });
  modalAnki.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input[type="number"]')) {
      e.preventDefault();
      guardarCambiosAnki();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalAnki.classList.contains('activo')) {
      cerrar();
    }
  });

  return { abrir, cerrar };
}
