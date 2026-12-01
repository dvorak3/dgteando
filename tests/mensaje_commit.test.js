import test from 'node:test';
import assert from 'node:assert/strict';
import { crearMensajeCommit } from '../scripts/mensaje_commit.js';

test('identifica la pregunta concreta que se corrigió', () => {
  const mensaje = crearMensajeCommit([{
    testId: 7,
    preguntaIdx: 3,
    enunciado: '¿A qué velocidad debe circular?',
    esNueva: false
  }]);

  assert.match(mensaje, /^Corregir pregunta 4 del test 007/);
  assert.match(mensaje, /Corregida en el test 007, pregunta 4: «¿A qué velocidad debe circular\?»/);
});

test('incluye el test y el tema de una pregunta añadida', () => {
  const mensaje = crearMensajeCommit([{
    testId: 12,
    preguntaIdx: 30,
    enunciado: '¿Qué indica esta señal?',
    esNueva: true,
    tema: 'Señales y marcas viales'
  }]);

  assert.match(mensaje, /^Añadir pregunta al test 012 sobre Señales y marcas viales/);
  assert.match(mensaje, /Añadida al test 012 \(tema: Señales y marcas viales\): «¿Qué indica esta señal\?»/);
});

test('detalla todas las preguntas cuando hay varios cambios', () => {
  const mensaje = crearMensajeCommit([
    { testId: 1, preguntaIdx: 0, enunciado: 'Pregunta corregida', esNueva: false },
    { testId: 2, preguntaIdx: 30, enunciado: 'Pregunta nueva', esNueva: true, tema: 'Velocidad' }
  ]);

  assert.match(mensaje, /^Actualizar 2 preguntas en tests/);
  assert.match(mensaje, /Corregida en el test 001, pregunta 1: «Pregunta corregida»/);
  assert.match(mensaje, /Añadida al test 002 \(tema: Velocidad\): «Pregunta nueva»/);
});
