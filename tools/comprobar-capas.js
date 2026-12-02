/**
 * @module comprobar-capas
 * Comprueba dependencias entre las capas JavaScript sin modificar archivos.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REGLAS_CAPA = {
  datos: new Set(['datos']),
  motor: new Set(['datos', 'motor']),
  infra: new Set(['datos', 'infra']),
  servicios: new Set(['datos', 'motor', 'infra', 'servicios']),
  ui: new Set(['datos', 'servicios', 'ui'])
};
const CAPAS = new Set(Object.keys(REGLAS_CAPA));
const API_PROHIBIDA = new Set(['document', 'window', 'localStorage']);
const RAICES_COMPOSICION = new Set(['index.js', 'test_engine.js', 'test-mode.js']);

function listarArchivosJs(directorio) {
  return readdirSync(directorio, { withFileTypes: true })
    .flatMap((entrada) => {
      const ruta = path.join(directorio, entrada.name);
      if (entrada.isDirectory()) return listarArchivosJs(ruta);
      return entrada.isFile() && entrada.name.endsWith('.js') ? [ruta] : [];
    });
}

function tokenizar(codigo) {
  const tokens = [];
  let indice = 0;

  while (indice < codigo.length) {
    const caracter = codigo[indice];
    if (/\s/.test(caracter)) {
      indice += 1;
    } else if (codigo.startsWith('//', indice)) {
      const finLinea = codigo.indexOf('\n', indice + 2);
      indice = finLinea === -1 ? codigo.length : finLinea + 1;
    } else if (codigo.startsWith('/*', indice)) {
      const finComentario = codigo.indexOf('*/', indice + 2);
      indice = finComentario === -1 ? codigo.length : finComentario + 2;
    } else if (caracter === '"' || caracter === "'") {
      const inicio = indice++;
      let valor = '';
      while (indice < codigo.length && codigo[indice] !== caracter) {
        if (codigo[indice] === '\\' && indice + 1 < codigo.length) indice += 1;
        valor += codigo[indice];
        indice += 1;
      }
      if (indice < codigo.length) indice += 1;
      tokens.push({ tipo: 'cadena', valor, inicio });
    } else if (caracter === '`') {
      const inicio = indice++;
      let valor = '';
      let interpolada = false;
      while (indice < codigo.length && codigo[indice] !== '`') {
        if (codigo.startsWith('${', indice)) interpolada = true;
        if (codigo[indice] === '\\' && indice + 1 < codigo.length) indice += 1;
        valor += codigo[indice];
        indice += 1;
      }
      if (indice < codigo.length) indice += 1;
      tokens.push({ tipo: interpolada ? 'plantilla' : 'cadena', valor, inicio });
    } else if (/[A-Za-z_$]/.test(caracter)) {
      const inicio = indice++;
      while (indice < codigo.length && /[\w$]/.test(codigo[indice])) indice += 1;
      tokens.push({ tipo: 'identificador', valor: codigo.slice(inicio, indice), inicio });
    } else {
      tokens.push({ tipo: 'puntuacion', valor: caracter, inicio: indice });
      indice += 1;
    }
  }
  return tokens;
}

function extraerImports(codigo) {
  const tokens = tokenizar(codigo);
  const imports = [];

  for (let indice = 0; indice < tokens.length; indice += 1) {
    const token = tokens[indice];
    if (token.tipo !== 'identificador' || !['import', 'export'].includes(token.valor)) continue;
    const siguiente = tokens[indice + 1];
    if (token.valor === 'import' && siguiente?.valor === '(') {
      const especificador = tokens[indice + 2];
      if (especificador?.tipo === 'cadena') {
        imports.push({ importa: especificador.valor, inicio: token.inicio });
      }
      continue;
    }
    if (token.valor === 'import' && siguiente?.tipo === 'cadena') {
      imports.push({ importa: siguiente.valor, inicio: token.inicio });
      continue;
    }

    for (let cursor = indice + 1; cursor < tokens.length; cursor += 1) {
      const actual = tokens[cursor];
      if (actual.valor === ';' || (actual.valor === 'import' && actual.tipo === 'identificador')) {
        break;
      }
      if (actual.tipo === 'identificador' && actual.valor === 'from') {
        const especificador = tokens[cursor + 1];
        if (especificador?.tipo === 'cadena') {
          imports.push({ importa: especificador.valor, inicio: token.inicio });
        }
        break;
      }
    }
  }
  return { tokens, imports };
}

/**
 * Comprueba las dependencias entre las capas bajo el directorio JavaScript.
 * @param {string} raizJs Ruta al directorio `js`.
 * @returns {Array<{archivo: string, importa: string, regla: string}>}
 */
function comprobarCapas(raizJs) {
  const raiz = path.resolve(raizJs);
  const violaciones = [];

  for (const archivoAbsoluto of listarArchivosJs(raiz).sort()) {
    const relativo = path.relative(raiz, archivoAbsoluto).split(path.sep).join('/');
    if (!relativo.includes('/')) {
      if (!RAICES_COMPOSICION.has(relativo)) {
        violaciones.push({
          archivo: relativo,
          importa: 'archivo raíz',
          regla: `js/ solo permite ${[...RAICES_COMPOSICION].join(', ')} directamente`
        });
      }
      continue;
    }

    const capa = relativo.split('/')[0];
    if (!CAPAS.has(capa)) continue;

    const codigo = readFileSync(archivoAbsoluto, 'utf8');
    const { tokens, imports } = extraerImports(codigo);
    for (const { importa } of imports) {
      if (!importa.startsWith('.')) {
        if (capa === 'datos' || capa === 'motor') {
          violaciones.push({
            archivo: relativo,
            importa,
            regla: `${capa} no puede importar paquetes npm`
          });
        }
        continue;
      }

      const destino = path.resolve(path.dirname(archivoAbsoluto), importa);
      const destinoRelativo = path.relative(raiz, destino);
      const capaDestino = destinoRelativo.split(path.sep)[0];
      if (!destinoRelativo.startsWith('..') && REGLAS_CAPA[capa] && !REGLAS_CAPA[capa].has(capaDestino)) {
        violaciones.push({
          archivo: relativo,
          importa,
          regla: `${capa} solo puede importar ${[...REGLAS_CAPA[capa]].join(', ')}`
        });
      } else if (destinoRelativo.startsWith('..')) {
        violaciones.push({
          archivo: relativo,
          importa,
          regla: `${capa} no puede importar fuera de js`
        });
      }
    }

    if (capa === 'datos' || capa === 'motor') {
      for (let indice = 0; indice < tokens.length; indice += 1) {
        const token = tokens[indice];
        if (token.tipo === 'identificador' && API_PROHIBIDA.has(token.valor)) {
          violaciones.push({
            archivo: relativo,
            importa: token.valor,
            regla: `${capa} no puede usar ${token.valor}`
          });
        }
        if (token.tipo === 'identificador' && token.valor === 'fetch' && tokens[indice + 1]?.valor === '(') {
          violaciones.push({
            archivo: relativo,
            importa: 'fetch(',
            regla: `${capa} no puede usar fetch(`
          });
        }
      }
    }
  }

  return violaciones;
}

export { comprobarCapas };

const archivoEjecutado = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (archivoEjecutado && fileURLToPath(import.meta.url) === archivoEjecutado) {
  const raizJs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js');
  const violaciones = comprobarCapas(raizJs);
  for (const { archivo, importa, regla } of violaciones) {
    console.log(`${archivo}: ${importa} — ${regla}`);
  }
  if (process.argv.includes('--estricto') && violaciones.length > 0) {
    process.exitCode = 1;
  }
}
