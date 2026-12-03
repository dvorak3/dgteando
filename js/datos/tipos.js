/**
 * @typedef {Object} Tarjeta
 * @property {number} testId
 * @property {number} preguntaIdx
 * @property {'nueva'|'aprendiendo'|'joven'|'madura'} madurez
 * @property {number} fallos
 * @property {number} aciertosSeguidos
 * @property {number} intervaloDias
 * @property {number|undefined} estabilidad
 * @property {number|undefined} dificultad
 * @property {string} proximaRevision
 * @property {string|undefined} categoria
 * @property {number|undefined} revisiones
 * @property {number|undefined} ultimoTiempoSeg
 * @property {number|undefined} tiempoMedioSeg
 * @property {number|undefined} mejorTiempoSeg
 * @property {string|undefined} nota
 * @property {string|undefined} notaActualizadaEn
 */

/**
 * @typedef {Object} ResultadoTest
 * @property {number} intentos
 * @property {number} aciertos
 * @property {number} fallos
 * @property {number} total
 * @property {string|undefined} ultimo
 * @property {Array<{fecha: string, fallos: number}>} historial
 */

/**
 * @typedef {Object} Meta
 * @property {string} [fechaExamen]
 * @property {boolean} [ankiInicializado]
 * @property {Object<string, *>} [ankiConfig]
 * @property {string[]} [diasRepasoInteligente]
 */

/**
 * @typedef {Object} ParchePregunta
 * @property {number} testId
 * @property {number} preguntaIdx
 * @property {string} enunciado
 * @property {string[]} opciones
 * @property {number} correcta
 * @property {boolean} esNueva
 * @property {string} [explicacion]
 * @property {string} [nota]
 * @property {string} [imagen]
 * @property {string} [imagenStoragePath]
 * @property {string} [creadoEn]
 * @property {string} [actualizadoEn]
 * @property {boolean} [sincronizado]
 */
