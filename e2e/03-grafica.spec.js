import { test, expect } from './fixtures.js';
import { activityDate } from './helpers.js';

test('carga Chart.js al abrir la gráfica y reutiliza un único canvas al reabrir', async ({ page, app }) => {
  await app.seedProgress({
    test_001: {
      intentos: 2, aciertos: 26, fallos: 4, ultimo: activityDate(),
      historial: [
        { intento: 1, fecha: activityDate(-1), fallos: 6 },
        { intento: 2, fecha: activityDate(), fallos: 4 }
      ]
    }
  });
  const chartRequests = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script' && /chart|\/auto-|assets\/auto-/i.test(request.url())) {
      chartRequests.push(request.url());
    }
  });
  await page.goto('index.html');
  await expect(page.locator('#modalGrafica')).not.toHaveClass(/activo/);
  expect(chartRequests).toHaveLength(0);

  const openGraph = async () => {
    await page.locator('.fila-test[data-num="001"] .celda-fallos').click();
    await expect(page.locator('#modalGrafica')).toHaveClass(/activo/);
    await expect.poll(() => page.locator('#canvasEvolucion').evaluate((canvas) =>
      canvas.width > 0 && canvas.height > 0
    )).toBe(true);
  };
  await openGraph();
  expect(chartRequests.length).toBeGreaterThan(0);
  const requestCountAfterFirstOpen = chartRequests.length;
  await page.locator('#btnCerrarModal').click();
  await expect(page.locator('#modalGrafica')).not.toHaveClass(/activo/);
  await openGraph();
  expect(await page.locator('#chartWrapper canvas').count()).toBe(1);
  expect(chartRequests).toHaveLength(requestCountAfterFirstOpen);
});
