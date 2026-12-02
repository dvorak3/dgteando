import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { comprobarCapas } from '../tools/comprobar-capas.js';

async function crearRaizJs() {
  const raiz = await mkdtemp(path.join(os.tmpdir(), 'dgteando-capas-'));
  const raizJs = path.join(raiz, 'js');
  await mkdir(raizJs, { recursive: true });
  return { raiz, raizJs };
}

test('detecta imports entre capas no permitidas y APIs prohibidas', async (context) => {
  const { raiz, raizJs } = await crearRaizJs();
  context.after(() => rm(raiz, { recursive: true, force: true }));
  await mkdir(path.join(raizJs, 'motor'));
  await mkdir(path.join(raizJs, 'ui'));
  await writeFile(path.join(raizJs, 'ui', 'b.js'), 'export const b = true;');
  await writeFile(path.join(raizJs, 'motor', 'a.js'), [
    "import '../ui/b.js';",
    "import('paquete-npm');",
    'document.title = "prueba";',
    'fetch("/api");'
  ].join('\n'));

  const violaciones = comprobarCapas(raizJs);
  assert.ok(violaciones.some(({ importa, regla }) => (
    importa === '../ui/b.js' && regla.startsWith('motor solo puede importar')
  )));
  assert.ok(violaciones.some(({ importa, regla }) => (
    importa === 'paquete-npm' && regla === 'motor no puede importar paquetes npm'
  )));
  assert.ok(violaciones.some(({ importa }) => importa === 'document'));
  assert.ok(violaciones.some(({ importa }) => importa === 'fetch('));
});

test('solo permite las raíces de composición en js/ y las exime de reglas de imports', async (context) => {
  const { raiz, raizJs } = await crearRaizJs();
  context.after(() => rm(raiz, { recursive: true, force: true }));
  await mkdir(path.join(raizJs, 'datos'));
  await mkdir(path.join(raizJs, 'motor'));
  await mkdir(path.join(raizJs, 'ui'));
  await writeFile(path.join(raizJs, 'datos', 'a.js'), 'export const a = true;');
  await writeFile(path.join(raizJs, 'motor', 'b.js'), "import '../datos/a.js';");
  await writeFile(path.join(raizJs, 'ui', 'c.js'), "import('../ui/d.js');");
  await writeFile(path.join(raizJs, 'ui', 'd.js'), 'export const d = true;');
  await writeFile(path.join(raizJs, 'index.js'), "import '../fuera.js';");
  await writeFile(path.join(raizJs, 'test_engine.js'), '');
  await writeFile(path.join(raizJs, 'test-mode.js'), '');
  await writeFile(path.join(raizJs, 'transiciones.js'), '');

  const violaciones = comprobarCapas(raizJs);
  assert.deepEqual(violaciones, [{
    archivo: 'transiciones.js',
    importa: 'archivo raíz',
    regla: 'js/ solo permite index.js, test_engine.js, test-mode.js directamente'
  }]);
});
