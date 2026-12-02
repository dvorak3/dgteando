/** @module Coordina transiciones, cargas y persistencia del repaso. */
import { el, prefiereMovimientoReducido } from '../comun/dom.js';
import { fmtSeg } from '../comun/formato.js';
import { nuevaSesionRepaso } from '../../datos/sesion-repaso.js';
import { TOPE_TIEMPO_SEG, PUESTOS_REENCOLAR, TAMANO_BLOQUE_REPASO } from '../../datos/config-repaso.js';
import { MS_SALIDA } from './presentacion.js';
import { plantillaFinal, plantillaResumenBloque } from './plantillas.js';
/** Crea las acciones de flujo usadas por los listeners. @param {Object} deps Dependencias. */
export function crearRepasoFlujo(deps) {
  const {
    MODO, TEMA_ID, BANDERA_VISIBLE, sincronizacionInicial, modalCorreccion,
    aplicarParchesLocalesAlTest, asegurarCategoriasDGT, calificarTarjetaAnki, cargarDatosTest,
    obtenerTarjetas, preguntasDeDatosTest, obtenerConfigAnki, registrarActividadRepasoInteligente,
    getUltimaSincronizacionOk, esperarGuardadoProgreso, sincronizarFlagsSesion, obtenerColaRepasoHoy,
    obtenerCategoriasDebiles, necesitaInicializarMazo, inicializarMazoAnkiDesdeTests,
    sincronizarTestsSiToca, obtenerColaPorTema, obtenerTemaDGT, calcularMediana, barajarEnSitio,
    aplicarParcheAPregunta, cont, cacheTests, estadoTarjeta, tiemposSesion, getSesion, setSesion,
    getFase, setFase, vistas
  } = deps;
  const estado = {
    get sesion() { return getSesion(); }, set sesion(valor) { setSesion(valor); },
    get fase() { return getFase(); }, set fase(valor) { setFase(valor); }
  };
  function iniciarCronometro() { estadoTarjeta.inicioTarjeta = performance.now(); }
  function detenerCronometro() {
    if (estadoTarjeta.inicioTarjeta === null) return;
    const seg = Math.min(TOPE_TIEMPO_SEG, (performance.now() - estadoTarjeta.inicioTarjeta) / 1000);
    estadoTarjeta.inicioTarjeta = null; estadoTarjeta.tiempoActual = Math.round(seg * 10) / 10;
  }
  function preguntaDeClave(clave) {
    const t = obtenerTarjetas()[clave];
    if (!t) return null;
    const preguntas = preguntasDeDatosTest(cacheTests.get(t.testId)), p = preguntas ? preguntas[t.preguntaIdx] : null;
    return p && Array.isArray(p.opciones) && typeof p.correcta === 'number' ? p : null;
  }
  async function cargarSiguienteBloquePreguntas() {
    const sesion = estado.sesion, claves = sesion.siguientes.splice(0, TAMANO_BLOQUE_REPASO);
    const tarjetas = obtenerTarjetas();
    const ids = [...new Set(claves.map((clave) => tarjetas[clave].testId))]
      .filter((id) => !cacheTests.has(id));
    await Promise.all(ids.map(async (id) => {
      const data = await cargarDatosTest(id);
      cacheTests.set(id, data ? aplicarParchesLocalesAlTest(id, data) : data);
    }));
    const validas = claves.filter((clave) => preguntaDeClave(clave));
    sesion.total -= claves.length - validas.length; sesion.pendientes.push(...validas);
    return validas.length;
  }

  function mostrarTarjeta() {
    const sesion = estado.sesion;
    if (!sesion.pendientes.length) {
      if (sesion.siguientes.length && sesion.respondidasBloque > 0) mostrarResumenBloque();
      else if (sesion.siguientes.length) {
        cargarSiguienteBloquePreguntas()
          .then((cargadas) => cargadas ? mostrarTarjeta() : mostrarFinal())
          .catch((err) => {
            console.error('Error cargando el siguiente bloque de preguntas:', err);
            vistas.pintarAviso('No se pudieron cargar las siguientes preguntas. Comprueba tu conexión e inténtalo de nuevo.');
          });
      } else mostrarFinal();
      return;
    }
    estadoTarjeta.claveActual = sesion.pendientes[0];
    estadoTarjeta.pregActual = preguntaDeClave(estadoTarjeta.claveActual);
    if (!estadoTarjeta.pregActual) {
      sesion.pendientes.shift();
      sesion.total = Math.max(sesion.hechas, sesion.total - 1);
      mostrarTarjeta();
      return;
    }
    estadoTarjeta.numOpciones = estadoTarjeta.pregActual.opciones.length;
    estado.fase = 'pregunta';
    if (!el('repasoStage')) vistas.montarShell();
    const stage = el('repasoStage'); stage.classList.remove('saliendo');
    vistas.actualizarProgreso(); vistas.pintarCombo(null);
    generarOrdenVisual();
    estadoTarjeta.seleccionVisual = -1;
    vistas.pintarTarjeta(); vistas.actualizarEstadoBandera();
    window.scrollTo(0, 0); iniciarCronometro();
  }
  function generarOrdenVisual() {
    const barajar = typeof obtenerConfigAnki === 'function' && obtenerConfigAnki().barajarOpciones === true;
    estadoTarjeta.ordenVisual = estadoTarjeta.pregActual.opciones.map((_, i) => i);
    if (barajar) barajarEnSitio(estadoTarjeta.ordenVisual);
    estadoTarjeta.correctaVisual = estadoTarjeta.ordenVisual.indexOf(estadoTarjeta.pregActual.correcta);
  }

  function seleccionarOpcion(i) {
    if (estado.fase !== 'pregunta' || i < 0 || i >= estadoTarjeta.numOpciones) return;
    estado.fase = 'confianza';
    detenerCronometro();
    estadoTarjeta.bloqueoHasta = Date.now() + 200; estadoTarjeta.seleccionVisual = i;
    const sesion = estado.sesion;
    const tarjetaAntes = obtenerTarjetas()[estadoTarjeta.claveActual] || {};
    estadoTarjeta.aciertoActual = i === estadoTarjeta.correctaVisual;
    estadoTarjeta.rachaPrevia = sesion.racha; estadoTarjeta.rachaMaxPrevia = sesion.rachaMax;
    estadoTarjeta.tiemposPrevios = tiemposSesion.slice();
    aplicarRacha(estadoTarjeta.aciertoActual, true);
    tiemposSesion.push(estadoTarjeta.tiempoActual);
    estadoTarjeta.primeraVezActual = !sesion.vistas.has(estadoTarjeta.claveActual);
    if (estadoTarjeta.primeraVezActual) {
      sesion.vistas.add(estadoTarjeta.claveActual);
      if (Number(tarjetaAntes.ultimoTiempoSeg) > 0) {
        sesion.comparables.add(estadoTarjeta.claveActual);
        if (estadoTarjeta.aciertoActual && estadoTarjeta.tiempoActual < Number(tarjetaAntes.ultimoTiempoSeg)) {
          sesion.mejoradas.add(estadoTarjeta.claveActual);
        }
      }
    }
    vistas.mostrarResultado(true);
  }
  function aplicarRacha(acierto, animar) {
    const sesion = estado.sesion;
    if (acierto) {
      sesion.racha = estadoTarjeta.rachaPrevia + 1; sesion.rachaMax = Math.max(sesion.rachaMax, sesion.racha);
      vistas.pintarCombo(animar ? 'pop' : null);
    } else {
      sesion.racha = 0;
      vistas.pintarCombo(animar && estadoTarjeta.rachaPrevia > 0 ? 'cae' : null);
    }
  }

  function abrirCorreccionActual() {
    if (!BANDERA_VISIBLE || (estado.fase !== 'pregunta' && estado.fase !== 'confianza') || !estadoTarjeta.pregActual) return;
    const tarjeta = obtenerTarjetas()[estadoTarjeta.claveActual];
    if (!tarjeta) return;
    modalCorreccion.abrir({
      testId: Number(tarjeta.testId), preguntaIdx: Number(tarjeta.preguntaIdx) || 0,
      pregunta: estadoTarjeta.pregActual,
      alAbrir: () => { estadoTarjeta.pausaCorreccion = estado.fase === 'pregunta' && estadoTarjeta.inicioTarjeta !== null ? performance.now() : null; },
      alGuardar: (parche, resultado) => {
        aplicarParcheAPregunta(estadoTarjeta.pregActual, parche);
        repintarTarjetaActual();
        vistas.actualizarEstadoBandera();
        if (resultado && (resultado.nube === 'error' || resultado.progresoEnNube === false)) {
          const avisoNube = el('repasoAvisoNube');
          if (avisoNube) avisoNube.hidden = false;
        }
      },
      alCerrar: () => {
        if (estadoTarjeta.pausaCorreccion !== null && estadoTarjeta.inicioTarjeta !== null) estadoTarjeta.inicioTarjeta += performance.now() - estadoTarjeta.pausaCorreccion;
        estadoTarjeta.pausaCorreccion = null;
      }
    });
  }
  function repintarTarjetaActual() {
    if (!estadoTarjeta.pregActual || (estado.fase !== 'pregunta' && estado.fase !== 'confianza')) return;
    const originalElegida = estado.fase === 'confianza' && estadoTarjeta.seleccionVisual >= 0
      ? estadoTarjeta.ordenVisual[estadoTarjeta.seleccionVisual]
      : -1;
    const cambioNumeroOpciones = estadoTarjeta.numOpciones !== estadoTarjeta.pregActual.opciones.length;
    if (cambioNumeroOpciones) generarOrdenVisual();
    else estadoTarjeta.correctaVisual = estadoTarjeta.ordenVisual.indexOf(estadoTarjeta.pregActual.correcta);
    vistas.pintarTarjeta();
    if (estado.fase !== 'confianza') return;
    if (originalElegida < 0 || originalElegida >= estadoTarjeta.pregActual.opciones.length || !estadoTarjeta.ordenVisual.includes(originalElegida)) {
      deshacerRespuestaActual();
      return;
    }
    estadoTarjeta.seleccionVisual = estadoTarjeta.ordenVisual.indexOf(originalElegida);
    const nuevoAcierto = estadoTarjeta.seleccionVisual === estadoTarjeta.correctaVisual;
    if (nuevoAcierto !== estadoTarjeta.aciertoActual) {
      estadoTarjeta.aciertoActual = nuevoAcierto;
      const sesion = estado.sesion;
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
    vistas.mostrarResultado(false);
  }
  function deshacerRespuestaActual() {
    tiemposSesion.pop();
    const sesion = estado.sesion;
    sesion.racha = estadoTarjeta.rachaPrevia; sesion.rachaMax = estadoTarjeta.rachaMaxPrevia;
    vistas.pintarCombo(null);
    if (estadoTarjeta.primeraVezActual) {
      sesion.vistas.delete(estadoTarjeta.claveActual);
      sesion.comparables.delete(estadoTarjeta.claveActual);
      sesion.mejoradas.delete(estadoTarjeta.claveActual);
    }
    estado.fase = 'pregunta';
    estadoTarjeta.seleccionVisual = -1; estadoTarjeta.nivelSugerido = '';
    estadoTarjeta.aciertoActual = false; estadoTarjeta.pausaCorreccion = null;
    estadoTarjeta.inicioTarjeta = performance.now() - (estadoTarjeta.tiempoActual * 1000);
  }
  async function calificar(nivel) {
    if (estado.fase !== 'confianza' || Date.now() < estadoTarjeta.bloqueoHasta) return;
    estado.fase = 'guardando';
    const panel = el('repasoConfianza');
    if (panel) panel.classList.add('guardando');
    cont.querySelectorAll('.repaso-btn-confianza').forEach((b) => { b.disabled = true; });
    try {
      await calificarTarjetaAnki(estadoTarjeta.claveActual, nivel, estadoTarjeta.tiempoActual, estadoTarjeta.aciertoActual);
    } catch (err) {
      console.error('Error calificando la tarjeta:', err);
    }
    const sesion = estado.sesion;
    sesion.contadores[nivel]++; sesion.respondidasBloque++;
    if (estadoTarjeta.aciertoActual) sesion.correctasBloque++;
    sesion.pendientes.shift();
    if (nivel === 'again') {
      sesion.pendientes.splice(Math.min(sesion.pendientes.length, PUESTOS_REENCOLAR), 0, estadoTarjeta.claveActual);
      sesion.repetidas.add(estadoTarjeta.claveActual);
    } else {
      sesion.hechas++;
    }
    vistas.actualizarProgreso();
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
  function mostrarResumenBloque() {
    estado.fase = 'resumen-bloque';
    const sesion = estado.sesion;
    const respondidas = sesion.respondidasBloque;
    const correctas = sesion.correctasBloque;
    const quedanPreguntas = sesion.pendientes.length > 0 || sesion.siguientes.length > 0;
    const porcentaje = respondidas ? Math.round((correctas / respondidas) * 100) : 0;
    const titulo = porcentaje >= 70 ? '¡Muy bien!' : 'Bloque completado';
    const textoBoton = quedanPreguntas ? 'Continuar con las siguientes' : 'Ver resumen de la sesión';
    cont.innerHTML = plantillaResumenBloque({
      numeroBloque: sesion.numeroBloque, correctas, respondidas, titulo, textoBoton
    });
    el('btnContinuarBloque').focus();
  }
  async function continuarBloque(boton) {
    if (estado.fase !== 'resumen-bloque') return;
    boton.disabled = true;
    const sesion = estado.sesion;
    sesion.numeroBloque++; sesion.respondidasBloque = 0; sesion.correctasBloque = 0;
    try {
      if (sesion.siguientes.length) { vistas.pintarCarga('Cargando las siguientes preguntas...'); await cargarSiguienteBloquePreguntas(); }
      mostrarTarjeta();
    } catch (err) { console.error('Error cargando el siguiente bloque de preguntas:', err); vistas.pintarAviso('No se pudieron cargar las siguientes preguntas. Comprueba tu conexión e inténtalo de nuevo.'); }
  }

  async function mostrarFinal() {
    estado.fase = 'finalizando';
    let falloSincronizacionFlags = false;
    let falloSincronizacionProgreso = false;
    try { falloSincronizacionProgreso = !(await esperarGuardadoProgreso()); }
    catch (err) { console.error('Error esperando la sincronización del progreso:', err); falloSincronizacionProgreso = true; }
    try {
      const resultado = await sincronizarFlagsSesion();
      falloSincronizacionFlags = !resultado.ok;
    } catch (err) { console.error('Error sincronizando correcciones de la sesión:', err); falloSincronizacionFlags = true; }
    estado.fase = 'final';
    const e = obtenerColaRepasoHoy();
    const sesion = estado.sesion;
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
        nMejoradas, textoMejora, mediana: fmtSeg(mediana), media: fmtSeg(media),
        pct, cantidad: tiemposSesion.length, limite: TOPE_TIEMPO_SEG
      };
    }
    cont.innerHTML = plantillaFinal({
      modo: MODO, repasadas, temaTitulo: MODO === 'tema' ? tema.titulo : '',
      contadores: c, rachaMax, cola: e, tiempos, debiles,
      falloSincronizacionProgreso, falloSincronizacionFlags, hayMas
    });
  }

  async function arrancar() {
    vistas.pintarCarga('Cargando tu progreso...');
    try {
      await sincronizacionInicial;
      if (MODO === 'tema') {
        if (!obtenerTemaDGT(TEMA_ID)) {
          vistas.pintarAviso('El tema indicado no existe o no está disponible.');
          return;
        }
        vistas.pintarCarga('Preparando las preguntas del tema…');
        await asegurarCategoriasDGT();
      } else if (necesitaInicializarMazo()) { vistas.pintarCarga('Preparando mazo Anki...'); await inicializarMazoAnkiDesdeTests(); }
      else { vistas.pintarCarga('Buscando tests nuevos...'); await sincronizarTestsSiToca(); }
    } catch (err) {
      console.error('Error preparando el mazo:', err);
      vistas.pintarAviso(MODO === 'tema'
        ? 'No se pudieron preparar las preguntas de este tema. Comprueba tu conexión y que los tests estén en <code>data/</code>.'
        : 'No se pudo preparar el mazo Anki. Comprueba tu conexión y que los tests estén en <code>data/</code>.');
      return;
    }
    const estadoCola = obtenerColaRepasoHoy();
    if (!estadoCola.totalMazo) {
      vistas.pintarAviso('No se encontró ningún test con respuestas en <code>data/</code>, así que el mazo está vacío.');
      return;
    }
    estado.sesion = nuevaSesionRepaso();
    const colaInicial = MODO === 'falladas'
      ? Object.entries(obtenerTarjetas())
        .filter(([, tarjeta]) => Number(tarjeta.fallos) > 0)
        .map(([clave, tarjeta]) => ({ clave, ...tarjeta }))
        .sort((a, b) => Number(b.fallos) - Number(a.fallos))
      : MODO === 'tema'
        ? obtenerColaPorTema(TEMA_ID)
        : estadoCola.colaHoy;
    if (!colaInicial.length) { mostrarFinal(); return; }
    const sesion = estado.sesion;
    sesion.siguientes = colaInicial.map((t) => t.clave);
    sesion.total = sesion.siguientes.length;
    vistas.pintarCarga(`Cargando las primeras ${Math.min(TAMANO_BLOQUE_REPASO, sesion.total)} preguntas...`);
    await cargarSiguienteBloquePreguntas();
    mostrarTarjeta();
  }
  return { arrancar, seleccionarOpcion, calificar, continuarBloque, abrirCorreccionActual };
}
