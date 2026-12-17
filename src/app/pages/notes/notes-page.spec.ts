import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { noteFixture } from '../../components/notes/notes.testing';
import { todayInBusinessTz } from '../../utils/business-clock';
import { NotesPage, dayHeading } from './notes-page';

const BASE = `${environment.apiUrl}/notes`;
const TODAY = todayInBusinessTz();

describe('dayHeading', () => {
  it('hoje, amanhã, ontem e dia da semana', () => {
    expect(dayHeading('2026-12-16', '2026-12-16')).toBe('Hoje, 16 de dezembro');
    expect(dayHeading('2026-12-17', '2026-12-16')).toBe('Amanhã, 17 de dezembro');
    expect(dayHeading('2026-12-15', '2026-12-16')).toBe('Ontem, 15 de dezembro');
    expect(dayHeading('2026-12-19', '2026-12-16')).toBe('Sábado, 19 de dezembro');
  });
});

describe('NotesPage', () => {
  let fixture: ComponentFixture<NotesPage>;
  let http: HttpTestingController;
  let el: HTMLElement;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const isComplaints = (r: { params: { get(k: string): string | null } }) =>
    r.params.get('kind') === 'COMPLAINT' && r.params.get('status') === 'OPEN' && r.params.get('size') === '1';

  function listRequest(): TestRequest {
    return http.expectOne((r) => r.url === BASE && r.method === 'GET' && !isComplaints(r));
  }

  function complaintsRequest(): TestRequest {
    return http.expectOne((r) => r.url === BASE && r.method === 'GET' && isComplaints(r));
  }

  async function render(query: Record<string, string> = {}): Promise<void> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [NotesPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NotesPage);
    el = fixture.nativeElement as HTMLElement;
    await settle();
    complaintsRequest().flush({ content: [], page: 0, size: 1, total: 3 });
  }

  afterEach(() => http.verify());

  describe('dia escolhido no calendário', () => {
    beforeEach(async () => {
      await render();
      http.expectOne((r) => r.url === `${BASE}/calendar`).flush([{ date: TODAY, open: 1, done: 0 }]);
      const first = listRequest();
      expect(first.request.params.get('from')).toBe(TODAY);
      expect(first.request.params.get('to')).toBe(TODAY);
      first.flush({ content: [noteFixture({ dueDate: TODAY })], page: 0, size: 50, total: 1 });
      await settle();
    });

    it('abre em hoje, com a nota do dia', () => {
      expect(el.querySelector('[data-notes-heading]')?.textContent).toContain('Hoje');
      expect(el.querySelectorAll('[data-note-card]')).toHaveLength(1);
    });

    it('contadores: pendentes e feitas do mês, reclamações abertas de todas as datas', () => {
      expect(el.querySelector('[data-tile="open"]')?.textContent).toContain('1');
      expect(el.querySelector('[data-tile="done"]')?.textContent).toContain('0');
      expect(el.querySelector('[data-tile="complaints"]')?.textContent).toContain('3');
    });

    it('concluir pelo cartão: otimista, depois atualiza mês e contadores', async () => {
      (el.querySelector('[data-note-check]') as HTMLButtonElement).click();
      await settle();
      expect(el.querySelector('[data-note-card]')?.hasAttribute('data-done')).toBe(true);
      const patch = http.expectOne((r) => r.method === 'PATCH');
      patch.flush(noteFixture({ dueDate: TODAY, status: 'DONE' }));
      await settle();
      http.expectOne((r) => r.url === `${BASE}/calendar`).flush([{ date: TODAY, open: 0, done: 1 }]);
      complaintsRequest().flush({ content: [], page: 0, size: 1, total: 2 });
      await settle();
      expect(el.querySelector('[data-tile="done"]')?.textContent).toContain('1');
      expect(el.querySelector('[data-tile="complaints"]')?.textContent).toContain('2');
    });

    it('faixa da semana do celular: escolher um dia busca aquele dia', async () => {
      const strip = Array.from(el.querySelectorAll<HTMLButtonElement>('[data-week-strip] button[data-date]'));
      expect(strip).toHaveLength(7);
      const other = strip.find((c) => c.dataset['date'] !== TODAY) as HTMLButtonElement;
      other.click();
      await settle();
      if (other.dataset['date']!.slice(0, 7) !== TODAY.slice(0, 7)) {
        http.expectOne((r) => r.url === `${BASE}/calendar`).flush([]);
      }
      const req = listRequest();
      expect(req.request.params.get('from')).toBe(other.dataset['date']);
      req.flush({ content: [], page: 0, size: 50, total: 0 });
      await settle();
      expect(other.getAttribute('aria-pressed')).toBe('true');
    });

    it('o "+" flutuante abre a folha de nova nota', async () => {
      (el.querySelector('[data-notes-fab]') as HTMLButtonElement).click();
      await settle();
      expect(el.querySelector('app-note-form-sheet')).not.toBeNull();
    });

    it('tocar outro dia busca só aquele dia', async () => {
      const cells = Array.from(el.querySelectorAll<HTMLButtonElement>('[data-notes-grid] button[data-date]'));
      const other = cells.find((c) => c.dataset['date'] !== TODAY) as HTMLButtonElement;
      other.click();
      await settle();
      const req = listRequest();
      expect(req.request.params.get('from')).toBe(other.dataset['date']);
      expect(req.request.params.get('to')).toBe(other.dataset['date']);
      req.flush({ content: [], page: 0, size: 50, total: 0 });
      await settle();
      expect(el.querySelector('[data-notes-empty]')).not.toBeNull();
      expect(other.getAttribute('aria-pressed')).toBe('true');
    });

    it('Pendentes manda status=OPEN no mesmo dia', async () => {
      fixture.componentInstance.status.set('OPEN');
      await settle();
      const req = listRequest();
      expect(req.request.params.get('status')).toBe('OPEN');
      expect(req.request.params.get('from')).toBe(TODAY);
      req.flush({ content: [], page: 0, size: 50, total: 0 });
    });

    it('a busca olha todas as datas', async () => {
      fixture.componentInstance.query.set('pneu');
      await settle();
      const req = listRequest();
      expect(req.request.params.get('q')).toBe('pneu');
      expect(req.request.params.has('from')).toBe(false);
      req.flush({ content: [], page: 0, size: 100, total: 0 });
      await settle();
      expect(el.querySelector('[data-notes-heading]')?.textContent).toContain('Resultados da busca');
    });
  });

  it('nota sem linkLabel (resposta antiga) cai na lista do tipo', async () => {
    await render();
    http.expectOne((r) => r.url === `${BASE}/calendar`).flush([]);
    listRequest().flush({
      content: [noteFixture({ linkType: 'VEHICLE', linkId: 'v-1', linkLabel: null })],
      page: 0,
      size: 50,
      total: 1,
    });
    await settle();
    expect(el.querySelector('[data-note-link]')?.textContent).toContain('Veículo');
    http
      .expectOne((r) => r.url === `${environment.apiUrl}/vehicles`)
      .flush({ content: [{ id: 'v-1', plate: 'ABC1D23', brand: 'Fiat', model: 'Argo' }], page: 0, size: 100, total: 1 });
    await settle();
    expect(el.querySelector('[data-note-link]')?.textContent).toContain('ABC1D23');
  });

  it('"Ver todas" de uma ficha filtra pelo vínculo, em todas as datas', async () => {
    await render({ vinculo: 'DRIVER', id: 'd-1' });
    http.expectOne((r) => r.url === `${BASE}/calendar`).flush([]);
    const req = listRequest();
    expect(req.request.params.get('linkType')).toBe('DRIVER');
    expect(req.request.params.get('linkId')).toBe('d-1');
    expect(req.request.params.has('from')).toBe(false);
    req.flush({
      content: [noteFixture({ linkType: 'DRIVER', linkId: 'd-1', linkLabel: 'Maria Souza' })],
      page: 0,
      size: 100,
      total: 1,
    });
    await settle();
    // O rótulo vem da nota: nenhuma lista de motoristas é pedida (o verify do afterEach prova).
    expect(el.querySelector('[data-notes-heading]')?.textContent).toContain('Motorista · Maria Souza');
    expect(el.querySelector('[data-note-link]')?.textContent).toContain('Maria Souza');
  });
});
