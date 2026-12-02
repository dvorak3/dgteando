import assert from 'node:assert/strict';
import test from 'node:test';
import { escaparHTML } from '../js/ui/comun/dom.js';

test('escapa caracteres especiales HTML, incluido el apóstrofo', () => {
  assert.equal(escaparHTML('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});

test('convierte valores que no son texto antes de escaparlos', () => {
  assert.equal(escaparHTML(5), '5');
});
