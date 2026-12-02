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

    let guardadoNube = true;
    let falloFlags = false;
    let correccionesEnviadas = 0;
    let errorFlags = '';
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
      if (guardadoCorrecto === false) guardadoNube = false;

      const guardado = obtenerProgreso()[clave];
      const info = document.getElementById('infoIntentos');
      if (info && guardado) info.innerHTML = ` | Veces realizado: <strong>${guardado.intentos}</strong>`;
    } catch (err) {
      console.error('Error actualizando el resultado tras corregir una respuesta:', err);
      mostrarEstadoGuardado('aviso', 'No se pudo actualizar el resultado corregido; el último guardado se conserva.');
      return;
    }

    try {
      const resultadoFlags = await sincronizarFlagsSesion();
      falloFlags = !resultadoFlags.ok;
      correccionesEnviadas = resultadoFlags.enviados || 0;
    } catch (err) {
      console.error('Error sincronizando correcciones tras actualizar el resultado:', err);
      falloFlags = true;
      errorFlags = mensajeErrorSincronizacion(err);
    }

    const nFallos = resultado.indicesFallados.length;
    const notaRepaso = nFallos
      ? `${nFallos} ${nFallos === 1 ? 'fallo añadido' : 'fallos añadidos'} al repaso Anki`
      : 'No hay fallos para añadir al repaso Anki';
    const mensajesEstado = [
      guardadoNube
        ? 'Resultado actualizado y progreso guardado en la nube'
        : 'Resultado actualizado localmente; no se pudo confirmar el guardado en la nube.',
      correccionesEnviadas
        ? `${correccionesEnviadas} ${correccionesEnviadas === 1 ? 'corrección enviada' : 'correcciones enviadas'}`
        : '',
      falloFlags
        ? `No se pudieron enviar algunas correcciones; siguen guardadas en este dispositivo.${errorFlags}`
        : '',
      notaRepaso
    ].filter(Boolean);
    mostrarEstadoGuardado(guardadoNube && !falloFlags ? 'ok' : 'aviso', mensajesEstado.join(' · '));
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
      if (resultado === false) guardadoNube = false;     // guardarResultadoTest devuelve false si Supabase falló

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
    if (MODO !== 'examen' || !event.target.matches('input[type="radio"]')) return;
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
