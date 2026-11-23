const fs = require('fs');
const path = require('path');

const MODULES_DIR = path.resolve(process.argv[2] || './modules');
const INDEX_FILE = path.join(MODULES_DIR, 'index.js');

const IGNORE = new Set(['index.js', '.DS_Store']);
const FIRST_FILES = ['globals.js'];               // Always load first
const LAST_FILES = ['init.js', 'main.js', 'app.js']; // Always load last (entry points)

function stripCommentsAndStrings(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/`(?:\\[\s\S]|[^\\`])*`/g, '""')
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''");
}

// Extract only code at brace depth 0 (executed immediately on module import)
function extractTopLevelCode(cleanCode) {
  let depth = 0;
  let top = '';
  for (let i = 0; i < cleanCode.length; i++) {
    const ch = cleanCode[i];
    if (ch === '{') depth++;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0) top += ch;
  }
  return top;
}

// Find every symbol a module exports/defines (indented or top-level)
function detectProvidedSymbols(cleanCode) {
  const symbols = new Set();
  let m;

  // 1. window.Foo = ..., root.Foo = ..., globalThis.Foo = ..., self.Foo = ...
  const dotAssign = /\b(?:window|root|globalThis|self)\.([A-Za-z_$][\w$]*)\s*=/g;
  while ((m = dotAssign.exec(cleanCode))) symbols.add(m[1]);

  // 2. window["Foo"] = ... or window['Foo'] = ...
  const bracketAssign = /\b(?:window|root|globalThis|self)\[\s*["']([A-Za-z_$][\w$]*)["']\s*\]\s*=/g;
  while ((m = bracketAssign.exec(cleanCode))) symbols.add(m[1]);

  // 3. Any function declaration (even if indented or inside a wrapper)
  const fnDecl = /\b(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)\s*\(/g;
  while ((m = fnDecl.exec(cleanCode))) symbols.add(m[1]);

  // 4. Top-level const/let/var declarations
  const topCode = extractTopLevelCode(cleanCode);
  const varDecl = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g;
  while ((m = varDecl.exec(topCode))) symbols.add(m[1]);

  return symbols;
}

function sortByDependencies(fileEntries) {
  const symbolToFile = new Map();

  for (const entry of fileEntries) {
    for (const sym of entry.provides) {
      if (sym.length < 3) continue;
      if (!symbolToFile.has(sym)) {
        symbolToFile.set(sym, entry.name);
      }
    }
  }

  // Track both hard dependencies (called at top-level on load) and soft dependencies (called inside functions)
  const hardDeps = new Map(fileEntries.map(e => [e.name, new Set()]));
  const softDeps = new Map(fileEntries.map(e => [e.name, new Set()]));

  for (const entry of fileEntries) {
    for (const [sym, providerFile] of symbolToFile.entries()) {
      if (providerFile === entry.name) continue;
      const refRegex = new RegExp(`(?<!\\.)\\b${sym}\\b`);

      if (refRegex.test(entry.topLevelCode)) {
        hardDeps.get(entry.name).add(providerFile);
      } else if (refRegex.test(entry.cleanCode)) {
        softDeps.get(entry.name).add(providerFile);
      }
    }
  }

  // Merge hard + soft deps, but drop any soft edge that would create a cycle against a hard edge
  const deps = new Map(fileEntries.map(e => [e.name, new Set(hardDeps.get(e.name))]));
  for (const [file, softSet] of softDeps.entries()) {
    for (const provider of softSet) {
      // Only add soft dependency if provider doesn't hard-depend on file
      if (!hardDeps.get(provider).has(file)) {
        deps.get(file).add(provider);
      }
    }
  }

  const baseCompare = (a, b) => {
    const firstA = FIRST_FILES.indexOf(a);
    const firstB = FIRST_FILES.indexOf(b);
    if (firstA !== -1 || firstB !== -1) {
      return (firstA === -1 ? Infinity : firstA) - (firstB === -1 ? Infinity : firstB);
    }

    const lastA = LAST_FILES.indexOf(a);
    const lastB = LAST_FILES.indexOf(b);
    if (lastA !== -1 || lastB !== -1) {
      return (lastA === -1 ? -1 : lastA) - (lastB === -1 ? -1 : lastB);
    }

    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  };

  // Topological sort (Kahn's algorithm)
  const inDegree = new Map();
  const dependents = new Map(fileEntries.map(e => [e.name, []]));

  for (const [file, reqs] of deps.entries()) {
    // Keep LAST_FILES after normal modules unless a LAST_FILE is explicitly depended on
    if (!LAST_FILES.includes(file)) {
      for (const lastFile of LAST_FILES) {
        if (deps.has(lastFile) && !reqs.has(lastFile)) {
          deps.get(lastFile).add(file);
        }
      }
    }
  }

  for (const [file, reqs] of deps.entries()) {
    inDegree.set(file, reqs.size);
    for (const req of reqs) {
      dependents.get(req).push(file);
    }
  }

  const ready = fileEntries
    .map(e => e.name)
    .filter(name => inDegree.get(name) === 0)
    .sort(baseCompare);

  const ordered = [];

  while (ready.length > 0) {
    const current = ready.shift();
    ordered.push(current);

    for (const next of dependents.get(current)) {
      inDegree.set(next, inDegree.get(next) - 1);
      if (inDegree.get(next) === 0) {
        ready.push(next);
        ready.sort(baseCompare);
      }
    }
  }

  if (ordered.length < fileEntries.length) {
    const remaining = fileEntries
      .map(e => e.name)
      .filter(name => !ordered.includes(name))
      .sort(baseCompare);
    console.warn('Warning: Circular reference detected among:', remaining.join(', '));
    ordered.push(...remaining);
  }

  return { ordered, hardDeps };
}

function run() {
  if (!fs.existsSync(MODULES_DIR)) {
    console.error(`Error: Directory not found at ${MODULES_DIR}`);
    process.exit(1);
  }

  const fileNames = fs
    .readdirSync(MODULES_DIR, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.js') && !IGNORE.has(entry.name))
    .map(entry => entry.name);

  const fileEntries = fileNames.map(name => {
    const raw = fs.readFileSync(path.join(MODULES_DIR, name), 'utf8');
    const cleanCode = stripCommentsAndStrings(raw);
    return {
      name,
      cleanCode,
      topLevelCode: extractTopLevelCode(cleanCode),
      provides: detectProvidedSymbols(cleanCode)
    };
  });

  const { ordered, hardDeps } = sortByDependencies(fileEntries);

  const header = [
    '// Auto-generated by sync-modules.js — do not edit manually',
    '// Ensures every module in /modules is loaded in dependency order\n'
  ].join('\n');

  const imports = ordered.map(file => `import "./${file}";`).join('\n');
  const output = `${header}${imports}\n`;

  const existing = fs.existsSync(INDEX_FILE) ? fs.readFileSync(INDEX_FILE, 'utf8') : '';
  if (existing === output) {
    console.log(`modules/index.js is already up to date (${ordered.length} modules).`);
    return;
  }

  fs.writeFileSync(INDEX_FILE, output, 'utf8');
  console.log(`Updated ${INDEX_FILE} with ${ordered.length} module(s):`);
  ordered.forEach(f => {
    const reqs = [...hardDeps.get(f)];
    const note = reqs.length ? ` (after: ${reqs.join(', ')})` : '';
    console.log(`  - ${f}${note}`);
  });
}

run();