const fs = require('fs');
const path = require('path');

const INPUT_FILE = process.argv[2] || 'style.css';
const OUTPUT_DIR = 'styles';
const INDEX_FILE = 'styleIndex.css';

function parseTopLevelBlocks(css) {
  const blocks = [];
  let current = '';
  let depth = 0;
  let inString = false;
  let stringChar = '';
  let inComment = false;

  for (let i = 0; i < css.length; i++) {
    const char = css[i];
    const next = css[i + 1];

    // Handle comments
    if (!inString && !inComment && char === '/' && next === '*') {
      inComment = true;
      current += char + next;
      i++;
      continue;
    }
    if (inComment && char === '*' && next === '/') {
      inComment = false;
      current += char + next;
      i++;
      continue;
    }
    if (inComment) {
      current += char;
      continue;
    }

    // Handle string literals
    if (!inString && (char === '"' || char === "'")) {
      inString = true;
      stringChar = char;
    } else if (inString && char === stringChar && css[i - 1] !== '\\') {
      inString = false;
    }

    current += char;

    if (!inString) {
      if (char === '{') {
        depth++;
      } else if (char === '}') {
        depth--;
        if (depth === 0) {
          blocks.push(current.trim());
          current = '';
        }
      } else if (char === ';' && depth === 0) {
        // Handle top-level @import, @charset, @namespace
        blocks.push(current.trim());
        current = '';
      }
    }
  }

  if (current.trim()) {
    blocks.push(current.trim());
  }

  return blocks;
}

function getModuleName(block) {
  // Strip leading comments to inspect the actual rule header
  const clean = block.replace(/^\/\*[\s\S]*?\*\/\s*/g, '').trim();

  if (clean.startsWith('@charset')) return 'charset';
  if (clean.startsWith('@import')) return 'imports';
  if (clean.startsWith('@font-face')) return 'fonts';
  if (clean.startsWith('@keyframes') || clean.startsWith('@-webkit-keyframes')) return 'animations';
  if (clean.startsWith('@media')) return 'media-queries';
  if (clean.startsWith('@supports')) return 'supports';
  if (clean.startsWith('@layer')) return 'layers';
  if (clean.startsWith(':root')) return 'variables';

  // Extract the first selector before '{' or ','
  const header = clean.split('{')[0].split(',')[0].trim();

  // Grab the root identifier (e.g., ".card > .title" -> "card", "body.dark" -> "body")
  const match = header.match(/^[.#]?([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return match[1].toLowerCase();
  }

  if (header.startsWith('*')) return 'reset';
  return 'misc';
}

function run() {
  if (!fs.existsSync(INPUT_FILE)) {
    console.error(`Error: Could not find "${INPUT_FILE}"`);
    process.exit(1);
  }

  const rawCss = fs.readFileSync(INPUT_FILE, 'utf8');
  const blocks = parseTopLevelBlocks(rawCss);

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  // Group contiguous blocks that share the same module name
  const groupedChunks = [];
  for (const block of blocks) {
    const name = getModuleName(block);
    const lastGroup = groupedChunks[groupedChunks.length - 1];

    if (lastGroup && lastGroup.baseName === name) {
      lastGroup.blocks.push(block);
    } else {
      groupedChunks.push({ baseName: name, blocks: [block] });
    }
  }

  const nameCounts = {};
  const importStatements = [];

  for (const chunk of groupedChunks) {
    const base = chunk.baseName;
    nameCounts[base] = (nameCounts[base] || 0) + 1;

    const fileName = nameCounts[base] === 1
      ? `${base}.css`
      : `${base}-${nameCounts[base]}.css`;

    const filePath = path.join(OUTPUT_DIR, fileName);
    const fileContent = chunk.blocks.join('\n\n') + '\n';

    fs.writeFileSync(filePath, fileContent, 'utf8');
    importStatements.push(`@import "./${OUTPUT_DIR}/${fileName}";`);
  }

  const indexHeader = `/* Auto-generated modular CSS entry point */\n/* Replaces: ${INPUT_FILE} */\n\n`;
  fs.writeFileSync(INDEX_FILE, indexHeader + importStatements.join('\n') + '\n', 'utf8');

  console.log(`Successfully split ${INPUT_FILE} into ${importStatements.length} modules in ./${OUTPUT_DIR}/`);
  console.log(`Entry point created at ./${INDEX_FILE}`);
}

run();