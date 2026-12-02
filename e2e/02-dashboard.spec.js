import { test, expect } from './fixtures.js';
import { activityDate, localDate } from './helpers.js';

test('actualiza fecha, racha, resumen Anki y tabla desde el progreso sembrado', async ({ page, app }) => {
  const seeded = {
    _meta: {
      fechaExamen: localDate(10),
      diasRepasoInteligente: [activityDate(-1), activityDate()]
    },
    _tarjetas: {
      '001_01': { testId: 1, preguntaIdx: 0, madurez: 'nueva', fallos: 0, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: localDate() },
      '001_02': { testId: 1, preguntaIdx: 1, madurez: 'aprendiendo', fallos: 1, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: localDate() },
      '002_01': { testId: 2, preguntaIdx: 0, madurez: 'madura', fallos: 0, aciertosSeguidos: 2, intervaloDias: 7, proximaRevision: localDate(7) }
    },
    test_001: {
      intentos: 2, aciertos: 27, fallos: 3, ultimo: activityDate(),
      historial: [
        { intento: 1, fecha: activityDate(-1), aciertos: 25, fallos: 5 },
        { intento: 2, fecha: activityDate(), aciertos: 27, fallos: 3 }
      ]
    },
    test_002: {
      intentos: 1, aciertos: 29, fallos: 1, ultimo: activityDate(-1),
      historial: [{ intento: 1, fecha: activityDate(-1), aciertos: 29, fallos: 1 }]
    }
  };
  await app.seedProgress(seeded);
  await page.goto('index.html');

  await expect(page.locator('#rachaDiasTexto')).toHaveText('2');
  await expect(page.locator('#ankiTotalSeguimiento')).toHaveText('3 en seguimiento');
  await expect(page.locator('#ankiCuotaNum')).toHaveText('1');
  const testOne = page.locator('.fila-test[data-num="001"]');
  await expect(testOne).toHaveAttribute('href', 'test.html?id=001&modo=examen');
  await expect(testOne.locator('.celda-fallos')).toContainText('3');
  await expect(testOne.locator('div').nth(3)).toHaveText('2');

  const initialCounter = Number(await page.locator('#examenDiasNum').textContent());
  await page.locator('#btnFechaExamen').click();
  await page.locator('#inputFechaExamen').fill(localDate(25));
  await page.locator('#btnGuardarFecha').click();
  await expect(page.locator('#examenDiasNum')).toHaveText('25');
  expect(Number(await page.locator('#examenDiasNum').textContent())).not.toBe(initialCounter);
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('progreso_tests'))._meta.fechaExamen
  )).toBe(localDate(25));
});
