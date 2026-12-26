import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { everyTestAsOwner, signInStaff } from '../../services/staff-access.testing';
import { NoteDto } from '../../types/note.types';
import { NoteCard, shortDay } from './note-card';
import { NoteMenuAction } from './note-card-menu';
import { noteFixture } from './notes.testing';

everyTestAsOwner();

@Component({
  imports: [NoteCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-note-card [note]="note()" today="2026-12-16" [archived]="archived()"
                            (opened)="opened.push($event)" (action)="actions.push($event)" />`,
})
class Host {
  readonly note = signal<NoteDto>(noteFixture({ body: 'Dianteiro esquerdo', dueDate: '2026-12-17' }));
  readonly archived = signal(false);
  readonly opened: NoteDto[] = [];
  readonly actions: NoteMenuAction[] = [];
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

  it('quem só lê: abre o cartão, sem menu, sem "Concluir" e sem "Desarquivar"', () => {
    signInStaff({ NOTES: 'VIEW' });
    TestBed.tick();
    expect(el.querySelector('[data-note-menu]')).toBeNull();
    expect(action()).toBeNull();
    host.archived.set(true);
    TestBed.tick();
    expect(action()).toBeNull();
    (el.querySelector('[data-note-open]') as HTMLButtonElement).click();
    expect(host.opened).toHaveLength(1);
  });

  it('cada tipo tem a sua tinta; a ação redonda é sempre "Concluir"', () => {
    host.note.set(noteFixture({ kind: 'COMPLAINT', title: 'Ar fraco' }));
    TestBed.tick();
    expect(card().className).toContain('bg-brand-soft');
    expect(action().getAttribute('aria-label')).toBe('Concluir: Ar fraco');
    host.note.set(noteFixture({ kind: 'NOTE', title: 'Senha do portão' }));
    TestBed.tick();
    expect(card().className).toContain('bg-success-100');
    expect(el.querySelector('[data-note-kind]')?.textContent).toBe('Anotação');
    expect(action().getAttribute('aria-label')).toBe('Concluir: Senha do portão');
  });

  it('a ação redonda pede a conclusão sem abrir o detalhe; o cartão abre', () => {
    action().click();
    expect(host.actions).toEqual(['resolve']);
    expect(host.opened).toHaveLength(0);
    (el.querySelector('[data-note-open]') as HTMLButtonElement).click();
    expect(host.opened[0].id).toBe('n1');
  });

  it('o menu tem Concluir, Priorizar, Editar e Arquivar; cada item vira ação', async () => {
    const trigger = el.querySelector('[data-note-menu] button[aria-haspopup="menu"]') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-label')).toBe('Ações: Trocar pneu');
    trigger.click();
    TestBed.tick();
    const items = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-note-menu-item]'));
    expect(items.map((i) => i.getAttribute('data-note-menu-item'))).toEqual(['resolve', 'prioritize', 'edit', 'archive']);
    items[1].click();
    expect(host.actions).toEqual(['prioritize']);
  });

  it('prioridade alta: bandeira laranja e "Tirar prioridade" no menu', () => {
    host.note.set(noteFixture({ priority: 'HIGH' }));
    TestBed.tick();
    const flag = el.querySelector('[data-note-flag]') as HTMLElement;
    expect(flag.textContent).toContain('Prioridade');
    expect(flag.className).toContain('bg-primary-500');
    (el.querySelector('[data-note-menu] button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    TestBed.tick();
    expect(document.querySelector('[data-note-menu-item="unprioritize"]')?.textContent).toContain('Tirar prioridade');
  });

  it('resolvida: superfície neutra, chip verde "Resolvida", a conclusão e o menu no lugar do círculo', () => {
    host.note.set(
      noteFixture({ kind: 'COMPLAINT', status: 'DONE', resolution: 'Oficina trocou o compressor', resolvedAt: '2026-12-16T15:30:00Z' }),
    );
    TestBed.tick();
    expect(card().hasAttribute('data-resolved')).toBe(true);
    expect(card().className).toContain('bg-surface');
    expect(card().className).not.toContain('is-done');
    expect(el.querySelector('[data-note-kind]')?.textContent).toBe('Reclamação');
    const chip = el.querySelector('[data-note-resolved-chip]') as HTMLElement;
    expect(chip.textContent).toContain('Resolvida');
    expect(chip.className).toContain('bg-success-100');
    expect(chip.className).toContain('text-success-900');
    expect(el.querySelector('[data-note-conclusion]')?.textContent).toContain('Oficina trocou o compressor');
    expect(el.querySelector('[data-note-day]')?.textContent).toMatch(/^Hoje, \d{2}:\d{2}$/);
    expect(action()).toBeNull();
    expect(el.querySelector('[data-note-menu]')).not.toBeNull();
  });

  it('feita sem conclusão (antiga): aba "Feita" e o risco', () => {
    host.note.set(noteFixture({ status: 'DONE', doneAt: '2026-12-16T15:30:00Z' }));
    TestBed.tick();
    expect(card().hasAttribute('data-done')).toBe(true);
    expect(card().className).toContain('is-done');
    expect(el.querySelector('[data-note-kind]')?.textContent).toBe('Feita');
    expect(el.querySelector('[data-note-day]')?.textContent).toContain('Feita hoje');
  });

  it('arquivada: a ação redonda desarquiva, sem menu nem bandeira', () => {
    host.note.set(noteFixture({ priority: 'HIGH', archivedAt: '2026-12-16T15:30:00Z' }));
    host.archived.set(true);
    TestBed.tick();
    expect(el.querySelector('[data-note-menu]')).toBeNull();
    expect(el.querySelector('[data-note-flag]')).toBeNull();
    expect(action().getAttribute('aria-label')).toBe('Desarquivar: Trocar pneu');
    action().click();
    expect(host.actions).toEqual(['unarchive']);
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
