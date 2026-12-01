/**
 * @module
 * Copia JSON e imágenes a la salida de producción de Vite conservando sus rutas públicas.
 */
import { cp, copyFile, mkdir, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dataSource = resolve(root, 'data');
const dataOutput = resolve(root, 'dist/data');
const imagesSource = resolve(root, 'img');
const imagesOutput = resolve(root, 'dist/img');
const scriptsOutput = resolve(root, 'dist/js');

await mkdir(dataOutput, { recursive: true });
await mkdir(scriptsOutput, { recursive: true });

const dataFiles = await readdir(dataSource, { withFileTypes: true });
await Promise.all(
  dataFiles
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => copyFile(resolve(dataSource, entry.name), resolve(dataOutput, entry.name))),
);

await cp(imagesSource, imagesOutput, { recursive: true });
await copyFile(resolve(root, 'js/test-mode.js'), resolve(scriptsOutput, 'test-mode.js'));