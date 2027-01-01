/**
 * Fixtures of `assert-added-lines.mjs`, run by the CI step in front of it:
 *
 *     node --test scripts/assert-added-lines.test.mjs
 *
 * The last cases run the script in a small repository of their own, exit codes included.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { check, differences, loadRules, parseDiff } from './assert-added-lines.mjs';

const SCRIPT = fileURLToPath(new URL('./assert-added-lines.mjs', import.meta.url));
const PAGE = 'src/app/pages/cars/cars.html';
const every = (text) => text.split('\n').map((_, i) => i + 1);

/** The ids found when `text` is all new, or when it takes the place of `old`. */
const found = (text, { path = PAGE, old } = {}) => {
  const removed = old === undefined ? [] : every(old);
  const file = { path, oldPath: old === undefined ? null : path, added: every(text), removed };
  return check([file], loadRules(), () => old, () => text).violations.map(
    ({ rule, number }) => `${rule.id}:${number}`,
  );
};

test('each rule finds its bad example, with the line', () => {
  assert.deepEqual(found('<p class="text-fg">a</p>\n<p class="bg-[#ff0000]">b</p>'), ['fe-hex-color:2']);
  assert.deepEqual(found('<p class="text-gray-500">a</p>'), ['fe-banned-palette:1']);
  assert.deepEqual(found('<p class="text-[13px]">a</p>'), ['fe-loose-font-size:1']);
  assert.deepEqual(found('<div class="fixed inset-0 z-50"></div>'), ['fe-handmade-overlay:1']);
  assert.deepEqual(found('<button class="bg-primary-500">a</button>'), ['fe-handmade-button:1']);
  const css = { path: 'src/app/pages/cars/cars.css' };
  assert.deepEqual(found('.a { transition: top 1s cubic-bezier(0, 0, 1, 1); }', css), ['fe-local-curve:1']);
});

test('the same mistake written in another way is found too', () => {
  const css = { path: 'src/app/pages/cars/cars.css' };
  for (const line of [
    'border: 1px solid #e5e5e5;',
    'background: linear-gradient(135deg, #FA602E 0%, #F63B04 55%);',
    '  #FA602E 0%,',
    'color: rgba(0, 0, 0, 0.5);',
  ]) {
    assert.deepEqual(found(line, css), ['fe-hex-color:1'], line);
  }
  assert.deepEqual(found('<p class="bg-[rgb(255_0_0)]">a</p>'), ['fe-hex-color:1']);
  assert.deepEqual(found('<p class="text-[0.8rem]">a</p>'), ['fe-loose-font-size:1']);
  assert.deepEqual(found('font-size: 10px;', css), ['fe-loose-font-size:1']);
  assert.deepEqual(found('<div class="fixed z-50 inset-0"></div>'), ['fe-handmade-overlay:1']);
});

test('shadows, fades and the sizes of an approved drawing pass', () => {
  const css = { path: 'src/app/pages/cars/cars.css' };
  assert.deepEqual(found('box-shadow: 0 18px 44px rgb(20 20 40 / 0.18);', css), []);
  assert.deepEqual(found('background: linear-gradient(transparent, rgb(0 0 0 / 0.86));', css), []);
  assert.deepEqual(found('font-size: 15px;', css), []);
});

test('the tokens and the shared pieces pass', () => {
  assert.deepEqual(found('<p class="bg-surface text-fg text-sm">a</p>'), []);
  assert.deepEqual(found('<button appButton class="bg-primary-500">a</button>'), []);
  assert.deepEqual(found('<a [appButton]="kind()" class="w-full">a</a>'), []);
  assert.deepEqual(found('.a { transition: top 1s var(--ease-ios); }', { path: 'src/app/pages/a.css' }), []);
});

test('hand-made button: only the fixed orange of a button or a link', () => {
  const button = '<button\n  type="button" (click)="n() > 1 && go()"\n  class="press\n    next:bg-primary-500 text-white">';
  assert.deepEqual(found(button), ['fe-handmade-button:4']);
  assert.deepEqual(found(`@Component({ template: \`${button}\` })`, { path: 'src/app/a.ts' }), [
    'fe-handmade-button:4',
  ]);
  assert.deepEqual(found('<span class="bg-primary-500"></span>'), []);
  assert.deepEqual(found('<button class="hover:bg-primary-500 dark:bg-primary-500/10">a</button>'), []);
  assert.deepEqual(found('<button [class]="on() ? \'bg-primary-500\' : \'\'">a</button>'), []);
  assert.deepEqual(found('<button class="p-2"><i class="bg-primary-500"></i></button>'), []);
});

test('hand-made button: a `<` of an expression does not hide the tag', () => {
  const button = (attribute) => `<button ${attribute} class="bg-primary-500">a</button>`;
  for (const attribute of ['[disabled]="i <n"', '(click)="a <b && go()"', '[x]="i <n ? 1 : 2"']) {
    assert.deepEqual(found(button(attribute)), ['fe-handmade-button:1'], attribute);
    assert.deepEqual(found(button(`appButton ${attribute}`)), [], attribute);
  }
  const ts = 'const a: Map<string, B> = c; if (a <b) go("x");\nconst t = `<button class="bg-primary-500">`;';
  assert.deepEqual(found(ts, { path: 'src/app/a.ts' }), ['fe-handmade-button:2']);
});

test('specs and files outside the app are not read', () => {
  const bad = "const a = '#ff0000';";
  assert.deepEqual(found(bad, { path: 'src/app/a.ts' }), ['fe-hex-color:1']);
  assert.deepEqual(found(bad, { path: 'src/app/a.spec.ts' }), []);
  assert.deepEqual(found(bad, { path: 'scripts/a.ts' }), []);
});

test('an edited or moved line is not a new one, but one more is', () => {
  const old = '<p class="text-[13px]">a</p>';
  assert.deepEqual(found('<p class="text-[13px] mt-2">a</p>', { old }), []);
  assert.deepEqual(found('<p class="text-[12px]">a</p>', { old }), ['fe-loose-font-size:1']);
  assert.deepEqual(found(`${old}\n${old}`, { old }), ['fe-loose-font-size:2']);
});

test('a line moved unchanged to another file is not new; a copy whose original stays is', () => {
  const line = '  <p class="text-[13px]">a</p>';
  const change = (path, added, removed) => ({ path, oldPath: path, added, removed });
  const ids = (files, old, text) =>
    check(files, loadRules(), (path) => old[path], (path) => text[path]).violations.map(({ path }) => path);
  const [from, to] = ['src/app/a.html', 'src/app/b.html'];
  const moved = { [to]: line.trim(), [from]: '' };
  assert.deepEqual(ids([change(from, [], [1]), change(to, [1], [])], { [from]: line }, moved), []);
  // A deleted file pays too.
  const deleted = { path: null, oldPath: from, added: [], removed: [1] };
  assert.deepEqual(ids([deleted, change(to, [1], [])], { [from]: line }, moved), []);
  // One removal pays for one addition.
  const twice = { [to]: `${line}\n${line}` };
  assert.deepEqual(ids([deleted, change(to, [1, 2], [])], { [from]: line }, twice), [to]);
  // Copied: nothing was removed. Changed on the way: it is a new line.
  assert.deepEqual(ids([change(to, [1], [])], {}, moved), [to]);
  assert.deepEqual(ids([deleted, change(to, [1], [])], { [from]: `${line} b` }, moved), [to]);
  // A spec is not under the rule, so its lines pay for nothing.
  const spec = { ...deleted, oldPath: 'src/app/a.spec.ts' };
  assert.deepEqual(ids([spec, change(to, [1], [])], { 'src/app/a.spec.ts': line }, moved), [to]);
});

test('exception: only in a comment, and with a reason', () => {
  const ts = { path: 'src/app/a.ts' };
  const refused = (text) => assert.deepEqual(found(text, ts), ['fe-loose-font-size:1']);
  refused("const a = 'text-[13px]'; // gate-ok: fe-loose-font-size .");
  refused("const a = 'text-[13px]'; // gate-ok: fe-loose-font-size ok");
  refused("const a = 'text-[13px]'; /* gate-ok: fe-loose-font-size ok */ const b = 'two words';");
  refused("const a = 'text-[13px] gate-ok: fe-loose-font-size approved drawing';");
  refused("const a = 'text-[13px] // gate-ok: fe-loose-font-size approved drawing';");
  const html = '<p class="text-[13px]">a</p> <!-- gate-ok: fe-loose-font-size approved drawing -->';
  assert.deepEqual(found(html), []);
});

test('exception: with the id and a reason, on the line or alone above it or above its tag', () => {
  const ts = { path: 'src/app/a.ts' };
  const size = "const a = 'text-[13px]';";
  assert.deepEqual(found(`${size} // gate-ok: fe-loose-font-size approved drawing`, ts), []);
  assert.deepEqual(found(`// gate-ok: fe-loose-font-size approved drawing\n${size}`, ts), []);
  assert.deepEqual(found(`${size} // gate-ok: fe-loose-font-size`, ts), ['fe-loose-font-size:1']);
  assert.deepEqual(found(`${size} // gate-ok: fe-hex-color not this rule`, ts), ['fe-loose-font-size:1']);
  // The comment of one line does not cover the next.
  assert.deepEqual(found(`${size} // gate-ok: fe-loose-font-size approved drawing\n${size}`, ts), ['fe-loose-font-size:2']);
  const tag = '<button\n  type="button"\n  class="bg-primary-500">';
  assert.deepEqual(found(`<!-- gate-ok: fe-handmade-button the camera shutter -->\n${tag}`), []);
  assert.deepEqual(found(`<!-- gate-ok: fe-handmade-button -->\n${tag}`), ['fe-handmade-button:4']);
});

test('parseDiff: new, renamed and deleted files, and lines that look like headers', () => {
  const diff = [
    'diff --git a/a.ts b/b.ts\n--- a/a.ts\n+++ b/b.ts',
    '@@ -3,2 +3 @@ x\n--- old\n-two\n+++ new\n@@ -9,0 +9,2 @@\n+one\n+two\n\\ No newline at end of file',
    'diff --git a/gone.ts b/gone.ts\n--- a/gone.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x',
  ].join('\n');
  assert.deepEqual(parseDiff(diff), [
    { oldPath: 'a.ts', path: 'b.ts', added: [3, 9, 10], removed: [3, 4] },
    { oldPath: 'gone.ts', path: null, added: [], removed: [1] },
  ]);
});

test('parseDiff: git quotes a path that has a quote or a tab', () => {
  const [file] = parseDiff('diff --git x\n--- "a/a \\"b\\".ts"\n+++ "b/a \\"b\\"\\t\\001.ts"\n@@ -0,0 +1 @@\n+a');
  assert.equal(file.oldPath, 'a "b".ts');
  assert.equal(file.path, 'a "b"\t\x01.ts');
});

test('differences: a copied rule that changed or left gates.json is told', () => {
  const rule = { id: 'x', paths: 'p', exclude: 'e', pattern: 'a', message: 'm' };
  assert.deepEqual(differences([rule], [{ ...rule, standard: 's' }]), []);
  assert.deepEqual(differences([rule], [{ ...rule, pattern: 'b' }]), ['x: "pattern"']);
  assert.deepEqual(differences([rule], []), ['x: not in gates.json any more']);
});

/** A small repository in a temporary folder, removed at the end. */
const inRepository = (body) => {
  const root = mkdtempSync(join(tmpdir(), 'added-lines-'));
  const cwd = join(root, 'repo');
  mkdirSync(cwd);
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd,
      stdio: 'pipe',
    });
  const commit = (text, path = PAGE) => {
    mkdirSync(join(cwd, dirname(path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
    git('add', '.');
    git('commit', '-qm', 'x');
  };
  const run = (args, where = cwd) => spawnSync('node', [SCRIPT, ...args], { cwd: where, encoding: 'utf8' });
  try {
    git('init', '-q', '-b', 'develop');
    body({ root, cwd, git, commit, run });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('the script: 1 for a bad line, 0 for a clean change, 2 when it could not measure', () =>
  inRepository(({ git, commit, run }) => {
    commit('<p class="text-[13px]">old</p>\n');
    commit('<p class="text-[13px]">old</p>\n<p class="text-[15px]">new</p>\n');

    const bad = run(['--base', 'HEAD^1']);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /cars\.html:2 {2}fe-loose-font-size[\s\S]*Use the type scale/);
    assert.doesNotMatch(bad.stderr, /cars\.html:1 /);
    assert.match(bad.stderr, /node scripts\/assert-added-lines\.mjs/);

    commit('<p class="text-sm">clean</p>\n');
    assert.equal(run(['--base', 'HEAD^1']).status, 0);

    for (const args of [['--base', 'HEAD'], ['--base', 'nowhere'], []]) {
      const blind = run(args);
      assert.equal(blind.status, 2);
      assert.match(blind.stderr, /COULD NOT MEASURE/);
    }
    git('checkout', '-q', '--orphan', 'alone');
    commit('<p>no common history</p>\n');
    assert.equal(run(['--base', 'develop']).status, 2);
  }));

test('the script: a file name with a quote is read', () =>
  inRepository(({ commit, run }) => {
    commit('a');
    commit('<p class="text-[15px]">new</p>\n', 'src/app/pages/cars/a "b".html');
    const bad = run(['--base', 'HEAD^1']);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /a "b"\.html:1 {2}fe-loose-font-size/);
  }));

test('the script, in a clone of depth 2 like the CI: a merge-back with nothing new is green', () =>
  inRepository(({ root, git, commit, run }) => {
    const cloned = (name) => {
      const where = join(root, name);
      git('clone', '-q', '--depth', '2', `file://${join(root, 'repo')}`, where);
      return where;
    };
    commit('one\n');
    git('branch', 'main');
    commit('two\n', 'src/app/other.html');
    git('checkout', '-q', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'promotion');
    git('checkout', '-q', 'develop');
    // Develop moved after the promotion: the merge has the tree of develop, not the one of main.
    git('merge', '-q', '--no-ff', '-m', 'merge-back', 'main');
    const same = run(['--base', 'HEAD^1'], cloned('same'));
    assert.equal(same.status, 0, same.stderr);
    assert.match(same.stdout, /nothing is added/);

    git('checkout', '-q', '-b', 'feature', 'main');
    commit('<p class="text-[15px]">new</p>\n');
    git('checkout', '-q', 'develop');
    git('merge', '-q', '--no-ff', '-m', 'pull request', 'feature');
    assert.equal(run(['--base', 'HEAD^1'], cloned('bad')).status, 1);
    // Depth 1 has no base: that is not a green.
    const blind = join(root, 'blind');
    git('clone', '-q', '--depth', '1', `file://${join(root, 'repo')}`, blind);
    assert.equal(run(['--base', 'HEAD^1'], blind).status, 2);
  }));
