import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EdgeFade } from './edge-fade';

@Component({
  imports: [EdgeFade],
  template: `<div [appEdgeFade]="options()"><button>Todos</button></div>`,
})
class Host {
  readonly options = signal<readonly string[] | null>(['Todos']);
}

function render(scrollWidth: number) {
  const fixture = TestBed.createComponent(Host);
  const row = (fixture.nativeElement as HTMLElement).querySelector('div')!;
  Object.defineProperty(row, 'clientWidth', { value: 300 });
  Object.defineProperty(row, 'scrollWidth', { value: scrollWidth });
  fixture.detectChanges();
  const scrollTo = (left: number): string | null => {
    row.scrollLeft = left;
    row.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    return row.getAttribute('data-more');
  };
  return { fixture, scrollTo };
}

describe('EdgeFade', () => {
  it('segue a rolagem: só o lado que esconde opções', () => {
    const { scrollTo } = render(500);
    expect([0, 100, 200].map(scrollTo)).toEqual(['end', 'both', 'start']);
  });

  it('fileira que cabe inteira não apaga borda nenhuma', () => {
    expect(render(300).scrollTo(0)).toBeNull();
  });

  it('desligado, não escreve nada', () => {
    const { fixture, scrollTo } = render(500);
    fixture.componentInstance.options.set(null);
    fixture.detectChanges();
    expect(scrollTo(100)).toBeNull();
  });
});
