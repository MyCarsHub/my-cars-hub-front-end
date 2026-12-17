import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { NoteCalendarDay } from '../../types/note.types';
import { NotesCalendar, buildNoteMonth } from './notes-calendar';

@Component({
  imports: [NotesCalendar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-notes-calendar [days]="days()" today="2026-12-16" [selectedDate]="selected()"
                                 (daySelect)="picked.push($event); selected.set($event)" (monthChange)="months.push($event)" />`,
})
class Host {
  readonly days = signal<readonly NoteCalendarDay[]>([
    { date: '2026-12-16', open: 2, done: 1 },
    { date: '2026-12-20', open: 0, done: 3 },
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

describe('NotesCalendar', () => {
  let host: Host;
  let el: HTMLElement;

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

  it('abre no mês do dia escolhido e avisa o mês', () => {
    expect(host.months).toEqual(['2026-12']);
    expect(el.querySelector('[data-notes-month]')?.textContent).toContain('Dezembro de 2026');
  });

  it('hoje marcado, pontos de pendente e feita, totais do mês', () => {
    const today = el.querySelector('[data-date="2026-12-16"]') as HTMLElement;
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.querySelector('[data-dot="open"]')).not.toBeNull();
    expect(today.querySelector('[data-dot="done"]')).not.toBeNull();
    expect(el.querySelector('[data-date="2026-12-20"] [data-dot="open"]')).toBeNull();
    expect(today.getAttribute('aria-label')).toBe('Dia 16, 2 pendentes, 1 feita');
    expect(el.querySelector('[data-tile="open"]')?.textContent).toContain('2');
    expect(el.querySelector('[data-tile="done"]')?.textContent).toContain('4');
  });

  it('tocar um dia emite a data e o dia fica escolhido', async () => {
    const day = el.querySelector('[data-date="2026-12-20"]') as HTMLButtonElement;
    day.click();
    TestBed.tick();
    expect(host.picked).toEqual(['2026-12-20']);
    expect(day.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('[data-date="2026-12-16"]')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('setas trocam o mês; Hoje volta e escolhe hoje', () => {
    (el.querySelector('[aria-label="Próximo mês"]') as HTMLButtonElement).click();
    TestBed.tick();
    expect(host.months.at(-1)).toBe('2027-01');
    expect(el.querySelector('[data-notes-month]')?.textContent).toContain('Janeiro de 2027');
    (el.querySelector('[data-notes-today]') as HTMLButtonElement).click();
    TestBed.tick();
    expect(host.months.at(-1)).toBe('2026-12');
    expect(host.picked.at(-1)).toBe('2026-12-16');
  });
});
