/**
 * @module
 * @remarks
 * Controla la carga, representación y corrección de los tests y del repaso Anki.
 * Importa explícitamente de sus módulos de origen la persistencia, la cola de correcciones y las operaciones del mazo.
 * La interfaz que controla está definida en test.html.
 */

import { obtenerProgreso, esperarGuardadoProgreso, ultimaSincronizacionOk } from './infra/almacen-local.js';
import { cargarDatosTest } from './infra/tests-remotos.js';
import { obtenerParchesPreguntas, obtenerParchePregunta, sincronizarDesdeNube } from './servicios/parches.js';
import {
  guardarResultadoTest,
  actualizarResultadoTest,
  obtenerConfigAnki,
  registrarActividadRepasoInteligente
} from './servicios/progreso.js';
import { guardarFlagPregunta, sincronizarFlagsSesion } from './servicios/flags.js';
import {
  asegurarCategoriasDGT,
  categoriaDePregunta,
  inicializarMazoAnkiDesdeTests,
  necesitaInicializarMazo,
  obtenerTarjetas,
  sincronizarTestsSiToca
} from './servicios/mazo.js';
import {
  calificarTarjetaAnki,
  obtenerCategoriasDebiles,
  obtenerColaRepasoHoy,
  obtenerColaPorTema,
  previsualizarIntervalosTarjeta
} from './servicios/revision.js';
import { claveTarjeta } from './datos/tarjeta.js';
import { preguntasDeDatosTest } from './datos/pregunta.js';
import { hoyISO, sumarDiasISO } from './motor/fechas.js';
import { obtenerTemaDGT } from './motor/categorias.js';
import { barajarEnSitio } from './motor/azar.js';
import { calcularMediana, calcularReferencia } from './motor/examen.js';
import { aplicarParcheAPregunta, aplicarParchesATest, normalizarImagen } from './motor/parches.js';
import { DURACION_EXAMEN_SEGUNDOS, UMBRAL_AVISO_TIEMPO_SEGUNDOS } from './datos/config-repaso.js';
import { crearTemporizadorExamen } from './ui/test/temporizador.js';
import { crearExamen } from './ui/test/examen.js';
import { crearModalCorreccion } from './ui/correccion/modal-correccion.js';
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
  /** @type {(opciones?: {porTiempo?: boolean}) => Promise<void>} */
  let corregirTestAlAgotarse = () => {
    throw new Error('La corrección del examen aún no está disponible.');
  };
  const temporizador = crearTemporizadorExamen({
    contenedor: temporizadorExamen,
    valor: temporizadorExamenValor,
    duracionSegundos: DURACION_EXAMEN_SEGUNDOS,
    umbralAvisoSegundos: UMBRAL_AVISO_TIEMPO_SEGUNDOS,
    alAgotarse: () => { void corregirTestAlAgotarse({ porTiempo: true }); }
  });

  let estaSticky = false;
  function actualizarEstadoSticky() {
    if (!cabeceraTest) return;
    const top = cabeceraTest.getBoundingClientRect().top;
    // El margen asimétrico evita parpadeos por redondeo en el borde sticky.
    const sticky = top <= (estaSticky ? 4 : 1);
    if (sticky === estaSticky) return;
    estaSticky = sticky;
    cabeceraTest.classList.toggle('is-sticky', sticky);
  }

  if (cabeceraTest) {
    window.addEventListener('scroll', actualizarEstadoSticky, { passive: true });
  }

  form.addEventListener('submit', (event) => event.preventDefault());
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
    actualizarEstadoSticky();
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
    actualizarEstadoSticky();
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

  // Usa el cargador compartido: prueba data/test_070.json y luego data/test_70.json
  /**
   * Carga el JSON de un test mediante el cargador compartido.
   * @param {number} n ID numérico del test.
   * @returns {Promise<Object|PreguntaTest[]>} Datos del test.
   * @throws {Error} Si el archivo no existe o no puede cargarse.
   */
  async function cargarJSONTest(n) {
    const data = await cargarDatosTest(n);
    if (!data) throw new Error(`No se pudo cargar data/test_${String(n).padStart(3, '0')}.json`);
    return data;
  }

  const examen = crearExamen({
    MODO, contenedor, btnAnadirPregunta, btnCorregir, avisoRespuestasIncompletas,
    estadoGuardado, temporizador, modalCorreccion, sincronizacionInicial,
    obtenerParchePregunta, normalizarImagen, aplicarParcheAPregunta, claveTarjeta,
    guardarResultadoTest, actualizarResultadoTest, obtenerProgreso, sincronizarFlagsSesion,
    mostrarEstadoGuardado, mensajeErrorSincronizacion, tituloNum, mostrarAviso,
    obtenerIdTest, cargarJSONTest, aplicarParchesLocalesAlTest, preguntasDeDatosTest,
    mostrarTestCargado, registrarCorregirTest: (callback) => {
      corregirTestAlAgotarse = callback;
    }
  });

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

    await examen.iniciarExamen();
  })();
})();
