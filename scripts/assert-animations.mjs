/**
 * Animation guard. Asserts that every animation name used in the PRODUCTION CSS has a
 * matching `@keyframes` the browser can reach. Runs in CI after the production build,
 * and by hand the same way:
 *
 *     npx ng build --configuration production
 *     node scripts/assert-animations.mjs
 *
 * WHY THE BUILT CSS AND NOT THE SOURCE: the browser never reports an unknown animation
 * name, it just does not animate. Angular prefixes the `@keyframes` of a component with
 * the component id and has to prefix each use too. In minified CSS, inside an at-rule, it
 * misses two shapes, so the motion worked in development and was silent in production:
 *   - the use opens the rule, `{animation:x`: `scripts/postcss-scoped-animations.cjs`
 *     covers it for every stylesheet;
 *   - the name is the last thing in the rule, `animation-name:x}`: write another
 *     declaration after it.
 *
 * WHERE A NAME MAY BE FOUND: in the same component stylesheet, or in a global one (the
 * `.css` files of the build and components without style encapsulation). A `@keyframes`
 * in another stylesheet of the same component does not count: Angular prefixes each
 * stylesheet alone, so that name does not match in the browser either.
 *
 *   exit 0  every name has its keyframes
 *   exit 1  at least one animation never plays (prints which, and where)
 *   exit 2  COULD NOT MEASURE - no build, or component styles in a shape this script
 *           does not read. Not a pass.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist/my-cars-hub-front-end/browser');

const SCOPE = '_ngcontent-%COMP%_';
const KEYWORDS = new Set(
  (
    'none initial inherit unset revert revert-layer auto infinite normal reverse alternate ' +
    'alternate-reverse forwards backwards both running paused linear ease ease-in ease-out ' +
    'ease-in-out step-start step-end important'
  ).split(' '),
);

/**
 * Silent in development too, for another reason: the old landing page names, in utility
 * classes, keyframes that live in component stylesheets. FEAT-0845 deletes that page.
 * Delete this list with it; do not add to it.
 */
const OLD_LANDING = new Set(
  (
    'ctaDot ctaFloat ctaLogoFloat faqOpen heroChipPulse heroDotPulse heroGlow solDotPulse ' +
    'solProgress'
  ).split(' '),
);

/** Reports COULD NOT MEASURE and exits 2. Never resolves. */
const cannotMeasure = (what) => {
  console.error(`\n  COULD NOT MEASURE: ${what}`);
  console.error('  This is not a pass. Exiting 2.\n');
  process.exit(2);
};

/** Reads the string literal that opens at `start`; returns its value and where it ends. */
const readLiteral = (code, start) => {
  const quote = code[start];
  if (!'"\'`'.includes(quote)) return null;
  let value = '';
  for (let i = start + 1; i < code.length; i++) {
    if (code[i] === quote) return { value, end: i + 1 };
    if (quote === '`' && code.startsWith('${', i)) return null;
    if (code[i] !== '\\') {
      value += code[i];
      continue;
    }
    i++;
    value += code[i] === 'n' ? '\n' : code[i];
  }
  return null;
};

/** Every component stylesheet of a chunk, from the `styles:[...]` the compiler emits. */
const componentSheets = (file, code) => {
  const sheets = [];
  for (const match of code.matchAll(/\bstyles:\[(?=["'`])/g)) {
    let at = match.index + match[0].length;
    for (;;) {
      const literal = readLiteral(code, at);
      if (!literal) cannotMeasure(`component styles in ${file} are not plain strings`);
      sheets.push({ file, css: literal.value });
      if (code[literal.end] !== ',') break;
      at = literal.end + 1;
    }
  }
  return sheets;
};

/** The animation names in the value of `animation` or `animation-name`. */
const namesIn = (value) => {
  let flat = value;
  // Timing functions, var() and calc() never hold the name; innermost first.
  while (/\([^()]*\)/.test(flat)) flat = flat.replace(/[\w-]*\([^()]*\)/g, ' ');
  return flat
    .split(/[\s,]+/)
    .map((word) => word.replace(/^["']|["']$/g, ''))
    .filter((word) => /^-?[_a-z]/i.test(word) && !KEYWORDS.has(word.toLowerCase()));
};

const readSheet = (sheet) => {
  const keyframes = new Set();
  const uses = [];
  const tree = postcss.parse(sheet.css);
  tree.walkAtRules(/keyframes$/i, (rule) => {
    keyframes.add(rule.params.replace(/^["']|["']$/g, ''));
  });
  tree.walkDecls(/^(-webkit-)?animation(-name)?$/i, (decl) => {
    for (const name of namesIn(decl.value)) uses.push({ name, selector: decl.parent.selector });
  });
  return { ...sheet, keyframes, uses };
};

let files;
try {
  files = readdirSync(dist);
} catch {
  cannotMeasure('there is no production build. Run `npx ng build` first.');
}

const read = (file) => readFileSync(join(dist, file), 'utf8');
const globalSheets = files
  .filter((file) => file.endsWith('.css'))
  .map((file) => readSheet({ file, css: read(file) }));
const sheets = files
  .filter((file) => file.endsWith('.js'))
  .flatMap((file) => componentSheets(file, read(file)))
  .map(readSheet);
if (globalSheets.length === 0 || sheets.length === 0) {
  cannotMeasure(`found ${globalSheets.length} global and ${sheets.length} component stylesheets`);
}

const everywhere = new Set(
  [...globalSheets, ...sheets]
    .flatMap((sheet) => [...sheet.keyframes])
    .filter((name) => !name.startsWith(SCOPE)),
);

const silent = [];
const oldLanding = [];
let total = 0;
for (const sheet of [...globalSheets, ...sheets]) {
  total += sheet.uses.length;
  for (const use of sheet.uses) {
    if (sheet.keyframes.has(use.name) || everywhere.has(use.name)) continue;
    if (OLD_LANDING.has(use.name) && globalSheets.includes(sheet)) oldLanding.push(use.name);
    else silent.push({ ...use, file: sheet.file, scoped: sheet.keyframes.has(SCOPE + use.name) });
  }
}

console.log(`\n  stylesheets      ${globalSheets.length} global, ${sheets.length} of components`);
console.log(`  animation uses   ${total}`);
console.log(`  silent           ${silent.length}`);
console.log(`  old landing      ${oldLanding.length} silent, not counted (see OLD_LANDING)\n`);

if (silent.length > 0) {
  for (const { name, selector, file, scoped } of silent) {
    const why = scoped ? 'keyframes renamed, use not renamed' : 'no keyframes in reach';
    const where = selector
      .replaceAll('[_ngcontent-%COMP%]', '')
      .replaceAll('[_nghost-%COMP%]', ':host');
    console.error(`  FAIL  ${name}  (${why})\n        ${where}  in ${file}`);
  }
  console.error('\n  These animations never play in production.\n');
  process.exit(1);
}

console.log('  Every animation has its keyframes.\n');
