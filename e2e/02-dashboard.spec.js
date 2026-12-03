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

test('el selector de nuevas tarjetas está en la sección 2 y limita la entrada manual a 200', async ({ page, app }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await app.seedProgress({});
  await page.goto('index.html');
  await page.locator('#btnConfigAnki').click();

  const limiteDiario = page.locator('#ankiLimiteDiario');
  await page.locator('label.opcion-pildora').filter({ hasText: 'Personalizado' }).click();
  await expect(limiteDiario).toBeVisible();
  await expect(limiteDiario).toHaveAttribute('max', '200');
  await expect(page.locator('#ankiLimiteDiarioSelect')).toHaveCount(0);

  const nuevasSelect = page.locator('#ankiLimiteNuevasSelect');
  const nuevasTrigger = page.locator('#ankiLimiteNuevasTrigger');
  const nuevasDialog = page.locator('#ankiNuevasDialog');
  const nuevasInput = page.locator('#ankiLimiteNuevas');
  const btnNuevasManual = page.locator('#btnAnkiNuevasManual');
  await expect(nuevasTrigger).toBeVisible();
  await expect(nuevasSelect).toBeHidden();
  await expect(nuevasSelect.locator('option')).toHaveCount(7);
  await expect(page.locator('#ankiNuevasSinLimite')).toHaveCount(0);
  const modal = page.locator('.modal-anki');
  const alturaModal = await modal.evaluate((element) => element.getBoundingClientRect().height);
  await nuevasTrigger.click();
  await expect(nuevasDialog).toBeVisible();
  await expect(nuevasDialog.locator('[role="option"]')).toHaveCount(7);
  const opcionesGrid = nuevasDialog.locator('.anki-ritmo-opciones');
  expect(await opcionesGrid.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(2);
  const opcionVeinte = nuevasDialog.locator('[data-value="20"]');
  const opcionDoscientas = nuevasDialog.locator('[data-value="200"]');
  await expect(nuevasDialog).toHaveCSS('max-width', '520px');
  await expect(opcionVeinte).toHaveCSS('grid-column-start', '1');
  await expect(opcionVeinte).toHaveCSS('grid-column-end', '-1');
  await expect(opcionVeinte.locator('.anki-ritmo-opcion-titulo')).toContainText('20 tarjetas/día');
  await expect(opcionVeinte.locator('.anki-ritmo-opcion-titulo')).not.toContainText('20 tarjetas nuevas/día');
  await expect(nuevasDialog.locator('[data-value="5"] .anki-ritmo-opcion-titulo')).toContainText('🐢');
  await expect(nuevasDialog.locator('[data-value="5"] .anki-ritmo-opcion-descripcion')).not.toContainText('🐢');
  await expect(nuevasDialog.locator('[data-value="10"] .anki-ritmo-opcion-titulo')).toContainText('🧘');
  await expect(nuevasDialog.locator('[data-value="10"] .anki-ritmo-opcion-descripcion')).not.toContainText('🧘');
  const opcionSeleccionada = nuevasDialog.locator('[aria-selected="true"]');
  await expect(opcionSeleccionada).toHaveCSS('border-top-width', '2px');
  expect(await opcionSeleccionada.locator('.anki-ritmo-opcion-titulo').evaluate((element) =>
    getComputedStyle(element, '::after').content
  )).toBe('"✓"');
  const dimensionesDialogo = await nuevasDialog.evaluate((element) => ({
    alto: element.clientHeight,
    contenido: element.scrollHeight
  }));
  expect(dimensionesDialogo.contenido).toBeLessThanOrEqual(dimensionesDialogo.alto + 1);
  const alturasTarjetas = await opcionesGrid.locator('.anki-ritmo-opcion').evaluateAll((opciones) =>
    opciones.map((opcion) => opcion.getBoundingClientRect().height)
  );
  expect(alturasTarjetas[0]).toBe(alturasTarjetas[1]);
  expect(alturasTarjetas[3]).toBe(alturasTarjetas[4]);
  expect(alturasTarjetas[5]).toBe(alturasTarjetas[6]);
  await expect(opcionVeinte.locator('.anki-ritmo-opcion-tiempo')).toHaveText('Completarás todo el temario en ~4 meses y medio');
  await expect(opcionVeinte.locator('.anki-ritmo-badge--recomendado')).toHaveText('Recomendado');
  await expect(opcionVeinte.locator('.anki-ritmo-opcion-descripcion')).toContainText('El equilibrio perfecto');
  await expect(opcionVeinte.locator('.anki-ritmo-opcion-descripcion')).not.toHaveCSS('text-overflow', 'ellipsis');
  const tiemposEsperados = [
    ['5', 'Temario en ~17 meses'],
    ['10', 'Temario en ~8,5 meses'],
    ['20', 'Completarás todo el temario en ~4 meses y medio'],
    ['30', 'Temario en < 3 meses'],
    ['50', 'Examen en < 2 meses'],
    ['100', 'Examen en < 1 mes'],
    ['200', 'Contrarreloj: ≤ 2 semanas']
  ];
  for (const [cantidad, tiempo] of tiemposEsperados) {
    await expect(nuevasDialog.locator(`[data-value="${cantidad}"] .anki-ritmo-opcion-tiempo`)).toHaveText(tiempo);
  }
  expect(await modal.evaluate((element) => element.getBoundingClientRect().height)).toBe(alturaModal);
  await opcionVeinte.click();
  await expect(nuevasDialog).toBeHidden();
  await expect(nuevasTrigger).toContainText('20 tarjetas nuevas/día');

  await nuevasTrigger.click();
  await page.keyboard.press('Escape');
  await expect(nuevasDialog).toBeHidden();
  await expect(page.locator('#modalAnki')).toHaveClass(/activo/);

  await page.setViewportSize({ width: 390, height: 844 });
  await nuevasTrigger.click();
  expect(await opcionesGrid.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(1);
  await page.mouse.click(5, 5);
  await expect(nuevasDialog).toBeHidden();

  await btnNuevasManual.click();
  await expect(nuevasInput).toBeVisible();
  await expect(nuevasInput).toHaveValue('20');

  await nuevasInput.fill('220');
  await expect(nuevasInput).toHaveValue('200');
  await nuevasInput.fill('999');
  await expect(nuevasInput).toHaveValue('200');

  const ordenTrigger = page.locator('#ankiOrdenTrigger');
  await ordenTrigger.click();
  await expect(page.locator('#ankiOrdenMenu')).toBeVisible();
  await page.locator('#ankiOrdenMenu [data-value="aleatorio"]').click();
  await expect(ordenTrigger).toContainText('Aleatorio (mezclado)');
});

test('muestra el estado pendiente solo en la píldora y conserva el skeleton compacto', async ({ page, app }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await app.seedProgress({
    _meta: { diasRepasoInteligente: [activityDate(-1)] },
    _tarjetas: {}
  });
  await page.goto('index.html');

  const badge = page.locator('#rachaBadge');
  await expect(badge).toHaveText('Pendiente hoy');
  await expect(badge).not.toHaveClass(/completado/);
  await expect(page.locator('#rachaMensaje, .racha-mensaje')).toHaveCount(0);

  const resumen = page.locator('.resumen-examenes');
  const alturasNormales = await resumen.locator('.widget-card').evaluateAll((cards) =>
    cards.map((card) => card.getBoundingClientRect().height)
  );
  expect(alturasNormales.every((altura) => altura < 199)).toBe(true);

  await page.evaluate(() => document.documentElement.classList.add('home-skeleton-loading'));
  const alturasSkeleton = await resumen.locator('.widget-card').evaluateAll((cards) =>
    cards.map((card) => card.getBoundingClientRect().height)
  );
  expect(alturasSkeleton).toEqual(alturasNormales);
});

test('mantiene ocultas las tarjetas hasta cargar datos e imágenes y calcula su layout antes de animar', async ({ page, app }) => {
  await app.seedProgress({
    _meta: { ankiInicializado: true },
    _tarjetas: {
      '001_01': {
        testId: 1,
        preguntaIdx: 0,
        madurez: 'nueva',
        fallos: 0,
        categoria: 'Señales'
      }
    }
  }, { anki_sync_tests: '1' });
  await page.goto('index.html');
  await page.waitForLoadState('networkidle');

  let liberarDatos;
  let liberarImagen;
  let iniciarDatos;
  let iniciarImagen;
  const datosIniciados = new Promise((resolve) => { iniciarDatos = resolve; });
  const imagenIniciada = new Promise((resolve) => { iniciarImagen = resolve; });
  const esperaDatos = new Promise((resolve) => { liberarDatos = resolve; });
  const esperaImagen = new Promise((resolve) => { liberarImagen = resolve; });

  await page.route('**/rest/v1/progreso**', async (route) => {
    iniciarDatos();
    await esperaDatos;
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.route('**/slow-card.png', async (route) => {
    iniciarImagen();
    await esperaImagen;
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=', 'base64')
    });
  });

  try {
    await page.locator('#btnAbrirTemas').click();
    await datosIniciados;
    await expect(page.locator('#vista-temas')).toBeVisible();
    await expect(page.locator('#vista-temas .temas-cabecera')).toBeVisible();
    await expect(page.locator('#estadoTemas')).toBeEmpty();
    await expect(page.locator('#listaTemas')).toBeHidden();
    await expect(page.locator('#listaTemas .tema-card').first()).toBeAttached();

    await page.locator('#listaTemas .tema-card').first().evaluate((tarjeta) => {
      const imagen = document.createElement('img');
      imagen.src = '/slow-card.png';
      tarjeta.append(imagen);
    });
    liberarDatos();

    await imagenIniciada;
    await expect(page.locator('#listaTemas')).toBeHidden();
    await expect(page.locator('#estadoTemas')).toBeEmpty();
    await page.evaluate(() => {
      window.__transicionTarjeta = false;
      document.addEventListener('transitionrun', (evento) => {
        if (
          evento.target === document.querySelector('#listaTemas .tema-card') &&
          evento.propertyName === 'opacity'
        ) {
          window.__transicionTarjeta = true;
          const caja = evento.target.getBoundingClientRect();
          window.__posicionTarjetaAlAnimar = {
            left: evento.target.offsetLeft,
            top: evento.target.offsetTop,
            width: evento.target.offsetWidth,
            height: evento.target.offsetHeight,
            visualLeft: caja.left,
            visualTop: caja.top
          };
        }
      });
    });
    liberarImagen();

    await expect(page.locator('#listaTemas')).toBeVisible();
    await expect(page.locator('#listaTemas')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('#estadoTemas')).toBeEmpty();
    await expect(page.locator('#listaTemas')).not.toContainText('Cargando…');
    await expect.poll(() => page.evaluate(() => {
      const imagen = document.querySelector('#listaTemas img');
      return imagen?.complete && imagen.naturalWidth === 1;
    })).toBe(true);

    await expect.poll(() => page.evaluate(() => window.__transicionTarjeta)).toBe(true);
    const geometriaAlAnimar = await page.evaluate(() => window.__posicionTarjetaAlAnimar);
    const geometriaFinal = await page.locator('#listaTemas .tema-card').first().evaluate((tarjeta) => ({
      left: tarjeta.offsetLeft,
      top: tarjeta.offsetTop,
      width: tarjeta.offsetWidth,
      height: tarjeta.offsetHeight
    }));
    expect(await page.evaluate(() => window.__transicionTarjeta)).toBe(true);
    expect(geometriaAlAnimar?.width).toBe(geometriaFinal.width);
    expect(geometriaAlAnimar?.height).toBe(geometriaFinal.height);
    expect(geometriaAlAnimar?.left).toBe(geometriaFinal.left);
    expect(geometriaAlAnimar?.top).toBe(geometriaFinal.top);
  } finally {
    liberarDatos();
    liberarImagen();
  }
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
  await expect(page.locator('#rachaBadge')).toHaveText('¡Gran ritmo! Objetivo de hoy cumplido');
  await expect(page.locator('#rachaBadge')).toHaveClass(/completado/);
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

test('cicla los días fáciles entre normal, suave y mínimo y conserva la selección', async ({ page, app }) => {
  await app.seedProgress({ _meta: {} });
  await page.goto('index.html');
  await page.locator('#btnConfigAnki').click();

  const sabado = page.locator('.anki-dia-facil').nth(5);
  await expect(page.locator('.anki-dia-facil')).toHaveCount(7);
  await expect(sabado).toHaveAttribute('aria-label', 'Sábado: Normal');
  await expect(page.locator('.anki-dias-faciles-instruccion')).toHaveText('Pulsa un día para alternarlo');
  await expect(page.locator('.anki-dias-faciles-leyenda')).toContainText('Normal: ritmo habitual');
  await expect(page.locator('.anki-dias-faciles-leyenda')).toContainText('Suave: mitad de carga');
  await expect(page.locator('.anki-dias-faciles-leyenda')).toContainText('Mínimo: solo repasos urgentes');

  const margenesTarjetas = await page.locator('#ankiDiasFaciles').evaluate((grid) => {
    const titulo = grid.parentElement.querySelector('.anki-dias-faciles-titulo').getBoundingClientRect();
    const tarjetas = grid.getBoundingClientRect();
    return {
      izquierdo: Math.abs(tarjetas.left - titulo.left),
      derecho: Math.abs(titulo.right - tarjetas.right)
    };
  });
  expect(margenesTarjetas.izquierdo).toBeLessThan(1);
  expect(margenesTarjetas.derecho).toBeLessThan(1);

  await sabado.click();
  await expect(sabado).toHaveAttribute('data-estado', 'suave');
  await expect(sabado).toHaveCSS('border-top-color', 'rgb(48, 127, 226)');
  const colorBordeAzul = await sabado.evaluate((elemento) => getComputedStyle(elemento).borderTopColor);
  await expect.poll(() => sabado.locator('.anki-dia-facil-progreso').evaluate((relleno) =>
    relleno.getBoundingClientRect().height / relleno.parentElement.getBoundingClientRect().height
  )).toBeCloseTo(0.5, 1);

  await sabado.click();
  await expect(sabado).toHaveAttribute('data-estado', 'minimo');
  await expect(sabado).toHaveCSS('border-style', 'dashed');
  await expect(sabado).toHaveCSS('border-top-width', '2px');
  await expect(sabado).toHaveCSS('border-top-color', colorBordeAzul);
  await expect(sabado.locator('.anki-dia-facil-estado')).toHaveText('Mínimo');

  await sabado.click();
  await expect(sabado).toHaveAttribute('data-estado', 'normal');
  await sabado.click();
  await page.locator('#btnAnkiGuardar').click();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('progreso_tests'))._meta.ankiConfig.diasFaciles
  )).toEqual(['normal', 'normal', 'normal', 'normal', 'normal', 'suave', 'normal']);

  await page.locator('#btnConfigAnki').click();
  await expect(page.locator('.anki-dia-facil').nth(5)).toHaveAttribute('data-estado', 'suave');
});
