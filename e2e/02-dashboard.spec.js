import { test, expect } from './fixtures.js';
import { activityDate, localDate } from './helpers.js';

test('muestra el icono de la app junto al nombre de marca', async ({ page, app }) => {
  await app.seedProgress({});
  await page.goto('index.html');

  const icon = page.locator('.brand-icon');
  await expect(icon).toBeVisible();
  await expect(icon).toHaveAttribute('src', /\/icons\/dgteando-180\.png$/);
  await expect(page.locator('.brand-name')).toHaveText('dgt-eando');
  await expect.poll(() => icon.evaluate((image) => image.naturalWidth)).toBe(180);

  const accentIcon = page.locator('.widget-icon-green:not(.widget-icon-fallo)').first();
  await expect(accentIcon).toHaveCSS('color', 'rgb(48, 127, 226)');
  const accentBackground = await accentIcon.evaluate((element) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d');
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
  });
  expect(accentBackground[2]).toBeGreaterThan(accentBackground[0]);
  expect(accentBackground[2]).toBeGreaterThan(accentBackground[1]);
});

test('actualiza fecha, racha, resumen Anki y tabla desde el progreso sembrado', async ({ page, app }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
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
  await expect(testOne.locator('div').nth(3)).toHaveText('2 veces');

  await page.locator('#btnFechaExamen').click();
  await page.locator('#inputFechaExamen').fill(localDate(25));
  await page.locator('#btnGuardarFecha').click();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('progreso_tests'))._meta.fechaExamen
  )).toBe(localDate(25));
  await expect(page.locator('#examenDiasNum')).toHaveText('25');
});
