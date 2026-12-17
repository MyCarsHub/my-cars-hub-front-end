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

  type Req = { params: { get(k: string): string | null } };
  /** Amostra do mês (tipo de cada dia): do dia 1 ao último, tamanho máximo. */
  const isSample = (r: Req) => !!r.params.get('from')?.endsWith('-01') && r.params.get('from') !== r.params.get('to');
  /** "Para hoje": só hoje, tamanho máximo (o mural do dia pede 50). */
  const isToday = (r: Req) => r.params.get('from') === TODAY && r.params.get('to') === TODAY && r.params.get('size') === '100';
  const isSide = (r: Req) => isComplaints(r) || isSample(r) || isToday(r);

  function listRequest(): TestRequest {
    return http.expectOne((r) => r.url === BASE && r.method === 'GET' && !isSide(r));
  }

  /** O mês chega em duas respostas: as contagens do calendário e a amostra com os tipos. */
  function flushMonth(days: unknown[], notes: unknown[] = []): void {
    http.expectOne((r) => r.url === `${BASE}/calendar`).flush(days);
    // Semana que vira o mês: o outro mês dela também entra na amostra (vazio aqui).
    const [month, ...others] = http.match((r) => r.url === BASE && isSample(r));
    expect(month).toBeDefined();
    month.flush({ content: notes, page: 0, size: 100, total: notes.length });
    for (const o of others) o.flush({ content: [], page: 0, size: 100, total: 0 });
  }

  /** Amostras de outros meses que a semana escolhida toca. */
  function flushSamples(): void {
    for (const o of http.match((r) => r.url === BASE && isSample(r))) o.flush({ content: [], page: 0, size: 100, total: 0 });
  }

  function flushToday(notes: unknown[] = []): void {
    http.expectOne((r) => r.url === BASE && isToday(r)).flush({ content: notes, page: 0, size: 100, total: notes.length });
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
      flushToday([noteFixture({ dueDate: TODAY })]);
      flushMonth([{ date: TODAY, open: 1, done: 0 }], [noteFixture({ dueDate: TODAY })]);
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

    it('subtítulo: o dia de hoje e as pendentes do mês', () => {
      expect(el.querySelector('app-default-page-layout header p')?.textContent).toContain('1 pendente no mês');
    });

    it('concluir pelo cartão: otimista, depois atualiza mês, contadores e o "Para hoje"', async () => {
      (el.querySelector('[data-note-card] [data-note-action]') as HTMLButtonElement).click();
      await settle();
      expect(el.querySelector('[data-note-card]')?.hasAttribute('data-done')).toBe(true);
      const patch = http.expectOne((r) => r.method === 'PATCH');
      patch.flush(noteFixture({ dueDate: TODAY, status: 'DONE' }));
      await settle();
      // A mesma nota já aparece feita no "Para hoje", antes mesmo do recarregamento.
      expect((el.querySelector('[data-today-item] input') as HTMLInputElement).checked).toBe(true);
      flushMonth([{ date: TODAY, open: 0, done: 1 }]);
      complaintsRequest().flush({ content: [], page: 0, size: 1, total: 2 });
      flushToday([noteFixture({ dueDate: TODAY, status: 'DONE' })]);
      await settle();
      expect(el.querySelector('[data-tile="done"]')?.textContent).toContain('1');
      expect(el.querySelector('[data-tile="complaints"]')?.textContent).toContain('2');
    });

    it('"Para hoje": marcar a caixinha conclui e o cartão do mural acompanha', async () => {
      const box = el.querySelector('[data-today-item] input') as HTMLInputElement;
      expect(box.checked).toBe(false);
      box.click();
      await settle();
      http.expectOne((r) => r.method === 'PATCH').flush(noteFixture({ dueDate: TODAY, status: 'DONE' }));
      await settle();
      expect(el.querySelector('[data-note-card]')?.hasAttribute('data-done')).toBe(true);
      flushMonth([{ date: TODAY, open: 0, done: 1 }]);
      complaintsRequest().flush({ content: [], page: 0, size: 1, total: 3 });
      flushToday([noteFixture({ dueDate: TODAY, status: 'DONE' })]);
    });

    it('chips de tipo contam as notas do dia, da amostra do mês', () => {
      const counts = Array.from(el.querySelectorAll('app-filter-chip-group [data-chip-count]')).map((c) => c.textContent);
      expect(counts).toEqual(['1', '1', '0', '0']);
    });

    it('celular: "Ver o mês" mostra o calendário do mês', async () => {
      const month = el.querySelector('#notes-month-calendar') as HTMLElement;
      const toggle = el.querySelector('[data-month-toggle]') as HTMLButtonElement;
      expect(el.querySelector('[data-notes-calendar-card] h2')?.textContent).toContain('Calendário');
      expect(month.classList.contains('hidden')).toBe(true);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(el.querySelector('app-notes-week-strip')).not.toBeNull();
      toggle.click();
      await settle();
      expect(month.classList.contains('hidden')).toBe(false);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.textContent).toContain('Ver a semana');
      // Com o mês aberto a faixa sai: o nome do mês aparece uma vez só.
      expect(el.querySelector('app-notes-week-strip')).toBeNull();
    });

    it('celular: a lupa abre o campo de busca', async () => {
      const actions = el.querySelector('#notes-search')?.closest('[pageActions]') as HTMLElement;
      expect(actions.classList.contains('max-lg:hidden')).toBe(true);
      (el.querySelector('[data-notes-search-toggle]') as HTMLButtonElement).click();
      await settle();
      expect(actions.classList.contains('max-lg:hidden')).toBe(false);
    });

    it('faixa da semana do celular: escolher um dia busca aquele dia', async () => {
      const strip = Array.from(el.querySelectorAll<HTMLButtonElement>('[data-week-strip] button[data-date]'));
      expect(strip).toHaveLength(7);
      const other = strip.find((c) => c.dataset['date'] !== TODAY) as HTMLButtonElement;
      other.click();
      await settle();
      if (other.dataset['date']!.slice(0, 7) !== TODAY.slice(0, 7)) flushMonth([]);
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
      flushSamples();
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
    flushToday();
    flushMonth([]);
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
    flushToday();
    flushMonth([]);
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
