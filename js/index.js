/**
 * @module
 * @remarks
 * Renderiza el panel principal de tests y las interfaces de seguimiento del examen y configuración de repaso Anki.
 * Importa explícitamente sus dependencias de servicios e infraestructura.
 *
 * @typedef {Object} HistorialIntentoTest
 * @property {number} [intento] Número de intento registrado.
 * @property {string} [fecha] Fecha legible del intento.
 * @property {number|string} fallos Número de fallos del intento.
 */

import {
  borrarProgreso,
  calcularRachaEstudio,
  exportarJSON,
  guardarConfigAnki,
  guardarFechaExamen,
  importarJSON,
  obtenerConfigAnki,
  obtenerFechaExamen,
  obtenerHistorialTest
} from './servicios/progreso.js';
import { obtenerProgreso } from './infra/almacen-local.js';
import {
  asegurarCategoriasDGT,
  necesitaInicializarMazo,
  obtenerTarjetas,
  reiniciarProgresoAnki,
  sincronizarNuevosTestsAlMazo,
  sincronizarTestsSiToca
} from './servicios/mazo.js';
import { obtenerColaRepasoHoy, obtenerTarjetasDeTema, obtenerColaPorTema } from './servicios/revision.js';
import { sincronizarDesdeNube } from './servicios/parches.js';
import { TEMAS_DGT } from './motor/categorias.js';
import { iniciarTransicionEntrada, transicionarSalida } from './ui/comun/transiciones.js';
import { abrirGraficaTest, cerrarModalGrafica } from './ui/dashboard/grafica.js';
import { crearCopiaSeguridad } from './ui/dashboard/copia-seguridad.js';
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
  obtenerTarjetasDeTema,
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

const copiaSeguridad = crearCopiaSeguridad({
  exportarJSON,
  importarJSON,
  sincronizarDesdeNube,
  sincronizarTestsSiToca,
  alCambiar: renderDashboard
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
copiaSeguridad.sincronizar();
