import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizarConfigAnki } from '../js/datos/config-anki.js';
import { normalizarParchePregunta } from '../js/datos/parche-pregunta.js';
import { preguntasDeDatosTest } from '../js/datos/pregunta.js';
import { claveTarjeta } from '../js/datos/tarjeta.js';

test('preguntasDeDatosTest devuelve un array directo', () => {
  const preguntas = [{ texto: 'directa' }];
  assert.deepEqual(preguntasDeDatosTest(preguntas), preguntas);
});

test('preguntasDeDatosTest devuelve preguntas dentro de un objeto', () => {
  const preguntas = [{ texto: 'anidada' }];
  assert.deepEqual(preguntasDeDatosTest({ preguntas }), preguntas);
});

test('preguntasDeDatosTest devuelve null para null', () => {
  assert.equal(preguntasDeDatosTest(null), null);
});

test('preguntasDeDatosTest devuelve null si preguntas no es un array', () => {
  assert.equal(preguntasDeDatosTest({ preguntas: 'no-array' }), null);
});

test('normalizarConfigAnki aplica valores por defecto a una entrada vacía', () => {
  assert.deepEqual(normalizarConfigAnki(null), {
    modoLimite: 'auto',
    limiteDiario: 50,
    limiteNuevas: 10,
    diasFaciles: Array(7).fill('normal'),
    requestRetention: 0.9,
    orden: 'prioridad',
    barajarOpciones: false,
    limiteEstricto: false
  });
});

test('normalizarConfigAnki normaliza y acota una configuración incompleta', () => {
  assert.deepEqual(normalizarConfigAnki({ limiteDiario: '12.8', limiteNuevas: -4 }), {
    modoLimite: 'auto',
    limiteDiario: 12,
    limiteNuevas: 10,
    diasFaciles: Array(7).fill('normal'),
    requestRetention: 0.9,
    orden: 'prioridad',
    barajarOpciones: false,
    limiteEstricto: false
  });
});

test('normalizarConfigAnki usa valores por defecto para un tipo erróneo', () => {
  assert.deepEqual(normalizarConfigAnki('incorrecto'), {
    modoLimite: 'auto',
    limiteDiario: 50,
    limiteNuevas: 10,
    diasFaciles: Array(7).fill('normal'),
    requestRetention: 0.9,
    orden: 'prioridad',
    barajarOpciones: false,
    limiteEstricto: false
  });
});

test('normalizarConfigAnki acepta una configuración válida y acota sus límites', () => {
  assert.deepEqual(normalizarConfigAnki({
    modoLimite: 'ilimitado',
    orden: 'aleatorio',
    limiteDiario: 1000,
    limiteNuevas: 999,
    diasFaciles: ['suave', 'minimo', 'normal'],
    requestRetention: 0.85,
    barajarOpciones: true,
    limiteEstricto: true
  }), {
    modoLimite: 'ilimitado',
    limiteDiario: 999,
    limiteNuevas: 200,
    diasFaciles: ['suave', 'minimo', 'normal', 'normal', 'normal', 'normal', 'normal'],
    requestRetention: 0.85,
    orden: 'aleatorio',
    barajarOpciones: true,
    limiteEstricto: true
  });
});

test('normalizarConfigAnki migra el límite de nuevas ilimitado al valor predeterminado', () => {
  assert.equal(normalizarConfigAnki({ limiteNuevas: 0 }).limiteNuevas, 10);
});

test('normalizarConfigAnki valida la retención deseada de FSRS', () => {
  assert.equal(normalizarConfigAnki({ requestRetention: 0.8 }).requestRetention, 0.8);
  assert.equal(normalizarConfigAnki({ requestRetention: 1.1 }).requestRetention, 0.9);
});

test('normalizarConfigAnki completa y limpia los estados de días fáciles', () => {
  assert.deepEqual(normalizarConfigAnki({
    diasFaciles: ['suave', 'minimo', 'libre', null, 'normal', 'suave', 'minimo', 'suave']
  }).diasFaciles, ['suave', 'minimo', 'normal', 'normal', 'normal', 'suave', 'minimo']);
});

test('normalizarParchePregunta rechaza una entrada vacía', () => {
  assert.equal(normalizarParchePregunta(null), null);
});

test('normalizarParchePregunta rechaza un parche incompleto', () => {
  assert.equal(normalizarParchePregunta({ testId: 1 }), null);
});

test('normalizarParchePregunta rechaza campos de tipo erróneo', () => {
  assert.equal(normalizarParchePregunta({
    testId: '1',
    preguntaIdx: 0,
    enunciado: 2,
    opciones: ['A', 'B'],
    correcta: 0
  }), null);
});

test('normalizarParchePregunta limpia un parche válido', () => {
  assert.deepEqual(normalizarParchePregunta({
    testId: 7,
    preguntaIdx: 1,
    enunciado: '  ¿Señal?  ',
    opciones: [' A ', 'B'],
    correcta: 0,
    esNueva: true,
    explicacion: ' Nota ',
    nota: ' motivo ',
    imagen: ' url ',
    imagenStoragePath: ' ruta ',
    creadoEn: 'fecha',
    actualizadoEn: 'actualizado',
    sincronizado: true
  }), {
    testId: 7,
    preguntaIdx: 1,
    enunciado: '¿Señal?',
    opciones: ['A', 'B'],
    correcta: 0,
    esNueva: true,
    explicacion: 'Nota',
    nota: 'motivo',
    imagen: 'url',
    imagenStoragePath: 'ruta',
    creadoEn: 'fecha',
    actualizadoEn: 'actualizado',
    sincronizado: true
  });
});

test('claveTarjeta conserva el formato de una tarjeta válida', () => {
  assert.equal(claveTarjeta(70, 3), '070_04');
});

test('claveTarjeta conserva el formato actual para identificadores vacíos', () => {
  assert.equal(claveTarjeta('', 0), '000_01');
});

test('claveTarjeta conserva el formato actual cuando falta el índice', () => {
  assert.equal(claveTarjeta(undefined), 'undefined_NaN');
});

test('claveTarjeta conserva el formato actual con tipos erróneos', () => {
  assert.equal(claveTarjeta({}, 'x'), '[object Object]_x1');
});
