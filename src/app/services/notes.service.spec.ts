import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import { noteFixture } from '../components/notes/notes.testing';
import { NoteDto, NoteRequest } from '../types/note.types';
import { NotesService } from './notes.service';

const BASE = `${environment.apiUrl}/notes`;

describe('NotesService', () => {
  let svc: NotesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    svc = TestBed.inject(NotesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lista com só os filtros escolhidos, busca aparada e no limite de 120, página no máximo 100', () => {
    let total = -1;
    svc
      .list({ dateField: 'DUE', from: '2026-12-16', to: '2026-12-16', status: 'OPEN', kind: null, q: `  ${'a'.repeat(200)}  `, size: 500 })
      .subscribe((p) => (total = p.total));
    const req = http.expectOne((r) => r.url === BASE);
    const p = req.request.params;
    expect(p.get('from')).toBe('2026-12-16');
    expect(p.get('to')).toBe('2026-12-16');
    expect(p.get('status')).toBe('OPEN');
    expect(p.has('kind')).toBe(false);
    expect(p.has('linkType')).toBe(false);
    expect(p.get('q')).toHaveLength(120);
    expect(p.get('size')).toBe('100');
    expect(p.get('page')).toBe('0');
    req.flush({ content: [noteFixture()], page: 0, size: 100, total: 1 });
    expect(total).toBe(1);
  });

  it('busca em branco não vai para a query', () => {
    svc.list({ q: '   ' }).subscribe();
    const req = http.expectOne((r) => r.url === BASE);
    expect(req.request.params.has('q')).toBe(false);
    req.flush({ content: [], page: 0, size: 50, total: 0 });
  });

  it('envelope incompleto vira página vazia, nunca undefined', () => {
    let content: readonly NoteDto[] | null = null;
    svc.list().subscribe((p) => (content = p.content));
    http.expectOne((r) => r.url === BASE).flush({});
    expect(content).toEqual([]);
  });

  it('notas de uma entidade pelo caminho, com o tamanho pedido', () => {
    svc.forEntity('VEHICLE', 'v-1', 5).subscribe();
    const req = http.expectOne((r) => r.url === `${BASE}/entity/VEHICLE/v-1`);
    expect(req.request.params.get('size')).toBe('5');
    req.flush({ content: [], page: 0, size: 5, total: 0 });
  });

  it('calendário pelo mês; resposta nula vira lista vazia', () => {
    let days: unknown = null;
    svc.calendar('2026-12').subscribe((d) => (days = d));
    const req = http.expectOne((r) => r.url === `${BASE}/calendar`);
    expect(req.request.params.get('month')).toBe('2026-12');
    req.flush(null);
    expect(days).toEqual([]);
  });

  it('histórico, status, arquivar', () => {
    svc.history('n1').subscribe();
    http.expectOne(`${BASE}/n1/history`).flush([]);
    svc.setStatus('n1', 'DONE').subscribe();
    const patch = http.expectOne(`${BASE}/n1/status`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ status: 'DONE' });
    patch.flush(noteFixture({ status: 'DONE' }));
    svc.archive('n1').subscribe();
    const del = http.expectOne(`${BASE}/n1`);
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
  });

  it('POST não manda modifiedAt; PUT manda o carregado (o 409 de edição velha)', () => {
    const body: NoteRequest = {
      title: 'Ligar',
      body: null,
      kind: 'NOTE',
      dueDate: '2026-12-16',
      linkType: 'DRIVER',
      linkId: 'd1',
      modifiedAt: '2026-12-16T12:00:00Z',
    };
    svc.create(body).subscribe();
    const post = http.expectOne(BASE);
    expect(post.request.method).toBe('POST');
    expect('modifiedAt' in post.request.body).toBe(false);
    expect(post.request.body.linkType).toBe('DRIVER');
    post.flush(noteFixture());

    svc.update('n1', body).subscribe();
    const put = http.expectOne(`${BASE}/n1`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.modifiedAt).toBe('2026-12-16T12:00:00Z');
    put.flush(noteFixture());
  });

  describe('resolver, reabrir, arquivar, prioridade e mover', () => {
    const saved = noteFixture({ status: 'DONE', resolution: 'Feito' });

    it('resolve: POST /{id}/resolve com a conclusão', () => {
      let got: NoteDto | null = null;
      svc.resolve('n 1', 'Trocado o pneu').subscribe((n) => (got = n));
      const req = http.expectOne(`${BASE}/n%201/resolve`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ conclusion: 'Trocado o pneu' });
      req.flush(saved);
      expect(got).toEqual(saved);
    });

    it('reopen: POST /{id}/reopen', () => {
      svc.reopen('n1').subscribe();
      const req = http.expectOne(`${BASE}/n1/reopen`);
      expect(req.request.method).toBe('POST');
      req.flush(noteFixture());
    });

    it('archiveNote e unarchive: POST nos dois caminhos', () => {
      svc.archiveNote('n1').subscribe();
      svc.unarchive('n1').subscribe();
      const a = http.expectOne(`${BASE}/n1/archive`);
      const u = http.expectOne(`${BASE}/n1/unarchive`);
      expect(a.request.method).toBe('POST');
      expect(u.request.method).toBe('POST');
      a.flush(noteFixture({ archivedAt: '2026-12-16T12:00:00Z' }));
      u.flush(noteFixture());
    });

    it('lista as arquivadas com archived=true; sem a flag, o parâmetro não vai', () => {
      svc.list({ archived: true }).subscribe();
      svc.list({}).subscribe();
      const [withFlag, without] = http.match((r) => r.url === BASE);
      expect(withFlag.request.params.get('archived')).toBe('true');
      expect(without.request.params.has('archived')).toBe(false);
      withFlag.flush({ content: [], page: 0, size: 50, total: 0 });
      without.flush({ content: [], page: 0, size: 50, total: 0 });
    });

    it('prioridade: PATCH /{id}/priority', () => {
      svc.setPriority('n1', 'HIGH').subscribe();
      const req = http.expectOne(`${BASE}/n1/priority`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ priority: 'HIGH' });
      req.flush(noteFixture({ priority: 'HIGH' }));
    });

    it('move: vizinhos e, só quando vem, a prioridade', () => {
      svc.move('n1', { beforeId: 'a', afterId: null }).subscribe();
      svc.move('n1', { beforeId: null, afterId: 'b', priority: 'HIGH' }).subscribe();
      const [plain, withPriority] = http.match((r) => r.url === `${BASE}/n1/move`);
      expect(plain.request.body).toEqual({ beforeId: 'a', afterId: null });
      expect(withPriority.request.body).toEqual({ beforeId: null, afterId: 'b', priority: 'HIGH' });
      plain.flush(noteFixture());
      withPriority.flush(noteFixture({ priority: 'HIGH' }));
    });
  });
});
