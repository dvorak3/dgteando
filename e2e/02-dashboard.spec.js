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

test('el slider de nuevas tarjetas ofrece siete pasos discretos y persiste la selección', async ({ page, app }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await app.seedProgress({});
  await page.goto('index.html');
  await page.locator('#btnConfigAnki').click();

  const limiteDiario = page.locator('#ankiLimiteDiario');
  await page.locator('label.opcion-pildora').filter({ hasText: 'Personalizado' }).click();
  await expect(limiteDiario).toBeVisible();
  await expect(limiteDiario).toHaveAttribute('max', '200');
  await expect(page.locator('#ankiLimiteDiarioSelect')).toHaveCount(0);

  const slider = page.locator('#ankiLimiteNuevasSlider');
  const controlRitmo = page.locator('.anki-ritmo-control');
  const pistaSlider = page.locator('.anki-ritmo-slider');
  const thumb = page.locator('.anki-ritmo-thumb');
  const relleno = page.locator('.anki-ritmo-relleno');
  await expect(page.locator('#ankiNuevasDialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '1 Máximo de revisiones al día' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '2 Máximo de tarjetas nuevas al día' })).toBeVisible();
  await expect(controlRitmo).toHaveCSS('background-color', 'rgb(253, 253, 252)');
  await expect(controlRitmo.locator('#ankiNuevasValor')).toBeVisible();
  await expect(controlRitmo.locator('#ankiNuevasEstado')).toBeVisible();
  await expect(page.locator('#ankiLimiteNuevas')).toHaveCount(0);
  await expect(page.locator('#btnAnkiNuevasManual')).toHaveCount(0);
  await expect(page.locator('#ankiLimiteNuevasSelect')).toHaveCount(0);
  await expect(slider).toBeVisible();
  await expect(slider).toHaveAttribute('min', '0');
  await expect(slider).toHaveAttribute('max', '6');
  await expect(slider).toHaveAttribute('step', '1');
  await expect(thumb).toBeVisible();
  await expect(thumb).toHaveCSS('position', 'absolute');
  await expect(thumb).toHaveCSS('width', '18px');
  await expect.poll(() => thumb.evaluate((element) => getComputedStyle(element).transitionProperty)).toContain('left');
  await expect.poll(() => thumb.evaluate((element) => getComputedStyle(element).transitionDuration)).toContain('0.25s');
  await expect.poll(() => relleno.evaluate((element) => getComputedStyle(element).transitionProperty)).toContain('transform');
  await expect.poll(() => relleno.evaluate((element) => getComputedStyle(element).transitionTimingFunction)).toContain('cubic-bezier(0.4, 0, 0.2, 1)');
  await expect.poll(() => page.locator('#ankiNuevasEstado').evaluate((element) => getComputedStyle(element).transitionProperty)).toContain('background-color');
  await expect.poll(() => page.locator('#ankiNuevasEstado').evaluate((element) => getComputedStyle(element).transitionDuration)).toContain('0.2s');
  await expect.poll(() => page.locator('#ankiRitmoFeedback').evaluate((element) => getComputedStyle(element).transitionDuration)).toContain('0.2s');
  await expect(page.locator('.anki-ritmo-zona')).toHaveCount(0);
  const pasos = page.locator('.anki-ritmo-etiquetas button');
  await expect(pasos).toHaveCount(7);
  const comprobarAlineacion = async () => {
    await expect.poll(() => slider.evaluate((input) => {
      const contenedor = input.parentElement;
      const caja = contenedor.getBoundingClientRect();
      const radio = Number.parseFloat(getComputedStyle(contenedor).getPropertyValue('--anki-ritmo-radio'));
      const marcas = Array.from(contenedor.querySelectorAll('.anki-ritmo-marca'));
      const etiquetas = Array.from(contenedor.querySelectorAll('.anki-ritmo-etiquetas button'));
      const errores = marcas.map((marca, indice) => {
        const punto = marca.getBoundingClientRect();
        const etiqueta = etiquetas[indice].getBoundingClientRect();
        const esperado = caja.left + radio + (caja.width - 2 * radio) * indice / 6;
        return Math.max(Math.abs(punto.left + punto.width / 2 - esperado), Math.abs(etiqueta.left + etiqueta.width / 2 - esperado));
      });
      const indice = Number(input.value);
      const thumb = contenedor.querySelector('.anki-ritmo-thumb').getBoundingClientRect();
      const esperado = caja.left + radio + (caja.width - 2 * radio) * indice / 6;
      errores.push(thumb.width ? Math.abs(thumb.left + thumb.width / 2 - esperado) : Infinity);
      return Math.max(...errores);
    })).toBeLessThan(1);
  };
  const casos = [
    ['5', '🐢 Suave', 'Temario en ~17 meses', 'Ritmo muy suave para tomar contacto sin presión.'],
    ['10', '🧘 Moderado', 'Temario en ~8,5 meses', 'Ideal si empiezas con mucha antelación.'],
    ['20', '⭐ Recomendado', 'Temario en ~4 meses y medio', 'El equilibrio perfecto para aprender sin saturarte de repasos.'],
    ['30', '🏔️ Exigente', 'Temario en < 3 meses', 'Ritmo óptimo de oposición si tienes constancia diaria.'],
    ['50', '⚠️ Intenso', 'Examen en < 2 meses', 'Prepárate para hacer unos 250-300 repasos diarios en pocas semanas.'],
    ['100', '🔥 Muy intenso', 'Examen en < 1 mes', 'Solo si el examen es inminente; acumularás cientos de repasos cada día.'],
    ['200', '⛔ No recomendado', 'Contrarreloj: ≤ 2 semanas', 'Genera una carga masiva de repasos diarios difícil de sostener.']
  ];
  for (const [indice, [cantidad, estado, tiempo, descripcion]] of casos.entries()) {
    await pasos.nth(indice).click();
    await expect(page.locator('#ankiNuevasValor')).toHaveText(cantidad);
    await expect(page.locator('#ankiNuevasEstado')).toHaveText(estado);
    await expect(page.locator('#ankiRitmoTiempo')).toHaveText(tiempo);
    await expect(page.locator('#ankiRitmoDescripcion')).toHaveText(descripcion);
    await expect(slider).toHaveValue(String(indice));
    await comprobarAlineacion();
    const coloresPasos = await pasos.evaluateAll((elementos) => elementos.map((elemento) => getComputedStyle(elemento).color));
    const coloresMarcas = await slider.evaluate((input) =>
      Array.from(input.parentElement.querySelectorAll('.anki-ritmo-marca'), (marca) => getComputedStyle(marca).backgroundColor)
    );
    const marcasCompletadas = await slider.evaluate((input) =>
      Array.from(input.parentElement.querySelectorAll('.anki-ritmo-marca'), (marca) => marca.dataset.completado === 'true')
    );
    coloresPasos.forEach((color, paso) => {
      expect(color === 'rgb(48, 127, 226)').toBe(paso === 2 || paso === 3);
    });
    coloresMarcas.forEach((color, paso) => {
      expect(color === 'rgb(48, 127, 226)').toBe(paso <= indice || paso === 2 || paso === 3);
    });
    expect(marcasCompletadas).toEqual(Array.from({ length: 7 }, (_, paso) => paso <= indice));
    if (indice === 2 || indice === 3) {
      await expect(pasos.nth(indice)).toHaveCSS('color', 'rgb(48, 127, 226)');
      await expect(pasos.nth(indice)).toHaveCSS('font-weight', '800');
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await slider.scrollIntoViewIfNeeded();
  await expect.poll(() => slider.evaluate((element) => getComputedStyle(element).getPropertyValue('-webkit-tap-highlight-color'))).toBe('rgba(0, 0, 0, 0)');
  await expect.poll(() => pasos.nth(2).evaluate((element) => getComputedStyle(element).getPropertyValue('-webkit-tap-highlight-color'))).toBe('rgba(0, 0, 0, 0)');
  for (let indice = 0; indice < 7; indice += 1) {
    await pasos.nth(indice).click();
    await expect(slider).toHaveValue(String(indice));
    await comprobarAlineacion();
  }
  for (const width of [320, 360, 430, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await comprobarAlineacion();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  const sliderBounds = await slider.boundingBox();
  await slider.click({ position: { x: sliderBounds.width * 4 / 6, y: 12 } });
  await expect(slider).toHaveValue('4');
  await expect(page.locator('#ankiNuevasValor')).toHaveText('50');
  await pasos.nth(2).click();
  await expect(pasos.nth(2)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(pasos.nth(2)).toHaveCSS('color', 'rgb(48, 127, 226)');
  await expect.poll(async () => {
    const fondoBadge = await page.locator('#ankiNuevasEstado').evaluate((element) => getComputedStyle(element).backgroundColor);
    const fondoFeedback = await page.locator('#ankiRitmoFeedback').evaluate((element) => getComputedStyle(element).backgroundColor);
    return fondoBadge === fondoFeedback;
  }).toBe(true);
  const puntoInicialX = sliderBounds.x + 9 + (sliderBounds.width - 18) * 2 / 6;
  const puntoFinalX = sliderBounds.x + sliderBounds.width - 9;
  const centroY = sliderBounds.y + sliderBounds.height / 2;
  await page.mouse.move(puntoInicialX, centroY);
  await page.mouse.down();
  await page.mouse.move(puntoFinalX, centroY, { steps: 4 });
  await expect(pistaSlider).toHaveClass(/arrastrando/);
  await expect(thumb).toHaveCSS('transition-property', 'none');
  await expect(relleno).toHaveCSS('transition-property', 'none');
  await expect(slider).toHaveValue('6');
  await page.mouse.up();
  await expect(pistaSlider).not.toHaveClass(/arrastrando/);
  await expect(thumb).toHaveCSS('transition-property', /left/);
  await expect(relleno).toHaveCSS('transition-property', /transform/);
  await pasos.nth(2).click();
  await expect(slider).toHaveValue('2');
  await page.locator('#btnAnkiGuardar').click();
  await expect(page.locator('#modalAnki')).not.toHaveClass(/activo/);
  await page.locator('#btnConfigAnki').click();
  await expect(slider).toHaveValue('2');
  await expect(page.locator('#ankiNuevasValor')).toHaveText('20');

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

test('muestra el mensaje del día del examen en lugar del contador', async ({ page, app }) => {
  await app.seedProgress({ _meta: { fechaExamen: localDate() } });
  await page.goto('index.html');

  const mensaje = page.locator('#examenDiaHoy');
  await expect(mensaje).toBeVisible();
  await expect(page.locator('#examenDiaHoyEtiqueta')).toHaveText('¡Día decisivo!');
  await expect(mensaje).toContainText('Tu examen oficial DGT es hoy');
  await expect(mensaje).toContainText('Confía en tu preparación, mantén la calma y lee dos veces cada enunciado.');
  await expect(page.locator('#examenContador')).toBeHidden();
  await expect(page.locator('#btnFechaExamen')).toBeVisible();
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
