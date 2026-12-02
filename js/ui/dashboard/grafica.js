/**
 * @module
 * @remarks
 * Gestiona la gráfica de evolución de fallos y el modal que la contiene.
 *
 * @typedef {Object} HistorialIntentoTest
 * @property {number} [intento] Número de intento registrado.
 * @property {string} [fecha] Fecha legible del intento.
 * @property {number|string} fallos Número de fallos del intento.
 */

/** @type {import('chart.js').Chart|null} Instancia activa de la gráfica de evolución de fallos. */
let chartInstancia = null;
/** @type {Promise<typeof import('chart.js/auto').default>|null} */
let chartLibraryPromise = null;

/** @type {Object} Plugin que dibuja el umbral de aprobado. */
const lineaLimitePlugin = {
  id: 'lineaLimiteAprobado',
  /**
   * Dibuja en la gráfica la línea horizontal que marca el máximo de fallos aprobado.
   * @param {import('chart.js').Chart} chart Instancia de Chart.js que se está dibujando.
   * @returns {void}
   */
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
    if (!y) return;
    const yPos = y.getPixelForValue(3);

    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(107, 114, 128, 0.7)';
    ctx.moveTo(left, yPos);
    ctx.lineTo(right, yPos);
    ctx.stroke();
    ctx.restore();
  }
};

/**
 * Abre la gráfica de evolución de fallos de un test.
 * @param {string} numStr Número de test con el formato usado en sus claves de progreso.
 * @param {(clave: string) => HistorialIntentoTest[]} obtenerHistorialTest Obtiene el historial del test.
 * @returns {Promise<void>}
 */
export async function abrirGraficaTest(numStr, obtenerHistorialTest) {
  const clave = `test_${numStr}`;
  /** @type {HistorialIntentoTest[]} */
  const historial = typeof obtenerHistorialTest === 'function' ? obtenerHistorialTest(clave) : [];

  document.getElementById('modalTitulo').textContent = `Evolución Test ${numStr}`;
  const modal = document.getElementById('modalGrafica');
  modal.classList.add('activo');
  const chartError = document.getElementById('chartError');
  const chartLoading = document.getElementById('chartLoading');
  const chartWrapper = document.getElementById('chartWrapper');
  chartError.hidden = true;

  let Chart;
  if (!chartLibraryPromise) {
    chartLoading.hidden = false;
    chartWrapper.setAttribute('aria-busy', 'true');
    chartLibraryPromise = import('chart.js/auto').then((module) => module.default);
  }

  try {
    Chart = await chartLibraryPromise;
  } catch (error) {
    chartLibraryPromise = null;
    chartLoading.hidden = true;
    chartWrapper.removeAttribute('aria-busy');
    chartError.hidden = false;
    chartError.textContent = 'No se pudo cargar la gráfica. Comprueba tu conexión e inténtalo de nuevo.';
    console.error('No se pudo cargar Chart.js:', error);
    return;
  }
  chartLoading.hidden = true;
  chartWrapper.removeAttribute('aria-busy');

  const etiquetas = historial.map((item, idx) => {
    const numIntento = item.intento || (idx + 1);
    const fecha = item.fecha || '';
    return fecha ? `#${numIntento} (${fecha})` : `#${numIntento}`;
  });

  const valoresFallos = historial.map(item => Number(item.fallos) || 0);

  const coloresPuntos = valoresFallos.map(f => f <= 3 ? '#8bc34a' : '#f66e6e');
  const bordesPuntos = valoresFallos.map(f => f <= 3 ? '#558b2f' : '#d32f2f');

  const maxFallos = valoresFallos.length ? Math.max(...valoresFallos) : 0;
  const sugeridoMax = Math.max(5, maxFallos + 1);

  if (chartInstancia) {
    chartInstancia.destroy();
    chartInstancia = null;
  }

  const ctx = document.getElementById('canvasEvolucion').getContext('2d');
  chartInstancia = new Chart(ctx, {
    type: 'line',
    data: {
      labels: etiquetas,
      datasets: [{
        label: 'Fallos',
        data: valoresFallos,
        borderColor: '#367cb8',
        backgroundColor: 'rgba(54, 124, 184, 0.12)',
        borderWidth: 2,
        tension: 0.25,
        fill: true,
        pointBackgroundColor: coloresPuntos,
        pointBorderColor: bordesPuntos,
        pointBorderWidth: 2,
        pointRadius: 6,
        pointHoverRadius: 8,
        pointHitRadius: 16
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
      interaction: {
        mode: 'nearest',
        intersect: false
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          enabled: true,
          backgroundColor: 'rgba(31, 41, 55, 0.95)',
          titleFont: { size: 13, weight: '600' },
          bodyFont: { size: 13 },
          padding: 10,
          cornerRadius: 6,
          displayColors: true,
          callbacks: {
            /**
             * Obtiene el título del tooltip a partir de la etiqueta del punto.
             * @param {Array<{label: string}>} context Elementos de contexto del tooltip.
             * @returns {string} Etiqueta del punto seleccionado.
             */
            title(context) {
              return context[0].label;
            },
            /**
             * Describe los fallos y el resultado del punto del tooltip.
             * @param {{parsed: {y: number}}} context Contexto del punto del tooltip.
             * @returns {string} Texto con el número de fallos y el estado del test.
             */
            label(context) {
              const val = context.parsed.y;
              const estado = val <= 3 ? 'Aprobado' : 'Suspenso';
              return ` Fallos: ${val} (${estado})`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: {
            display: false
          },
          ticks: {
            color: '#6b7280',
            font: { size: 11 },
            maxRotation: 35,
            minRotation: 0
          }
        },
        y: {
          beginAtZero: true,
          suggestedMax: sugeridoMax,
          ticks: {
            stepSize: 1,
            precision: 0,
            color: '#6b7280',
            font: { size: 12 }
          },
          grid: {
            color: '#f3f4f6'
          }
        }
      }
    },
    plugins: [lineaLimitePlugin]
  });
}

/**
 * Cierra el modal de evolución de la gráfica.
 * @returns {void}
 */
export function cerrarModalGrafica() {
  document.getElementById('modalGrafica').classList.remove('activo');
}
