import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { componentCss } from '../core/component-css.testing';
import { ArticleBody } from './article-body';

const HTML =
  '<h2>Aba 1</h2><h3>Colunas</h3><p>Leia <a href="/administradora">aqui</a> e use <code>G2</code>.</p>' +
  '<ul><li><strong>A:</strong> Placa</li></ul><ol><li>Todo dia</li></ol>' +
  '<p><code>=SE(A2=&quot;&quot;;&quot;Pago&quot;)</code></p><blockquote><p>Nota</p></blockquote>';

@Component({ imports: [ArticleBody], template: `<app-article-body [html]="html" />` })
class Page {
  protected readonly html = HTML;
}

describe('ArticleBody', () => {
  let el: HTMLElement;
  const q = (selector: string) => el.querySelector<HTMLElement>(`.article-body ${selector}`)!;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Page);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
  });
  afterEach(() => el.remove());

  it('the style reaches the HTML that comes in through innerHTML', () => {
    expect(componentCss(q('h2'))).toMatch(/font-size: var\(--text-2xl\)/);
    expect(componentCss(q('h3'))).toMatch(/font-size: var\(--text-xl\)/);
    expect(componentCss(q('p'))).toMatch(/margin: 0(px)? 0(px)? 1\.25rem/);
    expect(getComputedStyle(q('ul')).listStyleType).toBe('disc');
    expect(getComputedStyle(q('ol')).listStyleType).toBe('decimal');
    expect(componentCss(q('a'))).toMatch(/underline/);
    expect(getComputedStyle(q('strong')).fontWeight).toBe('600');
    expect(componentCss(q('blockquote'))).toMatch(/background: var\(--paper-2\)/);
  });

  it('a formula alone is a block that scrolls inside itself; code in a sentence stays in it', () => {
    const block = q('pre');
    expect(block.textContent).toBe('=SE(A2="";"Pago")');
    expect(block.tabIndex).toBe(0);
    expect(getComputedStyle(block).overflowX).toBe('auto');
    expect(el.querySelectorAll('pre')).toHaveLength(1);
    expect(q('p code').textContent).toBe('G2');
  });

  it('a click on a link of the site is left to the browser', () => {
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    let prevented: boolean | null = null;
    // Last to hear the click: notes what the component did, then stops jsdom from navigating.
    const browser = (event: Event) => {
      prevented = event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener('click', browser, { once: true });
    q('a[href="/administradora"]').click();
    expect(prevented).toBe(false);
    expect(go).not.toHaveBeenCalled();
  });
});
