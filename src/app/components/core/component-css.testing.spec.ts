import { afterEach, describe, expect, it } from 'vitest';

import { componentCss } from './component-css.testing';

describe('componentCss', () => {
  const added: Element[] = [];

  afterEach(() => added.splice(0).forEach((el) => el.remove()));

  function put(tag: string, text = ''): Element {
    const el = document.createElement(tag);
    el.textContent = text;
    document.body.append(el);
    added.push(el);
    return el;
  }

  it('reads the rule that reaches the element past a vendor pseudo-element left by another spec', () => {
    put('style', '.range-left::-moz-range-thumb { width: 28px; } .css-probe { color: red; }');
    const probe = put('p');
    probe.classList.add('css-probe');

    expect(componentCss(probe)).toBe('color: red;');
  });
});
