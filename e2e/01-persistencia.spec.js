import { test, expect } from './fixtures.js';
import { answerEveryExamQuestion } from './helpers.js';

test('guarda intentos, resultados e historial en localStorage y simula el upsert de progreso', async ({ page, app }) => {
  await app.seedProgress({});
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();
  await answerEveryExamQuestion(page);
  await page.locator('#btnCorregir').click();
  await expect(page.locator('#resultadoPanel')).toContainText('30');
  await expect.poll(() => page.evaluate(() => {
    const progreso = JSON.parse(localStorage.getItem('progreso_tests'));
    return progreso.test_001;
  })).toMatchObject({ intentos: 1, aciertos: 30, fallos: 0 });

  const resultado = await page.evaluate(() => JSON.parse(localStorage.getItem('progreso_tests')).test_001);
  expect(resultado.historial).toHaveLength(1);
  expect(resultado.historial[0]).toMatchObject({ fallos: 0 });
  expect(resultado.historial[0].fecha).toBeTruthy();

  await page.reload();
  const persistido = await page.evaluate(() => JSON.parse(localStorage.getItem('progreso_tests')).test_001);
  expect(persistido).toEqual(resultado);
  expect(app.supabaseRequests.some((request) =>
    request.method === 'POST' && request.pathname === '/rest/v1/progreso'
  )).toBe(true);
});
