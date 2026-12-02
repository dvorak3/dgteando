/**
 * Crea el modal para corregir o añadir preguntas.
 * @param {{
 *   guardarFlagPregunta: Function,
 *   obtenerParchePregunta: Function,
 *   normalizarImagen: Function
 * }} dependencias Funciones de persistencia y presentación usadas por el modal.
 * @returns {{
 *   abrir: (ctx: Object) => void,
 *   cerrar: () => void,
 *   estaAbierto: () => boolean,
 *   promesaGuardado: () => (Promise<*>|null)
 * }}
 */
export function crearModalCorreccion({ guardarFlagPregunta, obtenerParchePregunta, normalizarImagen }) {
  let modalCorreccionAbierto = false;
  let ctxCorreccion = null;
  let guardandoCorreccion = false;
  let promesaGuardadoPregunta = null;
  let archivoImagenCorreccion = null;
  let urlVistaPreviaImagen = null;

  const mc = {
    overlay: /** @type {HTMLElement} */ (document.getElementById('modalCorreccion')),
    form: /** @type {HTMLFormElement} */ (document.getElementById('formCorreccion')),
    titulo: /** @type {HTMLElement} */ (document.getElementById('corrTitulo')),
    enunciado: /** @type {HTMLTextAreaElement} */ (document.getElementById('corrEnunciado')),
    opciones: [0, 1, 2].map((i) => /** @type {HTMLInputElement} */ (document.getElementById(`corrOpcion${i}`))),
    radios: [0, 1, 2].map((i) => /** @type {HTMLInputElement} */ (document.getElementById(`corrRadio${i}`))),
    explicacion: /** @type {HTMLTextAreaElement} */ (document.getElementById('corrExplicacion')),
    nota: /** @type {HTMLInputElement} */ (document.getElementById('corrNota')),
    nuevaAviso: /** @type {HTMLElement} */ (document.getElementById('corrPreguntaNuevaAviso')),
    imagenCampo: /** @type {HTMLElement} */ (document.getElementById('corrImagenCampo')),
    imagenDrop: /** @type {HTMLLabelElement} */ (document.getElementById('corrImagenDrop')),
    imagenInput: /** @type {HTMLInputElement} */ (document.getElementById('corrImagenArchivo')),
    imagenPreview: /** @type {HTMLElement} */ (document.getElementById('corrImagenPreview')),
    imagenPreviewImg: /** @type {HTMLImageElement} */ (document.getElementById('corrImagenPreviewImg')),
    imagenNombre: /** @type {HTMLElement} */ (document.getElementById('corrImagenNombre')),
    error: /** @type {HTMLElement} */ (document.getElementById('corrError')),
    cerrar: /** @type {HTMLButtonElement} */ (document.getElementById('corrCerrar')),
    cancelar: /** @type {HTMLButtonElement} */ (document.getElementById('corrCancelar')),
    guardar: /** @type {HTMLButtonElement} */ (document.getElementById('corrGuardar'))
  };

  /**
   * Presenta un error de validación en el modal y enfoca el control inválido si se indica.
   * @param {string} texto Mensaje de validación; vacío para limpiar el error.
   * @param {HTMLElement} [campo] Campo al que se añadirá el estado inválido.
   * @returns {void}
   */
  function mostrarErrorCorreccion(texto, campo) {
    mc.error.textContent = texto;
    mc.error.hidden = !texto;
    [mc.enunciado, ...mc.opciones].forEach((control) => control.classList.remove('invalido'));
    if (campo) {
      campo.classList.add('invalido');
      campo.focus();
    }
  }

  /**
   * Libera la URL temporal de la imagen y restablece la vista previa.
   * @returns {void}
   */
  function limpiarVistaPreviaImagen() {
    if (urlVistaPreviaImagen) URL.revokeObjectURL(urlVistaPreviaImagen);
    urlVistaPreviaImagen = null;
    mc.imagenPreview.hidden = true;
    mc.imagenPreviewImg.removeAttribute('src');
    mc.imagenNombre.textContent = '';
  }

  /**
   * Muestra una imagen seleccionada en el modal.
   * @param {string} src URL o ruta de la imagen.
   * @param {string} nombre Nombre que se muestra junto a la vista previa.
   * @param {boolean} [temporal=false] Si es temporal, se revoca al limpiar la vista previa.
   * @returns {void}
   */
  function mostrarVistaPreviaImagen(src, nombre, temporal = false) {
    limpiarVistaPreviaImagen();
    if (!src) return;
    urlVistaPreviaImagen = temporal ? src : null;
    mc.imagenPreviewImg.src = src;
    mc.imagenNombre.textContent = nombre || 'Imagen seleccionada';
    mc.imagenPreview.hidden = false;
  }

  /**
   * Valida el formato y tamaño de la imagen seleccionada y prepara su vista previa.
   * @param {File} archivo Archivo de imagen seleccionado por el usuario.
   * @returns {void}
   */
  function seleccionarImagenCorreccion(archivo) {
    if (!archivo) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) {
      archivoImagenCorreccion = null;
      mc.imagenInput.value = '';
      limpiarVistaPreviaImagen();
      mostrarErrorCorreccion('La imagen debe ser JPG, PNG o WebP.');
      return;
    }
    if (archivo.size <= 0 || archivo.size > 5 * 1024 * 1024) {
      archivoImagenCorreccion = null;
      mc.imagenInput.value = '';
      limpiarVistaPreviaImagen();
      mostrarErrorCorreccion('La imagen debe ocupar entre 1 byte y 5 MB.');
      return;
    }
    archivoImagenCorreccion = archivo;
    mostrarErrorCorreccion('');
    mostrarVistaPreviaImagen(URL.createObjectURL(archivo), archivo.name, true);
  }

  /**
   * Deshabilita la selección de la opción c) cuando su texto está vacío.
   * @returns {void}
   */
  function sincronizarRadioC() {
    const vacia = !mc.opciones[2].value.trim();
    mc.radios[2].disabled = vacia;
    if (vacia && mc.radios[2].checked) mc.radios[2].checked = false;
  }

  /**
   * Rellena y abre el modal de corrección para una pregunta existente o nueva.
   * @param {Object} ctx Identidad de la pregunta y callbacks del flujo.
   * @returns {void}
   */
  function abrirModalCorreccion(ctx) {
    if (!mc.overlay || modalCorreccionAbierto || !ctx || (!ctx.pregunta && !ctx.esNueva)) return;
    ctxCorreccion = ctx;
    const pregunta = ctx.pregunta || { texto: '', opciones: [], correcta: -1 };
    const parche = typeof obtenerParchePregunta === 'function'
      ? obtenerParchePregunta(ctx.testId, ctx.preguntaIdx)
      : null;

    const creandoNueva = ctx.esNueva && !ctx.pregunta;
    const accion = ctx.esNueva
      ? creandoNueva ? 'Añadir pregunta' : 'Editar pregunta añadida'
      : 'Corregir pregunta';
    mc.titulo.textContent = `${accion} · Test ${String(ctx.testId).padStart(3, '0')} · Pregunta ${String(ctx.preguntaIdx + 1).padStart(2, '0')}`;
    mc.nuevaAviso.hidden = !ctx.esNueva;
    mc.imagenCampo.hidden = !ctx.esNueva;
    mc.enunciado.value = pregunta.texto || '';
    mc.opciones.forEach((input, i) => { input.value = pregunta.opciones[i] || ''; });
    mc.radios.forEach((radio, i) => { radio.checked = typeof pregunta.correcta === 'number' && pregunta.correcta === i; });
    mc.explicacion.value = pregunta.explicacion || '';
    mc.nota.value = parche ? parche.nota : '';
    archivoImagenCorreccion = null;
    mc.imagenInput.value = '';
    limpiarVistaPreviaImagen();
    if (ctx.esNueva && pregunta.imagen) {
      mostrarVistaPreviaImagen(normalizarImagen(pregunta.imagen), 'Imagen actual');
    }
    sincronizarRadioC();
    mostrarErrorCorreccion('');
    mc.guardar.disabled = false;
    mc.guardar.textContent = creandoNueva ? 'Añadir pregunta' : 'Guardar corrección';

    modalCorreccionAbierto = true;
    if (typeof ctx.alAbrir === 'function') ctx.alAbrir();
    mc.overlay.classList.add('activo');
    mc.overlay.setAttribute('aria-hidden', 'false');
    mc.enunciado.focus();
  }

  /**
   * Cierra el modal si no hay una corrección en curso y notifica al contexto.
   * @returns {void}
   */
  function cerrarModalCorreccion() {
    if (!modalCorreccionAbierto || guardandoCorreccion) return;
    const ctx = ctxCorreccion;
    modalCorreccionAbierto = false;
    ctxCorreccion = null;
    mc.overlay.classList.remove('activo');
    mc.overlay.setAttribute('aria-hidden', 'true');
    archivoImagenCorreccion = null;
    limpiarVistaPreviaImagen();
    if (document.activeElement && document.activeElement !== document.body) {
      /** @type {HTMLElement} */ (document.activeElement).blur();
    }
    if (ctx && typeof ctx.alCerrar === 'function') ctx.alCerrar();
  }

  /**
   * Valida el formulario, persiste el flag y entrega el parche a la pantalla de origen.
   * @returns {Promise<void>}
   */
  async function guardarCorreccion() {
    if (!modalCorreccionAbierto || guardandoCorreccion || !ctxCorreccion) return;
    const ctx = ctxCorreccion;
    const opciones = mc.opciones.map((input) => input.value.trim());
    const enunciado = mc.enunciado.value.trim();
    const marcada = mc.radios.findIndex((radio) => radio.checked);

    if (!enunciado) return mostrarErrorCorreccion('El enunciado no puede estar vacío.', mc.enunciado);
    if (!opciones[0]) return mostrarErrorCorreccion('La opción a) es obligatoria.', mc.opciones[0]);
    if (!opciones[1]) return mostrarErrorCorreccion('La opción b) es obligatoria.', mc.opciones[1]);
    const textos = opciones[2] ? opciones : opciones.slice(0, 2);
    if (marcada < 0 || marcada >= textos.length) return mostrarErrorCorreccion('Marca cuál es la opción correcta.');

    guardandoCorreccion = true;
    mc.guardar.disabled = true;
    mc.guardar.textContent = 'Guardando...';
    let resultado;
    let guardadoPregunta = null;
    try {
      guardadoPregunta = Promise.resolve(guardarFlagPregunta({
        testId: ctx.testId,
        preguntaIdx: ctx.preguntaIdx,
        esNueva: ctx.esNueva === true,
        enunciado,
        opciones: textos,
        correcta: marcada,
        explicacion: mc.explicacion.value.trim(),
        nota: mc.nota.value.trim(),
        imagen: ctx.pregunta && ctx.pregunta.imagen ? ctx.pregunta.imagen : '',
        imagenStoragePath: ctx.pregunta && ctx.pregunta._imagenStoragePath
          ? ctx.pregunta._imagenStoragePath
          : '',
        imagenArchivo: archivoImagenCorreccion
      }));
      promesaGuardadoPregunta = guardadoPregunta;
      resultado = await guardadoPregunta;
    } catch (err) {
      guardandoCorreccion = false;
      mc.guardar.disabled = false;
      mc.guardar.textContent = ctx.esNueva && !ctx.pregunta ? 'Añadir pregunta' : 'Guardar corrección';
      return mostrarErrorCorreccion(err && err.message ? err.message : 'No se pudo guardar la corrección.');
    } finally {
      if (promesaGuardadoPregunta === guardadoPregunta) promesaGuardadoPregunta = null;
    }
    guardandoCorreccion = false;

    if (typeof ctx.alGuardar === 'function') ctx.alGuardar(resultado.parche, resultado);
    cerrarModalCorreccion();
  }

  if (mc.overlay) {
    mc.form.addEventListener('submit', (event) => {
      event.preventDefault();
      guardarCorreccion();
    });
    mc.cerrar.addEventListener('click', cerrarModalCorreccion);
    mc.cancelar.addEventListener('click', cerrarModalCorreccion);
    mc.opciones[2].addEventListener('input', sincronizarRadioC);
    mc.imagenInput.addEventListener('change', () => seleccionarImagenCorreccion(mc.imagenInput.files[0]));
    mc.imagenDrop.addEventListener('dragover', (event) => {
      event.preventDefault();
      mc.imagenDrop.classList.add('arrastrando');
    });
    mc.imagenDrop.addEventListener('dragleave', () => mc.imagenDrop.classList.remove('arrastrando'));
    mc.imagenDrop.addEventListener('drop', (event) => {
      event.preventDefault();
      mc.imagenDrop.classList.remove('arrastrando');
      seleccionarImagenCorreccion(event.dataTransfer.files[0]);
    });
    document.addEventListener('keydown', (event) => {
      if (!modalCorreccionAbierto) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cerrarModalCorreccion();
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.stopPropagation();
        guardarCorreccion();
      } else {
        event.stopPropagation();
      }
    }, true);
  }

  return {
    abrir: abrirModalCorreccion,
    cerrar: cerrarModalCorreccion,
    estaAbierto: () => modalCorreccionAbierto,
    promesaGuardado: () => promesaGuardadoPregunta
  };
}
