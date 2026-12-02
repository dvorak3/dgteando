/**
 * @module
 * @remarks
 * Controla la carga, representación y corrección de los tests y del repaso Anki.
 * Importa explícitamente de storage.js la persistencia, la cola de correcciones y las operaciones del mazo.
 * La interfaz que controla está definida en test.html.
 */

import {
  calificarTarjetaAnki,
  asegurarCategoriasDGT,
  categoriaDePregunta,
  claveTarjeta,
  cargarDatosTest,
  guardarFlagPregunta,
  guardarResultadoTest,
  hoyISO,
  inicializarMazoAnkiDesdeTests,
  necesitaInicializarMazo,
  obtenerCategoriasDebiles,
  obtenerColaRepasoHoy,
  obtenerColaPorTema,
  obtenerConfigAnki,
  obtenerParchePregunta,
  obtenerParchesPreguntas,
  obtenerProgreso,
  obtenerTarjetas,
  preguntasDeDatosTest,
  previsualizarIntervalosTarjeta,
  registrarActividadRepasoInteligente,
  sincronizarDesdeNube,
  sincronizarFlagsSesion,
  sincronizarTestsSiToca,
  sumarDiasISO,
  esperarGuardadoProgreso,
  ultimaSincronizacionOk
} from './storage.js';
import { obtenerTemaDGT } from './categorias.js';
import { el, escaparHTML, prefiereMovimientoReducido } from './ui/comun/dom.js';
import { barajarEnSitio } from './motor/azar.js';
import { calcularMediana, calcularReferencia } from './motor/examen.js';
import { aplicarParcheAPregunta, aplicarParchesATest, normalizarImagen } from './motor/parches.js';
import { etiquetaIntervalo, fechaCortaISO, fmtSeg } from './ui/comun/formato.js';
import { DURACION_EXAMEN_SEGUNDOS, UMBRAL_AVISO_TIEMPO_SEGUNDOS, PUESTOS_REENCOLAR, TAMANO_BLOQUE_REPASO, TOPE_TIEMPO_SEG } from './datos/config-repaso.js';
import { letras, NIVELES, TECLA_A_NIVEL, MS_SALIDA, SVG_ATTRS, ICONO_CHECK, ICONO_BANDERA, ICONO_ASPA } from './ui/test/presentacion.js';
import { botonHTML, crearMarkupCarga, plantillaFinal, plantillaResultado, plantillaResumenBloque, plantillaTarjeta } from './ui/test/plantillas.js';
import { crearTemporizadorExamen } from './ui/test/temporizador.js';
import { crearModalCorreccion } from './ui/correccion/modal-correccion.js';
import { nuevoEstadoTarjeta } from './datos/estado-tarjeta.js';
import { nuevaSesionRepaso } from './datos/sesion-repaso.js';
import { crearRepaso } from './ui/test/repaso.js';

/**
 * Pregunta normalizada que consume el motor, tanto desde los JSON como desde los parches locales.
 * @typedef {Object} PreguntaTest
 * @property {string} texto Enunciado que se muestra.
 * @property {string[]} opciones Respuestas posibles, en su orden original.
 * @property {number} [correcta] Índice de la respuesta correcta; puede faltar en datos incompletos.
 * @property {string} [explicacion] Explicación de la respuesta.
 * @property {string} [imagen] Ruta de la imagen asociada.
 * @property {string} [id] Identificador persistente, presente en preguntas añadidas.
 * @property {string} [categoria] Categoría explícita de la pregunta.
 */

/**
 * Parche validado que actualiza una pregunta existente o añade una al final del test.
 * @typedef {Object} ParchePreguntaTest
 * @property {number} testId Número del test.
 * @property {number} preguntaIdx Índice de la pregunta, empezando en cero.
 * @property {string} enunciado Enunciado corregido.
 * @property {string[]} opciones Opciones corregidas.
 * @property {number} correcta Índice de la opción correcta.
 * @property {boolean} esNueva Indica si el parche añade una pregunta.
 * @property {string} [explicacion] Explicación corregida.
 * @property {string} [nota] Motivo opcional del reporte.
 * @property {string} [imagen] URL o ruta de la imagen.
 * @property {string} [imagenStoragePath] Ruta de la imagen en Supabase Storage.
 * @property {boolean} [sincronizado] Indica si se envió a Supabase.
 */

/**
 * Contexto de apertura y callbacks del modal de corrección.
 * @typedef {Object} ContextoCorreccion
 * @property {number} testId Número del test.
 * @property {number} preguntaIdx Índice de la pregunta, empezando en cero.
 * @property {PreguntaTest} [pregunta] Pregunta existente; si falta y esNueva es true, se crea una.
 * @property {boolean} [esNueva] Indica que la operación añade o edita una pregunta añadida.
 * @property {() => void} [alAbrir] Callback al abrir el modal.
 * @property {(parche: ParchePreguntaTest, resultado: Object) => void} [alGuardar] Callback tras guardar.
 * @property {() => void} [alCerrar] Callback al cerrar el modal.
 */

(function () {
  const params = new URLSearchParams(window.location.search);
  const modoParam = params.get('modo');
  const MODO = ['estudio', 'repaso', 'falladas', 'tema'].includes(modoParam) ? modoParam : 'examen';
  const TEMA_ID = params.get('tema');
  const BANDERA_VISIBLE = ['repaso', 'falladas', 'tema'].includes(modoParam);

  /** @type {PreguntaTest[]} Preguntas cargadas para el test tradicional actual. */
  let PREGUNTAS = [];
  let BANDERA_TEST_VISIBLE = false;
  /** @type {?number} Identificador del test abierto, también expuesto para la interfaz. */
  window.TEST_ID = null;

  const lblModo = document.getElementById('lblModo');
  if (lblModo) {
    const tema = MODO === 'tema' ? obtenerTemaDGT(TEMA_ID) : null;
    lblModo.textContent = tema ? `Tema: ${tema.titulo}` : MODO === 'estudio' ? 'Modo estudio' : MODO === 'falladas' ? 'Preguntas falladas' : MODO === 'repaso' ? 'Repaso' : MODO === 'tema' ? 'Modo por tema' : 'Modo examen';
  }

  const form = document.getElementById('formTest');
  const contenedor = document.getElementById('preguntasContainer');
  const testCargaInicial = document.getElementById('testCargaInicial');
  const aviso = document.getElementById('avisoTest');
  const tituloNum = document.getElementById('testNum');
  const btnCorregir = document.getElementById('btnCorregir');
  const temporizadorExamen = document.getElementById('temporizadorExamen');
  const temporizadorExamenValor = document.getElementById('temporizadorExamenValor');
  const avisoRespuestasIncompletas = document.getElementById('avisoRespuestasIncompletas');
  const cabeceraTest = document.querySelector('.test-title-row');
  const btnVolverCabecera = document.getElementById('btnVolverCabecera');
  const btnAnadirPregunta = document.getElementById('btnAnadirPregunta');
  const btnVolver = document.getElementById('btnVolver');
  const estadoGuardado = document.getElementById('estadoGuardado');
  const temporizador = crearTemporizadorExamen({
    contenedor: temporizadorExamen,
    valor: temporizadorExamenValor,
    duracionSegundos: DURACION_EXAMEN_SEGUNDOS,
    umbralAvisoSegundos: UMBRAL_AVISO_TIEMPO_SEGUNDOS,
    alAgotarse: () => { void corregirTest({ porTiempo: true }); }
  });

  if (cabeceraTest) {
    let estaSticky = false;
    const actualizarEstadoSticky = () => {
      const top = cabeceraTest.getBoundingClientRect().top;
      // El margen asimétrico evita parpadeos por redondeo en el borde sticky.
      const sticky = top <= (estaSticky ? 4 : 1);
      if (sticky === estaSticky) return;
      estaSticky = sticky;
      cabeceraTest.classList.toggle('is-sticky', sticky);
    };
    window.addEventListener('scroll', actualizarEstadoSticky, { passive: true });
    actualizarEstadoSticky();
  }

  form.addEventListener('submit', (event) => event.preventDefault());
  if (btnCorregir) btnCorregir.addEventListener('click', () => corregirTest());
  contenedor.addEventListener('change', (event) => {
    if (MODO !== 'examen' || !event.target.matches('input[type="radio"]')) return;
    if (obtenerPreguntasSinResponder().length === 0 && avisoRespuestasIncompletas) {
      avisoRespuestasIncompletas.hidden = true;
    }
  });

  // Sincroniza con la nube en segundo plano nada más abrir: así el guardado parte del progreso
  // más reciente (evita pisar el historial de otro dispositivo si se abre el test directamente).
  /** @type {Promise<*>} Sincronización inicial del progreso; null si la sincronización no está disponible. */
  const sincronizacionInicial = (typeof sincronizarDesdeNube === 'function')
    ? sincronizarDesdeNube().catch((e) => { console.error(e); return null; })
    : Promise.resolve(null);

  window.addEventListener('beforeunload', () => {
    temporizador.detener();
    sincronizarFlagsSesion({ keepalive: true }).catch((err) => {
      console.error('Error enviando correcciones al cerrar la página:', err);
    });
  });

  if (btnVolver) {
    btnVolver.addEventListener('click', async (event) => {
      if (btnVolver.dataset.sincronizando === 'true') {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      temporizador.detener();
      btnVolver.dataset.sincronizando = 'true';
      btnVolver.setAttribute('aria-disabled', 'true');
      try {
        const guardadoPreguntaPendiente = modalCorreccion.promesaGuardado();
        if (guardadoPreguntaPendiente) await guardadoPreguntaPendiente;
        const [flags, progresoOk] = await Promise.all([
          sincronizarFlagsSesion(),
          esperarGuardadoProgreso()
        ]);
        if (!flags.ok) throw new Error('Supabase no confirmó el envío de las correcciones.');
        if (!progresoOk) throw new Error('El progreso pendiente no se pudo guardar en la nube.');
        window.location.assign(btnVolver.href);
      } catch (err) {
        console.error('No se pudieron sincronizar las correcciones antes de salir:', err);
        btnVolver.dataset.sincronizando = 'false';
        btnVolver.removeAttribute('aria-disabled');
        mostrarEstadoGuardado('aviso',
          'No se pudieron enviar las preguntas a la nube. Siguen guardadas en este dispositivo; vuelve a pulsar el botón de regreso para reintentar.' +
          mensajeErrorSincronizacion(err));
      }
    });
  }

  if (btnVolverCabecera && btnVolver) {
    btnVolverCabecera.addEventListener('click', (event) => {
      event.preventDefault();
      btnVolver.click();
    });
  }

  /* ================= AVISOS ================= */
  /**
   * Oculta el formulario y muestra un aviso bloqueante de carga o configuración.
   * @param {string} html Contenido HTML del aviso.
   * @returns {void}
   */
  function mostrarAviso(html) {
    document.documentElement.classList.remove('modo-test-inicializando');
    if (testCargaInicial) testCargaInicial.hidden = true;
    form.hidden = true;
    form.style.display = 'none';
    aviso.style.cssText = 'display:block;padding:18px 20px;margin:24px 0;border-radius:var(--radius-2xl);' +
      'background:var(--aviso-fondo);border:1px solid var(--aviso-fondo);color:var(--aviso);line-height:1.5;';
    aviso.innerHTML = html + '<p style="margin:12px 0 0;"><a href="index.html">← Volver a la lista de tests</a></p>';
  }

  /**
   * Muestra el formulario cuando el test está listo.
   * @returns {void}
   */
  function mostrarTestCargado() {
    form.hidden = false;
    if (testCargaInicial) testCargaInicial.hidden = true;
    document.documentElement.classList.remove('modo-test-inicializando');
  }

  /**
   * Actualiza el estado accesible de guardado del test.
   * @param {'guardando'|'ok'|'aviso'} tipo Estado visual.
   * @param {string} texto Mensaje que se mostrará.
   * @returns {void}
   */
  function mostrarEstadoGuardado(tipo, texto) {
    const colores = {
      guardando: 'var(--texto-secundario)',
      ok: 'var(--primario)',
      aviso: 'var(--aviso)'
    };
    estadoGuardado.style.cssText = `margin-top:12px;font-size:var(--text-base);font-weight:var(--weight-semibold);color:${colores[tipo] || 'var(--texto-secundario)'};`;
    estadoGuardado.textContent = texto;
  }

  /**
   * Convierte un error de sincronización en un detalle corto para la interfaz.
   * @param {*} err Error original.
   * @returns {string} Sufijo legible, vacío si no hay mensaje.
   */
  function mensajeErrorSincronizacion(err) {
    const detalle = err && typeof err.message === 'string' ? err.message.trim() : '';
    return detalle ? ` (${detalle.slice(0, 240)})` : '';
  }

  /* ================= PARCHES DE PREGUNTAS ================= */
  /**
   * Obtiene los parches persistidos y los aplica a los datos del test.
   * @param {number} testId Identificador del test cargado.
   * @param {Object|PreguntaTest[]} data Datos originales del test.
   * @returns {Object|PreguntaTest[]} Los mismos datos, con parches aplicables incorporados.
   */
  function aplicarParchesLocalesAlTest(testId, data) {
    if (typeof obtenerParchePregunta !== 'function') return data;
    if (!preguntasDeDatosTest(data)) return data;
    return aplicarParchesATest(testId, data, obtenerParchesPreguntas());
  }

  /* ================= MODAL DE CORRECCIÓN ================= */
  const modalCorreccion = crearModalCorreccion({
    guardarFlagPregunta,
    obtenerParchePregunta,
    normalizarImagen
  });

  /* ================= PARÁMETROS DE URL ================= */
  /**
   * Lee y valida el parámetro id de la URL.
   * @returns {?number} ID positivo del test o null si falta o no es válido.
   */
  function obtenerIdTest() {
    const raw = (params.get('id') || '').trim();
    if (!/^\d{1,3}$/.test(raw)) return null;
    const n = parseInt(raw, 10);
    return n >= 1 ? n : null;
  }

  // Usa cargarDatosTest (storage.js): prueba data/test_070.json y luego data/test_70.json
  /**
   * Carga el JSON de un test mediante el cargador compartido de storage.js.
   * @param {number} n ID numérico del test.
   * @returns {Promise<Object|PreguntaTest[]>} Datos del test.
   * @throws {Error} Si el archivo no existe o no puede cargarse.
   */
  async function cargarJSONTest(n) {
    const data = await cargarDatosTest(n);
    if (!data) throw new Error(`No se pudo cargar data/test_${String(n).padStart(3, '0')}.json`);
    return data;
  }

  /* ================= RENDER (modos examen / estudio) ================= */
  /**
   * Construye y monta todas las tarjetas del test tradicional.
   * @returns {void}
   */
  function renderPreguntas() {
    contenedor.innerHTML = '';

    PREGUNTAS.forEach((preg, idx) => {
      contenedor.appendChild(crearTarjetaPregunta(preg, idx));
    });

    if (MODO === 'examen') temporizador.iniciar();
  }

  /**
   * Crea el DOM de una tarjeta, sus opciones, imagen y controles de corrección.
   * @param {PreguntaTest} preg Datos de la pregunta.
   * @param {number} idx Índice de la pregunta, empezando en cero.
   * @returns {HTMLElement} Artículo listo para insertar en el documento.
   */
  function crearTarjetaPregunta(preg, idx) {
    const imagenSrc = normalizarImagen(preg.imagen);
    const tieneImg = Boolean(imagenSrc);
    const article = document.createElement('article');
    article.className = `pregunta-item ${tieneImg ? 'con-imagen' : 'sin-imagen'}`;
    article.id = `pregunta-${idx}`;

    const opcionesHTML = preg.opciones.map((textoOp, opIdx) => `
      <label class="opcion opcion--test" id="lbl-${idx}-${opIdx}">
        <input type="radio" name="p_${idx}" value="${opIdx}">
        <span><span class="opcion-letra">${letras[opIdx]})</span> ${escaparHTML(textoOp)}</span>
      </label>
    `).join('');

    const imagenHTML = tieneImg
      ? `<div class="pregunta-media"><img src="${imagenSrc}" alt="Imagen pregunta ${idx + 1}"></div>`
      : '';
    const parche = BANDERA_TEST_VISIBLE && typeof obtenerParchePregunta === 'function'
      ? obtenerParchePregunta(window.TEST_ID, idx)
      : null;
    const banderaHTML = BANDERA_TEST_VISIBLE
      ? `<button type="button" class="btn-bandera btn-bandera-test${parche ? ' corregida' : ''}" data-pregunta-idx="${idx}" title="${parche ? 'Editar corrección guardada' : 'Reportar o corregir esta pregunta'}" aria-label="Reportar o corregir pregunta ${idx + 1}">${ICONO_BANDERA}</button>`
      : '';
    article.innerHTML = `
      ${banderaHTML}
      ${imagenHTML}
      <div class="pregunta-cuerpo">
        <div class="pregunta-enunciado">
          <span class="p-num">${idx + 1}.</span> ${escaparHTML(preg.texto)}
        </div>
        <div class="opciones-lista">
          ${opcionesHTML}
        </div>
      </div>
    `;

    if (MODO === 'estudio') {
      article.querySelectorAll('input[type="radio"]').forEach((radio) => {
        radio.addEventListener('change', (event) => {
          marcarCorreccionPregunta(idx, Number(event.target.value));
          article.querySelectorAll('input[type="radio"]').forEach((opcion) => {
            opcion.disabled = true;
          });
        });
      });
    }

    return article;
  }

  /**
   * Abre la edición de una pregunta del test tradicional y repinta la tarjeta al guardar.
   * @param {number} preguntaIdx Índice de la pregunta, empezando en cero.
   * @returns {void}
   */
  function abrirCorreccionTest(preguntaIdx) {
    const pregunta = PREGUNTAS[preguntaIdx];
    if (!BANDERA_TEST_VISIBLE || !pregunta) return;

    const tarjeta = document.getElementById(`pregunta-${preguntaIdx}`);
    modalCorreccion.abrir({
      testId: Number(window.TEST_ID),
      preguntaIdx,
      pregunta,
      alGuardar: (parche) => {
        const seleccionada = tarjeta.querySelector(`input[name="p_${preguntaIdx}"]:checked`);
        const respuesta = seleccionada ? Number(seleccionada.value) : null;
        const estabanBloqueadas = tarjeta.querySelector('input[type="radio"]')?.disabled === true;
        aplicarParcheAPregunta(pregunta, parche);
        const actualizada = crearTarjetaPregunta(pregunta, preguntaIdx);

        actualizada.querySelectorAll('input[type="radio"]').forEach((radio) => {
          radio.disabled = estabanBloqueadas;
          if (respuesta !== null && Number(radio.value) === respuesta) radio.checked = true;
        });
        tarjeta.replaceWith(actualizada);
        if (respuesta !== null && MODO === 'estudio') {
          marcarCorreccionPregunta(preguntaIdx, respuesta);
        }
      },
      alCerrar: () => {
        const boton = document.querySelector(`#pregunta-${preguntaIdx} .btn-bandera-test`);
        if (boton) boton.focus();
      }
    });
  }

  /**
   * Abre el modal para añadir una pregunta al final o editar la última pregunta local nueva.
   * @returns {void}
   */
  function abrirAltaPregunta() {
    if (!btnAnadirPregunta || !window.TEST_ID) return;
    const ultima = PREGUNTAS[PREGUNTAS.length - 1];
    if (ultima && ultima._localNueva) {
      modalCorreccion.abrir({
        testId: Number(window.TEST_ID),
        preguntaIdx: PREGUNTAS.length - 1,
        pregunta: ultima,
        esNueva: true,
        alGuardar: (parche) => {
          aplicarParcheAPregunta(ultima, parche);
          const tarjeta = document.getElementById(`pregunta-${PREGUNTAS.length - 1}`);
          const actualizada = crearTarjetaPregunta(ultima, PREGUNTAS.length - 1);
          if (tarjeta) tarjeta.replaceWith(actualizada);
        }
      });
      return;
    }

    modalCorreccion.abrir({
      testId: Number(window.TEST_ID),
      preguntaIdx: PREGUNTAS.length,
      esNueva: true,
      alGuardar: (parche) => {
        const nueva = {
          id: claveTarjeta(window.TEST_ID, PREGUNTAS.length),
          texto: parche.enunciado,
          opciones: parche.opciones.slice(),
          correcta: parche.correcta,
          corregida: true,
          _localNueva: true
        };
        if (parche.explicacion) nueva.explicacion = parche.explicacion;
        if (parche.imagen) nueva.imagen = parche.imagen;
        if (parche.imagenStoragePath) nueva._imagenStoragePath = parche.imagenStoragePath;
        PREGUNTAS.push(nueva);
        contenedor.appendChild(crearTarjetaPregunta(nueva, PREGUNTAS.length - 1));
        if (corrigiendo) {
          corrigiendo = false;
          if (btnCorregir) btnCorregir.disabled = false;
          contenedor.querySelectorAll('input[type="radio"]').forEach((radio) => { radio.disabled = false; });
          const resultado = document.getElementById('resultadoPanel');
          if (resultado) {
            resultado.style.display = 'none';
            resultado.innerHTML = '';
          }
          estadoGuardado.textContent = '';
          const btnVolver = document.getElementById('btnVolver');
          if (btnVolver) btnVolver.style.display = 'none';
        }
      }
    });
  }

  if (btnAnadirPregunta) {
    btnAnadirPregunta.addEventListener('click', abrirAltaPregunta);
  }

  contenedor.addEventListener('click', (event) => {
    const boton = event.target.closest && event.target.closest('.btn-bandera-test');
    if (!boton) return;
    event.preventDefault();
    abrirCorreccionTest(Number(boton.dataset.preguntaIdx));
  });

  /**
   * Actualiza el feedback visual de la respuesta en modo estudio o tras corregir el test.
   * @param {number} idx Índice de la pregunta, empezando en cero.
   * @param {number} seleccion Índice de la opción seleccionada; -1 indica pregunta sin responder.
   * @returns {void}
   */
  function marcarCorreccionPregunta(idx, seleccion) {
    const correcta = PREGUNTAS[idx].correcta;
    if (typeof correcta !== 'number') return; // JSON sin respuesta correcta conocida
    PREGUNTAS[idx].opciones.forEach((_, opIdx) => {
      const lbl = document.getElementById(`lbl-${idx}-${opIdx}`);
      lbl.classList.remove('opcion--correcta', 'opcion--fallo');
      if (opIdx === correcta) {
        lbl.classList.add('opcion--correcta');
      } else if (seleccion === opIdx && seleccion !== correcta) {
        lbl.classList.add('opcion--fallo');
      }
    });
  }

  /* ================= CORRECCIÓN + GUARDADO ================= */
  let corrigiendo = false;
  /**
   * Devuelve los índices de las preguntas de examen que aún no tienen respuesta.
   * @returns {number[]}
   */
  function obtenerPreguntasSinResponder() {
    return PREGUNTAS.reduce((indices, _pregunta, idx) => {
      if (!document.querySelector(`input[name="p_${idx}"]:checked`)) indices.push(idx);
      return indices;
    }, []);
  }

  /**
   * Corrige el intento tradicional, guarda su resultado y sincroniza los flags de sesión.
   * @returns {Promise<void>}
   * @mermaid
   * ```mermaid
   * flowchart TD
   *   A[Enviar respuestas] --> B[Calcular aciertos y fallos]
   *   B --> C[Guardar resultado local y remoto]
   *   C --> D[Sincronizar flags pendientes]
   *   D --> E[Mostrar estado final]
   * ```
   */
  async function corregirTest({ porTiempo = false } = {}) {
    if (corrigiendo || !PREGUNTAS.length) return;
    const pendientes = MODO === 'examen' ? obtenerPreguntasSinResponder() : [];
    if (!porTiempo && pendientes.length) {
      if (avisoRespuestasIncompletas) {
        const aviso = pendientes.length === 1
          ? 'Responde la pregunta pendiente'
          : `Responde las ${pendientes.length} preguntas pendientes`;
        avisoRespuestasIncompletas.textContent = `${aviso} antes de corregir el examen.`;
        avisoRespuestasIncompletas.hidden = false;
      }
      document.getElementById(`pregunta-${pendientes[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    corrigiendo = true;
    temporizador.detener();
    if (avisoRespuestasIncompletas) avisoRespuestasIncompletas.hidden = true;
    if (btnCorregir) btnCorregir.disabled = true;

    let aciertos = 0;
    const indicesFallados = []; // pasan al mazo Anki como "again"

    PREGUNTAS.forEach((preg, idx) => {
      const seleccionado = document.querySelector(`input[name="p_${idx}"]:checked`);
      const valor = seleccionado ? Number(seleccionado.value) : -1;
      if (valor === preg.correcta) {
        aciertos++;
      } else if (typeof preg.correcta === 'number') {
        indicesFallados.push(idx);
      }
      marcarCorreccionPregunta(idx, valor);
    });

    // Bloquear radios tras corregir
    contenedor.querySelectorAll('input[type="radio"]').forEach(r => r.disabled = true);

    const total = PREGUNTAS.length;
    const fallos = total - aciertos; // las preguntas sin responder cuentan como fallo
    const esApto = fallos <= 3;

    const panel = document.getElementById('resultadoPanel');
    panel.className = `resultado-panel ${esApto ? 'apto' : 'no-apto'}`;
    panel.style.display = 'block';
    panel.innerHTML = `
      <strong>${esApto ? '¡APTO!' : 'NO APTO'}</strong> —
      Aciertos: <strong>${aciertos}</strong> / ${total} |
      Fallos: <strong>${fallos}</strong>
      <span id="infoIntentos"></span>
    `;
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // Mientras se guarda, el botón de volver permanece oculto para no perder el intento
    const btnVolver = document.getElementById('btnVolver');
    if (btnVolver) btnVolver.style.display = 'none';

    const sinRespuestas = PREGUNTAS.every(p => typeof p.correcta !== 'number');
    if (sinRespuestas) {
      let falloFlags = false;
      let errorFlags = '';
      try {
        await sincronizarFlagsSesion();
      } catch (err) {
        console.error('Error sincronizando correcciones al terminar el test:', err);
        falloFlags = true;
        errorFlags = mensajeErrorSincronizacion(err);
      }
      mostrarEstadoGuardado('aviso',
        'Este test no tiene respuestas correctas en su JSON: no se ha guardado el resultado.' +
        (falloFlags ? ` Las correcciones siguen guardadas en este dispositivo, pero no se pudieron enviar.${errorFlags}` : ''));
      if (btnVolver) btnVolver.style.display = 'inline-flex';
      return;
    }

    mostrarEstadoGuardado('guardando', 'Guardando progreso...');

    let guardadoNube = true;
    let falloSincronizacionFlags = false;
    let correccionesEnviadas = 0;
    let errorSincronizacionFlags = '';
    try {
      await sincronizacionInicial;                       // parte del progreso más reciente de la nube
      const clave = `test_${String(window.TEST_ID).padStart(3, '0')}`;  // misma clave que usa index.js
      const resultado = await guardarResultadoTest(clave, aciertos, fallos, total, indicesFallados, PREGUNTAS);
      if (resultado === false) guardadoNube = false;     // storage.js devuelve false si Supabase falló

      const guardado = obtenerProgreso()[clave];
      const info = document.getElementById('infoIntentos');
      if (info && guardado) info.innerHTML = ` | Veces realizado: <strong>${guardado.intentos}</strong>`;
    } catch (err) {
      console.error('Error guardando el resultado:', err);
      guardadoNube = false;
    }

    try {
      const resultadoFlags = await sincronizarFlagsSesion();
      falloSincronizacionFlags = !resultadoFlags.ok;
      correccionesEnviadas = resultadoFlags.enviados || 0;
    } catch (err) {
      console.error('Error sincronizando correcciones al terminar el test:', err);
      falloSincronizacionFlags = true;
      errorSincronizacionFlags = mensajeErrorSincronizacion(err);
    }

    const nFallos = indicesFallados.length;
    const notaRepaso = nFallos
      ? ` · ${nFallos} ${nFallos === 1 ? 'fallo añadido' : 'fallos añadidos'} al repaso Anki`
      : '';

    const mensajesEstado = [
      guardadoNube
        ? '✓ Progreso guardado en la nube'
        : 'No se pudo confirmar el guardado del resultado en la nube; sigue guardado en este dispositivo.',
      correccionesEnviadas
        ? `${correccionesEnviadas} ${correccionesEnviadas === 1 ? 'corrección enviada' : 'correcciones enviadas'}`
        : '',
      falloSincronizacionFlags
        ? `No se pudieron enviar algunas correcciones; siguen guardadas en este dispositivo.${errorSincronizacionFlags}`
        : '',
      notaRepaso
    ].filter(Boolean);
    mostrarEstadoGuardado(
      guardadoNube && !falloSincronizacionFlags ? 'ok' : 'aviso',
      mensajesEstado.join(' · ')
    );

    if (btnVolver) btnVolver.style.display = 'inline-flex';
  }

  const iniciarRepaso = crearRepaso({
    MODO, TEMA_ID, BANDERA_VISIBLE, form, aplicarParchesLocalesAlTest,
    sincronizacionInicial, mensajeErrorSincronizacion, modalCorreccion,
    asegurarCategoriasDGT, calificarTarjetaAnki, cargarDatosTest,
    obtenerTarjetas, preguntasDeDatosTest, obtenerConfigAnki,
    categoriaDePregunta, obtenerParchePregunta, previsualizarIntervalosTarjeta,
    hoyISO, sumarDiasISO, registrarActividadRepasoInteligente,
    getUltimaSincronizacionOk: () => ultimaSincronizacionOk,
    esperarGuardadoProgreso, sincronizarFlagsSesion, obtenerColaRepasoHoy,
    obtenerCategoriasDebiles, necesitaInicializarMazo, inicializarMazoAnkiDesdeTests,
    sincronizarTestsSiToca, obtenerColaPorTema, obtenerTemaDGT,
    calcularMediana, calcularReferencia, barajarEnSitio, aplicarParcheAPregunta,
    normalizarImagen
  });
  /* ================= ARRANQUE ================= */
  /**
   * Selecciona el modo de ejecución y carga el test tradicional cuando corresponda.
   * @returns {Promise<void>}
   */
  (async function iniciar() {
    if (MODO === 'repaso' || MODO === 'falladas' || MODO === 'tema') {
      iniciarRepaso();
      return;
    }

    const n = obtenerIdTest();
    if (n === null) {
      document.title = 'Test · dgt-eando';
      if (tituloNum) tituloNum.textContent = '';
      mostrarAviso('<strong>No se ha indicado qué test abrir.</strong><br>' +
        'Falta el parámetro <code>id</code> en la URL (por ejemplo <code>test.html?id=070&amp;modo=examen</code>).');
      return;
    }

    window.TEST_ID = n;
    document.title = `Test nº ${n}`;
    if (tituloNum) tituloNum.textContent = `nº ${n}`;

    try {
      const data = await cargarJSONTest(n);
      await sincronizacionInicial;
      aplicarParchesLocalesAlTest(n, data);
      PREGUNTAS = preguntasDeDatosTest(data) || [];
      if (!PREGUNTAS.length) throw new Error('El JSON no contiene preguntas');
      BANDERA_TEST_VISIBLE = PREGUNTAS.length >= 29;
      if (btnAnadirPregunta) btnAnadirPregunta.hidden = false;
      renderPreguntas();
      mostrarTestCargado();
    } catch (err) {
      console.error('Error cargando el test:', err);
      mostrarAviso(`<strong>No se pudo cargar el test nº ${n}.</strong><br>` +
        'Comprueba que existe el archivo <code>data/test_' + String(n).padStart(3, '0') + '.json</code> ' +
        '(o <code>data/test_' + n + '.json</code>).');
    }
  })();
})();
