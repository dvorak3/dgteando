import assert from 'node:assert/strict';
import test from 'node:test';
import { obtenerTextoNotaVisible } from './notas-puras.js';

test('solo muestra una nota con texto después de responder', () => {
  const tarjeta = { nota: 'Repasar prioridad' };

  assert.equal(obtenerTextoNotaVisible(tarjeta, false), undefined);
  assert.equal(obtenerTextoNotaVisible(tarjeta, true), 'Repasar prioridad');
  assert.equal(obtenerTextoNotaVisible({ nota: '  ' }, true), undefined);
  assert.equal(obtenerTextoNotaVisible({}, true), undefined);
  assert.equal(obtenerTextoNotaVisible(null, true), undefined);
});
