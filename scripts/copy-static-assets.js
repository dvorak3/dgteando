/**
 * @module
 * Copia JSON e imágenes a la salida de producción de Vite conservando sus rutas públicas.
 */
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompress, gzip } from 'node:zlib';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const brotliCompressAsync = promisify(brotliCompress);
const dataSource = resolve(root, 'data');
const dataOutput = resolve(root, 'dist/data');
const imagesSource = resolve(root, 'img');
const imagesOutput = resolve(root, 'dist/img');
const gzipAsync = promisify(gzip);
const sourceScans = new Set(Array.from({ length: 10 }, (_, index) => `test${70 + index}.png`));

await mkdir(dataOutput, { recursive: true });

const dataFiles = await readdir(dataSource, { withFileTypes: true });
await Promise.all(
  dataFiles
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map(async (entry) => {
      const contents = await readFile(resolve(dataSource, entry.name));
      const output = resolve(dataOutput, entry.name);
      await writeFile(output, contents);
      await Promise.all([
        gzipAsync(contents).then((compressed) => writeFile(`${output}.gz`, compressed)),
        brotliCompressAsync(contents).then((compressed) => writeFile(`${output}.br`, compressed)),
      ]);
    }),
);

await cp(imagesSource, imagesOutput, {
  recursive: true,
  filter: (source) => !sourceScans.has(basename(source)),
});