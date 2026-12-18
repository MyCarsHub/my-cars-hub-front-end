import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { NoteCalendarDay } from '../../types/note.types';
import { dayDots, dayKinds } from './note-month';
import { NotesCalendar, buildNoteMonth, monthTotals } from './notes-calendar';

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
  /** Tipos do mês: o dia 16 tem mais reclamações que tarefas. */
  readonly kinds = dayKinds([
    {
      date: '2026-12-16',
      open: 3,
      done: 0,
      byKind: { COMPLAINT: { open: 2, done: 0 }, TASK: { open: 1, done: 0 }, NOTE: { open: 0, done: 0 } },
    },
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

  it('dayDots: um tipo por ponto, na ordem de ação; contado sem os tipos vira ponto neutro', () => {
    const kinds = dayKinds([
      {
        date: '2026-12-16',
        open: 1,
        done: 1,
        byKind: { NOTE: { open: 1, done: 0 }, COMPLAINT: { open: 0, done: 1 }, TASK: { open: 0, done: 0 } },
      },
    ]);
    expect(dayDots(kinds.get('2026-12-16'), true)).toEqual(['COMPLAINT', 'NOTE']);
    expect(dayDots(undefined, true)).toEqual(['UNKNOWN']);
    expect(dayDots(undefined, false)).toEqual([]);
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
    // O título "Calendário" é do `app-page-card` da página; aqui só o mês e o "‹ Hoje ›".
    expect(el.querySelector('app-calendar-nav h2')).toBeNull();
    expect(el.querySelector('[data-legend]')?.textContent).toContain('Reclamação');
    expect(el.querySelector('app-calendar-nav [data-calendar-month]')?.textContent).toContain('Dezembro de 2026');
    expect(el.querySelector('[aria-label="Mês anterior"]')).not.toBeNull();
    expect(el.querySelector('[data-calendar-today]')?.textContent?.trim()).toBe('Hoje');
  });

  it('hoje: contorno e número laranja do Dashboard, sobre a casa neutra', () => {
    const today = cell('2026-12-16');
    expect(today.className).toContain('border-2');
    expect(today.className).toContain('border-primary-500');
    expect(today.className).toContain('text-primary-500');
    expect(today.className).toContain('xl:bg-primary-500/12');
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.hasAttribute('data-today')).toBe(true);
    expect(today.className).not.toMatch(/bg-(white|fg)\b/);
    expect(el.querySelectorAll('[data-today]')).toHaveLength(1);
  });

  it('toda casa é neutra; dia com nota ganha uma bolinha por tipo e nada de selo', () => {
    for (const c of Array.from(el.querySelectorAll<HTMLElement>('[data-notes-grid] button'))) {
      expect(c.className).toContain('bg-surface-sunken');
      expect(c.querySelector('[data-count]')).toBeNull();
    }
    const dots = Array.from(cell('2026-12-16').querySelectorAll('[data-dot]')).map((d) => d.className);
    expect(dots).toHaveLength(2);
    expect(dots[0]).toContain('bg-brand-strong');
    expect(dots[1]).toContain('bg-rental-action-500');
    // Dia que o calendário conta sem os tipos: um ponto neutro.
    expect(cell('2026-12-20').querySelectorAll('[data-dot]')).toHaveLength(1);
    expect(cell('2026-12-21').querySelectorAll('[data-dot]')).toHaveLength(0);
    expect(cell('2026-12-16').getAttribute('aria-label')).toBe('Hoje, dia 16, 2 pendentes, 1 feita');
    // Computador também: os pontos numa linha própria embaixo do número (três não cabem ao lado).
    expect(cell('2026-12-16').querySelector('span')?.className).toContain('xl:flex-col');
    expect(cell('2026-12-16').querySelector('span')?.className).not.toContain('xl:justify-between');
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

describe('NotesCalendar segue o dia escolhido de fora', () => {
  it('escolher um dia de outro mês (faixa da semana) leva a grade para aquele mês', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.selected.set('2027-01-03');
    TestBed.tick();
    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.months.at(-1)).toBe('2027-01');
    expect(el.querySelector('[data-calendar-month]')?.textContent).toContain('Janeiro de 2027');
    expect(el.querySelector('[data-date="2027-01-03"]')?.getAttribute('aria-pressed')).toBe('true');
  });
});
