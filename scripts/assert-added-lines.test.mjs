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

test('exception: with the id and a reason, on the line or alone above it or above its tag', () => {
  const ts = { path: 'src/app/a.ts' };
  const size = "const a = 'text-[13px]';";
  assert.deepEqual(found(`${size} // gate-ok: fe-loose-font-size approved drawing`, ts), []);
  assert.deepEqual(found(`// gate-ok: fe-loose-font-size approved drawing\n${size}`, ts), []);
  assert.deepEqual(found(`${size} // gate-ok: fe-loose-font-size`, ts), ['fe-loose-font-size:1']);
  assert.deepEqual(found(`${size} // gate-ok: fe-hex-color wrong id`, ts), ['fe-loose-font-size:1']);
  // The comment of one line does not cover the next.
  assert.deepEqual(found(`${size} // gate-ok: fe-loose-font-size why\n${size}`, ts), ['fe-loose-font-size:2']);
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

test('differences: a copied rule that changed or left gates.json is told', () => {
  const rule = { id: 'x', paths: 'p', exclude: 'e', pattern: 'a', message: 'm' };
  assert.deepEqual(differences([rule], [{ ...rule, standard: 's' }]), []);
  assert.deepEqual(differences([rule], [{ ...rule, pattern: 'b' }]), ['x: "pattern"']);
  assert.deepEqual(differences([rule], []), ['x: not in gates.json any more']);
});

test('the script: 1 for a bad line, 0 for a clean change, 2 when it could not measure', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'added-lines-'));
  try {
    const git = (...args) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'pipe' });
    const commit = (text) => {
      mkdirSync(join(cwd, dirname(PAGE)), { recursive: true });
      writeFileSync(join(cwd, PAGE), text);
      git('add', '.');
      git('-c', 'commit.gpgsign=false', 'commit', '-qm', 'x');
    };
    const run = (...args) => spawnSync('node', [SCRIPT, ...args], { cwd, encoding: 'utf8' });
    git('init', '-q');
    commit('<p class="text-[13px]">old</p>\n');
    commit('<p class="text-[13px]">old</p>\n<p class="text-[15px]">new</p>\n');

    const bad = run('--base', 'HEAD^1');
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /cars\.html:2 {2}fe-loose-font-size[\s\S]*Use the type scale/);
    assert.doesNotMatch(bad.stderr, /cars\.html:1 /);
    assert.match(bad.stderr, /node scripts\/assert-added-lines\.mjs/);

    commit('<p class="text-sm">clean</p>\n');
    assert.equal(run('--base', 'HEAD^1').status, 0);

    for (const args of [['--base', 'HEAD'], ['--base', 'nowhere'], []]) {
      const blind = run(...args);
      assert.equal(blind.status, 2);
      assert.match(blind.stderr, /COULD NOT MEASURE/);
    }
    git('checkout', '-q', '--orphan', 'alone');
    commit('<p>no common history</p>\n');
    assert.equal(run('--base', 'HEAD', '--head', 'HEAD@{1}').status, 2);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
