import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StickyActionBar } from './sticky-action-bar';

@Component({
  imports: [StickyActionBar],
  template: `
    <app-sticky-action-bar
      [actionLabel]="label()"
      [actionLink]="link()"
      [actionDisabled]="disabled()"
      (actionClick)="clicks = clicks + 1"
    >
      <span data-secondary>Semanal · devolve 24/12</span>
    </app-sticky-action-bar>
  `,
})
class Host {
  readonly label = signal<string | null>('Novo aluguel');
  readonly link = signal<string | null>(null);
  readonly disabled = signal(false);
  clicks = 0;
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    root,
    bar: () => root.querySelector<HTMLElement>('app-sticky-action-bar')!,
    action: () => root.querySelector<HTMLElement>('[data-action]'),
  };
}

describe('StickyActionBar', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('presa ao rodapé só abaixo de lg, com a área segura do iPhone', () => {
    const cls = render().bar().className;
    expect(cls).toContain('sticky');
    expect(cls).toContain('bottom-0');
    expect(cls).toContain('lg:hidden');
    expect(cls).toContain('pb-[max(1rem,env(safe-area-inset-bottom))]');
  });

  it('projeta o conteúdo secundário', () => {
    const { root } = render();
    expect(root.querySelector('[data-secondary]')?.textContent).toBe('Semanal · devolve 24/12');
    expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).toBe('Ação principal');
  });

  it('sem link a ação é um botão que emite actionClick, com alvo de 48px', () => {
    const { fixture, action } = render();
    const button = action()!;
    expect(button.tagName).toBe('BUTTON');
    expect(button.className).toContain('min-h-12');
    button.click();
    button.click();
    expect(fixture.componentInstance.clicks).toBe(2);
  });

  it('desligada não emite', () => {
    const { fixture, action } = render();
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    const button = action() as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    button.click();
    expect(fixture.componentInstance.clicks).toBe(0);
  });

  it('com link a ação é uma âncora com href', () => {
    const { fixture, action } = render();
    fixture.componentInstance.link.set('/alugueis/novo');
    fixture.detectChanges();
    expect(action()!.tagName).toBe('A');
    expect(action()!.getAttribute('href')).toBe('/alugueis/novo');
  });

  it('link desligado não navega: vira botão disabled, sem href', () => {
    const { fixture, action } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    fixture.componentInstance.link.set('/alugueis/novo');
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    const el = action() as HTMLButtonElement;
    expect(el.tagName).toBe('BUTTON');
    expect(el.disabled).toBe(true);
    expect(el.getAttribute('href')).toBeNull();
    el.click();
    expect(navigate).toHaveBeenCalledTimes(0);
    expect(fixture.componentInstance.clicks).toBe(0);
  });

  it('sem actionLabel, só o conteúdo', () => {
    const { fixture, action, root } = render();
    fixture.componentInstance.label.set(null);
    fixture.detectChanges();
    expect(action()).toBeNull();
    expect(root.querySelector('[data-secondary]')).not.toBeNull();
  });

  it('o toque respeita movimento reduzido', () => {
    expect(render().action()!.className).toContain('motion-reduce:transition-none');
  });
});
