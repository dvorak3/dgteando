import { test, expect } from './fixtures.js';
import { localDate } from './helpers.js';

async function mostrarResumenTrasDiezRespuestas(page, app, segundosPorRespuesta) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const tarjetas = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [
    `001_${String(i + 1).padStart(2, '0')}`,
    {
      testId: 1, preguntaIdx: i, madurez: 'aprendiendo', fallos: 1,
      aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: localDate(),
      categoria: 'Velocidad', revisiones: 1
    }
  ]));
  await app.seedProgress({
    _meta: { ankiInicializado: true, fechaExamen: localDate(30) },
    _tarjetas: tarjetas
  }, { anki_sync_tests: '1' });
  await page.goto('test.html?modo=repaso');
  await expect(page.locator('.opcion--tarjeta').first()).toBeVisible();
  await page.evaluate(() => {
    let ahora = performance.now();
    Object.defineProperty(performance, 'now', { configurable: true, value: () => ahora });
    window.avanzarTiempoRespuesta = (milisegundos) => { ahora += milisegundos; };
  });

  for (let i = 0; i < 10; i += 1) {
    await page.evaluate((milisegundos) => window.avanzarTiempoRespuesta(milisegundos), segundosPorRespuesta * 1000);
    await page.locator('.opcion--tarjeta').first().click();
    const botonFacil = page.locator('.repaso-btn-confianza[data-nivel="easy"]');
    await expect(botonFacil).toBeVisible();
    await page.waitForTimeout(250);
    await botonFacil.click();
  }
}

test('inicializa el mazo desde los JSON locales al abrir el modo repaso', async ({ page, app }) => {
  await app.seedProgress({ _meta: {}, _tarjetas: {} });
  await page.goto('test.html?modo=repaso');
  await expect(page.locator('#repasoStage')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.opcion--tarjeta').first()).toBeVisible();
  const mazo = await page.evaluate(() => JSON.parse(localStorage.getItem('progreso_tests')));
  expect(mazo._meta.ankiInicializado).toBe(true);
  expect(Object.keys(mazo._tarjetas).length).toBeGreaterThan(0);
  expect(mazo._tarjetas['001_01']).toBeDefined();
});

test('la práctica por tema respeta el cooldown y no reencola Again antes de tiempo', async ({ page, app }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const hoy = localDate();
  await app.seedProgress({
    _meta: { ankiInicializado: true, fechaExamen: localDate(30) },
    _tarjetas: {
      '001_01': {
        testId: 1, preguntaIdx: 0, madurez: 'aprendiendo', fallos: 1,
        aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: hoy,
        categoria: 'Velocidad', state: 'Learning', learning_steps: 0, revisiones: 1
      },
      '001_02': {
        testId: 1, preguntaIdx: 1, madurez: 'madura', fallos: 4,
        aciertosSeguidos: 2, intervaloDias: 7,
        proximaRevision: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        categoria: 'Velocidad', state: 'Review', revisiones: 5
      },
      '001_03': {
        testId: 1, preguntaIdx: 2, madurez: 'nueva', fallos: 0,
        aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: localDate(1),
        categoria: 'Velocidad', state: 'New'
      }
    }
  }, { anki_sync_tests: '1' });

  await page.goto('test.html?modo=tema&tema=velocidad');
  await expect(page.locator('.opcion--tarjeta').first()).toBeVisible();
  await page.locator('.opcion--tarjeta').first().click();
  await page.waitForTimeout(250);
  await page.locator('.repaso-btn-confianza[data-nivel="again"]').click();

  await expect(page.locator('.opcion--tarjeta').first()).toBeEnabled();
  await page.locator('.opcion--tarjeta').first().click();
  await page.waitForTimeout(250);
  await page.locator('.repaso-btn-confianza[data-nivel="medium"]').click();
  await expect(page.locator('.repaso-final')).toContainText('Has repasado 2 tarjetas');

  const tarjetas = await page.evaluate(() => JSON.parse(localStorage.getItem('progreso_tests'))._tarjetas);
  expect(tarjetas['001_01'].revisiones).toBe(2);
  expect(tarjetas['001_02'].revisiones).toBe(5);
  expect(tarjetas['001_03'].revisiones).toBe(1);
});

test('estima el siguiente bloque con la media de respuesta del bloque completado', async ({ page, app }) => {
  await mostrarResumenTrasDiezRespuestas(page, app, 12);
  await expect(page.getByRole('button', {
    name: 'Continuar respondiendo (~2 min)'
  })).toBeVisible();
});

test('oculta la estimación cuando alcanza cuatro minutos', async ({ page, app }) => {
  await mostrarResumenTrasDiezRespuestas(page, app, 24);
  await expect(page.getByRole('button', {
    name: 'Continuar respondiendo'
  })).toBeVisible();
});

test('previsualiza intervalos FSRS de tarjetas en estado Relearning', async ({ page, app }) => {
  const today = localDate();
  await app.seedProgress({
    _meta: { ankiInicializado: true, fechaExamen: localDate(30) },
    _tarjetas: {
      '001_01': {
        testId: 1,
        preguntaIdx: 0,
        madurez: 'aprendiendo',
        fallos: 1,
        aciertosSeguidos: 0,
        intervaloDias: 1,
        proximaRevision: today,
        revisiones: 2,
        estabilidad: 2,
        dificultad: 5,
        stability: 2,
        difficulty: 5,
        elapsed_days: 1,
        scheduled_days: 1,
        reps: 2,
        lapses: 1,
        learning_steps: 0,
        state: 'Relearning',
        last_review: localDate(-1),
        categoria: 'Velocidad'
      }
    }
  }, { anki_sync_tests: '1' });
  await page.goto('test.html?modo=repaso');
  await expect(page.locator('.opcion--tarjeta').first()).toBeVisible();
  await page.locator('.opcion--tarjeta').first().click();

  await expect(page.locator('.repaso-btn-confianza')).toHaveCount(4);
  await expect(page.locator('.repaso-aviso-intervalos')).toHaveCount(0);
  await expect(page.locator('.repaso-btn-confianza[data-nivel="medium"]')).not.toContainText('No disponible');
});

test('califica con teclas 1-4, actualiza SRS y llega al final con categorías débiles', async ({ page, app }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const due = localDate();
  const seededCards = {
    '001_01': { testId: 1, preguntaIdx: 0, madurez: 'aprendiendo', fallos: 1, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: due, categoria: 'Velocidad', revisiones: 1 },
    '001_02': { testId: 1, preguntaIdx: 1, madurez: 'aprendiendo', fallos: 1, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: due, categoria: 'Velocidad', revisiones: 1 },
    '001_03': { testId: 1, preguntaIdx: 2, madurez: 'madura', fallos: 1, aciertosSeguidos: 1, intervaloDias: 7, proximaRevision: localDate(7), categoria: 'Velocidad', revisiones: 1 }
  };
  await app.seedProgress({
    _meta: { ankiInicializado: true, fechaExamen: localDate(30) },
    _tarjetas: seededCards
  }, { anki_sync_tests: '1' });
  await page.goto('test.html?modo=repaso');
  await expect(page.locator('#repasoStage')).toBeVisible();

  const firstQuestion = page.locator('.opcion--tarjeta').first();
  await firstQuestion.click();
  await page.waitForTimeout(250);
  await page.keyboard.press('4');
  await expect.poll(() => page.evaluate(() => {
    const cards = JSON.parse(localStorage.getItem('progreso_tests'))._tarjetas;
    return Object.values(cards).filter((card) => card.revisiones === 2).length;
  })).toBe(1);
  let state = await page.evaluate(() => JSON.parse(localStorage.getItem('progreso_tests'))._tarjetas);
  const retried = Object.values(state).find((card) => card.revisiones === 2);
  expect(retried).toMatchObject({ intervaloDias: 0, fallos: 2 });
  expect(Date.parse(retried.proximaRevision)).toBeGreaterThan(Date.now());
  expect(Date.parse(retried.proximaRevision)).toBeLessThanOrEqual(Date.now() + 60_000);

  for (let answer = 0; answer < 2; answer += 1) {
    await expect(page.locator('.opcion--tarjeta').first()).toBeEnabled();
    await page.locator('.opcion--tarjeta').first().click();
    await page.waitForTimeout(250);
    await page.keyboard.press(answer === 0 ? '1' : '3');
    await page.waitForTimeout(250);
  }
  await expect(page.locator('.repaso-final')).toBeVisible();
  await expect(page.locator('.repaso-debiles')).toContainText('Velocidad');
});

test('permite salir del repaso con las revisiones pendientes guardadas localmente', async ({ page, app }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const due = localDate();
  await app.seedProgress({
    _meta: { ankiInicializado: true, fechaExamen: localDate(30) },
    _tarjetas: {
      '001_01': { testId: 1, preguntaIdx: 0, madurez: 'aprendiendo', fallos: 1, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: due, categoria: 'Velocidad', revisiones: 1 },
      '001_02': { testId: 1, preguntaIdx: 1, madurez: 'aprendiendo', fallos: 1, aciertosSeguidos: 0, intervaloDias: 0, proximaRevision: due, categoria: 'Velocidad', revisiones: 1 }
    }
  }, { anki_sync_tests: '1' });
  await page.goto('test.html?modo=repaso');
  await expect(page.locator('#repasoStage')).toBeVisible();

  const lecturasAlIniciar = app.supabaseRequests.filter((request) =>
    request.method === 'GET' && request.pathname.endsWith('/progreso')
  ).length;
  await page.locator('.opcion--tarjeta').first().click();
  await expect(page.locator('.repaso-btn-confianza')).toHaveCount(4);
  await page.waitForTimeout(250);
  await page.locator('.repaso-btn-confianza[data-nivel="easy"]').click();
  await expect(page.locator('.opcion--tarjeta').first()).toBeEnabled();
  await expect.poll(() => page.evaluate(() =>
    localStorage.getItem('progreso_tests_pendiente')
  )).toBe('true');

  const subidasAntesDeSalir = app.supabaseRequests.filter((request) =>
    request.method === 'POST' && request.pathname.endsWith('/progreso')
  ).length;
  const lecturasDuranteRepaso = app.supabaseRequests.filter((request) =>
    request.method === 'GET' && request.pathname.endsWith('/progreso')
  ).length;
  expect(lecturasDuranteRepaso).toBe(lecturasAlIniciar);
  expect(subidasAntesDeSalir).toBe(0);

  await page.locator('#repasoSalir').click();
  await expect(page).toHaveURL(/index\.html/);
  const progresoTrasSalir = await page.evaluate(() => ({
    pendiente: localStorage.getItem('progreso_tests_pendiente'),
    revisiones: Object.values(JSON.parse(localStorage.getItem('progreso_tests'))._tarjetas)
      .map((tarjeta) => tarjeta.revisiones)
  }));
  expect(progresoTrasSalir.pendiente).toBe('true');
  expect(Math.max(...progresoTrasSalir.revisiones)).toBeGreaterThan(1);
});

test('deshace la respuesta si una corrección elimina la opción seleccionada', async ({ page, app }) => {
  await app.seedProgress({
    _meta: { ankiInicializado: true, fechaExamen: localDate(30) },
    _tarjetas: {
      '001_01': { testId: 1, preguntaIdx: 0, madurez: 'aprendiendo', fallos: 1, aciertosSeguidos: 0, intervaloDias: 4, proximaRevision: localDate(), revisiones: 3, categoria: 'Velocidad' }
    }
  }, { anki_sync_tests: '1' });
  await page.goto('test.html?modo=repaso');
  await expect(page.locator('#repasoStage')).toBeVisible();

  const pregunta = await page.evaluate(async () => {
    const response = await fetch('data/test_001.json');
    const data = await response.json();
    return data.preguntas[0];
  });
  const programadaAntes = await page.evaluate(() => {
    const tarjeta = JSON.parse(localStorage.getItem('progreso_tests'))._tarjetas['001_01'];
    return {
      intervaloDias: tarjeta.intervaloDias,
      proximaRevision: tarjeta.proximaRevision,
      revisiones: tarjeta.revisiones
    };
  });
  await page.locator('.opcion--tarjeta').filter({ hasText: pregunta.opciones[2] }).click();
  await expect(page.locator('.repaso-btn-confianza')).toHaveCount(4);
  await page.getByRole('button', { name: 'Corregir esta pregunta' }).click();
  await expect(page.locator('#modalCorreccion')).toHaveClass(/activo/);
  await page.locator('#corrOpcion2').fill('');
  await page.locator('#corrGuardar').click();

  await expect(page.locator('#modalCorreccion')).not.toHaveClass(/activo/);
  await expect(page.locator('.repaso-btn-confianza')).toHaveCount(0);
  await expect(page.locator('.opcion--tarjeta').first()).toBeEnabled();
  const programadaDespues = await page.evaluate(() => {
    const tarjeta = JSON.parse(localStorage.getItem('progreso_tests'))._tarjetas['001_01'];
    return {
      intervaloDias: tarjeta.intervaloDias,
      proximaRevision: tarjeta.proximaRevision,
      revisiones: tarjeta.revisiones
    };
  });
  expect(programadaDespues).toEqual(programadaAntes);
});
