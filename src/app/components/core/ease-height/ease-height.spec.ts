import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lookProviders } from '../../../services/ui-next.testing';
import { stubMedia } from '../bottom-sheet/sheet.testing';
import { EaseHeight } from './ease-height';

@Component({
  imports: [EaseHeight],
  template: `<div appEaseHeight>@for (row of rows(); track row) { <p>{{ row }}</p> }</div>`,
})
class Host {
  readonly rows = signal<readonly string[]>(['a']);
}

describe('EaseHeight', () => {
  const animate = vi.fn();

  beforeEach(() => {
    stubMedia();
    animate.mockClear();
    Object.assign(HTMLElement.prototype, { animate });
    // O jsdom não mede: cada linha vale 40px.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.querySelectorAll('p').length * 40;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });

  async function change(next: boolean, rows: readonly string[]): Promise<void> {
    TestBed.configureTestingModule({ providers: [...lookProviders(next)] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(animate).not.toHaveBeenCalled();
    fixture.componentInstance.rows.set(rows);
    fixture.detectChanges();
    await Promise.resolve();
  }
  const heights = () => animate.mock.calls.map(([frames]) => frames.map((f: Keyframe) => f['height']));

  it('abre da altura reservada até a que o bloco tem, e fecha até zero quando não há nada', async () => {
    await change(true, ['a', 'b']);
    expect(heights()).toEqual([['40px', '80px']]);
    TestBed.resetTestingModule();
    animate.mockClear();
    await change(true, []);
    expect(heights()).toEqual([['40px', '0px']]);
  });

  it('mesma altura não anima', async () => {
    await change(true, ['c']);
    expect(animate).not.toHaveBeenCalled();
  });

  it('com movimento reduzido não anima', async () => {
    stubMedia('reduced-motion');
    await change(true, ['a', 'b']);
    expect(animate).not.toHaveBeenCalled();
  });

  it('com a chave desligada não anima', async () => {
    await change(false, ['a', 'b']);
    expect(animate).not.toHaveBeenCalled();
  });
});
