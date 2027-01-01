/**
 * Design guard on the lines a change ADDS. Old code never fails it, so the count of fixed
 * colours, loose font sizes, hand-made buttons and windows can only go down.
 *
 *     node scripts/assert-added-lines.mjs                     what this branch adds to origin/develop
 *     node scripts/assert-added-lines.mjs --base A --head B   what B adds since its merge base with A
 *     node scripts/assert-added-lines.mjs --compare FILE      are the copied rules equal to gates.json?
 *
 * Only commits are read, not the working tree. The rules are in `added-lines-rules.json`.
 *
 * NOT A NEW ONE: a line edited in its file (the same text is removed from that file), or a line
 * moved unchanged to another file (the whole line is removed there, by the same rule). Each
 * removal pays for one addition, so a copy whose original stays is new: nothing paid for it.
 *
 * EXCEPTION: a comment `gate-ok: <id> <reason>`, on the line, or on a line with nothing but the
 * comment right above it (or above its tag, where a comment does not fit inside). The reason
 * has two words or more.
 *
 *   exit 0  no added line breaks a rule, or the change leaves the files as they were
 *   exit 1  at least one does (prints file, line and the piece to use)
 *   exit 2  COULD NOT MEASURE - no merge base, nothing committed since it, or a diff this
 *           script did not read whole. Not a pass.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const RULES_FILE = join(here, 'added-lines-rules.json');
const COMPARED = ['paths', 'exclude', 'pattern', 'message'];

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export const loadRules = () => {
  const { copied, local } = readJson(RULES_FILE);
  return [...copied, ...local].map((rule) => ({
    ...rule,
    paths: new RegExp(rule.paths),
    exclude: new RegExp(rule.exclude),
    pattern: new RegExp(rule.pattern, 'g'),
  }));
};

/** Reads `git diff -U0`: per file, the numbers of the lines added and removed. */
export const parseDiff = (text) => {
  const files = [];
  let file;
  let left = 0;
  let right = 0;
  let oldLine = 0;
  let newLine = 0;
  for (const line of text.split('\n')) {
    // Inside a hunk the first character decides: an added line may look like a header.
    if (left > 0 && line.startsWith('-')) {
      file.removed.push(oldLine++);
      left--;
    } else if (right > 0 && line.startsWith('+')) {
      file.added.push(newLine++);
      right--;
    } else if (line.startsWith('diff --git ')) {
      file = { oldPath: null, path: null, added: [], removed: [] };
      files.push(file);
    } else if (line.startsWith('--- ')) {
      file.oldPath = pathOf(line);
    } else if (line.startsWith('+++ ')) {
      file.path = pathOf(line);
    } else {
      const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (!hunk) continue;
      [oldLine, newLine] = [Number(hunk[1]), Number(hunk[3])];
      [left, right] = [Number(hunk[2] ?? 1), Number(hunk[4] ?? 1)];
    }
  }
  return files;
};

const ESCAPES = { a: '\x07', b: '\b', t: '\t', n: '\n', v: '\v', f: '\f', r: '\r' };

/** `+++ b/path`. Git ends a path that has a space with a tab, and quotes one that has a quote. */
const pathOf = (line) => {
  let path = line.slice(4).replace(/\t$/, '');
  if (path.startsWith('"')) {
    path = path
      .slice(1, -1)
      .replace(/\\([0-7]{3}|.)/g, (_, code) =>
        code.length === 3 ? String.fromCharCode(parseInt(code, 8)) : (ESCAPES[code] ?? code),
      );
  }
  return path === '/dev/null' ? null : path.slice(2);
};

/**
 * An opening tag, from its `<`. Outside the quotes it has names, bindings and blanks only, so a
 * `<` of an expression or of a TypeScript type is not taken for one.
 */
const OPENING_TAG = /<[a-zA-Z][\w-]*(?=[\s/>])(?:[\w\s=[\]().@#*:/$!-]|"[^"]*"|'[^']*')*>/y;

/** The opening tag around `at`: where it starts and its text, or null outside a tag. */
const tagAround = (text, at) => {
  for (let start = at; start >= 0; start--) {
    if (text[start] !== '<') continue;
    OPENING_TAG.lastIndex = start;
    const tag = OPENING_TAG.exec(text)?.[0];
    if (tag) return start + tag.length > at ? { start, text: tag } : null;
  }
  return null;
};

/** True when `at` is in the fixed class of a button or link that is not an `appButton`. */
const isHandmadeButton = (tag, at) => {
  if (!tag || !/^<(?:button|a)\s/.test(tag.text) || /[\s[]appButton\b/.test(tag.text)) return false;
  return [...tag.text.matchAll(/\sclass\s*=\s*(["'])[\s\S]*?\1/g)].some((attribute) => {
    const from = tag.start + attribute.index;
    return at > from && at < from + attribute[0].length;
  });
};

const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*|<!--)/;
const MARKER = /(\/\/|\/\*|<!--|^\s*\*)\s*gate-ok:\s*([a-z0-9-]+)\s+(.*)/;
const odd = (text, char) => text.split(char).length % 2 === 0;

/** True when the line has the comment that excuses `id`; the same words in a string do not count. */
const excused = (line, id) => {
  const marker = MARKER.exec(line);
  if (!marker || marker[2] !== id) return false;
  const before = line.slice(0, marker.index);
  // Between quotes that are still open. In HTML the `"` may have been opened lines above.
  if (odd(before, "'") || (marker[1] !== '<!--' && odd(before, '"'))) return false;
  const reason = marker[3].replace(/(?:\*\/|-->).*$/, '');
  return (reason.match(/\p{L}{2,}/gu) ?? []).length >= 2;
};

/** What one rule finds in the given lines (1-based numbers) of a file. */
const findingsIn = (rule, text, numbers) => {
  const lines = text.split('\n');
  const starts = [0];
  for (const line of lines) starts.push(starts.at(-1) + line.length + 1);
  const above = (index) => index > 0 && COMMENT_LINE.test(lines[index - 1]) && excused(lines[index - 1], rule.id);

  return numbers.flatMap((number) => {
    const index = number - 1;
    const line = lines[index] ?? '';
    return [...line.matchAll(rule.pattern)].flatMap((match) => {
      const at = starts[index] + match.index;
      const tag = tagAround(text, at);
      if (rule.scope === 'tag' && !isHandmadeButton(tag, at)) return [];
      const tagIndex = tag ? text.slice(0, tag.start).split('\n').length - 1 : index;
      const allowed = excused(line, rule.id) || above(index) || above(tagIndex);
      return [{ number, line: line.trim(), match: match[0], allowed }];
    });
  });
};

const appliesTo = (path) => (rule) => rule.paths.test(`/${path}`) && !rule.exclude.test(`/${path}`);

/** Pure: the changed files and a way to read them in, what the change adds out. */
export const check = (files, rules, readOld, readNew) => {
  const exceptions = [];
  let fresh = [];
  let inScope = 0;
  for (const file of files) {
    const applied = file.path && file.added.length > 0 ? rules.filter(appliesTo(file.path)) : [];
    if (applied.length === 0) continue;
    inScope += file.added.length;
    const text = readNew(file.path);
    for (const rule of applied) {
      for (const finding of findingsIn(rule, text, file.added)) {
        (finding.allowed ? exceptions : fresh).push({ ...finding, rule, file, path: file.path });
      }
    }
  }

  // What the change takes away pays for what it adds: first the same line, in any file, then
  // the same text in the same file. What pays once is spent.
  let paid = [];
  if (fresh.length > 0) {
    for (const file of files) {
      const applied = file.oldPath && file.removed.length > 0 ? rules.filter(appliesTo(file.oldPath)) : [];
      if (applied.length === 0) continue;
      const text = readOld(file.oldPath);
      for (const rule of applied) {
        for (const finding of findingsIn(rule, text, file.removed)) paid.push({ ...finding, rule, file });
      }
    }
  }
  const settle = (same) => {
    fresh = fresh.filter((added) => {
      const at = paid.findIndex((removed) => removed.rule === added.rule && same(removed, added));
      if (at >= 0) paid = paid.toSpliced(at, 1);
      return at < 0;
    });
  };
  settle((removed, added) => removed.file === added.file && removed.line === added.line);
  settle((removed, added) => removed.line === added.line);
  settle((removed, added) => removed.file === added.file && removed.match === added.match);

  const violations = fresh.filter(
    (entry, i) => !fresh.slice(0, i).some((e) => e.rule === entry.rule && e.file === entry.file && e.number === entry.number),
  );
  return { inScope, violations, exceptions };
};

/** Pure: the copied rules that are not the same in `gates.json`, each with the reason. */
export const differences = (copied, gates) =>
  copied.flatMap((rule) => {
    const source = gates.find((gate) => gate.id === rule.id);
    if (!source) return [`${rule.id}: not in gates.json any more`];
    return COMPARED.filter((key) => source[key] !== rule[key]).map((key) => `${rule.id}: "${key}"`);
  });

/** Reports COULD NOT MEASURE and exits 2. Never resolves. */
const cannotMeasure = (what) => {
  console.error(`\n  COULD NOT MEASURE: ${what}`);
  console.error('  This is not a pass. Exiting 2.\n');
  process.exit(2);
};

const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 1024 ** 3,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

const measure = (base, head) => {
  const mergeBase = git('merge-base', base, head).trim();
  const [headCommit, headTree, baseTree] = git('rev-parse', head, `${head}^{tree}`, `${mergeBase}^{tree}`)
    .trim()
    .split('\n');
  if (headCommit === mergeBase) throw new Error(`nothing committed in ${head} since ${base}`);
  // A merge-back: commits that bring no change of content. Measured, and there is nothing.
  if (headTree === baseTree) {
    return { mergeBase, files: 0, total: 0, inScope: 0, violations: [], exceptions: [], same: true };
  }
  // The counts come from the same call: git may count differently with lines of context.
  const output = git(
    ...['-c', 'core.quotePath=false', 'diff', '-U0', '--numstat', '--no-color', '-M', '--text'],
    ...['--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', mergeBase, head],
  );
  const patchAt = output.indexOf('\n\ndiff --git ');
  const counted = output.slice(0, patchAt).split('\n');
  const files = patchAt < 0 ? [] : parseDiff(output.slice(patchAt + 2));

  // A diff read in part would pass for the part that was not read. Binary files count as "-".
  const total = files.reduce((sum, file) => sum + file.added.length, 0);
  const wrong = counted.findIndex((row, i) => {
    const added = row.split('\t')[0];
    return added !== '-' && Number(added) !== files[i]?.added.length;
  });
  if (counted.length !== files.length || wrong >= 0) {
    throw new Error(`the diff was not read whole, see ${counted[wrong] ?? 'the list of files'}`);
  }
  const readAt = (ref) => (path) => git('show', `${ref}:${path}`);
  const result = check(files, loadRules(), readAt(mergeBase), readAt(head));
  return { mergeBase, files: files.length, total, ...result };
};

const compare = (file) => {
  const wrong = differences(readJson(RULES_FILE).copied, readJson(file).gates);
  for (const what of wrong) console.error(`  FAIL  ${what}`);
  if (wrong.length > 0) process.exit(1);
  console.log('  The copied rules are equal to gates.json.');
};

const main = () => {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const at = args.indexOf(name);
    return at < 0 ? fallback : args[at + 1];
  };
  let result;
  try {
    if (args.includes('--compare')) return compare(option('--compare'));
    result = measure(option('--base', 'origin/develop'), option('--head', 'HEAD'));
  } catch (error) {
    return cannotMeasure(error.stderr?.trim() || error.message);
  }

  const { mergeBase, files, total, inScope, violations, exceptions, same } = result;
  console.log(`\n  since        ${mergeBase}`);
  if (same) console.log('  same files   the tree is equal to the base, nothing is added');
  console.log(`  added        ${total} lines in ${files} files, ${inScope} under the rules`);
  console.log(`  exceptions   ${exceptions.length}`);
  for (const { path, number, rule } of exceptions) console.log(`    ${path}:${number}  ${rule.id}`);
  console.log(`  violations   ${violations.length}\n`);

  for (const { path, number, rule, line } of violations) {
    console.error(`  FAIL  ${path}:${number}  ${rule.id}`);
    console.error(`        ${line.slice(0, 160)}`);
    console.error(`        ${rule.message}`);
  }
  if (violations.length > 0) {
    console.error('\n  Only added lines are read. A justified exception carries a comment on the line,');
    console.error('  or alone on the line above it: gate-ok: <rule id> <reason>');
    console.error('\n  Run it before you push, after the commit:');
    console.error('    git fetch origin develop && node scripts/assert-added-lines.mjs\n');
    process.exit(1);
  }
  console.log('  No added line breaks a rule.\n');
};

// realpath: through a symlinked folder the two differ, and the check would pass without running.
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  main();
}
