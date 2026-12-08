import { test, expect } from './fixtures.js';
import { answerEveryExamQuestion } from './helpers.js';

async function dispatchTouch(page, selector, type, y) {
  await page.locator(selector).evaluate((element, { eventType, clientY }) => {
    const event = new Event(eventType, { bubbles: true, cancelable: true });
    const touch = { clientX: 40, clientY };
    Object.defineProperty(event, 'changedTouches', { value: [touch] });
    Object.defineProperty(event, 'touches', { value: eventType === 'touchend' ? [] : [touch] });
    element.dispatchEvent(event);
  }, { eventType: type, clientY: y });
}

async function swipeNavigator(page, startY, endY) {
  const selector = '.question-navigator';
  await dispatchTouch(page, selector, 'touchstart', startY);
  await dispatchTouch(page, selector, 'touchmove', startY + (endY - startY) * 0.6);
  await dispatchTouch(page, selector, 'touchmove', endY);
  await dispatchTouch(page, selector, 'touchend', endY);
}

async function dragNavigatorWithMouse(page, startY, endY) {
  const box = await page.locator('#questionNavigatorToggle').boundingBox();
  const x = box.x + box.width / 2;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x, endY, { steps: 8 });
  await page.mouse.up();
}

async function resolvedTokenColor(page, token) {
  return page.evaluate((name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
}

test('navegador muestra estados y salta a la pregunta seleccionada en escritorio', async ({ page, app }) => {
  await app.seedProgress({});
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();

  const navigator = page.locator('.question-navigator');
  const buttons = page.locator('.question-navigator-button');
  await expect(navigator).toBeVisible();
  await expect(buttons).toHaveCount(30);
  await expect(page.locator('#questionNavigatorAnswered')).toHaveText('0');
  await expect(page.locator('#questionNavigatorUnanswered')).toHaveText('30');
  await expect(buttons.nth(0)).not.toHaveClass(/is-active/);

  await page.locator('input[name="p_0"][value="0"]').check();
  await expect(buttons.nth(0)).toHaveClass(/is-answered/);
  await expect(buttons.nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#questionNavigatorAnswered')).toHaveText('1');
  await expect(page.locator('#questionNavigatorUnanswered')).toHaveText('29');

  await buttons.nth(24).click();
  await expect.poll(() => page.locator('#pregunta-24').evaluate((element) =>
    Math.abs(element.getBoundingClientRect().top)
  )).toBeLessThan(80);
  await expect(buttons.nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(buttons.nth(24)).not.toHaveClass(/is-active/);

  await page.locator('input[name="p_24"][value="0"]').check();
  await expect(buttons.nth(24)).toHaveAttribute('aria-current', 'true');
  await expect(buttons.nth(0)).not.toHaveAttribute('aria-current', 'true');
  await expect(buttons.nth(0)).toHaveCSS('background-color', await resolvedTokenColor(page, '--navegador-contestada-fondo'));
  await expect(buttons.nth(0)).toHaveCSS('color', await resolvedTokenColor(page, '--texto-principal'));
  await expect(buttons.nth(24)).toHaveCSS('background-color', await resolvedTokenColor(page, '--primario'));
});

test('navegador funciona como bottom sheet en tablet y móvil', async ({ page, app }) => {
  await app.seedProgress({});
  await page.setViewportSize({ width: 960, height: 900 });
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();
  const navigator = page.locator('.question-navigator');
  const toggle = page.locator('#questionNavigatorToggle');
  const backdrop = page.locator('#questionNavigatorBackdrop');
  await expect(navigator).toBeVisible();
  await expect(navigator).toHaveCSS('position', 'fixed');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveCSS('touch-action', 'none');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(navigator).toHaveClass(/is-collapsed/);
  await expect(toggle.locator('svg')).toHaveCount(0);
  await expect(navigator).toHaveCSS('border-top-style', 'solid');
  await expect.poll(() => navigator.evaluate((element) =>
    getComputedStyle(element).boxShadow
  )).toContain('-8px');
  await expect.poll(() => navigator.evaluate((element) =>
    element.getBoundingClientRect().height
  )).toBeGreaterThan(64);
  await expect.poll(() => navigator.evaluate((element) =>
    Math.round(element.getBoundingClientRect().top)
  )).toBe(840);
  await expect(page.locator('.question-navigator-content')).toHaveCSS('opacity', '1');
  await expect(page.locator('#questionNavigatorQuickTotal')).toHaveText('30');
  await expect(backdrop).toBeHidden();

  await page.evaluate(() => {
    document.documentElement.classList.add('transicion-entrada-pendiente');
    document.querySelector('.test-column').classList.add('transicion-vista', 'es-visible');
  });
  await expect(page.locator('.test-column')).toHaveCSS('transform', 'none');
  await expect.poll(() => navigator.evaluate((element) =>
    Math.round(element.getBoundingClientRect().top)
  )).toBe(840);
  await page.evaluate(() => {
    document.documentElement.classList.remove('transicion-entrada-pendiente');
    document.querySelector('.test-column').classList.remove('transicion-vista', 'es-visible');
  });

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(navigator).toHaveClass(/is-collapsed/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(backdrop).toBeHidden();
  await expect.poll(() => navigator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top < window.innerHeight && rect.top > window.innerHeight - 80;
  })).toBe(true);
  await expect.poll(() => page.locator('#questionNavigatorGrid button').first().evaluate((element) =>
    element.getBoundingClientRect().top >= window.innerHeight
  )).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));

  const inner = page.locator('.question-navigator-inner');
  await expect(inner).toHaveCSS('max-width', '760px');
  const collapsedHeader = await toggle.boundingBox();

  const traslacionCerrada = await navigator.evaluate((element) =>
    new DOMMatrixReadOnly(getComputedStyle(element).transform).m42
  );
  await dispatchTouch(page, '.question-navigator', 'touchstart', 200);
  await page.waitForTimeout(100);
  await dispatchTouch(page, '.question-navigator', 'touchmove', 180);
  await expect.poll(() => navigator.evaluate((element, closedTranslation) =>
    Math.abs(new DOMMatrixReadOnly(getComputedStyle(element).transform).m42 - (closedTranslation - 20)),
  traslacionCerrada)).toBeLessThan(1);
  const opacidadBackdrop = await backdrop.evaluate((element) => getComputedStyle(element).opacity);
  expect(Number(opacidadBackdrop)).toBeGreaterThan(0);
  expect(Number(opacidadBackdrop)).toBeLessThan(1);
  await dispatchTouch(page, '.question-navigator', 'touchend', 180);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => navigator.evaluate((element, closedTranslation) =>
    Math.abs(new DOMMatrixReadOnly(getComputedStyle(element).transform).m42 - closedTranslation),
  traslacionCerrada)).toBeLessThan(1);

  await swipeNavigator(page, 200, 100);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(1000);
  await navigator.evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => navigator.evaluate((element) =>
    getComputedStyle(element).transform
  )).toBe('matrix(1, 0, 0, 1, 0, 0)');
  await expect(page.locator('.question-navigator-content')).toHaveCSS('opacity', '1');
  await expect(backdrop).toBeVisible();
  await expect(page.locator('#questionNavigatorGrid')).toBeVisible();
  await expect(page.locator('#questionNavigatorAnswered')).toBeVisible();
  await expect.poll(() => page.locator('#questionNavigatorGrid').evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(' ').length
  )).toBe(10);
  await expect(page.locator('#questionNavigatorGrid')).toHaveCSS('row-gap', '14px');
  await expect(page.locator('#questionNavigatorGrid')).toHaveCSS('column-gap', '8px');
  await expect(inner).toHaveCSS('max-width', '760px');
  await expect.poll(() => toggle.evaluate((element) =>
    element.getBoundingClientRect().left
  )).toBe(collapsedHeader.x);
  await expect.poll(() => toggle.evaluate((element) =>
    element.getBoundingClientRect().width
  )).toBe(collapsedHeader.width);
  await expect.poll(() => inner.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return Math.abs(rect.left - (window.innerWidth - rect.width) / 2);
  })).toBeLessThan(1);
  await expect(page.locator('.question-navigator-content')).toHaveCSS('display', 'grid');
  await expect.poll(() => page.locator('.question-navigator-content').evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(' ').length
  )).toBe(2);
  await expect.poll(() => page.locator('#questionNavigatorGrid button').first().evaluate((element) =>
    element.getBoundingClientRect().width
  )).toBe(44);
  await expect.poll(() => page.locator('.question-navigator-legend').evaluate((element) =>
    element.getBoundingClientRect().width
  )).toBe(170);
  await expect.poll(() => navigator.evaluate((element) =>
    element.scrollHeight - element.clientHeight
  )).toBe(0);

  await page.locator('#questionNavigatorGrid button').nth(10).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(backdrop).toBeHidden();
  await expect.poll(() => page.locator('#pregunta-10').evaluate((element) =>
    Math.abs(element.getBoundingClientRect().top)
  )).toBeLessThan(80);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(navigator).toHaveCSS('touch-action', 'none');
  await swipeNavigator(page, 100, 200);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(1000);
  await navigator.evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  const collapsedBounds = await toggle.boundingBox();
  const collapsedY = collapsedBounds.y + collapsedBounds.height / 2;
  await dragNavigatorWithMouse(page, collapsedY, collapsedY - 100);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  const openBounds = await toggle.boundingBox();
  const openY = openBounds.y + openBounds.height / 2;
  await dragNavigatorWithMouse(page, openY, openY + 100);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await backdrop.click({ position: { x: 10, y: 10 } });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#pregunta-0')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(navigator).toHaveCSS('position', 'fixed');
  await expect(toggle).toBeVisible();
  await expect.poll(() => navigator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top < window.innerHeight && rect.bottom > window.innerHeight - 1;
  })).toBe(true);
  await toggle.click();
  await expect.poll(() => page.locator('#questionNavigatorGrid').evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(' ').length
  )).toBe(6);
  await expect(page.locator('#questionNavigatorGrid')).toHaveCSS('row-gap', '6px');
  await expect(page.locator('.question-navigator-legend')).toBeVisible();
  await expect.poll(() => navigator.evaluate((element) =>
    element.scrollHeight - element.clientHeight
  )).toBe(0);
  await expect(page.locator('.question-navigator-content')).toHaveCSS('display', 'block');
});

test('la leyenda muestra aciertos y fallos después de corregir', async ({ page, app }) => {
  await app.seedProgress({});
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto('test.html?id=001&modo=examen');
  await expect(page.locator('#formTest')).toBeVisible();

  await answerEveryExamQuestion(page);
  const firstCorrectAnswer = await page.evaluate(async () => {
    const response = await fetch('data/test_001.json');
    const data = await response.json();
    return data.preguntas[0].correcta;
  });
  const firstOptionCount = await page.locator('input[name="p_0"]').count();
  const firstWrongAnswer = (firstCorrectAnswer + 1) % firstOptionCount;
  await page.locator(`input[name="p_0"][value="${firstWrongAnswer}"]`).check();
  await page.locator('#btnCorregir').click();
  await page.locator('#questionNavigatorToggle').click();

  const firstNavigatorButton = page.locator('#questionNavigatorGrid button').first();
  const secondNavigatorButton = page.locator('#questionNavigatorGrid button').nth(1);
  await expect(firstNavigatorButton).toHaveClass(/is-wrong/);
  await expect(firstNavigatorButton).toHaveCSS('background-color', await resolvedTokenColor(page, '--fallo-fondo'));
  await expect(firstNavigatorButton).toHaveCSS('border-color', await resolvedTokenColor(page, '--fallo'));
  await expect(secondNavigatorButton).toHaveClass(/is-correct/);
  await expect(secondNavigatorButton).toHaveCSS('background-color', await resolvedTokenColor(page, '--acierto-fondo'));
  await expect(secondNavigatorButton).toHaveCSS('border-color', await resolvedTokenColor(page, '--exito'));

  await expect(page.locator('#questionNavigatorAnsweredRow')).toBeHidden();
  await expect(page.locator('#questionNavigatorCorrectRow')).toBeVisible();
  await expect(page.locator('#questionNavigatorCorrectRow')).toContainText('ACERTADAS');
  await expect(page.locator('#questionNavigatorWrongRow')).toBeVisible();
  await expect(page.locator('#questionNavigatorWrongRow')).toContainText('FALLADAS');
  await expect(page.locator('#questionNavigatorUnanswered')).toHaveText('0');
  await expect.poll(() => page.evaluate(() =>
    Number(document.getElementById('questionNavigatorCorrect').textContent) +
    Number(document.getElementById('questionNavigatorWrong').textContent)
  )).toBe(30);
});
