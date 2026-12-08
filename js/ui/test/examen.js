/**
 * @module
 * @remarks
 * Interfaz y coordinación de la experiencia tradicional de examen y estudio.
 */

import { escaparHTML } from '../comun/dom.js';
import { ICONO_BANDERA, letras } from './presentacion.js';
import { crearControlNota } from './notas.js';
import { guardarNotaTarjeta } from '../../servicios/notas.js';

/**
 * Pregunta normalizada que consume el examen, tanto desde los JSON como desde los parches locales.
 * @typedef {Object} PreguntaTest
 * @property {string} texto Enunciado que se muestra.
 * @property {string[]} opciones Respuestas posibles, en su orden original.
 * @property {number} [correcta] Índice de la respuesta correcta; puede faltar en datos incompletos.
 * @property {string} [explicacion] Explicación de la respuesta.
 * @property {string} [imagen] Ruta de la imagen asociada.
 * @property {string} [id] Identificador persistente, presente en preguntas añadidas.
 * @property {string} [categoria] Categoría explícita de la pregunta.
 */

export function crearExamen(deps) {
  const {
    MODO, contenedor, btnAnadirPregunta, btnCorregir, avisoRespuestasIncompletas,
    estadoGuardado, temporizador, modalCorreccion, sincronizacionInicial,
    obtenerParchePregunta, normalizarImagen, aplicarParcheAPregunta, claveTarjeta,
    guardarResultadoTest, actualizarResultadoTest, obtenerProgreso, sincronizarFlagsSesion,
    mostrarEstadoGuardado, mensajeErrorSincronizacion, tituloNum, mostrarAviso,
    obtenerIdTest, cargarJSONTest, aplicarParchesLocalesAlTest, preguntasDeDatosTest,
    mostrarTestCargado, registrarCorregirTest
  } = deps;

  /** @type {PreguntaTest[]} Preguntas cargadas para el test tradicional actual. */
  let PREGUNTAS = [];
  let BANDERA_TEST_VISIBLE = false;
  let corrigiendo = false;
  let ultimaPreguntaContestadaIdx = null;
  const navegadorGrid = document.getElementById('questionNavigatorGrid');
  const navegadorContestadas = document.getElementById('questionNavigatorAnswered');
  const navegadorSinContestar = document.getElementById('questionNavigatorUnanswered');
  const navegadorAnsweredRow = document.getElementById('questionNavigatorAnsweredRow');
  const navegadorCorrectas = document.getElementById('questionNavigatorCorrect');
  const navegadorCorrectRow = document.getElementById('questionNavigatorCorrectRow');
  const navegadorFalladas = document.getElementById('questionNavigatorWrong');
  const navegadorWrongRow = document.getElementById('questionNavigatorWrongRow');
  const navegadorQuickAnswered = document.getElementById('questionNavigatorQuickAnswered');
  const navegadorQuickTotal = document.getElementById('questionNavigatorQuickTotal');
  const navegador = document.querySelector('.question-navigator');
  const navegadorToggle = document.getElementById('questionNavigatorToggle');
  const navegadorBackdrop = document.getElementById('questionNavigatorBackdrop');

  function establecerNavegadorAbierto(abierto) {
    if (!navegador || !navegadorToggle || !navegadorBackdrop) return;
    navegador.classList.toggle('is-open', abierto);
    navegador.classList.toggle('is-collapsed', !abierto);
    navegadorBackdrop.classList.toggle('is-open', abierto);
    navegadorToggle.setAttribute('aria-expanded', String(abierto));
    navegadorBackdrop.setAttribute('aria-hidden', String(!abierto));
    document.documentElement.classList.toggle('question-navigator-open', abierto);
  }

  function actualizarEstadoNavegador() {
    if (!navegadorGrid) return;
    let contestadas = 0;
    let acertadas = 0;
    let falladas = 0;
    navegadorGrid.querySelectorAll('.question-navigator-button').forEach((boton) => {
      const idx = Number(boton.dataset.questionIndex);
      const seleccionada = contenedor.querySelector(`input[name="p_${idx}"]:checked`);
      const respondida = Boolean(seleccionada);
      const correcta = PREGUNTAS[idx].correcta;
      const esCorrecta = corrigiendo && respondida && typeof correcta === 'number'
        && Number(seleccionada.value) === correcta;
      const esFallada = corrigiendo && respondida && typeof correcta === 'number'
        && Number(seleccionada.value) !== correcta;
      if (respondida) contestadas++;
      if (corrigiendo && respondida) {
        if (esCorrecta) acertadas++;
        else falladas++;
      }
      boton.classList.toggle('is-answered', respondida);
      boton.classList.toggle('is-correct', esCorrecta);
      boton.classList.toggle('is-wrong', esFallada);
      boton.classList.toggle('is-active', idx === ultimaPreguntaContestadaIdx);
      if (idx === ultimaPreguntaContestadaIdx) {
        boton.setAttribute('aria-current', 'true');
      } else {
        boton.removeAttribute('aria-current');
      }
    });
    if (navegadorContestadas) navegadorContestadas.textContent = String(contestadas);
    if (navegadorSinContestar) navegadorSinContestar.textContent = String(PREGUNTAS.length - contestadas);
    if (navegadorAnsweredRow) navegadorAnsweredRow.hidden = corrigiendo;
    if (navegadorCorrectRow) navegadorCorrectRow.hidden = !corrigiendo;
    if (navegadorWrongRow) navegadorWrongRow.hidden = !corrigiendo;
    if (navegadorCorrectas) navegadorCorrectas.textContent = String(acertadas);
    if (navegadorFalladas) navegadorFalladas.textContent = String(falladas);
    if (navegadorQuickAnswered) navegadorQuickAnswered.textContent = String(contestadas);
    if (navegadorQuickTotal) navegadorQuickTotal.textContent = String(PREGUNTAS.length);
  }

  function reconstruirNavegador() {
    if (!navegadorGrid) return;
    const fragmento = document.createDocumentFragment();
    PREGUNTAS.forEach((_, idx) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'question-navigator-button';
      boton.dataset.questionIndex = String(idx);
      boton.textContent = String(idx + 1);
      boton.setAttribute('aria-label', `Ir a la pregunta ${idx + 1}`);
      fragmento.appendChild(boton);
    });
    navegadorGrid.replaceChildren(fragmento);
    actualizarEstadoNavegador();
  }

  if (navegadorGrid) {
    navegadorGrid.addEventListener('click', (event) => {
      const boton = event.target.closest('.question-navigator-button');
      if (!boton) return;
      const idx = Number(boton.dataset.questionIndex);
      establecerNavegadorAbierto(false);
      document.getElementById(`pregunta-${idx}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  navegadorToggle?.addEventListener('click', () => {
    establecerNavegadorAbierto(!navegador.classList.contains('is-open'));
  });
  navegadorBackdrop?.addEventListener('click', () => establecerNavegadorAbierto(false));

  let gestoNavegador = null;
  let suprimirClickNavegador = false;
  let temporizadorSupresionClickNavegador = null;

  function limpiarSupresionClickNavegador() {
    suprimirClickNavegador = false;
    clearTimeout(temporizadorSupresionClickNavegador);
    temporizadorSupresionClickNavegador = null;
  }

  navegador?.addEventListener('click', (event) => {
    if (!suprimirClickNavegador) return;
    limpiarSupresionClickNavegador();
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  function obtenerTraslacionCerradaNavegador() {
    const medidor = document.createElement('div');
    medidor.style.position = 'fixed';
    medidor.style.height = getComputedStyle(navegador).getPropertyValue('--sheet-collapsed-height');
    medidor.style.visibility = 'hidden';
    document.body.appendChild(medidor);
    const altoCabecera = medidor.getBoundingClientRect().height;
    medidor.remove();
    return Math.max(0, navegador.getBoundingClientRect().height - altoCabecera);
  }

  function obtenerTraslacionActualNavegador() {
    const transform = getComputedStyle(navegador).transform;
    return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
  }

  function terminarArrastreNavegador(abierto) {
    establecerNavegadorAbierto(abierto);
    requestAnimationFrame(() => {
      navegador.style.transition = '';
      navegadorBackdrop.style.transition = '';
      requestAnimationFrame(() => {
        navegador.style.transform = '';
        navegadorBackdrop.style.opacity = '';
        navegadorBackdrop.style.visibility = '';
        navegadorBackdrop.style.pointerEvents = '';
      });
    });
  }

  function iniciarArrastreNavegador(clientY, tipo) {
    if (!window.matchMedia('(max-width: 1023px)').matches) return;
    const abierto = navegador.classList.contains('is-open');
    gestoNavegador = {
      tipo,
      inicioY: clientY,
      ultimaY: clientY,
      ultimoTiempo: performance.now(),
      velocidadY: 0,
      traslacionInicio: obtenerTraslacionActualNavegador(),
      traslacionCerrada: obtenerTraslacionCerradaNavegador(),
      estabaAbierto: abierto,
      arrastrando: false
    };
  }

  function moverArrastreNavegador(clientY, event) {
    if (!gestoNavegador) return;

    const ahora = performance.now();
    const desplazamiento = clientY - gestoNavegador.inicioY;
    if (Math.abs(desplazamiento) < 5 && !gestoNavegador.arrastrando) return;

    event.preventDefault();
    if (!gestoNavegador.arrastrando) {
      gestoNavegador.arrastrando = true;
      navegador.style.transition = 'none';
      navegadorBackdrop.style.transition = 'none';
    }

    const deltaTiempo = Math.max(1, ahora - gestoNavegador.ultimoTiempo);
    gestoNavegador.velocidadY = (clientY - gestoNavegador.ultimaY) / deltaTiempo;
    gestoNavegador.ultimaY = clientY;
    gestoNavegador.ultimoTiempo = ahora;

    const traslacion = Math.min(
      gestoNavegador.traslacionCerrada,
      Math.max(0, gestoNavegador.traslacionInicio + desplazamiento)
    );
    const apertura = gestoNavegador.traslacionCerrada
      ? 1 - traslacion / gestoNavegador.traslacionCerrada
      : 1;
    navegador.style.transform = `translateY(${traslacion}px)`;
    navegadorBackdrop.style.visibility = 'visible';
    navegadorBackdrop.style.pointerEvents = apertura > 0 ? 'auto' : 'none';
    navegadorBackdrop.style.opacity = String(apertura);
  }

  function finalizarArrastreNavegador(clientY, event) {
    if (!gestoNavegador) return;
    const gesto = gestoNavegador;
    gestoNavegador = null;
    if (!gesto.arrastrando) return;

    event.preventDefault();
    const finY = clientY ?? gesto.ultimaY;
    const desplazamiento = finY - gesto.inicioY;
    const deltaTiempo = Math.max(1, performance.now() - gesto.ultimoTiempo);
    const velocidadFinal = (finY - gesto.ultimaY) / deltaTiempo;
    const velocidadY = Math.abs(velocidadFinal) > 0.2 ? velocidadFinal : gesto.velocidadY;
    const deslizamientoRapidoArriba = velocidadY < -0.65;
    const deslizamientoRapidoAbajo = velocidadY > 0.65;

    const abrir = gesto.estabaAbierto
      ? !(desplazamiento > 50 || deslizamientoRapidoAbajo)
      : desplazamiento < -40 || deslizamientoRapidoArriba;
    suprimirClickNavegador = true;
    temporizadorSupresionClickNavegador = setTimeout(limpiarSupresionClickNavegador, 1500);
    terminarArrastreNavegador(abrir);
  }

  navegador?.addEventListener('touchstart', (event) => {
    limpiarSupresionClickNavegador();
    const touch = event.changedTouches[0];
    if (touch) iniciarArrastreNavegador(touch.clientY, 'touch');
  }, { passive: true });

  navegador?.addEventListener('touchmove', (event) => {
    const touch = event.touches[0] || event.changedTouches[0];
    if (touch && gestoNavegador?.tipo === 'touch') moverArrastreNavegador(touch.clientY, event);
  }, { passive: false });

  navegador?.addEventListener('touchend', (event) => {
    const touch = event.changedTouches[0];
    if (gestoNavegador?.tipo === 'touch') finalizarArrastreNavegador(touch?.clientY, event);
  }, { passive: false });

  navegador?.addEventListener('touchcancel', () => {
    if (!gestoNavegador?.arrastrando) {
      gestoNavegador = null;
      return;
    }
    const abierto = gestoNavegador.estabaAbierto;
    gestoNavegador = null;
    terminarArrastreNavegador(abierto);
  }, { passive: true });

  navegador?.addEventListener('mousedown', (event) => {
    if (event.sourceCapabilities?.firesTouchEvents) return;
    limpiarSupresionClickNavegador();
    if (event.button === 0) iniciarArrastreNavegador(event.clientY, 'mouse');
  });

  document.addEventListener('mousemove', (event) => {
    if (gestoNavegador?.tipo === 'mouse') moverArrastreNavegador(event.clientY, event);
  }, { passive: false });

  document.addEventListener('mouseup', (event) => {
    if (gestoNavegador?.tipo === 'mouse') finalizarArrastreNavegador(event.clientY, event);
  }, { passive: false });

  /**
   * Construye y monta todas las tarjetas del test tradicional.
   * @returns {void}
   */
  function renderPreguntas() {
    contenedor.innerHTML = '';

    PREGUNTAS.forEach((preg, idx) => {
      contenedor.appendChild(crearTarjetaPregunta(preg, idx));
    });

    ultimaPreguntaContestadaIdx = null;
    reconstruirNavegador();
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
      alGuardar: async (parche) => {
        const seleccionada = tarjeta.querySelector(`input[name="p_${preguntaIdx}"]:checked`);
        const respuesta = seleccionada ? Number(seleccionada.value) : null;
        const estabanBloqueadas = tarjeta.querySelector('input[type="radio"]')?.disabled === true;
        const cambioRespuestaCorrecta = pregunta.correcta !== parche.correcta;
        aplicarParcheAPregunta(pregunta, parche);
        const actualizada = crearTarjetaPregunta(pregunta, preguntaIdx);

        actualizada.querySelectorAll('input[type="radio"]').forEach((radio) => {
          radio.disabled = estabanBloqueadas;
          if (respuesta !== null && Number(radio.value) === respuesta) radio.checked = true;
        });
        tarjeta.replaceWith(actualizada);
        actualizarEstadoNavegador();
        if (respuesta !== null && MODO === 'estudio') {
          marcarCorreccionPregunta(preguntaIdx, respuesta);
        }
        if (corrigiendo) {
          const resultado = calcularResultadoTestActual();
          mostrarPanelResultado(resultado);
          if (cambioRespuestaCorrecta) await actualizarResultadoGuardado(resultado);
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
        reconstruirNavegador();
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
          actualizarEstadoNavegador();
        }
      }
    });
  }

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
   * Calcula el resultado vigente usando las respuestas seleccionadas y las respuestas correctas actuales.
   * @returns {{aciertos: number, fallos: number, total: number, indicesFallados: number[]}}
   */
  function calcularResultadoTestActual() {
    let aciertos = 0;
    const indicesFallados = [];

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

    const total = PREGUNTAS.length;
    return { aciertos, fallos: total - aciertos, total, indicesFallados };
  }

  /**
   * Actualiza el panel con el resultado recalculado del intento actual.
   * @param {{aciertos: number, fallos: number, total: number}} resultado Resultado vigente.
   * @returns {void}
   */
  function mostrarPanelResultado({ aciertos, fallos, total }) {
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
    const clave = `test_${String(window.TEST_ID).padStart(3, '0')}`;
    const guardado = obtenerProgreso()[clave];
    const info = document.getElementById('infoIntentos');
    if (info && guardado) {
      info.innerHTML = ` | Veces realizado: <strong>${guardado.intentos}</strong>`;
    }
    pintarNotasRespondidas();
  }

  /**
   * Pinta notas solo para preguntas con tarjeta existente y resultado revelado.
   * @returns {void}
   */
  function pintarNotasRespondidas() {
    const progreso = obtenerProgreso();
    const tarjetas = progreso._tarjetas && typeof progreso._tarjetas === 'object'
      ? progreso._tarjetas
      : {};

    PREGUNTAS.forEach((pregunta, idx) => {
      const articulo = document.getElementById(`pregunta-${idx}`);
      if (!articulo) return;
      const anterior = articulo.querySelector('.nota-tarjeta');
      if (anterior) anterior.remove();

      const clave = claveTarjeta(window.TEST_ID, idx);
      const tarjeta = tarjetas[clave];
      if (!tarjeta) return;
      articulo.appendChild(crearControlNota({
        tarjeta,
        claveTarjeta: clave,
        guardarNotaTarjeta
      }));
    });
  }

  /**
   * Persiste los cambios del último intento y sincroniza los flags guardados al editar una respuesta.
   * @param {{aciertos: number, fallos: number, total: number, indicesFallados: number[]}} resultado Resultado recalculado.
   * @returns {Promise<void>}
   */
  async function actualizarResultadoGuardado(resultado) {
    const clave = `test_${String(window.TEST_ID).padStart(3, '0')}`;
    mostrarEstadoGuardado('guardando', 'Actualizando resultado...');

    let guardadoLocal = true;
    try {
      await sincronizacionInicial;
      const guardadoCorrecto = await actualizarResultadoTest(
        clave,
        resultado.aciertos,
        resultado.fallos,
        resultado.total,
        resultado.indicesFallados,
        PREGUNTAS
      );
      if (guardadoCorrecto === false) guardadoLocal = false;

      const guardado = obtenerProgreso()[clave];
      const info = document.getElementById('infoIntentos');
      if (info && guardado) info.innerHTML = ` | Veces realizado: <strong>${guardado.intentos}</strong>`;
    } catch (err) {
      console.error('Error actualizando el resultado tras corregir una respuesta:', err);
      mostrarEstadoGuardado('aviso', 'No se pudo actualizar el resultado corregido; el último guardado se conserva.');
      return;
    }

    const nFallos = resultado.indicesFallados.length;
    const notaRepaso = nFallos
      ? `${nFallos} ${nFallos === 1 ? 'fallo añadido' : 'fallos añadidos'} al repaso Anki`
      : 'No hay fallos para añadir al repaso Anki';
    mostrarEstadoGuardado(
      guardadoLocal ? 'ok' : 'aviso',
      `${guardadoLocal
        ? 'Resultado actualizado en este dispositivo; sincronización en segundo plano.'
        : 'No se pudo guardar localmente el resultado.'} · ${notaRepaso}`
    );
    void sincronizarFlagsSesion().catch((err) => {
      console.error('Error sincronizando correcciones tras actualizar el resultado:', err);
      mostrarEstadoGuardado('aviso',
        `Las correcciones siguen guardadas en este dispositivo, pero no se pudieron sincronizar.${mensajeErrorSincronizacion(err)}`);
    });
  }

  /**
   * Corrige el intento tradicional, guarda su resultado y sincroniza los flags de sesión.
   * @returns {Promise<void>}
   * @mermaid
   * ```mermaid
   * flowchart TD
   *   A[Enviar respuestas] --> B[Calcular aciertos y fallos]
   *   B --> C[Guardar resultado local]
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
    actualizarEstadoNavegador();
    temporizador.detener();
    if (avisoRespuestasIncompletas) avisoRespuestasIncompletas.hidden = true;
    if (btnCorregir) btnCorregir.disabled = true;

    const resultadoActual = calcularResultadoTestActual();
    const { aciertos, fallos, total, indicesFallados } = resultadoActual;

    // Bloquear radios tras corregir
    contenedor.querySelectorAll('input[type="radio"]').forEach(r => r.disabled = true);

    const panel = document.getElementById('resultadoPanel');
    mostrarPanelResultado(resultadoActual);
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // Mientras se guarda, el botón de volver permanece oculto para no perder el intento
    const btnVolver = document.getElementById('btnVolver');
    if (btnVolver) btnVolver.style.display = 'none';

    const sinRespuestas = PREGUNTAS.every(p => typeof p.correcta !== 'number');
    if (sinRespuestas) {
      mostrarEstadoGuardado('aviso',
        'Este test no tiene respuestas correctas en su JSON: no se ha guardado el resultado. Las correcciones locales se sincronizan en segundo plano.');
      if (btnVolver) btnVolver.style.display = 'inline-flex';
      void sincronizarFlagsSesion().catch((err) => {
        console.error('Error sincronizando correcciones al terminar el test:', err);
        mostrarEstadoGuardado('aviso',
          `Las correcciones siguen guardadas en este dispositivo, pero no se pudieron sincronizar.${mensajeErrorSincronizacion(err)}`);
      });
      return;
    }

    mostrarEstadoGuardado('guardando', 'Guardando progreso...');

    let guardadoLocal = true;
    try {
      await sincronizacionInicial;                       // parte del progreso más reciente de la nube
      const clave = `test_${String(window.TEST_ID).padStart(3, '0')}`;  // misma clave que usa index.js
      const resultado = await guardarResultadoTest(clave, aciertos, fallos, total, indicesFallados, PREGUNTAS);
      if (resultado === false) guardadoLocal = false;

      const guardado = obtenerProgreso()[clave];
      const info = document.getElementById('infoIntentos');
      if (info && guardado) info.innerHTML = ` | Veces realizado: <strong>${guardado.intentos}</strong>`;
    } catch (err) {
      console.error('Error guardando el resultado:', err);
      guardadoLocal = false;
    }

    void sincronizarFlagsSesion().catch((err) => {
      console.error('Error sincronizando correcciones al terminar el test:', err);
      mostrarEstadoGuardado('aviso',
        `Las correcciones siguen guardadas en este dispositivo, pero no se pudieron sincronizar.${mensajeErrorSincronizacion(err)}`);
    });

    const nFallos = indicesFallados.length;
    const notaRepaso = nFallos
      ? ` · ${nFallos} ${nFallos === 1 ? 'fallo añadido' : 'fallos añadidos'} al repaso Anki`
      : '';

    const mensajesEstado = [
      guardadoLocal
        ? '✓ Progreso guardado en este dispositivo; sincronización en segundo plano.'
        : 'No se pudo guardar localmente el resultado.',
      notaRepaso
    ].filter(Boolean);
    mostrarEstadoGuardado(
      guardadoLocal ? 'ok' : 'aviso',
      mensajesEstado.join(' · ')
    );

    if (btnVolver) btnVolver.style.display = 'inline-flex';
  }

  registrarCorregirTest(corregirTest);

  if (btnAnadirPregunta) {
    btnAnadirPregunta.addEventListener('click', abrirAltaPregunta);
  }

  contenedor.addEventListener('click', (event) => {
    const boton = event.target.closest && event.target.closest('.btn-bandera-test');
    if (!boton) return;
    event.preventDefault();
    abrirCorreccionTest(Number(boton.dataset.preguntaIdx));
  });

  if (btnCorregir) btnCorregir.addEventListener('click', () => corregirTest());
  contenedor.addEventListener('change', (event) => {
    if (!event.target.matches('input[type="radio"]')) return;
    ultimaPreguntaContestadaIdx = Number(event.target.name.slice(2));
    actualizarEstadoNavegador();
    if (MODO !== 'examen') return;
    if (obtenerPreguntasSinResponder().length === 0 && avisoRespuestasIncompletas) {
      avisoRespuestasIncompletas.hidden = true;
    }
  });

  /**
   * Selecciona el modo de ejecución y carga el test tradicional cuando corresponda.
   * @returns {Promise<void>}
   */
  async function iniciarExamen() {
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
  }

  return { iniciarExamen };
}
