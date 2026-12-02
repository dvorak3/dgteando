/**
 * @module
 * @remarks Utilidades sin estado externo para aplicar parches a preguntas y tests.
 */

/**
 * Pregunta normalizada que consume el motor.
 * @typedef {Object} PreguntaTestParche
 * @property {string} texto Enunciado que se muestra.
 * @property {string[]} opciones Respuestas posibles, en su orden original.
 * @property {number} [correcta] Índice de la respuesta correcta.
 * @property {string} [explicacion] Explicación de la respuesta.
 * @property {string} [imagen] Ruta de la imagen asociada.
 */

/**
 * Corrección normalizada de una pregunta.
 * @typedef {Object} ParchePregunta
 * @property {number} testId Número del test.
 * @property {number} preguntaIdx Índice de la pregunta, empezando en cero.
 * @property {string} enunciado Enunciado corregido.
 * @property {string[]} opciones Opciones corregidas.
 * @property {number} correcta Índice de la opción correcta.
 * @property {boolean} esNueva Indica si el parche añade una pregunta.
 * @property {string} [explicacion] Explicación corregida.
 * @property {string} [nota] Motivo opcional del reporte.
 * @property {string} [imagen] URL o ruta de la imagen.
 * @property {string} [imagenStoragePath] Ruta de la imagen en Storage.
 * @property {boolean} [sincronizado] Indica si se envió a la nube.
 */

/**
 * Aplica en memoria los datos normalizados de una corrección.
 * @param {PreguntaTestParche|null|undefined} pregunta Pregunta a mutar.
 * @param {ParchePregunta|null|undefined} parche Corrección persistida.
 * @returns {PreguntaTestParche|null|undefined} La misma pregunta ya actualizada.
 */
export function aplicarParcheAPregunta(pregunta, parche) {
  if (!pregunta || !parche) return pregunta;
  pregunta.texto = parche.enunciado;
  pregunta.opciones = parche.opciones.slice();
  pregunta.correcta = parche.correcta;
  if (parche.explicacion) pregunta.explicacion = parche.explicacion;
  else delete pregunta.explicacion;
  if (parche.imagen) pregunta.imagen = parche.imagen;
  if (parche.imagenStoragePath) pregunta._imagenStoragePath = parche.imagenStoragePath;
  pregunta.corregida = true;
  delete pregunta.correcta_detectada;
  return pregunta;
}

/**
 * Superpone parches locales aún pendientes y agrega preguntas locales al JSON cargado.
 * El JSON remoto prevalece frente a parches ya sincronizados que difieran de su contenido.
 * @param {number} testId Identificador del test cargado.
 * @param {Object|PreguntaTestParche[]} data Datos originales del test.
 * @param {Object<string, ParchePregunta>} parches Mapa de parches ya normalizados.
 * @returns {Object|PreguntaTestParche[]} Los mismos datos, con parches aplicables incorporados.
 */
export function aplicarParchesATest(testId, data, parches) {
  const preguntas = Array.isArray(data) ? data : data && Array.isArray(data.preguntas) ? data.preguntas : null;
  if (!preguntas) return data;

  Object.values(parches)
    .filter((parche) => parche.testId === testId)
    .sort((a, b) => a.preguntaIdx - b.preguntaIdx)
    .forEach((parche) => {
      const pregunta = preguntas[parche.preguntaIdx];
      if (parche.esNueva && !pregunta && parche.preguntaIdx === preguntas.length) {
        const nueva = {
          id: `${String(testId).padStart(3, '0')}_${String(parche.preguntaIdx + 1).padStart(2, '0')}`,
          texto: parche.enunciado,
          opciones: parche.opciones.slice(),
          correcta: parche.correcta,
          corregida: true,
          _localNueva: true
        };
        if (parche.explicacion) nueva.explicacion = parche.explicacion;
        if (parche.imagen) nueva.imagen = parche.imagen;
        if (parche.imagenStoragePath) nueva._imagenStoragePath = parche.imagenStoragePath;
        preguntas.push(nueva);
      } else if (pregunta && !parche.esNueva) {
        const coincideConJSON = pregunta.texto === parche.enunciado
          && pregunta.correcta === parche.correcta
          && Array.isArray(pregunta.opciones)
          && pregunta.opciones.length === parche.opciones.length
          && pregunta.opciones.every((opcion, indice) => opcion === parche.opciones[indice]);
        if (!parche.sincronizado || coincideConJSON) {
          aplicarParcheAPregunta(pregunta, parche);
        }
      }
    });
  return data;
}

/**
 * Normaliza las rutas heredadas de imágenes para usarlas desde test.html.
 * @param {string|number|null|undefined} ruta Ruta recibida desde el JSON.
 * @returns {string} Ruta normalizada o cadena vacía.
 */
export function normalizarImagen(ruta) {
  return ruta ? String(ruta).replace(/^\.\.\//, '') : '';
}
