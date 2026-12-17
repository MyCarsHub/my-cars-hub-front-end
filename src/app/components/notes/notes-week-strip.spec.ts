import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { NoteCalendarDay } from '../../types/note.types';
import { NotesWeekStrip, weekOf } from './notes-week-strip';

@Component({
  imports: [NotesWeekStrip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-notes-week-strip [days]="days" today="2026-12-17" [selectedDate]="selected()"
                                   (daySelect)="picked.push($event); selected.set($event)" />`,
})
class Host {
  readonly days: readonly NoteCalendarDay[] = [
    { date: '2026-12-15', open: 1, done: 0 },
    { date: '2026-12-18', open: 0, done: 2 },
  ];
  readonly selected = signal('2026-12-17');
  readonly picked: string[] = [];
}

describe('weekOf', () => {
  it('domingo a sábado da semana do dia, com "Hoje" no dia de hoje', () => {
    const week = weekOf('2026-12-17', [], '2026-12-17');
    expect(week.map((d) => d.date)).toEqual([
      '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19',
    ]);
    expect(week.map((d) => d.caption)).toEqual(['Dom', 'Seg', 'Ter', 'Qua', 'Hoje', 'Sex', 'Sáb']);
  });

  it('semana que vira o mês', () => {
    const week = weekOf('2026-12-31', [], '2026-12-17');
    expect(week[0].date).toBe('2026-12-27');
    expect(week[6].date).toBe('2027-01-02');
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
    expect(el.querySelector('[data-calendar-month]')?.textContent).toContain('Dezembro de 2026');
  });

  it('pontos: âmbar com pendente, verde com tudo feito', () => {
    expect(day('2026-12-15').querySelector('[data-dot="open"]')).not.toBeNull();
    expect(day('2026-12-18').querySelector('[data-dot="done"]')).not.toBeNull();
    expect(day('2026-12-16').querySelector('[data-dot]')).toBeNull();
    expect(day('2026-12-15').getAttribute('aria-label')).toBe('terça, dia 15, 1 pendente');
  });

  it('tocar um dia escolhe; hoje continua laranja sem a pílula', () => {
    day('2026-12-15').click();
    TestBed.tick();
    expect(host.picked).toEqual(['2026-12-15']);
    expect(day('2026-12-15').getAttribute('aria-pressed')).toBe('true');
    expect(day('2026-12-17').getAttribute('aria-pressed')).toBe('false');
    expect(day('2026-12-17').className).toContain('text-primary-500');
  });

  it('setas andam uma semana no mesmo dia da semana; Hoje volta', () => {
    (el.querySelector('[aria-label="Próxima semana"]') as HTMLButtonElement).click();
    TestBed.tick();
    expect(host.picked.at(-1)).toBe('2026-12-24');
    expect(day('2026-12-24').getAttribute('aria-pressed')).toBe('true');
    (el.querySelector('[aria-label="Semana anterior"]') as HTMLButtonElement).click();
    TestBed.tick();
    (el.querySelector('[aria-label="Semana anterior"]') as HTMLButtonElement).click();
    TestBed.tick();
    expect(host.picked.at(-1)).toBe('2026-12-10');
    (el.querySelector('[data-calendar-today]') as HTMLButtonElement).click();
    TestBed.tick();
    expect(host.picked.at(-1)).toBe('2026-12-17');
  });
});
