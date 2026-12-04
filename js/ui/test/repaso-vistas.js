/**
 * @module
 * @remarks
 * Vistas DOM de la experiencia de repaso Anki.
 */

import { el, prefiereMovimientoReducido } from '../comun/dom.js';
import { etiquetaIntervalo, fechaCortaISO, fmtSeg } from '../comun/formato.js';
import { ICONO_BANDERA, ICONO_CHECK, ICONO_ASPA, NIVELES } from './presentacion.js';
import { botonHTML, crearMarkupCarga, plantillaResultado, plantillaTarjeta } from './plantillas.js';
import { crearControlNota } from './notas.js';
import { guardarNotaTarjeta } from '../../servicios/notas.js';

/**
 * Crea las funciones de representación del repaso.
 * @param {Object} deps Dependencias de presentación y estado compartido.
 * @returns {Object} Funciones de renderizado.
 */
export function crearRepasoVistas(deps) {
  const {
    BANDERA_VISIBLE, cont, getSesion, setFase, estadoTarjeta,
    obtenerTarjetas, normalizarImagen, categoriaDePregunta,
    obtenerParchePregunta, getSeleccionarOpcion, getCalificar,
    calcularReferencia, previsualizarIntervalosTarjeta, hoyISO, sumarDiasISO
  } = deps;

  /**
   * Sugiere un nivel de confianza a partir de acierto y duración, sin calificar automáticamente.
   * @param {boolean} acierto Si la respuesta fue correcta.
   * @param {number} tiempo Tiempo empleado en segundos.
   * @param {number[]} tiemposPrevios Tiempos anteriores de la sesión.
   * @param {number} tiempoMedioTarjeta Media histórica de la tarjeta.
   * @returns {{nivel: 'hard'|'medium'|'easy'|'again', texto: string}} Nivel sugerido y explicación.
   */
  function sugerirConfianza(acierto, tiempo, tiemposPrevios, tiempoMedioTarjeta) {
    const r = calcularReferencia(tiemposPrevios, tiempoMedioTarjeta);
    const esp = fmtSeg(r.esperado);
    const t = fmtSeg(tiempo);

    if (!acierto) return { nivel: 'again', texto: `Incorrecta (${t})` };

    if (tiempo <= r.esperado * 0.85) {
      let texto;
      if (r.hist) {
        const pct = Math.round((tiempo / r.esperado - 1) * 100);
        texto = `¡Más rápida! ${t} vs esperado ${esp} (${pct > 0 ? '+' : ''}${pct}%)`;
      } else {
        texto = r.real ? `Rápida hoy (${t} vs ${esp})` : `Rápida (${t} vs referencia ${esp})`;
      }
      return { nivel: 'easy', texto };
    }
    if (tiempo <= r.esperado * 1.30) return { nivel: 'medium', texto: `Ritmo esperado (${t} vs ${esp})` };
    return { nivel: 'hard', texto: `Más lenta de lo esperado (${t} vs ${esp})` };
  }

  /**
   * Presenta el estado de carga del repaso.
   * @param {string} texto Mensaje de progreso.
   * @returns {void}
   */
  function pintarCarga(texto) {
    setFase('carga');
    cont.innerHTML = crearMarkupCarga(texto);
  }

  /**
   * Sustituye el escenario por un aviso final con enlace de retorno.
   * @param {string} html Contenido HTML del aviso.
   * @returns {void}
   */
  function pintarAviso(html) {
    setFase('final');
    cont.innerHTML = `<div class="repaso-final"><p class="repaso-final-sub">${html}</p><a class="btn btn--primario btn--lg" href="index.html">Volver al panel</a></div>`;
  }

  /* ---------- Barra superior (persistente entre tarjetas) ---------- */
  /**
   * Renderiza la cabecera persistente y el escenario de tarjetas del repaso.
   * @returns {void}
   */
  function montarShell() {
    cont.innerHTML = `
        <header class="repaso-topbar barra-sticky-translucida">
          <div class="repaso-topbar-inner">
            <a href="index.html" class="repaso-cerrar" id="repasoSalir" aria-label="Salir del repaso" title="Salir"><span class="repaso-cerrar-icono" aria-hidden="true">✕</span></a>
            <div class="repaso-progreso-wrap">
              <div class="repaso-progreso" id="repasoProgreso" role="progressbar" aria-label="Progreso del repaso" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                <div class="repaso-progreso-barra" id="repasoBarra"></div>
              </div>
              <div class="repaso-contador" id="repasoContador">0 / 0</div>
            </div>
            <div class="repaso-topbar-acciones">
              ${BANDERA_VISIBLE ? `<button type="button" class="btn-bandera" id="btnBandera" title="Corregir esta pregunta" aria-label="Corregir esta pregunta">${ICONO_BANDERA}</button>` : ''}
              <div class="repaso-combo optical-right" id="repasoCombo" title="Racha de aciertos seguidos" aria-live="polite">
                <span class="repaso-combo-fuego" aria-hidden="true">🔥</span>
                <span id="repasoComboNum">0</span>
              </div>
            </div>
          </div>
        </header>
        <main class="repaso-stage" id="repasoStage"></main>
      `;
  }

  /**
   * Actualiza la barra y el contador de avance de la sesión.
   * @returns {void}
   */
  function actualizarProgreso() {
    const sesion = getSesion();
    const pct = sesion.total ? Math.min(100, Math.round((sesion.hechas / sesion.total) * 100)) : 0;
    const barra = el('repasoBarra');
    if (barra) barra.style.width = `${pct}%`;
    const pb = el('repasoProgreso');
    if (pb) pb.setAttribute('aria-valuenow', String(pct));
    const c = el('repasoContador');
    if (c) c.textContent = `${Math.min(sesion.hechas + 1, sesion.total)} / ${sesion.total}`;
  }

  // anim: 'pop' (acierto seguido) | 'cae' (racha reiniciada) | null (solo pintar)
  /**
   * Pinta la racha actual y, si corresponde, dispara su animación.
   * @param {'pop'|'cae'|null} anim Animación de acierto o reinicio; null solo actualiza.
   * @returns {void}
   */
  function pintarCombo(anim) {
    const sesion = getSesion();
    const combo = el('repasoCombo');
    const num = el('repasoComboNum');
    if (!combo || !num) return;
    num.textContent = String(sesion.racha);
    combo.classList.toggle('activo', sesion.racha > 0);
    if (anim) {
      combo.classList.remove('pop', 'cae');
      void combo.offsetWidth; // reinicia la animación aunque se repita seguida
      combo.classList.add(anim);
    }
  }

  /* ---------- Pantalla de tarjeta ---------- */
  /**
   * Renderiza la tarjeta actual con enunciado, opciones, contexto y controles.
   * @returns {void}
   */
  function pintarTarjeta() {
    const sesion = getSesion();
    const stage = el('repasoStage');
    const tarjeta = obtenerTarjetas()[estadoTarjeta.claveActual];
    const imagenSrc = normalizarImagen(estadoTarjeta.pregActual.imagen);
    const repeticion = sesion.repetidas.has(estadoTarjeta.claveActual) ? '<span class="badge badge--aviso badge--mayus badge--sm">Repetición</span>' : '';
    const refTest = String(tarjeta.testId).padStart(3, '0');
    const refPregunta = String((Number(tarjeta.preguntaIdx) || 0) + 1).padStart(2, '0');
    // Categoría DGT: la guardada en la tarjeta o, si aún no se ha migrado, la calculada al vuelo
    const categoria = tarjeta.categoria
      || (typeof categoriaDePregunta === 'function' ? categoriaDePregunta(estadoTarjeta.pregActual) : '');

    stage.innerHTML = plantillaTarjeta({
      imagenSrc,
      repeticion,
      refTest,
      refPregunta,
      categoria,
      madurez: tarjeta.madurez,
      textoPregunta: estadoTarjeta.pregActual.texto,
      opciones: estadoTarjeta.pregActual.opciones,
      ordenVisual: estadoTarjeta.ordenVisual,
      numOpciones: estadoTarjeta.numOpciones
    });

    stage.querySelectorAll('.opcion--tarjeta').forEach((btn) => {
      btn.addEventListener('click', () => getSeleccionarOpcion()(Number(btn.dataset.op)));
    });
  }

  /**
   * Refleja en el botón de bandera si la pregunta ya tiene una corrección local.
   * @returns {void}
   */
  function actualizarEstadoBandera() {
    const btn = el('btnBandera');
    if (!btn || !estadoTarjeta.claveActual) return;
    const tarjeta = obtenerTarjetas()[estadoTarjeta.claveActual];
    const hayParche = Boolean(tarjeta && typeof obtenerParchePregunta === 'function'
      && obtenerParchePregunta(tarjeta.testId, tarjeta.preguntaIdx));
    btn.classList.toggle('corregida', hayParche);
    btn.title = hayParche ? 'Pregunta ya corregida · editar de nuevo' : 'Corregir esta pregunta';
  }

  /**
   * Revela la respuesta correcta y muestra los niveles de confianza disponibles.
   * @param {boolean} primera Si se muestra por primera vez tras responder.
   * @returns {void}
   */
  function mostrarResultado(primera) {
    const i = estadoTarjeta.seleccionVisual;
    const correcta = estadoTarjeta.correctaVisual;
    const acierto = estadoTarjeta.aciertoActual;
    const tarjetaAntes = obtenerTarjetas()[estadoTarjeta.claveActual] || {};
    const sug = sugerirConfianza(acierto, estadoTarjeta.tiempoActual, estadoTarjeta.tiemposPrevios, tarjetaAntes.tiempoMedioSeg);
    estadoTarjeta.nivelSugerido = sug.nivel;

    cont.querySelectorAll('.opcion--tarjeta').forEach((btn, idx) => {
      btn.classList.add('opcion--bloqueada');
      btn.disabled = true;
      const icono = btn.querySelector('.repaso-opcion-icono');
      if (idx === correcta) {
        btn.classList.add('opcion--correcta');
        if (!acierto) btn.classList.add('opcion--revelada');
        if (icono) icono.innerHTML = ICONO_CHECK;
      } else if (idx === i) {
        btn.classList.add('opcion--fallo');
        if (icono) icono.innerHTML = ICONO_ASPA;
      }
    });

    let intervalos = {};
    let falloPrevisualizacion = false;
    try {
      intervalos = previsualizarIntervalosTarjeta(estadoTarjeta.claveActual) || {};
    } catch (err) {
      console.error('Error previsualizando los intervalos de la tarjeta:', err);
      falloPrevisualizacion = true;
    }
    const panel = el('repasoConfianza');
    const hoyStr = hoyISO();
    const generarBotonHTML = (n) => {
      const dias = intervalos[n.nivel];
      const fecha = !falloPrevisualizacion && n.nivel !== 'again' && dias > 0
        ? fechaCortaISO(sumarDiasISO(hoyStr, dias))
        : '';
      const textoIntervalo = falloPrevisualizacion
        ? 'No disponible'
        : etiquetaIntervalo(n.nivel, dias);
      return botonHTML(n, textoIntervalo, fecha, sug.nivel);
    };
    const botones = NIVELES.filter((n) => n.nivel !== 'again').map(generarBotonHTML).join('')
      + '\n          <span class="repaso-confianza-sep" aria-hidden="true"></span>\n          '
      + generarBotonHTML(NIVELES.find((n) => n.nivel === 'again'));
    panel.innerHTML = plantillaResultado({
      acierto,
      nivelSugerido: sug.nivel,
      textoSugerencia: sug.texto,
      botonesHTML: botones
    });
    if (falloPrevisualizacion) {
      const aviso = document.createElement('p');
      aviso.className = 'repaso-aviso-intervalos';
      aviso.setAttribute('role', 'status');
      aviso.textContent = 'No se pudieron calcular los intervalos; puedes seguir calificando la tarjeta.';
      panel.appendChild(aviso);
    }
    panel.hidden = false;
    panel.querySelectorAll('.repaso-btn-confianza').forEach((btn) => {
      btn.addEventListener('click', () => getCalificar()(btn.dataset.nivel));
    });
    const stage = el('repasoStage');
    const controlNotaAnterior = stage.querySelector('.nota-tarjeta');
    if (controlNotaAnterior) controlNotaAnterior.remove();
    const tarjeta = obtenerTarjetas()[estadoTarjeta.claveActual];
    if (tarjeta) {
      panel.appendChild(crearControlNota({
        tarjeta,
        claveTarjeta: estadoTarjeta.claveActual,
        guardarNotaTarjeta
      }));
    }

    const ayuda = el('repasoAyuda');
    if (ayuda) ayuda.innerHTML = '<kbd>Espacio</kbd>/<kbd>Enter</kbd> acepta la sugerida y pasa a la siguiente';

    // En pantallas pequeñas asegura que el panel de confianza quede a la vista
    if (primera) {
      requestAnimationFrame(() => {
        panel.scrollIntoView({ behavior: prefiereMovimientoReducido() ? 'auto' : 'smooth', block: 'nearest' });
      });
    }
  }

  return {
    pintarCarga,
    pintarAviso,
    montarShell,
    actualizarProgreso,
    pintarCombo,
    pintarTarjeta,
    actualizarEstadoBandera,
    mostrarResultado
  };
}
