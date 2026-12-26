import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { everyTestAsOwner, signInStaff } from '../../services/staff-access.testing';
import { NoteDto } from '../../types/note.types';
import { NotesToday } from './notes-today';
import { noteFixture } from './notes.testing';

everyTestAsOwner();

@Component({
  imports: [NotesToday],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-notes-today [notes]="notes()" [busy]="busy()" (toggled)="toggled.push($event.id)" (opened)="opened.push($event.id)" />`,
})
class Host {
  readonly notes = signal<readonly NoteDto[]>([
    noteFixture({ id: 'a', title: 'Trocar pneu' }),
    noteFixture({ id: 'b', title: 'Cliente reclamou do ar', kind: 'COMPLAINT', status: 'DONE' }),
    noteFixture({ id: 'c', title: 'Placa nova', kind: 'NOTE' }),
  ]);
  readonly busy = signal<ReadonlySet<string>>(new Set());
  readonly toggled: string[] = [];
  readonly opened: string[] = [];
}

describe('NotesToday', () => {
  let host: Host;
  let el: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<Host>>;
  const items = () => Array.from(el.querySelectorAll<HTMLElement>('[data-today-item]'));
  const check = (i: number) => items()[i].querySelector('[data-today-check]') as HTMLInputElement;
  const open = (i: number) => items()[i].querySelector('[data-today-open]') as HTMLButtonElement;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('no cartão da página: título "Para hoje" e a contagem; só tarefas e reclamações', () => {
    expect(el.querySelector('app-page-card h2')?.textContent).toContain('Para hoje');
    expect(el.querySelector('[data-today-count]')?.textContent).toBe('1 de 2 feita');
    expect(items()).toHaveLength(2);
    expect(el.textContent).not.toContain('Placa nova');
  });

  it('só a caixinha conclui: alvo de 44px, nome com o título, contorno que se vê', () => {
    const box = check(0);
    expect(box.getAttribute('aria-label')).toBe('Marcar como feita: Trocar pneu');
    expect(check(1).getAttribute('aria-label')).toBe('Desmarcar: Cliente reclamou do ar');
    expect(check(1).checked).toBe(true);
    expect(box.closest('label')?.className).toContain('size-11');
    expect(box.className).toContain('ring-rule-contrast');
    box.click();
    expect(host.toggled).toEqual(['a']);
    expect(host.opened).toEqual([]);
  });

  it('quem só lê: sem caixinha, a feita diz que está feita e o título continua abrindo', () => {
    signInStaff({ NOTES: 'VIEW' });
    TestBed.tick();
    expect(el.querySelector('input')).toBeNull();
    expect(items().map((li) => li.textContent)).toEqual([
      expect.not.stringContaining('feita'),
      expect.stringContaining('feita'),
    ]);
    open(0).click();
    expect(host.opened).toEqual(['a']);
  });

  it('tocar o título abre o detalhe e NÃO conclui', () => {
    open(0).click();
    expect(host.opened).toEqual(['a']);
    expect(host.toggled).toEqual([]);
    expect(open(0).textContent).toContain('Trocar pneu');
    expect(open(0).textContent).toContain('Tarefa');
    expect(open(1).textContent).toContain('Reclamação');
    expect(open(0).closest('label')).toBeNull();
  });

  it('nota em andamento desliga a caixinha', () => {
    host.busy.set(new Set(['a']));
    fixture.detectChanges();
    expect(check(0).disabled).toBe(true);
    expect(check(1).disabled).toBe(false);
  });

  it('sem tarefas: o aviso, sem contagem', () => {
    host.notes.set([noteFixture({ id: 'c', kind: 'NOTE' })]);
    fixture.detectChanges();
    expect(el.querySelector('[data-today-empty]')).not.toBeNull();
    expect(el.querySelector('[data-today-count]')?.textContent).toBe('');
  });
});
