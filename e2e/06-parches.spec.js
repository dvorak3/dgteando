import { test, expect } from './fixtures.js';
import { answerEveryExamQuestion } from './helpers.js';

test('guarda localmente una corrección y la ve al reabrir el test', async ({ page, app }) => {
  await app.seedProgress({});
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();

  await page.locator('.btn-bandera-test').first().click();
  await expect(page.locator('#modalCorreccion')).toHaveClass(/activo/);
  await page.locator('#corrEnunciado').fill('Enunciado corregido desde Playwright');
  await page.locator('#corrGuardar').click();
  await expect(page.locator('#modalCorreccion')).not.toHaveClass(/activo/);
  await expect.poll(() => page.evaluate(() => {
    const progreso = JSON.parse(localStorage.getItem('progreso_tests'));
    return progreso._parchesPreguntas?.['001_01']?.enunciado;
  })).toBe('Enunciado corregido desde Playwright');
  const cola = await page.evaluate(() => JSON.parse(localStorage.getItem('flags_sesion_pendientes')));
  expect(cola.flags).toHaveLength(1);

  const reopenedPage = await app.openPage();
  await reopenedPage.goto('test.html?id=001&modo=examen');
  await expect(reopenedPage.locator('#formTest')).toBeVisible();
  await expect(reopenedPage.locator('#pregunta-0 .pregunta-enunciado')).toContainText('Enunciado corregido desde Playwright');

  await answerEveryExamQuestion(page);
  await page.locator('#btnCorregir').click();
  await expect(page.locator('#resultadoPanel')).toBeVisible();
});

test('permite salir y conserva la corrección local si falla la sincronización', async ({ page, app }) => {
  await app.seedProgress({});
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();

  await page.locator('.btn-bandera-test').first().click();
  await page.locator('#corrEnunciado').fill('Corrección local pendiente de sincronización');
  await page.locator('#corrGuardar').click();
  await expect(page.locator('#modalCorreccion')).not.toHaveClass(/activo/);

  let liberarSubida;
  let iniciarSubida;
  let finalizarSubida;
  const subidaIniciada = new Promise((resolve) => { iniciarSubida = resolve; });
  const subidaTerminada = new Promise((resolve) => { finalizarSubida = resolve; });
  await page.route('**/rest/v1/flags_preguntas*', async (route) => {
    iniciarSubida();
    await new Promise((resolve) => { liberarSubida = resolve; });
    await route.fulfill({ status: 500, body: 'fallo simulado' });
    finalizarSubida();
  });

  await page.locator('#btnVolverCabecera').click();
  await subidaIniciada;
  await expect(page).toHaveURL(/index\.html/);
  const cola = await page.evaluate(() => JSON.parse(localStorage.getItem('flags_sesion_pendientes')));
  expect(cola.flags).toHaveLength(1);
  expect(cola.flags[0].enunciado).toBe('Corrección local pendiente de sincronización');
  liberarSubida();
  await subidaTerminada;
  const colaTrasFallo = await page.evaluate(() => JSON.parse(localStorage.getItem('flags_sesion_pendientes')));
  expect(colaTrasFallo.flags).toHaveLength(1);
  expect(colaTrasFallo.flags[0].enunciado).toBe('Corrección local pendiente de sincronización');
});

test('añade una pregunta y simula la subida de una imagen pequeña a Storage', async ({ page, app }) => {
  await app.seedProgress({});
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();

  await page.locator('.btn-bandera-test').first().click();
  await page.locator('#corrEnunciado').fill('Corrección existente en el mismo lote');
  await page.locator('#corrGuardar').click();
  await expect(page.locator('#modalCorreccion')).not.toHaveClass(/activo/);

  await page.locator('#btnAnadirPregunta').click();
  await expect(page.locator('#corrTitulo')).toContainText('Añadir pregunta');
  await expect(page.locator('#corrImagenCampo')).toBeVisible();
  await page.locator('#corrEnunciado').fill('Pregunta nueva añadida desde Playwright');
  await page.locator('#corrOpcion0').fill('Respuesta correcta');
  await page.locator('#corrOpcion1').fill('Respuesta incorrecta');
  await page.locator('#corrRadio0').check();
  await page.locator('#corrImagenArchivo').setInputFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=', 'base64')
  });
  await page.locator('#corrGuardar').click();
  await expect(page.locator('#pregunta-30 .pregunta-enunciado')).toContainText('Pregunta nueva añadida desde Playwright');

  await answerEveryExamQuestion(page);
  await page.locator('#btnCorregir').click();
  await expect(page.locator('#resultadoPanel')).toBeVisible();
  expect(app.supabaseRequests.some((request) =>
    request.method === 'POST' && request.pathname.includes('/storage/v1/object/preguntas-pendientes/')
  )).toBe(true);
  expect(app.supabaseRequests.some((request) =>
    request.method === 'POST' && request.pathname === '/rest/v1/flags_preguntas'
  )).toBe(true);
  const filasFlags = JSON.parse(app.supabaseRequests.find((request) =>
    request.method === 'POST' && request.pathname === '/rest/v1/flags_preguntas'
  ).body);
  expect(filasFlags.map((fila) => fila.es_nueva)).toEqual([false, true]);
  expect(app.supabaseRequests.some((request) =>
    request.method === 'POST' && request.pathname === '/rest/v1/flags_sesiones'
  )).toBe(true);
});
