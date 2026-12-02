/**
 * @module
 * @remarks
 * Renderiza el panel principal de tests y las interfaces de seguimiento del examen y configuración de repaso Anki.
 * Importa explícitamente sus dependencias de storage.js.
 *
 * @typedef {Object} HistorialIntentoTest
 * @property {number} [intento] Número de intento registrado.
 * @property {string} [fecha] Fecha legible del intento.
 * @property {number|string} fallos Número de fallos del intento.
 */

import {
  borrarProgreso,
  asegurarCategoriasDGT,
  calcularRachaEstudio,
  exportarJSON,
  guardarConfigAnki,
  guardarFechaExamen,
  importarJSON,
  necesitaInicializarMazo,
  obtenerColaRepasoHoy,
  obtenerColaPorTema,
  obtenerConfigAnki,
  obtenerFechaExamen,
  obtenerHistorialTest,
  obtenerProgreso,
  obtenerTarjetas,
  reiniciarProgresoAnki,
  sincronizarDesdeNube,
  sincronizarNuevosTestsAlMazo,
  sincronizarTestsSiToca
} from './storage.js';
import { TEMAS_DGT } from './categorias.js';
import { iniciarTransicionEntrada, transicionarSalida } from './transiciones.js';
import { abrirGraficaTest, cerrarModalGrafica } from './ui/dashboard/grafica.js';
import { crearModalAnki } from './ui/dashboard/modal-anki.js';
import { crearPaneles } from './ui/dashboard/paneles.js';
import { crearTabla } from './ui/dashboard/tabla.js';
import { crearTemas } from './ui/dashboard/temas.js';

/**
 * Renderiza todos los componentes principales del panel.
 * @returns {void}
 */
function renderDashboard() {
  tabla.renderTabla();
  paneles.renderContadorExamen();
  paneles.renderRachaEstudio();
  paneles.renderAnki();
}

/* ================= VISTA DE TEMAS ================= */
const temas = crearTemas({
  temasDGT: TEMAS_DGT,
  sincronizarDesdeNube,
  asegurarCategoriasDGT,
  obtenerColaPorTema,
  obtenerTarjetas,
  iniciarTransicionEntrada,
  transicionarSalida
});

const btnVerDetalle = document.getElementById('btnVerDetalle');
const ankiDetalleWrap = document.getElementById('ankiDetalleWrap');
btnVerDetalle.addEventListener('click', () => {
  const expandido = btnVerDetalle.getAttribute('aria-expanded') !== 'true';
  btnVerDetalle.setAttribute('aria-expanded', String(expandido));
  btnVerDetalle.textContent = expandido ? 'Ocultar detalle' : 'Ver detalle';
  ankiDetalleWrap.setAttribute('aria-hidden', String(!expandido));
  ankiDetalleWrap.classList.toggle('abierto', expandido);
});

/* ================= INTERACCIÓN EDITOR FECHA EXAMEN ================= */
const paneles = crearPaneles({
  obtenerFechaExamen,
  guardarFechaExamen,
  calcularRachaEstudio,
  obtenerColaRepasoHoy,
  necesitaInicializarMazo
});

/* ================= RENDER DE LA TABLA DE TESTS ================= */
const tabla = crearTabla({
  obtenerProgreso,
  obtenerHistorialTest,
  borrarProgreso,
  obtenerModoSeleccionado: temas.obtenerModoSeleccionado,
  guardarModoSeleccionado: temas.guardarModoSeleccionado,
  renderDashboard,
  abrirGraficaTest
});

/* ================= MODAL DE EVOLUCIÓN ================= */
document.getElementById('btnCerrarModal').addEventListener('click', cerrarModalGrafica);

document.getElementById('modalGrafica').addEventListener('click', (e) => {
  if (e.target.id === 'modalGrafica') {
    cerrarModalGrafica();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('modalGrafica').classList.contains('activo')) {
    cerrarModalGrafica();
  }
});

/* ================= MODAL CONFIGURACIÓN ANKI ================= */
crearModalAnki({
  obtenerConfigAnki,
  guardarConfigAnki,
  sincronizarNuevosTestsAlMazo,
  reiniciarProgresoAnki,
  alCambiar: paneles.renderAnki
});

document.getElementById('btnExportarJSON').addEventListener('click', exportarJSON);

document.getElementById('inputJson').addEventListener('change', (e) => {
  if (e.target.files[0]) {
    importarJSON(e.target.files[0], renderDashboard);
  }
});

// Pinta al instante con lo local y luego actualiza desde Supabase
renderDashboard();
const raizPanel = document.documentElement;
if (raizPanel.classList.contains('home-skeleton-loading')) {
  const pesosFuente = [400, 500, 600, 700, 800];
  const textoMuestraFuente = 'dgt-eando Tu panel de preparación teórica 0123456789 áéíóú';
  const cargasFuente = pesosFuente.map((peso) =>
    document.fonts.load(`${peso} 16px "Bricolage Grotesque"`, textoMuestraFuente)
  );
  Promise.allSettled(cargasFuente).then((resultados) => {
    resultados
      .filter((resultado) => resultado.status === 'rejected')
      .forEach((resultado) => console.error('No se pudo cargar un peso de Bricolage Grotesque:', resultado.reason));
    return document.fonts.ready;
  }).then(() => {
    raizPanel.classList.add('home-skeleton-atomic-update');
    raizPanel.classList.remove('home-skeleton-loading');
    raizPanel.removeAttribute('aria-busy');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => raizPanel.classList.remove('home-skeleton-atomic-update'));
    });
  });
}
sincronizarDesdeNube()
  .then(() => { renderDashboard(); return sincronizarTestsSiToca(); })
  .then((r) => { if (r && r.anadidas > 0) renderDashboard(); });
