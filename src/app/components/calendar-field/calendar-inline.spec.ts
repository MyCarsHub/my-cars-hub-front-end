import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../services/ui-next.testing';
import { CalendarInline } from './calendar-inline';

@Component({
  imports: [CalendarInline],
  template: `<app-calendar-inline
    [mode]="mode()"
    [(start)]="start"
    [(end)]="end"
    [max]="'2026-12-27'"
    [blocked]="[{ start: '2026-12-01', end: '2026-12-06' }]"
    blockedLabel="Já repassado"
    [marked]="['2026-12-07', '2026-12-14']"
    markedLabel="Dia em que entrou aluguel"
  />`,
})
class Host {
  readonly mode = signal<'range' | 'day'>('range');
  readonly start = signal('2026-12-07');
  readonly end = signal('2026-12-13');
}

describe('CalendarInline', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const day = (iso: string) => el.querySelector<HTMLElement>(`[data-day="${iso}"]`)!;
    const tap = (iso: string) => {
      day(iso).click();
      fixture.detectChanges();
    };
    return { fixture, el, day, tap, host: fixture.componentInstance };
  }

  it('dia já repassado e dia depois do limite não se escolhem; aluguel fica marcado', () => {
    const { day, tap, host } = setup();
    expect(day('2026-12-03').getAttribute('aria-disabled')).toBe('true');
    expect(day('2026-12-03').getAttribute('aria-label')).toContain('já repassado');
    expect(day('2026-12-14').getAttribute('aria-label')).toContain('dia em que entrou aluguel');
    tap('2026-12-03');
    tap('2026-12-28');
    expect([host.start(), host.end()]).toEqual(['2026-12-07', '2026-12-13']);
  });

  it('escolhe o início e, na vez seguinte, o fim', () => {
    const { tap, host } = setup();
    tap('2026-12-08');
    tap('2026-12-20');
    expect([host.start(), host.end()]).toEqual(['2026-12-08', '2026-12-20']);
  });

  it('"Até" muda só o fim; um dia antes do início recomeça', () => {
    const { fixture, el, tap, host } = setup();
    el.querySelector<HTMLElement>('[data-calendar-end="end"]')!.click();
    fixture.detectChanges();
    tap('2026-12-20');
    expect([host.start(), host.end()]).toEqual(['2026-12-07', '2026-12-20']);
    host.start.set('2026-12-10');
    fixture.detectChanges();
    tap('2026-12-08');
    expect(host.start()).toBe('2026-12-08');
  });

  it('um dia só, e as setas do teclado andam na grade', () => {
    const { fixture, day, tap, host } = setup();
    host.mode.set('day');
    fixture.detectChanges();
    tap('2026-12-15');
    expect(host.start()).toBe('2026-12-15');
    day('2026-12-15').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(day('2026-12-16').getAttribute('tabindex')).toBe('0');
    day('2026-12-16').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(host.start()).toBe('2026-12-16');
  });

  it('a grade é a do app-calendar, nos dois visuais', () => {
    expect(setup().el.querySelectorAll('app-calendar table')).toHaveLength(1);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    expect(setup().el.querySelectorAll('app-calendar table')).toHaveLength(1);
  });

  it('para no mês do limite; tocar na ponta volta ao mês dela', () => {
    const { fixture, el } = setup();
    const press = (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
    };
    const title = () => el.querySelector('b')!.textContent;
    expect(el.querySelector<HTMLButtonElement>('[aria-label="Próximo mês"]')!.disabled).toBe(true);
    press('[aria-label="Mês anterior"]');
    expect(title()).toBe('Novembro 2026');
    expect(el.querySelector('[data-day="2026-11-01"]')!.getAttribute('tabindex')).toBe('0');
    press('[data-calendar-end="start"]');
    expect(title()).toBe('Dezembro 2026');
    expect(el.querySelector('[data-day="2026-12-07"]')!.getAttribute('tabindex')).toBe('0');
  });

  it('o período inteiro conta como escolhido; quem manda pode recusar o toque', () => {
    const { fixture, day, tap, host } = setup();
    expect(day('2026-12-10').getAttribute('aria-selected')).toBe('true');
    expect(day('2026-12-14').getAttribute('aria-selected')).toBe('false');
    tap('2026-12-20');
    expect([host.start(), host.end()]).toEqual(['2026-12-20', '2026-12-20']);
    host.start.set('2026-12-07');
    host.end.set('2026-12-13');
    fixture.detectChanges();
    expect(day('2026-12-20').getAttribute('aria-selected')).toBe('false');
    expect(day('2026-12-13').className).toContain('on');
  });
});
