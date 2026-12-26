/**
 * Fixtures of `assert-animations.mjs`, run by the CI step in front of it:
 *
 *     node --test scripts/assert-animations.test.mjs
 *
 * The component CSS goes through Angular's own `encapsulateStyle`, so each case is what the
 * browser would get, not a guess about it.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { encapsulateStyle } from '@angular/compiler';
import postcss from 'postcss';
import { findSilent } from './assert-animations.mjs';

const scopedAnimations = createRequire(import.meta.url)('./postcss-scoped-animations.cjs');

const emulated = (css) => encapsulateStyle(css);
const chunk = (...styles) => ({ file: 'chunk.js', code: `x({styles:${JSON.stringify(styles)}})` });
const silentNames = (js, css = '') =>
  findSilent({ css: [{ file: 'styles.css', css }], js }).silent.map((use) => use.name);

const FIRST = '@media (min-width:1px){.a{animation:pop 1s}}@keyframes pop{0%{opacity:0}}';
const LAST = '@media (min-width:1px){.a{top:0;animation-name:pop}}@keyframes pop{0%{opacity:0}}';

test('first in the rule: silent as Angular leaves it, plays through the PostCSS plugin', () => {
  assert.deepEqual(silentNames([chunk(emulated(FIRST))]), ['pop']);
  const fixed = postcss([scopedAnimations()]).process(FIRST, { from: undefined }).css;
  assert.deepEqual(silentNames([chunk(emulated(fixed))]), []);
});

test('last in the rule: silent, and plays with a declaration after it', () => {
  assert.deepEqual(silentNames([chunk(emulated(LAST))]), ['pop']);
  const moved = LAST.replace('top:0;animation-name:pop', 'top:0;animation-name:pop;left:0');
  assert.deepEqual(silentNames([chunk(emulated(moved))]), []);
});

test('a global @keyframes of the same name does not hide a use that was not renamed', () => {
  const global = '@keyframes pop{0%{top:0}}';
  assert.deepEqual(silentNames([chunk(emulated(FIRST))], global), ['pop']);
  assert.deepEqual(silentNames([chunk(emulated(LAST))], global), ['pop']);
});

test('a component may use a global @keyframes it does not redefine', () => {
  const global = '@keyframes pop{0%{top:0}}';
  assert.deepEqual(silentNames([chunk(emulated('.a{animation:pop 1s}'))], global), []);
});

test('keyframes in another stylesheet of the same component are out of reach', () => {
  const styles = ['.a{animation:pop 1s}', '@keyframes pop{0%{top:0}}'].map(emulated);
  assert.deepEqual(silentNames([chunk(...styles)]), ['pop']);
});

test('without encapsulation, keyframes reach their own component only', () => {
  const styles = ['.a{animation:pop 1s}', '@keyframes pop{0%{top:0}}'];
  assert.deepEqual(silentNames([chunk(...styles)]), []);
  assert.deepEqual(silentNames([chunk(styles[1]), chunk(emulated(styles[0]))]), ['pop']);
});

test('var(): read where it is defined, reported when it cannot be read', () => {
  const global = ':root{--animate-spin:spin 1s infinite}@keyframes spin{to{rotate:1turn}}';
  assert.deepEqual(silentNames([], `${global}.a{animation:var(--animate-spin)}`), []);
  assert.deepEqual(silentNames([], ':root{--go:gone 1s}.a{animation:var(--go)}'), ['gone']);
  assert.deepEqual(silentNames([], '.a{animation:var(--nowhere)}'), ['var(--nowhere)']);
  assert.deepEqual(silentNames([], '.a{animation:none 1s var(--ease)}'), []);
});

test('inline style in a template: only a global name plays', () => {
  const template = (...attrs) => ({ file: 'chunk.js', code: `consts:[[2,${attrs.join()}]]` });
  const global = '@keyframes pop{0%{top:0}}';
  assert.deepEqual(silentNames([template('"animation"', '"local 1s both"')], global), ['local']);
  assert.deepEqual(silentNames([template('"animation-name"', '"pop"')], global), []);
  assert.deepEqual(silentNames([template('"animation-delay"', '"800ms"')], global), []);
  const bound = { file: 'chunk.js', code: 'y("animation",e.move)' };
  assert.deepEqual(silentNames([bound], global), ['animation']);
});
