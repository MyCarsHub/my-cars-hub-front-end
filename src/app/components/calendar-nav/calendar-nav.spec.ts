import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { CalendarNav } from './calendar-nav';

@Component({
  imports: [CalendarNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-calendar-nav [label]="label()" [inCard]="inCard()" [bare]="bare()" (prev)="log.push('prev')"
                               (today)="log.push('today')" (next)="log.push('next')" />`,
})
class Host {
  readonly label = signal('Dezembro de 2026');
  readonly inCard = signal(true);
  readonly bare = signal(false);
  readonly log: string[] = [];
}

describe('CalendarNav', () => {
  let host: Host;
  let el: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<Host>>;
  const nav = () => el.querySelector('app-calendar-nav') as HTMLElement;
  const month = () => el.querySelector('[data-calendar-month]') as HTMLElement;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('o mês anunciado e os três botões com nome, alvo de 44px no celular', () => {
    expect(month().textContent).toContain('Dezembro de 2026');
    expect(month().getAttribute('aria-live')).toBe('polite');
    const prev = el.querySelector('[aria-label="Mês anterior"]') as HTMLButtonElement;
    const next = el.querySelector('[aria-label="Próximo mês"]') as HTMLButtonElement;
    const today = el.querySelector('[data-calendar-today]') as HTMLButtonElement;
    expect(prev.className).toContain('size-11');
    expect(next.className).toContain('size-11');
    expect(today.className).toContain('min-h-11');
    expect(today.textContent?.trim()).toBe('Hoje');
    for (const b of [prev, next, today]) expect(b.type).toBe('button');
  });

  it('cada botão emite o seu evento', () => {
    (el.querySelector('[aria-label="Mês anterior"]') as HTMLButtonElement).click();
    (el.querySelector('[data-calendar-today]') as HTMLButtonElement).click();
    (el.querySelector('[aria-label="Próximo mês"]') as HTMLButtonElement).click();
    expect(host.log).toEqual(['prev', 'today', 'next']);
  });

  it('dentro do cartão sobe para o lado do título a partir de sm; fora dele o mês vira título', () => {
    expect(nav().className).toContain('sm:-mt-[3.25rem]');
    expect(month().className).toContain('text-xs');
    host.inCard.set(false);
    fixture.detectChanges();
    expect(nav().className).not.toContain('sm:-mt-[3.25rem]');
    expect(month().className).toContain('text-[17px]');
  });

  it('sem moldura só sobe para o título quando há cartão; numa folha fica no lugar, ao alcance', () => {
    host.bare.set(true);
    fixture.detectChanges();
    expect(nav().className).toContain('-mt-13');
    host.inCard.set(false);
    fixture.detectChanges();
    expect(nav().className).not.toMatch(/-mt-/);
    expect(month().className).toContain('text-base');
  });

  it('o mês muda com o rótulo', () => {
    host.label.set('Janeiro de 2027');
    fixture.detectChanges();
    expect(month().textContent).toContain('Janeiro de 2027');
  });
});
