import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { dayKinds } from './note-month';
import { NotesWeekStrip, weekMonths, weekOf } from './notes-week-strip';

const NONE = { open: 0, done: 0 };
const KINDS = dayKinds([
  { date: '2026-12-15', open: 2, done: 0, byKind: { TASK: { open: 1, done: 0 }, COMPLAINT: { open: 1, done: 0 }, NOTE: NONE } },
  { date: '2026-12-18', open: 0, done: 1, byKind: { TASK: { open: 0, done: 1 }, COMPLAINT: NONE, NOTE: NONE } },
]);

@Component({
  imports: [NotesWeekStrip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-notes-week-strip [kinds]="kinds" today="2026-12-17" [selectedDate]="selected()"
                                   (daySelect)="picked.push($event); selected.set($event)" />`,
})
class Host {
  readonly kinds = KINDS;
  readonly selected = signal('2026-12-17');
  readonly picked: string[] = [];
}

describe('weekOf', () => {
  it('domingo a sábado da semana do dia, com "Hoje" no dia de hoje', () => {
    const week = weekOf('2026-12-17', new Map(), '2026-12-17');
    expect(week.map((d) => d.date)).toEqual([
      '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19',
    ]);
    expect(week.map((d) => d.caption)).toEqual(['D', 'S', 'T', 'Q', 'Q', 'S', 'S']);
  });

  it('semana que vira o mês', () => {
    const week = weekOf('2026-12-31', new Map(), '2026-12-17');
    expect(week[0].date).toBe('2026-12-27');
    expect(week[6].date).toBe('2027-01-02');
  });

  it('meses que a semana toca: um, ou dois quando ela vira o mês', () => {
    expect(weekMonths('2026-12-17')).toEqual(['2026-12']);
    expect(weekMonths('2026-12-31')).toEqual(['2026-12', '2027-01']);
    expect(weekMonths('2027-01-01')).toEqual(['2026-12', '2027-01']);
  });

  it('uma bolinha por tipo presente, reclamação primeiro; feita conta pelo tipo', () => {
    const week = weekOf('2026-12-17', KINDS, '2026-12-17');
    expect(week[2].dots).toEqual(['bg-brand-strong', 'bg-rental-action-500']);
    expect(week[5].dots).toEqual(['bg-rental-action-500']);
    expect(week[3].dots).toEqual([]);
    expect(week[2].label).toBe('terça, dia 15, 2 pendentes');
  });
});

describe('NotesWeekStrip', () => {
  let host: Host;
  let el: HTMLElement;
  const day = (date: string) => el.querySelector(`[data-date="${date}"]`) as HTMLButtonElement;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('mesma casa do Dashboard: hoje com contorno laranja e anel de escolhido, sem fundo pintado', () => {
    const today = day('2026-12-17');
    expect(today.getAttribute('aria-pressed')).toBe('true');
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.getAttribute('aria-label')).toContain('Hoje');
    expect(today.className).toContain('bg-surface-sunken');
    expect(today.className).toContain('border-primary-500');
    expect(today.className).toContain('ring-primary-500');
    expect(day('2026-12-15').className).not.toContain('border-primary-500');
    expect(el.querySelector('[data-calendar-month]')?.textContent).toContain('Dezembro');
  });

  it('bolinhas dos tipos no dia com notas; dia livre sem nenhuma', () => {
    expect(day('2026-12-15').querySelectorAll('[data-dot]')).toHaveLength(2);
    expect(day('2026-12-16').querySelectorAll('[data-dot]')).toHaveLength(0);
  });

  it('tocar um dia escolhe; o anel sai de hoje e o contorno fica', () => {
    day('2026-12-15').click();
    TestBed.tick();
    expect(host.picked).toEqual(['2026-12-15']);
    expect(day('2026-12-15').getAttribute('aria-pressed')).toBe('true');
    expect(day('2026-12-17').getAttribute('aria-pressed')).toBe('false');
    expect(day('2026-12-17').className).not.toContain('ring-primary-500');
    expect(day('2026-12-17').className).toContain('border-primary-500');
  });

  it('sem cartão nem título próprios: o mês em pequeno, dentro do cartão "Calendário" da página', () => {
    expect(el.querySelector('h2')).toBeNull();
    expect(el.querySelector('[data-month-toggle]')).toBeNull();
    expect(el.querySelector('[data-calendar-month]')?.className).toContain('text-xs');
  });
});
