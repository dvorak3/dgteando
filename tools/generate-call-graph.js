import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function isFunctionNode(node) {
  return ts.isFunctionDeclaration(node)
    || ts.isFunctionExpression(node)
    || ts.isArrowFunction(node)
    || ts.isMethodDeclaration(node)
    || ts.isGetAccessorDeclaration(node)
    || ts.isSetAccessorDeclaration(node)
    || ts.isConstructorDeclaration(node);
}

function getFunctionName(node) {
  const parent = node.parent;
  if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node))
    && ts.isVariableDeclaration(parent)
    && parent.initializer === node) {
    return parent.name.getText();
  }
  if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node))
    && ts.isPropertyAssignment(parent)
    && parent.initializer === node) {
    return parent.name.getText();
  }
  if (node.name) {
    return node.name.getText();
  }
  return `callback@${node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
}

function getFunctionSymbols(node, checker) {
  const names = [];
  if (node.name) {
    names.push(node.name);
  }

  const parent = node.parent;
  if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node))
    && ts.isVariableDeclaration(parent)
    && parent.initializer === node) {
    names.push(parent.name);
  } else if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node))
    && ts.isPropertyAssignment(parent)
    && parent.initializer === node) {
    names.push(parent.name);
  }

  return names
    .map((name) => checker.getSymbolAtLocation(name))
    .filter(Boolean);
}

function resolveAliasedSymbol(symbol, checker) {
  let resolved = symbol;
  while (resolved && (resolved.flags & ts.SymbolFlags.Alias)) {
    resolved = checker.getAliasedSymbol(resolved);
  }
  return resolved;
}

function getFunctionDocumentation(node, checker) {
  const symbol = getFunctionSymbols(node, checker)
    .map((candidate) => resolveAliasedSymbol(candidate, checker))
    .find(Boolean);
  const signature = checker.getSignatureFromDeclaration(node);
  const tags = symbol?.getJsDocTags(checker) ?? [];
  const returnsTag = tags.find((tag) => tag.name === 'returns' || tag.name === 'return');
  const parameters = signature?.getParameters().map((parameter) => {
    const declaration = parameter.valueDeclaration ?? node;
    return {
      name: parameter.getName(),
      type: checker.typeToString(
        checker.getTypeOfSymbolAtLocation(parameter, declaration),
        node,
        ts.TypeFormatFlags.NoTruncation
      ),
      description: ts.displayPartsToString(parameter.getDocumentationComment(checker))
    };
  }) ?? [];

  return {
    description: symbol
      ? ts.displayPartsToString(symbol.getDocumentationComment(checker))
      : '',
    parameters,
    returnType: signature
      ? checker.typeToString(
        checker.getReturnTypeOfSignature(signature),
        node,
        ts.TypeFormatFlags.NoTruncation
      )
      : 'unknown',
    returnsDescription: returnsTag?.text
      ? ts.displayPartsToString(returnsTag.text)
      : ''
  };
}

function getCallSymbol(expression, checker) {
  if (ts.isPropertyAccessExpression(expression)) {
    return checker.getSymbolAtLocation(expression.name);
  }
  if (ts.isElementAccessExpression(expression) && expression.argumentExpression) {
    return checker.getSymbolAtLocation(expression.argumentExpression);
  }
  return checker.getSymbolAtLocation(expression);
}

export function analyzeCallGraph(rootDirectory = projectRoot) {
  const root = path.resolve(rootDirectory);
  const configPath = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');
  if (!configPath) {
    throw new Error(`No se encontró tsconfig.json en ${root}`);
  }

  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    throw new Error(ts.flattenDiagnosticMessageText(configFile.error.messageText, '\n'));
  }

  const parsedConfig = ts.parseJsonConfigFileContent(
    configFile.config,
    ts.sys,
    path.dirname(configPath),
    undefined,
    configPath
  );
  if (parsedConfig.errors.length > 0) {
    const messages = parsedConfig.errors
      .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
      .join('\n');
    throw new Error(`No se pudo leer tsconfig.json:\n${messages}`);
  }

  const program = ts.createProgram(parsedConfig.fileNames, parsedConfig.options);
  const checker = program.getTypeChecker();
  const rootFileNames = new Set(parsedConfig.fileNames.map((fileName) => path.resolve(fileName)));
  const sourceFiles = program.getSourceFiles()
    .filter((sourceFile) => rootFileNames.has(path.resolve(sourceFile.fileName))
      && sourceFile.fileName.endsWith('.js'))
    .sort((left, right) => left.fileName.localeCompare(right.fileName));
  if (sourceFiles.length === 0) {
    throw new Error(`No se encontraron archivos JavaScript incluidos en ${configPath}`);
  }

  const nodes = [];
  const functionByAstNode = new Map();
  const functionBySymbol = new Map();

  for (const sourceFile of sourceFiles) {
    function collectFunctions(node) {
      if (isFunctionNode(node)) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        const name = getFunctionName(node);
        const functionNode = {
          id: `f${nodes.length}`,
          name,
          file: path.relative(root, sourceFile.fileName).split(path.sep).join('/'),
          line,
          anonymous: name.startsWith('callback@'),
          ...getFunctionDocumentation(node, checker)
        };
        nodes.push(functionNode);
        functionByAstNode.set(node, functionNode);
        for (const symbol of getFunctionSymbols(node, checker)) {
          const resolved = resolveAliasedSymbol(symbol, checker);
          if (resolved && !functionBySymbol.has(resolved)) {
            functionBySymbol.set(resolved, functionNode);
          }
        }
      }
      ts.forEachChild(node, collectFunctions);
    }

    collectFunctions(sourceFile);
  }

  const edges = new Map();
  for (const sourceFile of sourceFiles) {
    function collectCalls(node, currentFunction) {
      const containingFunction = functionByAstNode.get(node) ?? currentFunction;
      if (ts.isCallExpression(node) && containingFunction) {
        const symbol = getCallSymbol(node.expression, checker);
        const target = symbol
          ? functionBySymbol.get(resolveAliasedSymbol(symbol, checker))
          : undefined;
        if (target) {
          edges.set(`${containingFunction.id}->${target.id}`, {
            source: containingFunction.id,
            target: target.id
          });
        }
      }
      ts.forEachChild(node, (child) => collectCalls(child, containingFunction));
    }

    collectCalls(sourceFile, undefined);
  }

  const calls = [...edges.values()];
  const connectedNodes = new Set(calls.flatMap(({ source, target }) => [source, target]));
  return {
    functions: nodes,
    nodes: nodes.filter((node) => !node.anonymous || connectedNodes.has(node.id)),
    edges: calls
  };
}

function createDotGraph({ nodes, edges }) {
  const files = [...new Set(nodes.map((node) => node.file))];
  const lines = [
    'digraph CallGraph {',
    '  graph [rankdir="LR", compound=true, fontname="sans-serif"];',
    '  node [shape="box", style="rounded", fontname="sans-serif"];',
    '  edge [fontname="sans-serif"];'
  ];

  files.forEach((file, index) => {
    lines.push(`  subgraph cluster_${index} {`);
    lines.push(`    label=${JSON.stringify(file)};`);
    lines.push('    style="rounded";');
    for (const node of nodes.filter((candidate) => candidate.file === file)) {
      lines.push(`    ${node.id} [label=${JSON.stringify(`${node.name}\\nL${node.line}`)}];`);
    }
    lines.push('  }');
  });

  for (const edge of edges) {
    lines.push(`  ${edge.source} -> ${edge.target};`);
  }
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function createFunctionReference({ functions }) {
  const files = [...new Set(functions.map((node) => node.file))];
  const sections = files.map((file) => {
    const fileFunctions = functions
      .filter((node) => node.file === file)
      .map((node) => {
        const parameters = node.parameters.map((parameter) => (
          `<li><code>${escapeHtml(parameter.name)}: ${escapeHtml(parameter.type)}</code>`
          + `${parameter.description ? ` — ${escapeHtml(parameter.description)}` : ''}</li>`
        )).join('');
        const returns = `<p><strong>Retorno:</strong> <code>${escapeHtml(node.returnType)}</code>`
          + `${node.returnsDescription ? ` — ${escapeHtml(node.returnsDescription)}` : ''}</p>`;
        return [
          '<details>',
          `<summary><code>${escapeHtml(node.name)}(${node.parameters.map((parameter) => (
            `${escapeHtml(parameter.name)}: ${escapeHtml(parameter.type)}`
          )).join(', ')}) → ${escapeHtml(node.returnType)}</code>`,
          `<small>${escapeHtml(file)}:${node.line}</small></summary>`,
          `<p>${node.description ? escapeHtml(node.description) : 'Sin descripción JSDoc.'}</p>`,
          parameters ? `<ul>${parameters}</ul>` : '',
          returns,
          '</details>'
        ].join('');
      }).join('\n');
    return `<section><h2>${escapeHtml(file)}</h2>${fileFunctions}</section>`;
  }).join('\n');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Referencia completa de funciones</title>
  <style>
    body { font: 16px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 72rem; padding: 0 1rem; }
    code { overflow-wrap: anywhere; }
    details { border-bottom: 1px solid #ddd; padding: .6rem 0; }
    summary { cursor: pointer; }
    summary small { color: #666; display: block; }
    section { margin: 2rem 0; }
  </style>
</head>
<body>
  <nav><a href="./index.html">Volver a la API de TypeDoc</a></nav>
  <h1>Referencia completa de funciones</h1>
  <p>Inventario estático de funciones y callbacks de <code>js/</code> y <code>scripts/</code>,
  incluidas las declaraciones locales que no forman parte de la API exportada.</p>
  ${sections}
</body>
</html>
`;
}

export function generateCallGraph(rootDirectory = projectRoot) {
  const graph = analyzeCallGraph(rootDirectory);
  const outputDirectory = path.join(rootDirectory, 'docs');
  const dotPath = path.join(outputDirectory, 'call-graph.dot');
  const svgPath = path.join(outputDirectory, 'call-graph.svg');

  mkdirSync(outputDirectory, { recursive: true });
  writeFileSync(dotPath, createDotGraph(graph));
  execFileSync('dot', ['-Tsvg', dotPath, '-o', svgPath], { stdio: 'inherit' });
  return { ...graph, svgPath };
}

export function generateFunctionReference(rootDirectory = projectRoot) {
  const graph = analyzeCallGraph(rootDirectory);
  const outputDirectory = path.join(rootDirectory, 'docs', 'api');
  const referencePath = path.join(outputDirectory, 'functions-reference.html');

  mkdirSync(outputDirectory, { recursive: true });
  writeFileSync(referencePath, createFunctionReference(graph));
  return { functions: graph.functions.length, referencePath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--reference') {
    const { functions, referencePath } = generateFunctionReference();
    console.log(`Referencia generada: ${referencePath} (${functions} funciones).`);
  } else {
    const { nodes, edges, svgPath } = generateCallGraph();
    console.log(`Grafo generado: ${svgPath} (${nodes.length} funciones, ${edges.length} llamadas directas).`);
  }
}
