import { test, expect } from './fixtures.js';
import { answerEveryExamQuestion } from './helpers.js';

test('avisa al cruzar el umbral y corrige automáticamente al agotarse el tiempo', async ({ page, app }) => {
  await app.seedProgress({});
  await page.clock.install();
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();
  await expect(page.locator('#temporizadorExamen')).toBeVisible();

  await page.clock.fastForward(25 * 60 * 1000);
  await expect(page.locator('#temporizadorExamen')).toHaveClass(/temporizador-examen--urgente/);
  await page.clock.fastForward(5 * 60 * 1000);
  await expect(page.locator('#resultadoPanel')).toBeVisible();
  await expect(page.locator('#resultadoPanel')).toContainText('Fallos: 30');
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('progreso_tests')).test_001?.intentos
  )).toBe(1);
});

test('permite corregir manualmente y presenta el panel final', async ({ page, app }) => {
  await app.seedProgress({});
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();
  await answerEveryExamQuestion(page);
  await page.locator('#btnCorregir').click();
  await expect(page.locator('#resultadoPanel')).toBeVisible();
  await expect(page.locator('#resultadoPanel')).toContainText('¡APTO!');
  await expect(page.locator('#estadoGuardado')).toContainText('Progreso guardado en la nube');
});
