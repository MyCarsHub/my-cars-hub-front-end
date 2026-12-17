import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { NoteDto } from '../../types/note.types';
import { NoteCard, shortDay } from './note-card';
import { noteFixture } from './notes.testing';

@Component({
  imports: [NoteCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-note-card [note]="note()" today="2026-12-16" (toggled)="toggled.push($event)" (opened)="opened.push($event)" />`,
})
class Host {
  readonly note = signal<NoteDto>(noteFixture({ body: 'Dianteiro esquerdo', dueDate: '2026-12-17' }));
  readonly toggled: NoteDto[] = [];
  readonly opened: NoteDto[] = [];
}

describe('shortDay', () => {
  it('"17 dez" e "Sem dia"', () => {
    expect(shortDay('2026-12-17')).toBe('17 dez');
    expect(shortDay('2027-01-05')).toBe('5 jan');
    expect(shortDay(null)).toBe('Sem dia');
  });
});

describe('NoteCard', () => {
  let host: Host;
  let el: HTMLElement;
  const card = () => el.querySelector('[data-note-card]') as HTMLElement;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('tarefa aberta é pintada de céu, com tipo, título, texto e dia', () => {
    expect(card().className).toContain('bg-sky-200');
    expect(card().className).toContain('text-neutral-950');
    expect(card().hasAttribute('data-done')).toBe(false);
    expect(el.querySelector('[data-note-kind]')?.textContent).toBe('Tarefa');
    expect(card().textContent).toContain('Trocar pneu');
    expect(card().textContent).toContain('Dianteiro esquerdo');
    expect(el.querySelector('[data-note-day]')?.textContent).toBe('17 dez');
  });

  it('cada tipo tem a sua tinta', () => {
    host.note.set(noteFixture({ kind: 'COMPLAINT' }));
    TestBed.tick();
    expect(card().className).toContain('bg-pink-300');
    host.note.set(noteFixture({ kind: 'NOTE' }));
    TestBed.tick();
    expect(card().className).toContain('bg-violet-200');
    // Anotação é registro: sem círculo de concluir.
    expect(el.querySelector('[data-note-check]')).toBeNull();
  });

  it('o círculo emite a nota sem abrir o detalhe; o cartão abre', () => {
    (el.querySelector('[data-note-check]') as HTMLButtonElement).click();
    expect(host.toggled).toHaveLength(1);
    expect(host.opened).toHaveLength(0);
    (el.querySelector('[data-note-open]') as HTMLButtonElement).click();
    expect(host.opened[0].id).toBe('n1');
  });

  it('feita: perde a tinta, ganha o risco e o círculo marcado', () => {
    host.note.set(noteFixture({ status: 'DONE' }));
    TestBed.tick();
    expect(card().hasAttribute('data-done')).toBe(true);
    expect(card().className).toContain('is-done');
    expect(card().className).toContain('bg-surface');
    expect(card().className).not.toContain('bg-sky-200');
    expect(card().textContent).toContain('feita');
    expect(el.querySelector('[data-note-check]')?.getAttribute('aria-checked')).toBe('true');
  });

  it('vínculo vira pílula que leva à ficha', () => {
    host.note.set(noteFixture({ linkType: 'VEHICLE', linkId: 'v-1', linkLabel: 'ABC1D23' }));
    TestBed.tick();
    const link = el.querySelector('[data-note-link]') as HTMLAnchorElement;
    expect(link.textContent).toContain('ABC1D23');
    expect(link.getAttribute('href')).toBe('/veiculos/v-1');
  });
});
