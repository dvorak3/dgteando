import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { comprobarCapas } from '../tools/comprobar-capas.js';

const raizProyecto = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('js respeta la arquitectura de capas', () => {
  const violaciones = comprobarCapas(path.join(raizProyecto, 'js'));
  assert.deepEqual(
    violaciones,
    [],
    `Se encontraron violaciones de arquitectura:\n${JSON.stringify(violaciones, null, 2)}`
  );
});

test('js no contiene errores de tipos seleccionados', () => {
  let salida = '';
  try {
    salida = execFileSync(
      path.join(raizProyecto, 'node_modules', '.bin', 'tsc'),
      ['-p', 'tsconfig.json', '--checkJs', '--noEmit'],
      {
        cwd: raizProyecto,
        encoding: 'utf8',
        timeout: 120000
      }
    );
  } catch (error) {
    if (error.status === null || error.status === undefined) throw error;
    salida = `${error.stdout ?? ''}${error.stderr ?? ''}`;
  }

  const errores = salida
    .split(/\r?\n/)
    .filter((linea) => /\bTS(?:2304|2305|2307|2552|2503)\b/.test(linea));
  assert.deepEqual(errores, [], `Se encontraron errores TypeScript:\n${errores.join('\n')}`);
});
