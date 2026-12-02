import { test, expect } from './fixtures.js';
import { answerEveryExamQuestion } from './helpers.js';

test('el header solo muestra la línea cuando está sticky', async ({ page, app }) => {
  await app.seedProgress({});
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();

  const header = page.locator('.test-title-row');
  await expect(header).not.toHaveClass(/is-sticky/);

  await page.evaluate(() => window.scrollTo(0, 200));
  await expect(header).toHaveClass(/is-sticky/);

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(header).not.toHaveClass(/is-sticky/);
});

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

test('recalcula fallos del último intento y Anki al cambiar una respuesta correcta', async ({ page, app }) => {
  await app.seedProgress({});
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();
  await answerEveryExamQuestion(page);
  await page.locator('#btnCorregir').click();
  await expect(page.locator('#resultadoPanel')).toContainText('Fallos: 0');
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('progreso_tests')).test_001?.intentos
  )).toBe(1);

  await page.locator('.btn-bandera-test').first().click();
  await page.locator('#corrRadio1').check();
  await page.locator('#corrGuardar').click();

  await expect(page.locator('#resultadoPanel')).toContainText('Fallos: 1');
  await expect(page.locator('#resultadoPanel')).toContainText('Aciertos: 29');
  await expect(page.locator('#resultadoPanel')).toContainText('Veces realizado: 1');
  await expect(page.locator('#lbl-0-0')).toHaveClass(/opcion--fallo/);
  await expect(page.locator('#lbl-0-1')).toHaveClass(/opcion--correcta/);
  await expect(page.locator('input[name="p_0"][value="0"]')).toBeChecked();
  await expect(page.locator('input[name="p_0"][value="1"]')).not.toBeChecked();
  await expect(page.locator('#estadoGuardado')).toContainText('1 fallo añadido al repaso Anki');
  await expect.poll(() => page.evaluate(() => {
    const progreso = JSON.parse(localStorage.getItem('progreso_tests'));
    return {
      intentos: progreso.test_001.intentos,
      fallos: progreso.test_001.fallos,
      fallosEnHistorial: progreso.test_001.historial.at(-1).fallos,
      falloTarjeta: progreso._tarjetas?.['001_01']?.fallos
    };
  })).toEqual({
    intentos: 1,
    fallos: 1,
    fallosEnHistorial: 1,
    falloTarjeta: 1
  });

  await page.locator('.btn-bandera-test').first().click();
  await page.locator('#corrRadio0').check();
  await page.locator('#corrGuardar').click();

  await expect(page.locator('#resultadoPanel')).toContainText('Fallos: 0');
  await expect(page.locator('#resultadoPanel')).toContainText('Aciertos: 30');
  await expect(page.locator('#resultadoPanel')).toContainText('Veces realizado: 1');
  await expect(page.locator('#lbl-0-0')).toHaveClass(/opcion--correcta/);
  await expect(page.locator('#lbl-0-1')).not.toHaveClass(/opcion--correcta/);
  await expect(page.locator('input[name="p_0"][value="0"]')).toBeChecked();
  await expect(page.locator('input[name="p_0"][value="1"]')).not.toBeChecked();
  await expect.poll(() => page.evaluate(() => {
    const progreso = JSON.parse(localStorage.getItem('progreso_tests'));
    return {
      intentos: progreso.test_001.intentos,
      fallos: progreso.test_001.fallos,
      fallosEnHistorial: progreso.test_001.historial.at(-1).fallos
    };
  })).toEqual({
    intentos: 1,
    fallos: 0,
    fallosEnHistorial: 0
  });
});
