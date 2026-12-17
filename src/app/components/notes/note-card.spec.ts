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
  template: `<app-note-card [note]="note()" today="2026-12-16" (toggled)="toggled.push($event)"
                            (opened)="opened.push($event)" (edit)="edited.push($event)" />`,
})
class Host {
  readonly note = signal<NoteDto>(noteFixture({ body: 'Dianteiro esquerdo', dueDate: '2026-12-17' }));
  readonly toggled: NoteDto[] = [];
  readonly opened: NoteDto[] = [];
  readonly edited: NoteDto[] = [];
}

describe('shortDay', () => {
  it('Hoje, Amanhã, Ontem, "Sáb, 19 dez" e "Sem dia"', () => {
    expect(shortDay('2026-12-16', '2026-12-16')).toBe('Hoje');
    expect(shortDay('2026-12-17', '2026-12-16')).toBe('Amanhã');
    expect(shortDay('2026-12-15', '2026-12-16')).toBe('Ontem');
    expect(shortDay('2026-12-19', '2026-12-16')).toBe('Sáb, 19 dez');
    expect(shortDay('2027-01-05', '2026-12-16')).toBe('Ter, 5 jan');
    expect(shortDay(null, '2026-12-16')).toBe('Sem dia');
  });
});

describe('NoteCard', () => {
  let host: Host;
  let el: HTMLElement;
  const card = () => el.querySelector('[data-note-card]') as HTMLElement;
  const action = () => el.querySelector('[data-note-action]') as HTMLButtonElement;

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

  it('tarefa aberta: pasta azul com a aba do tipo, texto escuro, título, texto e dia', () => {
    expect(card().className).toContain('bg-rental-action-200');
    expect(card().className).toContain('text-neutral-900');
    expect(card().hasAttribute('data-done')).toBe(false);
    const tab = el.querySelector('[data-note-kind]') as HTMLElement;
    expect(tab.textContent).toBe('Tarefa');
    expect(tab.className).toContain('bg-rental-action-200');
    expect(card().textContent).toContain('Trocar pneu');
    expect(card().textContent).toContain('Dianteiro esquerdo');
    expect(el.querySelector('[data-note-day]')?.textContent).toBe('Amanhã');
    expect(card().className).not.toMatch(/bg-white|bg-primary/);
  });

  it('cada tipo tem a sua tinta e a sua ação redonda', () => {
    host.note.set(noteFixture({ kind: 'COMPLAINT', title: 'Ar fraco' }));
    TestBed.tick();
    expect(card().className).toContain('bg-brand-soft');
    expect(action().getAttribute('aria-label')).toBe('Abrir reclamação: Ar fraco');
    host.note.set(noteFixture({ kind: 'NOTE', title: 'Senha do portão' }));
    TestBed.tick();
    expect(card().className).toContain('bg-success-100');
    expect(el.querySelector('[data-note-kind]')?.textContent).toBe('Anotação');
    expect(action().getAttribute('aria-label')).toBe('Editar: Senha do portão');
    expect(action().getAttribute('role')).toBeNull();
  });

  it('tarefa: a ação marca como feita sem abrir o detalhe; o cartão abre', () => {
    expect(action().getAttribute('role')).toBe('checkbox');
    expect(action().getAttribute('aria-checked')).toBe('false');
    expect(action().getAttribute('aria-label')).toBe('Marcar como feita: Trocar pneu');
    action().click();
    expect(host.toggled).toHaveLength(1);
    expect(host.opened).toHaveLength(0);
    (el.querySelector('[data-note-open]') as HTMLButtonElement).click();
    expect(host.opened[0].id).toBe('n1');
  });

  it('reclamação abre o detalhe; anotação pede edição', () => {
    host.note.set(noteFixture({ kind: 'COMPLAINT' }));
    TestBed.tick();
    action().click();
    expect(host.opened).toHaveLength(1);
    host.note.set(noteFixture({ kind: 'NOTE' }));
    TestBed.tick();
    action().click();
    expect(host.edited).toHaveLength(1);
    expect(host.toggled).toHaveLength(0);
  });

  it('feita: vira superfície neutra com a aba "Feita", o risco e o visto marcado', () => {
    host.note.set(noteFixture({ status: 'DONE', doneAt: '2026-12-16T15:30:00Z' }));
    TestBed.tick();
    expect(card().hasAttribute('data-done')).toBe(true);
    expect(card().className).toContain('is-done');
    expect(card().className).toContain('bg-surface');
    expect(card().className).not.toContain('bg-rental-action-200');
    expect(el.querySelector('[data-note-kind]')?.textContent).toBe('Feita');
    expect(el.querySelector('[data-note-day]')?.textContent).toContain('Feita hoje');
    expect(action().getAttribute('aria-checked')).toBe('true');
    expect(action().getAttribute('aria-label')).toBe('Desmarcar: Trocar pneu');
  });

  it('atrasada: pendente com dia que já passou ganha o selo', () => {
    expect(el.querySelector('[data-note-late]')).toBeNull();
    host.note.set(noteFixture({ dueDate: '2026-12-14' }));
    TestBed.tick();
    expect(el.querySelector('[data-note-late]')?.textContent).toBe('Atrasada');
    host.note.set(noteFixture({ dueDate: '2026-12-14', status: 'DONE' }));
    TestBed.tick();
    expect(el.querySelector('[data-note-late]')).toBeNull();
  });

  it('vínculo vira etiqueta que leva à ficha', () => {
    host.note.set(noteFixture({ linkType: 'VEHICLE', linkId: 'v-1', linkLabel: 'ABC1D23' }));
    TestBed.tick();
    const link = el.querySelector('[data-note-link]') as HTMLAnchorElement;
    expect(link.textContent).toContain('ABC1D23');
    expect(link.getAttribute('href')).toBe('/veiculos/v-1');
  });
});
