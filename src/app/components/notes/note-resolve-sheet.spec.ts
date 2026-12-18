import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { NotificationService } from '../../services/notification.service';
import { NoteResolveSheet, NoteResolved } from './note-resolve-sheet';
import { noteFixture } from './notes.testing';

const BASE = `${environment.apiUrl}/notes`;

@Component({
  imports: [NoteResolveSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-note-resolve-sheet [note]="note" (resolved)="results.push($event)" />`,
})
class Host {
  readonly note = noteFixture({ title: 'Ar-condicionado fraco', kind: 'COMPLAINT' });
  readonly results: NoteResolved[] = [];
}

describe('NoteResolveSheet', () => {
  let host: Host;
  let el: HTMLElement;
  let http: HttpTestingController;

  const area = () => el.querySelector('[data-note-conclusion-input]') as HTMLTextAreaElement;
  const save = () => (el.querySelector('[data-note-resolve-save]') as HTMLButtonElement).click();
  function type(text: string): void {
    area().value = text;
    area().dispatchEvent(new Event('input'));
    TestBed.tick();
  }

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('título da nota no topo; campo de 16px, obrigatório; interruptor desligado', () => {
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain('Ar-condicionado fraco');
    expect(area().className).toContain('text-base');
    expect(area().required).toBe(true);
    expect(el.querySelector('[data-note-archive-switch]')?.getAttribute('aria-checked')).toBe('false');
  });

  it('sem conclusão não chama o servidor e explica o que falta', () => {
    type('   ');
    save();
    TestBed.tick();
    expect(el.querySelector('[data-note-conclusion-error]')).not.toBeNull();
    http.expectNone(`${BASE}/n1/resolve`);
  });

  it('conclui com a conclusão aparada', () => {
    type('  Oficina trocou o compressor  ');
    save();
    const req = http.expectOne(`${BASE}/n1/resolve`);
    expect(req.request.body).toEqual({ conclusion: 'Oficina trocou o compressor' });
    req.flush(noteFixture({ status: 'DONE', resolution: 'Oficina trocou o compressor' }));
    expect(host.results).toHaveLength(1);
    expect(host.results[0].archived).toBe(false);
  });

  it('resposta rápida preenche o campo; "Arquivar ao concluir" arquiva em seguida', () => {
    (el.querySelector('[aria-label="Respostas rápidas"] button') as HTMLButtonElement).click();
    TestBed.tick();
    expect(area().value).toBe('Resolvido por telefone');
    (el.querySelector('[data-note-archive-switch]') as HTMLButtonElement).click();
    TestBed.tick();
    save();
    http.expectOne(`${BASE}/n1/resolve`).flush(noteFixture({ status: 'DONE', resolution: 'Resolvido por telefone' }));
    http.expectOne(`${BASE}/n1/archive`).flush(noteFixture({ status: 'DONE', resolution: 'x', archivedAt: 'y' }));
    expect(host.results[0].archived).toBe(true);
  });

  it('arquivar falha depois de resolver: devolve resolvida (não arquivada) e avisa em toast', () => {
    const error = vi.spyOn(TestBed.inject(NotificationService), 'error');
    type('Trocado');
    (el.querySelector('[data-note-archive-switch]') as HTMLButtonElement).click();
    TestBed.tick();
    save();
    http.expectOne(`${BASE}/n1/resolve`).flush(noteFixture({ status: 'DONE', resolution: 'Trocado' }));
    http.expectOne(`${BASE}/n1/archive`).flush(null, { status: 500, statusText: 'Server Error' });
    expect(host.results).toHaveLength(1);
    expect(host.results[0].archived).toBe(false);
    expect(host.results[0].saved.status).toBe('DONE');
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('resolver com 409 (a nota mudou em outro lugar): a folha fica aberta, com o erro, sem emitir', () => {
    type('Trocado');
    save();
    http
      .expectOne(`${BASE}/n1/resolve`)
      .flush({ message: 'A nota já foi concluída.' }, { status: 409, statusText: 'Conflict' });
    TestBed.tick();
    expect(host.results).toHaveLength(0);
    expect(el.querySelector('[data-note-resolve]')).not.toBeNull();
    expect(el.querySelector('app-alert-banner')).not.toBeNull();
    expect((el.querySelector('[data-note-resolve-save]') as HTMLButtonElement).disabled).toBe(false);
  });
});
