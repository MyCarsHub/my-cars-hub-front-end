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
 * WHERE A NAME MAY BE FOUND: in the same component stylesheet or in a global one (the
 * `.css` files of the build). Angular prefixes each stylesheet alone, so a `@keyframes` in
 * another stylesheet of the same component only counts when the component has no style
 * encapsulation. A name the component defines but does not reach is silent even when a
 * global `@keyframes` has the same name: the browser would play the wrong motion.
 *
 * Inline `animation` in a template is read too, and is never prefixed: only a global name
 * plays there. A `var()` that holds the name is followed to its definition.
 *
 * NOT READ: names set by script (`element.style.animation`), a whole style string
 * (`[style]="..."`), and documents built as text (`pending-tab-placeholder.ts`).
 *
 *   exit 0  every name has its keyframes
 *   exit 1  at least one animation never plays (prints which, and where)
 *   exit 2  COULD NOT MEASURE - no build, or component styles in a shape this script
 *           does not read. Not a pass.
 */

import { readdirSync, readFileSync, realpathSync } from 'node:fs';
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

/** The stylesheets of each component of a chunk, from the `styles:[...]` the compiler emits. */
const componentsIn = ({ file, code }) =>
  [...code.matchAll(/\bstyles:\[(?=["'`])/g)].map((match) => {
    const sheets = [];
    let at = match.index + match[0].length;
    for (;;) {
      const literal = readLiteral(code, at);
      if (!literal) throw new Error(`component styles in ${file} are not plain strings`);
      sheets.push(readSheet({ file, css: literal.value }));
      if (code[literal.end] !== ',') return sheets;
      at = literal.end + 1;
    }
  });

/** `animation` written on an element: `"animation","x 1s"` when fixed, `("animation",` when bound. */
const inlineUses = ({ file, code }) =>
  [...code.matchAll(/(\(?)["'`](animation(?:-name)?)["'`],/g)].flatMap((match) => {
    const [, call, prop] = match;
    const literal = readLiteral(code, match.index + match[0].length);
    if (literal) return namesIn(literal.value).map((name) => ({ name, file, selector: 'inline' }));
    return call ? [{ name: prop, file, selector: 'inline', why: 'bound, cannot be read' }] : [];
  });

/** The animation names in the value of `animation` or `animation-name`. */
const namesIn = (value) => {
  let flat = value;
  // Timing functions, var() and calc() are not the name; innermost first.
  while (/\([^()]*\)/.test(flat)) flat = flat.replace(/[\w-]*\([^()]*\)/g, ' ');
  return flat
    .split(/[\s,]+/)
    .map((word) => word.replace(/^["']|["']$/g, ''))
    .filter((word) => /^-?[_a-z]/i.test(word) && !KEYWORDS.has(word.toLowerCase()));
};

const readSheet = (sheet) => {
  const keyframes = new Set();
  const variables = new Map();
  const values = [];
  const tree = postcss.parse(sheet.css);
  tree.walkAtRules(/keyframes$/i, (rule) => {
    keyframes.add(rule.params.replace(/^["']|["']$/g, ''));
  });
  tree.walkDecls((decl) => {
    if (decl.prop.startsWith('--')) {
      variables.set(decl.prop, [...(variables.get(decl.prop) ?? []), decl.value]);
    } else if (/^(-webkit-)?animation(-name)?$/i.test(decl.prop)) {
      values.push({ value: decl.value, selector: decl.parent.selector });
    }
  });
  return { ...sheet, keyframes, variables, values };
};

/** The names one declaration uses; a name held by a `var()` comes from its definitions. */
const usesOf = ({ value, selector }, definitions) =>
  postcss.list.comma(value).flatMap((part) => {
    const direct = namesIn(part);
    const variables = [...part.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    if (direct.length > 0 || variables.length === 0 || /(^|\s)none(\s|$)/i.test(part)) {
      return direct.map((name) => ({ name, selector }));
    }
    const held = variables.flatMap(definitions).flatMap(namesIn);
    if (held.length > 0) return held.map((name) => ({ name, selector }));
    return [{ name: `var(${variables[0]})`, selector, why: 'no definition holds a name' }];
  });

/** Pure: the stylesheets and chunks of a build in, the animations that never play out. */
export const findSilent = ({ css, js }) => {
  const globals = css.map(readSheet);
  const components = js.flatMap(componentsIn);
  const inGlobal = (name) => globals.some((sheet) => sheet.keyframes.has(name));
  const silent = [];
  let total = 0;

  const check = (use, sheet, siblings) => {
    total++;
    if (use.why) return silent.push(use);
    if (sheet.keyframes.has(use.name)) return;
    // Before the global ones: with the same name there, the wrong motion would play.
    if (siblings.some((other) => other.keyframes.has(SCOPE + use.name))) {
      return silent.push({ ...use, why: 'keyframes renamed, use not renamed' });
    }
    if (siblings.some((other) => other.keyframes.has(use.name)) || inGlobal(use.name)) return;
    silent.push({ ...use, why: 'no keyframes in reach' });
  };

  for (const siblings of [globals, ...components]) {
    const definitions = (variable) =>
      [...new Set([...siblings, ...globals])].flatMap(
        (other) => other.variables.get(variable) ?? [],
      );
    for (const sheet of siblings) {
      for (const value of sheet.values) {
        for (const use of usesOf(value, definitions))
          check({ ...use, file: sheet.file }, sheet, siblings);
      }
    }
  }
  const nowhere = { keyframes: new Set() };
  for (const use of js.flatMap(inlineUses)) check(use, nowhere, []);

  return { global: globals.length, components: components.flat().length, total, silent };
};

/** Reports COULD NOT MEASURE and exits 2. Never resolves. */
const cannotMeasure = (what) => {
  console.error(`\n  COULD NOT MEASURE: ${what}`);
  console.error('  This is not a pass. Exiting 2.\n');
  process.exit(2);
};

const main = () => {
  let result;
  try {
    const files = readdirSync(dist);
    const read = (file) => readFileSync(join(dist, file), 'utf8');
    result = findSilent({
      css: files.filter((f) => f.endsWith('.css')).map((file) => ({ file, css: read(file) })),
      js: files.filter((f) => f.endsWith('.js')).map((file) => ({ file, code: read(file) })),
    });
  } catch (error) {
    cannotMeasure(
      error.code === 'ENOENT' ? 'no production build. Run `npx ng build` first.' : error.message,
    );
  }
  const { global, components, total, silent } = result;
  if (global === 0 || components === 0) {
    cannotMeasure(`found ${global} global and ${components} component stylesheets`);
  }

  console.log(`\n  stylesheets      ${global} global, ${components} of components`);
  console.log(`  animation uses   ${total}`);
  console.log(`  silent           ${silent.length}\n`);

  for (const { name, selector, file, why } of silent) {
    const where = selector
      .replaceAll('[_ngcontent-%COMP%]', '')
      .replaceAll('[_nghost-%COMP%]', ':host');
    console.error(`  FAIL  ${name}  (${why})\n        ${where}  in ${file}`);
  }
  if (silent.length > 0) {
    console.error('\n  These animations never play in production.\n');
    process.exit(1);
  }
  console.log('  Every animation has its keyframes.\n');
};

// realpath: through a symlinked folder the two differ, and the check would pass without running.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
