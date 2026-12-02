import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyzeCallGraph } from '../tools/generate-call-graph.js';

test('resuelve llamadas a funciones locales e importadas', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dgteando-call-graph-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'js'));
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ type: 'module' }));
  await writeFile(path.join(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      allowJs: true,
      checkJs: false,
      module: 'NodeNext',
      moduleResolution: 'NodeNext'
    },
    include: ['js/**/*.js']
  }));
  await writeFile(path.join(root, 'js', 'app.js'), [
    "import { helper } from './helper.js';",
    '/** Starts the flow.',
    ' * @param {string} message Input text.',
    ' * @returns {boolean} Whether the message is non-empty.',
    ' */',
    'export function start(message) {',
    '  [message].forEach((value) => value.trim());',
    '  helper();',
    '  return message.length > 0;',
    '}',
    'export const startWithArrow = () => helper();'
  ].join('\n'));
  await writeFile(path.join(root, 'js', 'helper.js'), [
    'export function helper() {',
    '  internal();',
    '}',
    'function internal() {}'
  ].join('\n'));

  const graph = analyzeCallGraph(root);
  const functionIds = new Map(graph.nodes.map((node) => [node.name, node.id]));
  const callPairs = graph.edges.map(({ source, target }) => [source, target]);
  const start = graph.nodes.find((node) => node.name === 'start');

  assert.ok(callPairs.some(([source, target]) => (
    source === functionIds.get('start') && target === functionIds.get('helper')
  )));
  assert.ok(callPairs.some(([source, target]) => (
    source === functionIds.get('startWithArrow') && target === functionIds.get('helper')
  )));
  assert.ok(callPairs.some(([source, target]) => (
    source === functionIds.get('helper') && target === functionIds.get('internal')
  )));
  assert.ok(graph.functions.some((node) => node.anonymous));
  assert.match(start.description, /Starts the flow/);
  assert.equal(start.parameters[0].name, 'message');
  assert.match(start.parameters[0].type, /string/);
  assert.match(start.returnType, /boolean/);
  assert.match(start.returnsDescription, /non-empty/);
});
