/**
 * @module
 * @remarks Gestiona el modal de configuración y mantenimiento del mazo Anki.
 *
 * @typedef {Object} ConfiguracionAnkiFormulario
 * @property {string} modoLimite Modo de cálculo del límite diario.
 * @property {number} limiteDiario Máximo de tarjetas diarias.
 * @property {number} limiteNuevas Máximo de tarjetas nuevas al día, entre 1 y 200.
 * @property {Array<'normal'|'suave'|'minimo'>} diasFaciles Estado de los días de lunes a domingo.
 * @property {string} orden Criterio de orden de las tarjetas.
 * @property {boolean} barajarOpciones Indica si se barajan las opciones.
 * @property {boolean} limiteEstricto Indica si se aplica estrictamente el límite diario.
 *
 * @typedef {Object} DependenciasModalAnki
 * @property {() => ConfiguracionAnkiFormulario} obtenerConfigAnki
 * @property {(config: ConfiguracionAnkiFormulario) => Promise<boolean|void>} guardarConfigAnki
 * @property {() => Promise<{anadidas: number, testsNuevos: number, totalMazo: number, omitidas: number, guardadoLocal?: boolean}>} sincronizarNuevosTestsAlMazo
 * @property {() => Promise<{totalMazo: number}>} reiniciarProgresoAnki
 * @property {() => void} alCambiar
 */

import { enteroPositivo } from '../comun/formato.js';

const DIAS_SEMANA = [
  { nombre: 'Lunes' },
  { nombre: 'Martes' },
  { nombre: 'Miércoles' },
  { nombre: 'Jueves' },
  { nombre: 'Viernes' },
  { nombre: 'Sábado' },
  { nombre: 'Domingo' }
];
/** @type {Array<'normal'|'suave'|'minimo'>} */
const ESTADOS_DIA_FACIL = ['normal', 'suave', 'minimo'];
const ETIQUETAS_DIA_FACIL = { normal: 'Normal', suave: 'Suave', minimo: 'Mínimo' };
const METADATOS_RITMO_NUEVAS = {
  5: { emoji: '🐢', badge: 'Suave', tono: 'suave', tiempo: 'Temario en ~17 meses' },
  10: { emoji: '🧘', badge: 'Moderado', tono: 'moderado', tiempo: 'Temario en ~8,5 meses' },
  20: { emoji: '⭐', badge: 'Recomendado', tono: 'recomendado', tiempo: 'Completarás todo el temario en ~4 meses y medio' },
  30: { emoji: '🏔️', badge: 'Exigente', tono: 'exigente', tiempo: 'Temario en < 3 meses' },
  50: { emoji: '⚠️', badge: 'Intenso', tono: 'intenso', tiempo: 'Examen en < 2 meses' },
  100: { emoji: '🔥', badge: 'Muy intenso', tono: 'muy-intenso', tiempo: 'Examen en < 1 mes' },
  200: { emoji: '⛔', badge: 'No recomendado', tono: 'no-recomendado', tiempo: 'Contrarreloj: ≤ 2 semanas' }
};

/**
 * Conecta el menú visual con su select nativo y conserva teclado y foco.
 * @param {HTMLSelectElement} select
 * @param {HTMLButtonElement} trigger
 * @param {HTMLElement} menu
 * @returns {{contenedor: HTMLElement, actualizar: () => void}}
 */
function crearDropdown(select, trigger, menu) {
  const contenedor = trigger.closest('.anki-dropdown');
  const valor = trigger.querySelector('.anki-dropdown-valor');
  const opciones = Array.from(menu.querySelectorAll('button[role="option"]'));

  function actualizar() {
    const seleccionada = opciones.find(opcion => opcion.dataset.value === select.value);
    if (!seleccionada || !valor) return;
    valor.textContent = seleccionada.dataset.label || seleccionada.textContent.trim();
    opciones.forEach(opcion => {
      opcion.setAttribute('aria-selected', String(opcion === seleccionada));
    });
  }

  function cerrar(devolverFoco = false) {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (devolverFoco) trigger.focus();
  }

  function abrir(indice) {
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    const indiceSeleccionado = opciones.findIndex(opcion => opcion.dataset.value === select.value);
    opciones[indice ?? (indiceSeleccionado >= 0 ? indiceSeleccionado : 0)]?.focus();
  }

  trigger.addEventListener('click', () => {
    if (menu.hidden) abrir();
    else cerrar();
  });
  trigger.addEventListener('keydown', (evento) => {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      abrir(evento.key === 'ArrowDown' ? 0 : opciones.length - 1);
    }
  });
  opciones.forEach((opcion, indice) => {
    opcion.addEventListener('click', () => {
      select.value = opcion.dataset.value;
      actualizar();
      cerrar(true);
    });
    opcion.addEventListener('keydown', (evento) => {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        evento.stopPropagation();
        cerrar(true);
        return;
      }
      if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp' || evento.key === 'Home' || evento.key === 'End') {
        evento.preventDefault();
        const siguiente = evento.key === 'Home'
          ? 0
          : evento.key === 'End'
            ? opciones.length - 1
            : (indice + (evento.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length;
        opciones[siguiente]?.focus();
      }
    });
  });
  document.addEventListener('click', (evento) => {
    if (evento.target instanceof Node && !contenedor.contains(evento.target)) cerrar();
  });
  actualizar();

  return { contenedor, actualizar };
}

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
  /** @type {NodeListOf<HTMLButtonElement>} */
  const ankiBotonesDiasFaciles = document.querySelectorAll('.anki-dia-facil');
  const ankiChkEstricto = document.getElementById('ankiLimiteEstricto');
  const ankiInputNuevas = document.getElementById('ankiLimiteNuevas');
  const ankiSelectNuevas = document.getElementById('ankiLimiteNuevasSelect');
  const btnAnkiNuevasManual = document.getElementById('btnAnkiNuevasManual');
  const ankiNuevasSelector = document.getElementById('ankiLimiteNuevasTrigger').closest('.anki-dropdown');
  const ankiNuevasTrigger = document.getElementById('ankiLimiteNuevasTrigger');
  const ankiNuevasDialog = document.getElementById('ankiNuevasDialog');
  const ankiRitmoOpciones = document.getElementById('ankiRitmoOpciones');
  const ankiSelectOrden = document.getElementById('ankiOrden');
  const dropdownOrden = crearDropdown(
    ankiSelectOrden,
    document.getElementById('ankiOrdenTrigger'),
    document.getElementById('ankiOrdenMenu')
  );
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
  /** @type {Array<'normal'|'suave'|'minimo'>} */
  let diasFaciles = Array(7).fill('normal');

  /**
   * Lee el modo de límite Anki seleccionado.
   * @returns {string} Modo marcado o `auto` si no hay selección.
   */
  function modoAnkiSeleccionado() {
    const sel = document.querySelector('input[name="ankiModoLimite"]:checked');
    return sel ? sel.value : 'auto';
  }

  /**
   * @param {HTMLButtonElement} boton
   * @param {number} indice
   */
  function pintarDiaFacil(boton, indice) {
    const dia = DIAS_SEMANA[indice];
    const estado = diasFaciles[indice] || 'normal';
    const etiqueta = ETIQUETAS_DIA_FACIL[estado] || ETIQUETAS_DIA_FACIL.normal;
    boton.dataset.estado = estado;
    boton.setAttribute('aria-pressed', String(estado !== 'normal'));
    boton.setAttribute('aria-label', `${dia.nombre}: ${etiqueta}`);
    const textoEstado = boton.querySelector('.anki-dia-facil-estado');
    if (textoEstado) textoEstado.textContent = etiqueta;
  }

  /** @param {Array<'normal'|'suave'|'minimo'>} estados */
  function pintarDiasFaciles(estados) {
    diasFaciles = DIAS_SEMANA.map((_, indice) =>
      ESTADOS_DIA_FACIL.includes(estados[indice]) ? estados[indice] : 'normal'
    );
    ankiBotonesDiasFaciles.forEach((boton) => {
      const indice = Number(boton.dataset.diaFacil);
      if (DIAS_SEMANA[indice]) pintarDiaFacil(boton, indice);
    });
  }

  /**
   * Sincroniza los campos visibles y habilitados con el modo Anki seleccionado.
   * @returns {void}
   */
  function actualizarCamposAnki() {
    const modo = modoAnkiSeleccionado();
    ankiCampoPersonalizado.hidden = modo !== 'personalizado';
    ankiAyudaModo.textContent = AYUDA_MODO_ANKI[modo] || '';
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

  const LIMITES_NUEVAS_PREDEFINIDOS = [5, 10, 20, 30, 50, 100, 200];

  function actualizarSelectorNuevas() {
    const seleccion = ankiSelectNuevas.value;
    ankiNuevasTrigger.querySelector('.anki-dropdown-valor').textContent =
      `${seleccion} tarjetas nuevas/día`;
    ankiRitmoOpciones.querySelectorAll('[role="option"]').forEach((opcion) => {
      opcion.setAttribute('aria-selected', String(opcion.dataset.value === seleccion));
    });
  }

  function renderizarOpcionesRitmoNuevas() {
    const botones = Array.from(ankiSelectNuevas.options).map((opcionSelect) => {
      const cantidad = Number(opcionSelect.value);
      const meta = METADATOS_RITMO_NUEVAS[cantidad];
      if (!meta) throw new Error(`No hay presentación configurada para ${cantidad} tarjetas nuevas.`);

      const descripcion = opcionSelect.textContent
        .replace(/^\[[^\]]+\]\s*/, '')
        .replace(/^(?:🧘|⭐|🏔️|⚠️|⛔)\s*/u, '')
        .replace(/^(?:Recomendado|Muy intenso|No recomendado)\.\s*/i, '');
      const opcion = document.createElement('button');
      opcion.type = 'button';
      opcion.className = 'anki-ritmo-opcion';
      opcion.setAttribute('role', 'option');
      opcion.dataset.value = opcionSelect.value;
      opcion.setAttribute('aria-selected', String(opcionSelect.value === ankiSelectNuevas.value));

      const cabecera = document.createElement('span');
      cabecera.className = 'anki-ritmo-opcion-cabecera';
      const titulo = document.createElement('span');
      titulo.className = 'anki-ritmo-opcion-titulo';
      const emoji = document.createElement('span');
      emoji.className = 'anki-ritmo-opcion-emoji';
      emoji.setAttribute('aria-hidden', 'true');
      emoji.textContent = meta.emoji;
      const textoTitulo = document.createElement('strong');
      textoTitulo.textContent = `${cantidad} tarjetas/día`;
      titulo.append(emoji, textoTitulo);

      const badge = document.createElement('span');
      badge.className = `anki-ritmo-badge anki-ritmo-badge--${meta.tono}`;
      badge.textContent = meta.badge;
      cabecera.append(titulo, badge);

      const tiempo = document.createElement('span');
      tiempo.className = 'anki-ritmo-opcion-tiempo';
      tiempo.textContent = meta.tiempo;

      const textoDescripcion = document.createElement('span');
      textoDescripcion.className = 'anki-ritmo-opcion-descripcion';
      textoDescripcion.textContent = descripcion;
      opcion.append(cabecera, tiempo, textoDescripcion);
      opcion.addEventListener('click', () => {
        ankiSelectNuevas.value = opcionSelect.value;
        actualizarSelectorNuevas();
        ankiNuevasDialog.close('selected');
      });
      return opcion;
    });
    ankiRitmoOpciones.replaceChildren(...botones);

    botones.forEach((opcion, indice) => {
      opcion.addEventListener('keydown', (evento) => {
        if (evento.key === 'Escape') {
          evento.preventDefault();
          evento.stopPropagation();
          ankiNuevasDialog.close('cancel');
          return;
        }
        if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp' || evento.key === 'Home' || evento.key === 'End') {
          evento.preventDefault();
          const siguiente = evento.key === 'Home'
            ? 0
            : evento.key === 'End'
              ? botones.length - 1
              : (indice + (evento.key === 'ArrowDown' ? 1 : -1) + botones.length) % botones.length;
          botones[siguiente]?.focus();
        }
      });
    });
  }
  renderizarOpcionesRitmoNuevas();

  /**
   * Alterna entre el selector predefinido y el cuadro numérico de nuevas tarjetas.
   * @param {boolean} manual
   * @returns {void}
   */
  function establecerModoNuevasManual(manual) {
    ankiInputNuevas.hidden = !manual;
    ankiNuevasSelector.hidden = manual;
    btnAnkiNuevasManual.textContent = manual ? 'Elegir de la lista' : 'Quiero escribirlo yo >';
  }

  /**
   * Carga en el formulario los valores de la configuración Anki guardada.
   * @returns {void}
   */
  function rellenarFormularioAnki() {
    const cfg = obtenerConfigAnki();
    ankiRadiosModo.forEach(r => { r.checked = r.value === cfg.modoLimite; });
    ankiInputLimiteDiario.value = cfg.limiteDiario;
    ankiSelectNuevas.value = '10';
    if (cfg.limiteNuevas > 0 && LIMITES_NUEVAS_PREDEFINIDOS.includes(cfg.limiteNuevas)) {
      ankiSelectNuevas.value = String(cfg.limiteNuevas);
      establecerModoNuevasManual(false);
    } else if (cfg.limiteNuevas > 0) {
      ankiInputNuevas.value = cfg.limiteNuevas;
      establecerModoNuevasManual(true);
    } else {
      ankiSelectNuevas.value = '10';
      ankiInputNuevas.value = '10';
      establecerModoNuevasManual(false);
    }
    actualizarSelectorNuevas();
    pintarDiasFaciles(cfg.diasFaciles);
    ankiChkEstricto.checked = cfg.limiteEstricto;
    ankiSelectOrden.value = cfg.orden;
    dropdownOrden.actualizar();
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
   * Mantiene abierto el modal si la validación o el guardado local no se completan.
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
      if (!ankiInputLimiteDiario.hidden) {
        const n = enteroPositivo(ankiInputLimiteDiario.value);
        if (n === null || n > 200) {
          ankiInputLimiteDiario.classList.add('invalido');
          ankiEstadoGuardado.textContent = 'Introduce un límite diario entre 1 y 200.';
          ankiInputLimiteDiario.focus();
          return;
        }
        limiteDiario = n;
      }
    }

    let limiteNuevas = Number(ankiSelectNuevas.value);
    if (!ankiInputNuevas.hidden) {
      const n = enteroPositivo(ankiInputNuevas.value);
      if (n === null || n > 200) {
        ankiInputNuevas.classList.add('invalido');
        ankiEstadoGuardado.textContent = 'El máximo de nuevas debe estar entre 1 y 200.';
        ankiInputNuevas.focus();
        return;
      }
      limiteNuevas = n;
    } else if (!LIMITES_NUEVAS_PREDEFINIDOS.includes(limiteNuevas)) {
      ankiEstadoGuardado.textContent = 'Selecciona un máximo de tarjetas nuevas válido.';
      ankiNuevasTrigger.focus();
      return;
    }

    /** @type {ConfiguracionAnkiFormulario} */
    const nuevaConfig = {
      modoLimite: modo,
      limiteDiario,
      limiteNuevas,
      diasFaciles: [...diasFaciles],
      orden: ankiSelectOrden.value,
      barajarOpciones: ankiChkBarajar.checked,
      limiteEstricto: ankiChkEstricto.checked
    };

    ankiOcupado = true;
    btnAnkiGuardar.disabled = true;
    btnAnkiGuardar.textContent = 'Guardando…';
    let guardadoLocal = true;
    try {
      guardadoLocal = await guardarConfigAnki(nuevaConfig);
    } catch (err) {
      console.error('Error guardando la configuración de Anki:', err);
      guardadoLocal = false;
    }
    ankiOcupado = false;
    btnAnkiGuardar.disabled = false;
    btnAnkiGuardar.textContent = 'Guardar cambios';

    alCambiar();

    if (guardadoLocal === false) {
      ankiEstadoGuardado.textContent = 'No se pudieron guardar localmente los cambios.';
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
          (r.guardadoLocal ? ' Guardado en este dispositivo; se sincronizará al salir.' : ''),
          r.guardadoLocal ? 'ok' : 'error'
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
  ankiNuevasTrigger.addEventListener('click', () => {
    if (ankiNuevasDialog.open) return;
    actualizarSelectorNuevas();
    ankiNuevasDialog.showModal();
    ankiNuevasTrigger.setAttribute('aria-expanded', 'true');
    ankiRitmoOpciones.querySelector('[aria-selected="true"]')?.focus();
  });
  ankiNuevasDialog.addEventListener('click', (evento) => {
    if (evento.target === ankiNuevasDialog) ankiNuevasDialog.close('backdrop');
  });
  document.getElementById('btnCerrarAnkiNuevasDialog').addEventListener('click', () => {
    ankiNuevasDialog.close('cancel');
  });
  ankiNuevasDialog.addEventListener('close', () => {
    ankiNuevasTrigger.setAttribute('aria-expanded', 'false');
    if (!ankiNuevasSelector.hidden) ankiNuevasTrigger.focus();
  });
  btnAnkiNuevasManual.addEventListener('click', () => {
    const pasarAManual = ankiInputNuevas.hidden;
    if (pasarAManual) {
      ankiInputNuevas.value = ankiSelectNuevas.value;
      establecerModoNuevasManual(true);
      ankiInputNuevas.focus();
    } else {
      const n = enteroPositivo(ankiInputNuevas.value);
      if (n !== null && LIMITES_NUEVAS_PREDEFINIDOS.includes(n)) {
        ankiSelectNuevas.value = String(n);
      }
      ankiInputNuevas.classList.remove('invalido');
      establecerModoNuevasManual(false);
      actualizarSelectorNuevas();
      ankiNuevasTrigger.focus();
    }
  });
  document.getElementById('btnCerrarModalAnki').addEventListener('click', cerrar);
  btnAnkiCancelar.addEventListener('click', cerrar);
  btnAnkiGuardar.addEventListener('click', guardarCambiosAnki);
  btnAnkiSync.addEventListener('click', buscarNuevosTestsAnki);
  btnAnkiReset.addEventListener('click', reiniciarAnki);
  ankiRadiosModo.forEach(r => r.addEventListener('change', actualizarCamposAnki));
  ankiInputNuevas.addEventListener('input', () => {
    const cantidad = Number(ankiInputNuevas.value);
    if (cantidad > 200) ankiInputNuevas.value = '200';
  });
  ankiBotonesDiasFaciles.forEach((boton) => {
    boton.addEventListener('click', () => {
      const indice = Number(boton.dataset.diaFacil);
      const estadoActual = diasFaciles[indice];
      if (!estadoActual) return;
      const indiceSiguiente = (ESTADOS_DIA_FACIL.indexOf(estadoActual) + 1) % ESTADOS_DIA_FACIL.length;
      diasFaciles[indice] = ESTADOS_DIA_FACIL[indiceSiguiente];
      pintarDiaFacil(boton, indice);
    });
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
    if (e.key === 'Escape' && !ankiNuevasDialog.open && modalAnki.classList.contains('activo')) {
      cerrar();
    }
  });

  return { abrir, cerrar };
}
