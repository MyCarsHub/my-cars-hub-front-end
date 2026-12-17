import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { groupByDay } from './note-month';
import { NotesWeekStrip, weekOf } from './notes-week-strip';
import { noteFixture } from './notes.testing';

const KINDS = groupByDay([
  noteFixture({ id: 'a', dueDate: '2026-12-15', kind: 'TASK' }),
  noteFixture({ id: 'b', dueDate: '2026-12-15', kind: 'COMPLAINT' }),
  noteFixture({ id: 'c', dueDate: '2026-12-18', status: 'DONE' }),
]);

@Component({
  imports: [NotesWeekStrip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-notes-week-strip [kinds]="kinds" today="2026-12-17" [selectedDate]="selected()" [monthOpen]="open()"
                                   (daySelect)="picked.push($event); selected.set($event)" (monthToggle)="open.set(!open())" />`,
})
class Host {
  readonly kinds = KINDS;
  readonly selected = signal('2026-12-17');
  readonly open = signal(false);
  readonly picked: string[] = [];
}

describe('weekOf', () => {
  it('domingo a sábado da semana do dia, com "Hoje" no dia de hoje', () => {
    const week = weekOf('2026-12-17', new Map(), '2026-12-17');
    expect(week.map((d) => d.date)).toEqual([
      '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19',
    ]);
    expect(week.map((d) => d.caption)).toEqual(['D', 'S', 'T', 'Q', 'Hoje', 'S', 'S']);
  });

  it('semana que vira o mês', () => {
    const week = weekOf('2026-12-31', new Map(), '2026-12-17');
    expect(week[0].date).toBe('2026-12-27');
    expect(week[6].date).toBe('2027-01-02');
  });

  it('um quadradinho por nota, na cor do tipo: reclamação primeiro, feita em cinza', () => {
    const week = weekOf('2026-12-17', KINDS, '2026-12-17');
    expect(week[2].squares).toEqual(['bg-note-complaint', 'bg-note-task']);
    expect(week[5].squares).toEqual(['bg-fg-faint']);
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

  it('hoje é a pílula escolhida, chamada "Hoje", e o mês fica no título', () => {
    const today = day('2026-12-17');
    expect(today.getAttribute('aria-pressed')).toBe('true');
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.textContent).toContain('Hoje');
    expect(today.className).toContain('text-white');
    expect(el.querySelector('[data-calendar-month]')?.textContent).toContain('Dezembro');
  });

  it('quadradinhos dos tipos no dia com notas; dia livre sem nenhum', () => {
    expect(day('2026-12-15').querySelectorAll('[data-square]')).toHaveLength(2);
    expect(day('2026-12-16').querySelectorAll('[data-square]')).toHaveLength(0);
  });

  it('tocar um dia escolhe; a pílula sai de hoje', () => {
    day('2026-12-15').click();
    TestBed.tick();
    expect(host.picked).toEqual(['2026-12-15']);
    expect(day('2026-12-15').getAttribute('aria-pressed')).toBe('true');
    expect(day('2026-12-17').getAttribute('aria-pressed')).toBe('false');
    expect(day('2026-12-17').className).not.toContain('text-white');
  });

  it('"Ver o mês" abre e fecha o calendário do mês', () => {
    const toggle = el.querySelector('[data-month-toggle]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toContain('Ver o mês');
    toggle.click();
    TestBed.tick();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toContain('Ver a semana');
  });
});
