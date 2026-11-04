const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const INPUT_FILE = 'app.js';
const OUTPUT_DIR = './modules';

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function camelToKebab(str) {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function splitApp() {
  if (!fs.existsSync(INPUT_FILE)) {
    console.error(`Error: ${INPUT_FILE} does not exist.`);
    return;
  }

  console.log(`Reading ${INPUT_FILE}...`);
  const sourceCode = fs.readFileSync(INPUT_FILE, 'utf8');

  console.log('Parsing AST (ECMAScript 2022+)...');
  let ast;
  try {
    ast = acorn.parse(sourceCode, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      locations: true
    });
  } catch (err) {
    console.error('JS Parse Error:', err.message);
    return;
  }

  ensureDir(OUTPUT_DIR);

  const functions = new Map();
  const stateVars = [];
  const execStatements = [];

  // 1. Categorize all top-level statements
  for (const node of ast.body) {
    const snippet = sourceCode.slice(node.start, node.end).trim();

    if (node.type === 'FunctionDeclaration' && node.id) {
      functions.set(node.id.name, { name: node.id.name, body: snippet });
    } else if (node.type === 'VariableDeclaration') {
      let isFn = false;
      for (const decl of node.declarations) {
        if (decl.init && ['FunctionExpression', 'ArrowFunctionExpression'].includes(decl.init.type)) {
          if (decl.id && decl.id.type === 'Identifier') {
            functions.set(decl.id.name, { name: decl.id.name, body: snippet });
            isFn = true;
            break;
          }
        }
      }
      if (!isFn) {
        // Fix 1: Convert `const/let` to `var` to prevent read-only module import reassignment crashes
        let rebindableSnippet = snippet.replace(/^(const|let)\s+/, 'var ');
        const names = node.declarations.map(d => d.id ? d.id.name : null).filter(Boolean);
        stateVars.push({ names, body: rebindableSnippet });
      }
    } else {
      execStatements.push(snippet);
    }
  }

  // 2. Wrap bare function reference properties in lazy arrow wrappers inside objects
  // (Fixes defaultInterrogatories / TDZ errors during initial state evaluation)
  const allFuncNames = new Set(functions.keys());
  stateVars.forEach(v => {
    allFuncNames.forEach(fnName => {
      const propRegex = new RegExp(`(\\b[a-zA-Z0-9_$]+\\s*:\\s*)${fnName}(\\s*,|\\s*})`, 'g');
      v.body = v.body.replace(propRegex, `$1() => ${fnName}()$2`);
    });
  });

  // 3. Identify functions called directly inside variable declarations (e.g. createEmptyCase())
  const globalsInlineFunctions = new Set();
  stateVars.forEach(v => {
    functions.forEach((fnObj, fnName) => {
      if (new RegExp(`\\b${fnName}\\s*\\(`).test(v.body)) {
        globalsInlineFunctions.add(fnName);
      }
    });
  });

  // 4. Build globals.js with dependent functions placed FIRST
  const globalsContent = [];
  const allGlobalNames = new Set();
  stateVars.forEach(v => v.names.forEach(n => allGlobalNames.add(n)));

  // Output helper functions needed by top-level state initializations first
  globalsInlineFunctions.forEach(fnName => {
    const fnObj = functions.get(fnName);
    if (fnObj) {
      let funcSnippet = fnObj.body;
      if (fnObj.body.startsWith('function ')) {
        funcSnippet = fnObj.body.replace(/^function\s+([a-zA-Z0-9_$]+)/, 'window.$1 = function $1');
      } else if (fnObj.body.startsWith('async function ')) {
        funcSnippet = fnObj.body.replace(/^async\s+function\s+([a-zA-Z0-9_$]+)/, 'window.$1 = async function $1');
      }
      globalsContent.push(funcSnippet);
      functions.delete(fnName); // Prevent duplicate module generation
    }
  });

  // Output rebindable state variable declarations
  stateVars.forEach(v => globalsContent.push(v.body));

  if (globalsContent.length > 0) {
    fs.writeFileSync(
      path.join(OUTPUT_DIR, 'globals.js'),
      '// Global State & Helper Declarations\n\n' +
      globalsContent.join('\n\n') + '\n\n' +
      `// Bind state variables to window context\n` +
      Array.from(allGlobalNames).map(n => `if (typeof ${n} !== 'undefined') window.${n} = ${n};`).join('\n') + '\n'
    );
    console.log(`  Created state/globals module: ${OUTPUT_DIR}/globals.js`);
  }

  // 5. Generate remaining individual function modules attached to window
  const exportedModules = [];
  functions.forEach((fnObj, fnName) => {
    const fileName = `${camelToKebab(fnName)}.js`;
    const filePath = path.join(OUTPUT_DIR, fileName);

    let funcSnippet = fnObj.body;
    if (fnObj.body.startsWith('function ')) {
      funcSnippet = fnObj.body.replace(/^function\s+([a-zA-Z0-9_$]+)/, 'window.$1 = function $1');
    } else if (fnObj.body.startsWith('async function ')) {
      funcSnippet = fnObj.body.replace(/^async\s+function\s+([a-zA-Z0-9_$]+)/, 'window.$1 = async function $1');
    }

    fs.writeFileSync(filePath, `// Function Module: ${fnName}\n${funcSnippet}\n`);
    exportedModules.push({ name: fnName, file: fileName });
    console.log(`  Created function module: ${OUTPUT_DIR}/${fileName}`);
  });

  // 6. Output init.js
  if (execStatements.length > 0) {
    const allExecCode = execStatements.join('\n\n');
    fs.writeFileSync(
      path.join(OUTPUT_DIR, 'init.js'),
      '// Initialization & Event Listeners\n\n' + allExecCode + '\n'
    );
    console.log(`  Created initialization module: ${OUTPUT_DIR}/init.js`);
  }

  // 7. Output main index loader
  const indexLines = [
    '// Modular Entrypoint Loader',
    "import './globals.js';"
  ];
  for (const mod of exportedModules) {
    indexLines.push(`import './${mod.file}';`);
  }
  indexLines.push("import './init.js';");

  fs.writeFileSync(path.join(OUTPUT_DIR, 'index.js'), indexLines.join('\n') + '\n');

  console.log(`\nExtraction complete! Generated ${exportedModules.length + 2} module files in ${OUTPUT_DIR}/`);
}

splitApp();