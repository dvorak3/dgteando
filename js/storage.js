export {
  ultimaSincronizacionOk,
  obtenerProgreso,
  guardarProgreso,
  esperarGuardadoProgreso
} from "./infra/almacen-local.js";

export {
  sincronizarDesdeNube,
  obtenerParchesPreguntas,
  obtenerParchePregunta,
  conservarParchesLocalesMasRecientes
} from "./servicios/parches.js";

export {
  obtenerFechaExamen,
  guardarFechaExamen,
  obtenerConfigAnki,
  guardarConfigAnki,
  calcularRachaEstudio,
  calcularDiasHastaExamen,
  guardarResultadoTest,
  registrarActividadRepasoInteligente,
  obtenerHistorialTest,
  exportarJSON,
  importarJSON,
  borrarProgreso
} from "./servicios/progreso.js";

export { normalizarConfigAnki } from "./datos/config-anki.js";
export { normalizarParchePregunta } from "./datos/parche-pregunta.js";
export { preguntasDeDatosTest } from "./datos/pregunta.js";
export { claveTarjeta } from "./datos/tarjeta.js";
export {
  fechaISOLocal,
  hoyISO,
  sumarDiasISO,
  diasEntreISO
} from "./motor/fechas.js";
export {
  intervaloPorConfianza,
  calcularNuevoEstadoTarjeta,
  normalizarTiempoSeg,
  revisionesDeTarjeta
} from "./motor/srs.js";
export {
  cargarDatosTest,
  descargarTodosLosTests
} from "./infra/tests-remotos.js";

export {
  filaFlagDesdeParche,
  nuevoIdLoteFlags,
  leerColaFlagsSesion,
  guardarColaFlagsSesion,
  encolarFlagSesion,
  obtenerSesionExistente,
  iniciarSesionAnonimaSiHaceFalta,
  prepararSesionFlags,
  guardarParcheLocal,
  guardarFlagPregunta,
  upsertFlagsConKeepalive,
  sincronizarFlagsSesion,
  ejecutarSincronizacionFlagsSesion
} from "./servicios/flags.js";

export {
  categoriaDePregunta,
  crearTarjeta,
  obtenerTarjetas,
  necesitaInicializarMazo,
  incorporarPreguntasAlMazo,
  inicializarMazoAnkiDesdeTests,
  sincronizarNuevosTestsAlMazo,
  asegurarCategoriasDGT,
  sincronizarTestsSiToca,
  reiniciarProgresoAnki
} from "./servicios/mazo.js";

export {
  previsualizarIntervalosTarjeta,
  calificarTarjetaAnki,
  registrarFallosEnMazo,
  calcularEstadisticasCategorias,
  obtenerCategoriasDebiles,
  barajarListaAnki,
  barajarEvitandoMismoTest,
  muestrearPonderado,
  obtenerColaRepasoHoy,
  obtenerColaPorTema
} from "./servicios/revision.js";
