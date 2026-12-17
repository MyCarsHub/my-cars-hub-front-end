import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { NoteCalendarDay } from '../../types/note.types';
import { groupByDay } from './note-month';
import { NotesCalendar, buildNoteMonth, dayPaint, monthTotals } from './notes-calendar';
import { noteFixture } from './notes.testing';

@Component({
  imports: [NotesCalendar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-notes-calendar [days]="days()" [kinds]="kinds" today="2026-12-16" [selectedDate]="selected()"
                                 (daySelect)="picked.push($event); selected.set($event)" (monthChange)="months.push($event)" />`,
})
class Host {
  readonly days = signal<readonly NoteCalendarDay[]>([
    { date: '2026-12-16', open: 2, done: 1 },
    { date: '2026-12-20', open: 0, done: 3 },
  ]);
  /** Amostra do mês: o dia 16 tem mais reclamações que tarefas. */
  readonly kinds = groupByDay([
    noteFixture({ id: 'a', kind: 'COMPLAINT' }),
    noteFixture({ id: 'b', kind: 'COMPLAINT' }),
    noteFixture({ id: 'c', kind: 'TASK' }),
  ]);
  readonly selected = signal<string | null>('2026-12-16');
  readonly picked: string[] = [];
  readonly months: string[] = [];
}

describe('buildNoteMonth', () => {
  it('dezembro de 2026 começa na terça: 2 casas vazias, 31 dias, múltiplo de 7', () => {
    const cells = buildNoteMonth('2026-12', [{ date: '2026-12-05', open: 1, done: 0 }], '2026-12-16');
    expect(cells.slice(0, 2).every((c) => c.isPad)).toBe(true);
    expect(cells.filter((c) => !c.isPad)).toHaveLength(31);
    expect(cells.length % 7).toBe(0);
    expect(cells.find((c) => c.date === '2026-12-05')?.open).toBe(1);
    expect(cells.find((c) => c.isToday)?.date).toBe('2026-12-16');
  });
});

describe('monthTotals e dayPaint', () => {
  it('soma só os dias do mês pedido', () => {
    const days = [
      { date: '2026-12-01', open: 2, done: 1 },
      { date: '2026-12-31', open: 1, done: 4 },
      { date: '2027-01-02', open: 9, done: 9 },
    ];
    expect(monthTotals(days, '2026-12')).toEqual({ open: 3, done: 5 });
  });

  it('pendente pinta na cor do tipo que domina o dia; sem amostra, Tarefa; nunca branco', () => {
    const kinds = groupByDay([noteFixture({ id: 'a', kind: 'NOTE' }), noteFixture({ id: 'b', kind: 'NOTE' }), noteFixture({ id: 'c' })]);
    expect(dayPaint({ open: 3, done: 0 }, kinds.get('2026-12-16'))).toContain('bg-note-note');
    expect(dayPaint({ open: 1, done: 3 })).toContain('bg-note-task');
    expect(dayPaint({ open: 1, done: 0 })).toContain('text-note-ink');
    expect(dayPaint({ open: 0, done: 2 })).toBe('bg-surface-sunken text-fg-subtle');
    expect(dayPaint({ open: 0, done: 0 })).toBe('bg-surface-sunken text-fg-body');
    for (const p of [dayPaint({ open: 1, done: 0 }), dayPaint({ open: 0, done: 1 }), dayPaint({ open: 0, done: 0 })]) {
      expect(p).not.toMatch(/bg-(white|fg)\b/);
    }
  });
});

describe('NotesCalendar', () => {
  let host: Host;
  let el: HTMLElement;
  const cell = (date: string) => el.querySelector(`[data-date="${date}"]`) as HTMLButtonElement;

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

  it('abre no mês do dia escolhido, com o cabeçalho do Dashboard e a legenda', () => {
    expect(host.months).toEqual(['2026-12']);
    expect(el.querySelector('app-calendar-nav h2')?.textContent).toBe('Calendário');
    expect(el.querySelector('[data-legend]')?.textContent).toContain('Tudo feito');
    expect(el.querySelector('app-calendar-nav [data-calendar-month]')?.textContent).toContain('Dezembro de 2026');
    expect(el.querySelector('[aria-label="Mês anterior"]')).not.toBeNull();
    expect(el.querySelector('[data-calendar-today]')?.textContent?.trim()).toBe('Hoje');
  });

  it('hoje: marcado e sem fundo branco', () => {
    const today = cell('2026-12-16');
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.hasAttribute('data-today')).toBe(true);
    expect(today.className).not.toMatch(/bg-(white|fg)\b/);
    expect(el.querySelectorAll('[data-today]')).toHaveLength(1);
  });

  it('hoje sem nota fica com o número laranja sobre a casa neutra', () => {
    host.days.set([]);
    TestBed.tick();
    const today = cell('2026-12-16');
    expect(today.className).toContain('text-primary-500');
    expect(today.className).toContain('bg-surface-sunken');
  });

  it('dia com nota é pintado no tipo e o selo conta dentro da casa; tudo feito fica neutro', () => {
    expect(cell('2026-12-16').className).toContain('bg-note-complaint');
    const badge = cell('2026-12-16').querySelector('[data-count]') as HTMLElement;
    expect(badge.textContent?.trim()).toBe('3');
    expect(badge.className).toContain('top-1');
    expect(badge.className).toContain('right-1');
    expect(cell('2026-12-20').className).toContain('bg-surface-sunken');
    expect(cell('2026-12-20').className).toContain('text-fg-subtle');
    expect(cell('2026-12-20').querySelector('[data-count]')?.textContent?.trim()).toBe('3');
    expect(cell('2026-12-21').querySelector('[data-count]')).toBeNull();
    expect(cell('2026-12-16').getAttribute('aria-label')).toBe('Hoje, dia 16, 2 pendentes, 1 feita');
  });

  it('escolhido: anel laranja e aria-pressed; tocar outro dia move a escolha', () => {
    expect(cell('2026-12-16').className).toContain('ring-primary-500');
    expect(cell('2026-12-16').getAttribute('aria-pressed')).toBe('true');
    cell('2026-12-20').click();
    TestBed.tick();
    expect(host.picked).toEqual(['2026-12-20']);
    expect(cell('2026-12-20').getAttribute('aria-pressed')).toBe('true');
    expect(cell('2026-12-20').className).toContain('ring-primary-500');
    expect(cell('2026-12-16').getAttribute('aria-pressed')).toBe('false');
    expect(cell('2026-12-16').className).not.toContain('ring-primary-500');
  });

  it('setas trocam o mês; Hoje volta e escolhe hoje', () => {
    (el.querySelector('[aria-label="Próximo mês"]') as HTMLButtonElement).click();
    TestBed.tick();
    expect(host.months.at(-1)).toBe('2027-01');
    expect(el.querySelector('[data-calendar-month]')?.textContent).toContain('Janeiro de 2027');
    (el.querySelector('[data-calendar-today]') as HTMLButtonElement).click();
    TestBed.tick();
    expect(host.months.at(-1)).toBe('2026-12');
    expect(host.picked.at(-1)).toBe('2026-12-16');
  });
});
