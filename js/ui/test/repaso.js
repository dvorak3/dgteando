/**
 * @module
 * @remarks
 * Interfaz y coordinación de la experiencia de repaso Anki.
 */

import { el, prefiereMovimientoReducido } from '../comun/dom.js';
import { etiquetaIntervalo, fechaCortaISO, fmtSeg } from '../comun/formato.js';
import { nuevoEstadoTarjeta } from '../../datos/estado-tarjeta.js';
import { nuevaSesionRepaso } from '../../datos/sesion-repaso.js';
import { TOPE_TIEMPO_SEG, PUESTOS_REENCOLAR, TAMANO_BLOQUE_REPASO } from '../../datos/config-repaso.js';
import { ICONO_CHECK, ICONO_BANDERA, ICONO_ASPA, NIVELES, TECLA_A_NIVEL, MS_SALIDA } from './presentacion.js';
import { botonHTML, crearMarkupCarga, plantillaFinal, plantillaResultado, plantillaResumenBloque, plantillaTarjeta } from './plantillas.js';

/**
 * Pregunta normalizada que consume el repaso, tanto desde los JSON como desde los parches locales.
 * @typedef {Object} PreguntaTest
 * @property {string} texto Enunciado que se muestra.
 * @property {string[]} opciones Respuestas posibles, en su orden original.
 * @property {number} [correcta] Índice de la respuesta correcta; puede faltar en datos incompletos.
 * @property {string} [explicacion] Explicación de la respuesta.
 * @property {string} [imagen] Ruta de la imagen asociada.
 * @property {string} [id] Identificador persistente, presente en preguntas añadidas.
 * @property {string} [categoria] Categoría explícita de la pregunta.
 */

export function crearRepaso(deps) {
  const {
    MODO, TEMA_ID, BANDERA_VISIBLE, form, aplicarParchesLocalesAlTest,
    sincronizacionInicial, mensajeErrorSincronizacion, modalCorreccion,
    asegurarCategoriasDGT, calificarTarjetaAnki, cargarDatosTest,
    obtenerTarjetas, preguntasDeDatosTest, obtenerConfigAnki,
    categoriaDePregunta, obtenerParchePregunta, previsualizarIntervalosTarjeta,
    hoyISO, sumarDiasISO, registrarActividadRepasoInteligente,
    getUltimaSincronizacionOk, esperarGuardadoProgreso, sincronizarFlagsSesion,
    obtenerColaRepasoHoy, obtenerCategoriasDebiles, necesitaInicializarMazo,
    inicializarMazoAnkiDesdeTests, sincronizarTestsSiToca, obtenerColaPorTema,
    obtenerTemaDGT, calcularMediana, calcularReferencia, barajarEnSitio,
    aplicarParcheAPregunta, normalizarImagen
  } = deps;
  /* =====================================================================
   *  MODO REPASO (Anki): una tarjeta cada vez, controlado por teclado
   *  Estructura: barra superior persistente (cerrar · progreso · racha)
   *  + escenario (#repasoStage) donde se pinta cada tarjeta.
   * ===================================================================== */
  /**
   * Inicializa la experiencia de repaso Anki y coordina su sesión, tarjetas y vistas.
   * @returns {void}
   * @mermaid
   * ```mermaid
   * sequenceDiagram
   *   participant UI as Interfaz
   *   participant Progreso as Servicios de progreso
   *   participant Tests as data/test_XXX.json
   *   UI->>Progreso: sincronizar progreso y mazo
   *   Progreso->>Tests: cargar preguntas del bloque
   *   Tests-->>Progreso: preguntas válidas
   *   Progreso-->>UI: tarjetas listas
   *   UI->>UI: mostrar pregunta y capturar respuesta
   * ```
   */
  function iniciarRepaso() {
    const cont = document.getElementById('repasoContainer');
    if (!cont) return;

    document.documentElement.classList.add(`modo-${MODO}`);
    form.style.display = 'none';
    cont.style.display = 'flex';
    document.title = MODO === 'falladas' ? 'Repaso de falladas · dgt-eando' : 'Repaso · dgt-eando';

    const cacheTests = new Map();          // testId -> JSON del test
    let sesion = null;                     // tarjetas pendientes/futuras y resumen de la sesión
    let fase = 'carga';                    // carga | pregunta | confianza | guardando | resumen-bloque | finalizando | final
    const estadoTarjeta = nuevoEstadoTarjeta();

    // --- Medición de tiempo (silenciosa: no se muestra ningún contador) ---
    const tiemposSesion = [];              // segundos (tope 60) de las preguntas respondidas en esta sesión

    /**
     * Formatea segundos con una cifra decimal.
     * @param {number} s Tiempo en segundos.
     * @returns {string} Tiempo formateado con sufijo s.
     */
    // Cronómetro silencioso: solo guarda el instante de inicio; no pinta nada en pantalla
    /**
     * Registra el instante de inicio de la tarjeta actual.
     * @returns {void}
     */
    function iniciarCronometro() {
      estadoTarjeta.inicioTarjeta = performance.now();
    }

    // Congela el tiempo exacto al responder (tope 60 s, 1 decimal) en estadoTarjeta.tiempoActual
    /**
     * Detiene el cronómetro y guarda el tiempo de respuesta con el límite configurado.
     * @returns {void}
     */
    function detenerCronometro() {
      if (estadoTarjeta.inicioTarjeta === null) return;
      const seg = Math.min(TOPE_TIEMPO_SEG, (performance.now() - estadoTarjeta.inicioTarjeta) / 1000);
      estadoTarjeta.inicioTarjeta = null;
      estadoTarjeta.tiempoActual = Math.round(seg * 10) / 10;
    }

    // La sugerencia solo destaca un botón: la calificación final la elige siempre el usuario.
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
      fase = 'carga';
      cont.innerHTML = crearMarkupCarga(texto);
    }

    /**
     * Sustituye el escenario por un aviso final con enlace de retorno.
     * @param {string} html Contenido HTML del aviso.
     * @returns {void}
     */
    function pintarAviso(html) {
      fase = 'final';
      cont.innerHTML = `<div class="repaso-final"><p class="repaso-final-sub">${html}</p><a class="btn btn--primario btn--lg" href="index.html">Volver al panel</a></div>`;
    }

    /**
     * Resuelve la pregunta válida asociada a una clave de tarjeta Anki.
     * @param {string} clave Clave persistente de la tarjeta.
     * @returns {?PreguntaTest} Pregunta con opciones y respuesta correcta, o null si no es válida.
     */
    function preguntaDeClave(clave) {
      const t = obtenerTarjetas()[clave];
      if (!t) return null;
      const preguntas = preguntasDeDatosTest(cacheTests.get(t.testId));
      const p = preguntas ? preguntas[t.preguntaIdx] : null;
      return p && Array.isArray(p.opciones) && typeof p.correcta === 'number' ? p : null;
    }

    /**
     * Carga hasta diez tarjetas siguientes, sus tests y las preguntas válidas para el bloque.
     * @returns {Promise<number>} Cantidad de tarjetas cargadas correctamente.
     */
    async function cargarSiguienteBloquePreguntas() {
      const claves = sesion.siguientes.splice(0, TAMANO_BLOQUE_REPASO);
      const tarjetas = obtenerTarjetas();
      const ids = [...new Set(claves.map((clave) => tarjetas[clave].testId))]
        .filter((id) => !cacheTests.has(id));
      await Promise.all(ids.map(async (id) => {
        const data = await cargarDatosTest(id);
        cacheTests.set(id, data ? aplicarParchesLocalesAlTest(id, data) : data);
      }));
      const validas = claves.filter((clave) => preguntaDeClave(clave));
      sesion.total -= claves.length - validas.length;
      sesion.pendientes.push(...validas);
      return validas.length;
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
     * Decide si muestra tarjeta, resumen de bloque, carga adicional o resumen final.
     * @returns {void}
     */
    function mostrarTarjeta() {
      if (!sesion.pendientes.length) {
        if (sesion.siguientes.length && sesion.respondidasBloque > 0) {
          mostrarResumenBloque();
        } else if (sesion.siguientes.length) {
          cargarSiguienteBloquePreguntas()
            .then((cargadas) => cargadas ? mostrarTarjeta() : mostrarFinal())
            .catch((err) => {
              console.error('Error cargando el siguiente bloque de preguntas:', err);
              pintarAviso('No se pudieron cargar las siguientes preguntas. Comprueba tu conexión e inténtalo de nuevo.');
            });
        } else {
          mostrarFinal();
        }
        return;
      }

      estadoTarjeta.claveActual = sesion.pendientes[0];
      estadoTarjeta.pregActual = preguntaDeClave(estadoTarjeta.claveActual);
      if (!estadoTarjeta.pregActual) {               // la pregunta ya no existe en el JSON: se salta
        sesion.pendientes.shift();
        sesion.total = Math.max(sesion.hechas, sesion.total - 1);
        mostrarTarjeta();
        return;
      }

      estadoTarjeta.numOpciones = estadoTarjeta.pregActual.opciones.length;
      fase = 'pregunta';

      if (!el('repasoStage')) montarShell();
      const stage = el('repasoStage');
      stage.classList.remove('saliendo');
      actualizarProgreso();
      pintarCombo(null);

      generarOrdenVisual();
      estadoTarjeta.seleccionVisual = -1;
      pintarTarjeta();
      actualizarEstadoBandera();

      window.scrollTo(0, 0);
      iniciarCronometro();
    }

    /**
     * Establece el orden visible de las opciones y calcula el índice visual de la correcta.
     * @returns {void}
     */
    function generarOrdenVisual() {
      const barajar = typeof obtenerConfigAnki === 'function' && obtenerConfigAnki().barajarOpciones === true;
      estadoTarjeta.ordenVisual = estadoTarjeta.pregActual.opciones.map((_, i) => i);
      if (barajar) barajarEnSitio(estadoTarjeta.ordenVisual);
      estadoTarjeta.correctaVisual = estadoTarjeta.ordenVisual.indexOf(estadoTarjeta.pregActual.correcta);
    }

    /**
     * Renderiza la tarjeta actual con enunciado, opciones, contexto y controles.
     * @returns {void}
     */
    function pintarTarjeta() {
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
        btn.addEventListener('click', () => seleccionarOpcion(Number(btn.dataset.op)));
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

    /* ---------- Fase 1: elegir respuesta ---------- */
    /**
     * Registra la opción elegida y transiciona de la fase de pregunta a la de confianza.
     * @param {number} i Índice visible de la opción elegida.
     * @returns {void}
     */
    function seleccionarOpcion(i) {
      if (fase !== 'pregunta' || i < 0 || i >= estadoTarjeta.numOpciones) return;
      fase = 'confianza';
      detenerCronometro();               // congela el tiempo exacto al instante
      estadoTarjeta.bloqueoHasta = Date.now() + 200;   // evita que una doble pulsación salte la fase de confianza
      estadoTarjeta.seleccionVisual = i;

      const tarjetaAntes = obtenerTarjetas()[estadoTarjeta.claveActual] || {};
      estadoTarjeta.aciertoActual = i === estadoTarjeta.correctaVisual;
      estadoTarjeta.rachaPrevia = sesion.racha;
      estadoTarjeta.rachaMaxPrevia = sesion.rachaMax;
      estadoTarjeta.tiemposPrevios = tiemposSesion.slice();
      aplicarRacha(estadoTarjeta.aciertoActual, true);
      tiemposSesion.push(estadoTarjeta.tiempoActual);  // entra en la mediana a partir de la SIGUIENTE pregunta

      estadoTarjeta.primeraVezActual = !sesion.vistas.has(estadoTarjeta.claveActual);
      if (estadoTarjeta.primeraVezActual) {
        sesion.vistas.add(estadoTarjeta.claveActual);
        if (Number(tarjetaAntes.ultimoTiempoSeg) > 0) {
          sesion.comparables.add(estadoTarjeta.claveActual);
          if (estadoTarjeta.aciertoActual && estadoTarjeta.tiempoActual < Number(tarjetaAntes.ultimoTiempoSeg)) sesion.mejoradas.add(estadoTarjeta.claveActual);
        }
      }

      mostrarResultado(true);
    }

    /**
     * Actualiza la racha actual y máxima según el resultado de la tarjeta.
     * @param {boolean} acierto Si la respuesta fue correcta.
     * @param {boolean} animar Si se debe animar el cambio.
     * @returns {void}
     */
    function aplicarRacha(acierto, animar) {
      if (acierto) {
        sesion.racha = estadoTarjeta.rachaPrevia + 1;
        sesion.rachaMax = Math.max(sesion.rachaMax, sesion.racha);
        pintarCombo(animar ? 'pop' : null);
      } else {
        sesion.racha = 0;
        pintarCombo(animar && estadoTarjeta.rachaPrevia > 0 ? 'cae' : null);
      }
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

      const intervalos = previsualizarIntervalosTarjeta(estadoTarjeta.claveActual) || {};
      const panel = el('repasoConfianza');
      const hoyStr = hoyISO();
      const generarBotonHTML = (n) => {
        const dias = intervalos[n.nivel];
        const fecha = n.nivel !== 'again' && dias > 0 ? fechaCortaISO(sumarDiasISO(hoyStr, dias)) : '';
        return botonHTML(n, etiquetaIntervalo(n.nivel, dias), fecha, sug.nivel);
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
      panel.hidden = false;
      panel.querySelectorAll('.repaso-btn-confianza').forEach((btn) => {
        btn.addEventListener('click', () => calificar(btn.dataset.nivel));
      });

      const ayuda = el('repasoAyuda');
      if (ayuda) ayuda.innerHTML = '<kbd>Espacio</kbd>/<kbd>Enter</kbd> acepta la sugerida y pasa a la siguiente';

      // En pantallas pequeñas asegura que el panel de confianza quede a la vista
      if (primera) {
        requestAnimationFrame(() => {
          panel.scrollIntoView({ behavior: prefiereMovimientoReducido() ? 'auto' : 'smooth', block: 'nearest' });
        });
      }
    }

    /**
     * Abre el modal para corregir la tarjeta activa y pausa el cronómetro mientras esté abierto.
     * @returns {void}
     */
    function abrirCorreccionActual() {
      if (!BANDERA_VISIBLE || (fase !== 'pregunta' && fase !== 'confianza') || !estadoTarjeta.pregActual) return;
      const tarjeta = obtenerTarjetas()[estadoTarjeta.claveActual];
      if (!tarjeta) return;
      modalCorreccion.abrir({
        testId: Number(tarjeta.testId),
        preguntaIdx: Number(tarjeta.preguntaIdx) || 0,
        pregunta: estadoTarjeta.pregActual,
        alAbrir: () => {
          estadoTarjeta.pausaCorreccion = fase === 'pregunta' && estadoTarjeta.inicioTarjeta !== null ? performance.now() : null;
        },
        alGuardar: (parche, resultado) => {
          aplicarParcheAPregunta(estadoTarjeta.pregActual, parche);
          repintarTarjetaActual();
          actualizarEstadoBandera();
          if (resultado && (resultado.nube === 'error' || resultado.progresoEnNube === false)) {
            const avisoNube = el('repasoAvisoNube');
            if (avisoNube) avisoNube.hidden = false;
          }
        },
        alCerrar: () => {
          if (estadoTarjeta.pausaCorreccion !== null && estadoTarjeta.inicioTarjeta !== null) {
            estadoTarjeta.inicioTarjeta += performance.now() - estadoTarjeta.pausaCorreccion;
          }
          estadoTarjeta.pausaCorreccion = null;
        }
      });
    }

    /**
     * Vuelve a renderizar la tarjeta después de una corrección y recalcula el resultado actual.
     * @returns {void}
     */
    function repintarTarjetaActual() {
      if (!estadoTarjeta.pregActual || (fase !== 'pregunta' && fase !== 'confianza')) return;
      const originalElegida = fase === 'confianza' && estadoTarjeta.seleccionVisual >= 0
        ? estadoTarjeta.ordenVisual[estadoTarjeta.seleccionVisual]
        : -1;
      const cambioNumeroOpciones = estadoTarjeta.numOpciones !== estadoTarjeta.pregActual.opciones.length;

      if (cambioNumeroOpciones) generarOrdenVisual();
      else estadoTarjeta.correctaVisual = estadoTarjeta.ordenVisual.indexOf(estadoTarjeta.pregActual.correcta);
      pintarTarjeta();

      if (fase !== 'confianza') return;
      if (originalElegida < 0 || originalElegida >= estadoTarjeta.pregActual.opciones.length || !estadoTarjeta.ordenVisual.includes(originalElegida)) {
        deshacerRespuestaActual();
        return;
      }

      estadoTarjeta.seleccionVisual = estadoTarjeta.ordenVisual.indexOf(originalElegida);
      const nuevoAcierto = estadoTarjeta.seleccionVisual === estadoTarjeta.correctaVisual;
      if (nuevoAcierto !== estadoTarjeta.aciertoActual) {
        estadoTarjeta.aciertoActual = nuevoAcierto;
        sesion.rachaMax = estadoTarjeta.rachaMaxPrevia;
        aplicarRacha(nuevoAcierto, false);
        const tarjetaAntes = obtenerTarjetas()[estadoTarjeta.claveActual] || {};
        if (sesion.comparables.has(estadoTarjeta.claveActual) && estadoTarjeta.primeraVezActual) {
          if (nuevoAcierto && estadoTarjeta.tiempoActual < Number(tarjetaAntes.ultimoTiempoSeg)) {
            sesion.mejoradas.add(estadoTarjeta.claveActual);
          } else {
            sesion.mejoradas.delete(estadoTarjeta.claveActual);
          }
        }
      }
      mostrarResultado(false);
    }

    /**
     * Revierte la respuesta actual si una corrección hizo inválida la opción elegida.
     * @returns {void}
     */
    function deshacerRespuestaActual() {
      tiemposSesion.pop();
      sesion.racha = estadoTarjeta.rachaPrevia;
      sesion.rachaMax = estadoTarjeta.rachaMaxPrevia;
      pintarCombo(null);
      if (estadoTarjeta.primeraVezActual) {
        sesion.vistas.delete(estadoTarjeta.claveActual);
        sesion.comparables.delete(estadoTarjeta.claveActual);
        sesion.mejoradas.delete(estadoTarjeta.claveActual);
      }
      fase = 'pregunta';
      estadoTarjeta.seleccionVisual = -1;
      estadoTarjeta.nivelSugerido = '';
      estadoTarjeta.aciertoActual = false;
      estadoTarjeta.pausaCorreccion = null;
      estadoTarjeta.inicioTarjeta = performance.now() - (estadoTarjeta.tiempoActual * 1000);
    }

    /* ---------- Fase 2: confianza ---------- */
    /**
     * Persiste la calificación elegida, anima la salida y avanza la sesión.
     * @param {'hard'|'medium'|'easy'|'again'} nivel Calificación seleccionada por el usuario.
     * @returns {Promise<void>}
     * @mermaid
     * ```mermaid
     * flowchart TD
     *   A[Elegir confianza] --> B[Guardar tarjeta Anki]
     *   B --> C[Actualizar contadores del bloque]
     *   C --> D{¿Bloque completo?}
     *   D -- Sí --> E[Mostrar resumen del bloque]
     *   D -- No --> F[Mostrar tarjeta siguiente]
     * ```
     */
    async function calificar(nivel) {
      if (fase !== 'confianza' || Date.now() < estadoTarjeta.bloqueoHasta) return;
      fase = 'guardando';
      const panel = el('repasoConfianza');
      if (panel) panel.classList.add('guardando');
      cont.querySelectorAll('.repaso-btn-confianza').forEach((b) => { b.disabled = true; });

      try {
        await calificarTarjetaAnki(estadoTarjeta.claveActual, nivel, estadoTarjeta.tiempoActual, estadoTarjeta.aciertoActual);   // el botón elegido manda; el tiempo solo es estadística
      } catch (err) {
        console.error('Error calificando la tarjeta:', err);
      }

      sesion.contadores[nivel]++;
      sesion.respondidasBloque++;
      if (estadoTarjeta.aciertoActual) sesion.correctasBloque++;
      sesion.pendientes.shift();
      if (nivel === 'again') {
        // vuelve a salir unos puestos más adelante en esta misma sesión
        sesion.pendientes.splice(Math.min(sesion.pendientes.length, PUESTOS_REENCOLAR), 0, estadoTarjeta.claveActual);
        sesion.repetidas.add(estadoTarjeta.claveActual);
      } else {
        sesion.hechas++;
      }

      // La barra crece mientras la tarjeta actual sale de escena
      actualizarProgreso();
      const stage = el('repasoStage');
      if (stage && !prefiereMovimientoReducido()) {
        stage.classList.add('saliendo');
        await new Promise((r) => setTimeout(r, MS_SALIDA));
      }

      if (sesion.respondidasBloque >= TAMANO_BLOQUE_REPASO) {
        if (MODO === 'repaso') {
          try {
            await registrarActividadRepasoInteligente();
          } catch (err) {
            console.error('Error registrando la actividad de repaso inteligente:', err);
          }
        }
        mostrarResumenBloque();
        return;
      }

      mostrarTarjeta();
      if (getUltimaSincronizacionOk() === false) {
        const av = el('repasoAvisoNube');
        if (av) av.hidden = false;
      }
    }

    /**
     * Muestra los aciertos y fallos del bloque y solicita confirmación para continuar.
     * @returns {void}
     */
    function mostrarResumenBloque() {
      fase = 'resumen-bloque';
      const respondidas = sesion.respondidasBloque;
      const correctas = sesion.correctasBloque;
      const quedanPreguntas = sesion.pendientes.length > 0 || sesion.siguientes.length > 0;
      const porcentaje = respondidas ? Math.round((correctas / respondidas) * 100) : 0;
      const titulo = porcentaje >= 70 ? '¡Muy bien!' : 'Bloque completado';
      const textoBoton = quedanPreguntas ? 'Continuar con las siguientes' : 'Ver resumen de la sesión';

      cont.innerHTML = plantillaResumenBloque({
        numeroBloque: sesion.numeroBloque,
        correctas,
        respondidas,
        titulo,
        textoBoton
      });
      el('btnContinuarBloque').focus();
    }

    /**
     * Reinicia los contadores de bloque, carga las preguntas siguientes y reanuda el repaso.
     * @param {HTMLButtonElement} boton Botón que inició la continuación.
     * @returns {Promise<void>}
     */
    async function continuarBloque(boton) {
      if (fase !== 'resumen-bloque') return;
      boton.disabled = true;
      sesion.numeroBloque++;
      sesion.respondidasBloque = 0;
      sesion.correctasBloque = 0;

      try {
        if (sesion.siguientes.length) {
          pintarCarga('Cargando las siguientes preguntas...');
          await cargarSiguienteBloquePreguntas();
        }
        mostrarTarjeta();
      } catch (err) {
        console.error('Error cargando el siguiente bloque de preguntas:', err);
        pintarAviso('No se pudieron cargar las siguientes preguntas. Comprueba tu conexión e inténtalo de nuevo.');
      }
    }

    /* ---------- Pantalla final ---------- */
    /**
     * Espera la persistencia pendiente, sincroniza flags y presenta el resumen de sesión.
     * @returns {Promise<void>}
     * @mermaid
     * ```mermaid
     * sequenceDiagram
     *   participant UI as Repaso
     *   participant Progreso as Servicios de progreso
     *   UI->>Progreso: esperarGuardadoProgreso()
     *   UI->>Progreso: sincronizarFlagsSesion()
     *   Progreso-->>UI: resultado de sincronización
     *   UI->>UI: renderizar resumen y avisos
     * ```
     */
    async function mostrarFinal() {
      fase = 'finalizando';
      let falloSincronizacionFlags = false;
      let falloSincronizacionProgreso = false;
      try {
        falloSincronizacionProgreso = !(await esperarGuardadoProgreso());
      } catch (err) {
        console.error('Error esperando la sincronización del progreso:', err);
        falloSincronizacionProgreso = true;
      }
      try {
        const resultado = await sincronizarFlagsSesion();
        falloSincronizacionFlags = !resultado.ok;
      } catch (err) {
        console.error('Error sincronizando correcciones de la sesión:', err);
        falloSincronizacionFlags = true;
      }

      fase = 'final';
      const e = obtenerColaRepasoHoy();
      const c = sesion ? sesion.contadores : { hard: 0, medium: 0, easy: 0, again: 0 };
      const repasadas = sesion ? sesion.hechas : 0;
      const rachaMax = sesion ? sesion.rachaMax : 0;
      const hayMas = MODO === 'repaso' && e.colaHoy.length > 0;
      const tema = MODO === 'tema' ? obtenerTemaDGT(TEMA_ID) : null;

      const debiles = typeof obtenerCategoriasDebiles === 'function' ? obtenerCategoriasDebiles(3) : [];
      let tiempos = null;
      if (tiemposSesion.length) {
        const nMejoradas = sesion ? sesion.mejoradas.size : 0;
        const nComparables = sesion ? sesion.comparables.size : 0;
        const textoMejora = nComparables === 0
          ? 'Aún no hay tiempos previos con los que comparar: en tu próximo repaso verás cuánto mejoras.'
          : nMejoradas > 0
            ? `⚡ ${nMejoradas} ${nMejoradas === 1 ? 'tarjeta respondida' : 'tarjetas respondidas'} más rápido que en tu anterior repaso (de ${nComparables} con historial)`
            : `Ninguna tarjeta más rápida que en tu anterior repaso (${nComparables} con historial)`;
        const mediana = calcularMediana(tiemposSesion);
        const media = tiemposSesion.reduce((a, b) => a + b, 0) / tiemposSesion.length;
        const pct = Math.min(100, Math.round((media / TOPE_TIEMPO_SEG) * 100));
        tiempos = {
          nMejoradas,
          textoMejora,
          mediana: fmtSeg(mediana),
          media: fmtSeg(media),
          pct,
          cantidad: tiemposSesion.length,
          limite: TOPE_TIEMPO_SEG
        };
      }

      cont.innerHTML = plantillaFinal({
        modo: MODO,
        repasadas,
        temaTitulo: MODO === 'tema' ? tema.titulo : '',
        contadores: c,
        rachaMax,
        cola: e,
        tiempos,
        debiles,
        falloSincronizacionProgreso,
        falloSincronizacionFlags,
        hayMas
      });
    }

    cont.addEventListener('click', (event) => {
      const botonBandera = event.target.closest && event.target.closest('#btnBandera');
      if (botonBandera) {
        abrirCorreccionActual();
        return;
      }

      const botonContinuar = event.target.closest && event.target.closest('#btnContinuarBloque');
      if (botonContinuar) {
        continuarBloque(botonContinuar);
        return;
      }

      const salir = event.target.closest && event.target.closest('#repasoSalir');
      if (salir) {
        event.preventDefault();
        salir.setAttribute('aria-disabled', 'true');
        Promise.all([sincronizarFlagsSesion(), esperarGuardadoProgreso()])
        .then(([resultadoFlags, progresoOk]) => {
          if (!resultadoFlags.ok) throw new Error('Supabase no confirmó el envío de las correcciones.');
          if (!progresoOk) throw new Error('El progreso pendiente no se pudo guardar en la nube.');
          window.location.assign(salir.href);
        })
        .catch((err) => {
          console.error('Error guardando los cambios antes de salir:', err);
          salir.removeAttribute('aria-disabled');
          const aviso = el('repasoAvisoNube');
          if (aviso) {
            aviso.textContent = 'No se pudieron enviar las correcciones a la nube. Siguen guardadas en este dispositivo; pulsa salir para reintentar.';
            aviso.textContent += mensajeErrorSincronizacion(err);
            aviso.hidden = false;
          }
        });
      }
    });

    /* ---------- Teclado ---------- */
    document.addEventListener('keydown', (e) => {
      if (modalCorreccion.estaAbierto()) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;

      if (fase === 'pregunta') {
        const i = ['1', '2', '3'].indexOf(e.key);
        if (i >= 0 && i < estadoTarjeta.numOpciones) { e.preventDefault(); seleccionarOpcion(i); }
      } else if (fase === 'confianza') {
        const nivel = TECLA_A_NIVEL[e.key];
        if (nivel) { e.preventDefault(); calificar(nivel); }
        else if ((e.key === ' ' || e.key === 'Enter') && estadoTarjeta.nivelSugerido) { e.preventDefault(); calificar(estadoTarjeta.nivelSugerido); }
      } else if (fase === 'resumen-bloque' && e.key === 'Enter') {
        const boton = el('btnContinuarBloque');
        if (boton) { e.preventDefault(); continuarBloque(boton); }
      } else if (fase === 'final' && e.key === 'Enter') {
        window.location.href = 'index.html';
      }
    });

    /* ---------- Arranque ---------- */
    /**
     * Prepara los datos y el mazo antes de mostrar la primera tarjeta de repaso.
     * @returns {Promise<void>}
     */
    (async function arrancar() {
      pintarCarga('Cargando tu progreso...');
      try {
        await sincronizacionInicial;
        if (MODO === 'tema') {
          if (!obtenerTemaDGT(TEMA_ID)) {
            pintarAviso('El tema indicado no existe o no está disponible.');
            return;
          }
          pintarCarga('Preparando las preguntas del tema…');
          await asegurarCategoriasDGT();
        } else if (necesitaInicializarMazo()) {
          pintarCarga('Preparando mazo Anki...');
          await inicializarMazoAnkiDesdeTests();
        } else {
          pintarCarga('Buscando tests nuevos...');
          await sincronizarTestsSiToca();
        }
      } catch (err) {
        console.error('Error preparando el mazo:', err);
        pintarAviso(MODO === 'tema'
          ? 'No se pudieron preparar las preguntas de este tema. Comprueba tu conexión y que los tests estén en <code>data/</code>.'
          : 'No se pudo preparar el mazo Anki. Comprueba tu conexión y que los tests estén en <code>data/</code>.');
        return;
      }

      const estado = obtenerColaRepasoHoy();
      if (!estado.totalMazo) {
        pintarAviso('No se encontró ningún test con respuestas en <code>data/</code>, así que el mazo está vacío.');
        return;
      }

      sesion = nuevaSesionRepaso();
      const colaInicial = MODO === 'falladas'
        ? Object.entries(obtenerTarjetas())
          .filter(([, tarjeta]) => Number(tarjeta.fallos) > 0)
          .map(([clave, tarjeta]) => ({ clave, ...tarjeta }))
          .sort((a, b) => Number(b.fallos) - Number(a.fallos))
        : MODO === 'tema'
          ? obtenerColaPorTema(TEMA_ID)
        : estado.colaHoy;
      if (!colaInicial.length) { mostrarFinal(); return; }

      sesion.siguientes = colaInicial.map((t) => t.clave);
      sesion.total = sesion.siguientes.length;
      pintarCarga(`Cargando las primeras ${Math.min(TAMANO_BLOQUE_REPASO, sesion.total)} preguntas...`);
      await cargarSiguienteBloquePreguntas();
      mostrarTarjeta();
    })();
  }

  return iniciarRepaso;
}
