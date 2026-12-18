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

    /** Depois de uma ação: mês, amostra, reclamações e "Para hoje" voltam do servidor. */
    async function flushRefresh(): Promise<void> {
      flushMonth([{ date: TODAY, open: 1, done: 0 }]);
      complaintsRequest().flush({ content: [], page: 0, size: 1, total: 3 });
      flushToday([noteFixture({ dueDate: TODAY })]);
      await settle();
    }

    function openMenu(): void {
      (el.querySelector('[data-note-card] [data-note-menu] button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    }

    it('"Concluir" no cartão abre a folha; concluir resolve o cartão e o "Desfazer" reabre', async () => {
      (el.querySelector('[data-note-card] [data-note-action]') as HTMLButtonElement).click();
      await settle();
      const area = el.querySelector('[data-note-conclusion-input]') as HTMLTextAreaElement;
      area.value = 'Pneu trocado na borracharia';
      area.dispatchEvent(new Event('input'));
      await settle();
      (el.querySelector('[data-note-resolve-save]') as HTMLButtonElement).click();
      const req = http.expectOne(`${BASE}/n1/resolve`);
      expect(req.request.body).toEqual({ conclusion: 'Pneu trocado na borracharia' });
      req.flush(noteFixture({ dueDate: TODAY, status: 'DONE', resolution: 'Pneu trocado na borracharia' }));
      await settle();
      expect(el.querySelector('[data-note-card]')?.hasAttribute('data-resolved')).toBe(true);
      expect(el.querySelector('[data-note-conclusion]')?.textContent).toContain('Pneu trocado');
      expect(el.querySelector('[data-note-undo-toast]')?.textContent).toContain('Tarefa resolvida');
      await flushRefresh();
      (el.querySelector('[data-note-undo]') as HTMLButtonElement).click();
      http.expectOne(`${BASE}/n1/reopen`).flush(noteFixture({ dueDate: TODAY }));
      await settle();
      expect(el.querySelector('[data-note-card]')?.hasAttribute('data-resolved')).toBe(false);
      expect(el.querySelector('[data-note-undo-toast]')).toBeNull();
      await flushRefresh();
    });

    it('"Para hoje": marcar a caixinha pede a conclusão (nada vai ao servidor antes)', async () => {
      const box = el.querySelector('[data-today-item] input') as HTMLInputElement;
      expect(box.checked).toBe(false);
      box.click();
      await settle();
      expect(el.querySelector('[data-note-resolve]')).not.toBeNull();
      http.expectNone((r) => r.method === 'PATCH');
    });

    it('menu "Arquivar": o cartão sai na hora e o "Desfazer" desarquiva', async () => {
      openMenu();
      await settle();
      (el.querySelector('[data-note-menu-item="archive"]') as HTMLButtonElement).click();
      await settle();
      expect(el.querySelectorAll('[data-note-card]')).toHaveLength(0);
      http.expectOne(`${BASE}/n1/archive`).flush(noteFixture({ dueDate: TODAY, archivedAt: '2026-12-16T12:00:00Z' }));
      await settle();
      expect(el.querySelector('[data-note-undo-toast]')?.textContent).toContain('Anotação arquivada');
      await flushRefresh();
      (el.querySelector('[data-note-undo]') as HTMLButtonElement).click();
      http.expectOne(`${BASE}/n1/unarchive`).flush(noteFixture({ dueDate: TODAY }));
      listRequest().flush({ content: [noteFixture({ dueDate: TODAY })], page: 0, size: 50, total: 1 });
      await settle();
      expect(el.querySelectorAll('[data-note-card]')).toHaveLength(1);
      await flushRefresh();
    });

    it('lista lenta pedida antes de arquivar não devolve o cartão arquivado', async () => {
      fixture.componentInstance.load();
      const slow = listRequest();
      openMenu();
      await settle();
      (el.querySelector('[data-note-menu-item="archive"]') as HTMLButtonElement).click();
      await settle();
      http.expectOne(`${BASE}/n1/archive`).flush(noteFixture({ dueDate: TODAY, archivedAt: '2026-12-16T12:00:00Z' }));
      await settle();
      // A resposta lenta ainda tem a nota (saiu antes do arquivar): é descartada.
      slow.flush({ content: [noteFixture({ dueDate: TODAY })], page: 0, size: 50, total: 1 });
      await settle();
      expect(el.querySelectorAll('[data-note-card]')).toHaveLength(0);
      // A lista é pedida de novo depois do arquivar, e essa vale.
      listRequest().flush({ content: [], page: 0, size: 50, total: 0 });
      await settle();
      expect(el.querySelectorAll('[data-note-card]')).toHaveLength(0);
      await flushRefresh();
    });

    it('menu "Mover para cima": mesmo POST do arrasto, com o vizinho do grupo, e o foco segue o cartão', async () => {
      fixture.componentInstance.load();
      listRequest().flush({
        content: [noteFixture({ id: 'n1', dueDate: TODAY }), noteFixture({ id: 'n2', dueDate: TODAY, title: 'Lavar' })],
        page: 0,
        size: 50,
        total: 2,
      });
      await settle();
      const menus = el.querySelectorAll<HTMLButtonElement>('[data-note-card] [data-note-menu] button[aria-haspopup="menu"]');
      menus[0].click();
      await settle();
      expect(el.querySelector('[data-note-menu-item="moveUp"]')).toBeNull();
      expect(el.querySelector('[data-note-menu-item="moveDown"]')).not.toBeNull();
      menus[0].click();
      menus[1].click();
      await settle();
      (el.querySelector('[data-note-menu-item="moveUp"]') as HTMLButtonElement).click();
      await settle();
      const req = http.expectOne(`${BASE}/n2/move`);
      expect(req.request.body).toEqual({ beforeId: null, afterId: 'n1' });
      expect(Array.from(el.querySelectorAll('[data-note-card]')).map((c) => c.textContent?.includes('Lavar'))).toEqual([true, false]);
      req.flush(noteFixture({ id: 'n2', dueDate: TODAY, title: 'Lavar' }));
      await settle();
      expect(document.activeElement?.closest('[data-note-slot]')?.getAttribute('data-note-slot')).toBe('n2');
    });

    it('"Carregar mais" tocado com uma mudança em voo não se perde: sai depois da lista nova', async () => {
      fixture.componentInstance.load();
      listRequest().flush({ content: [noteFixture({ dueDate: TODAY })], page: 0, size: 50, total: 2 });
      await settle();
      openMenu();
      await settle();
      (el.querySelector('[data-note-menu-item="prioritize"]') as HTMLButtonElement).click();
      const priority = http.expectOne(`${BASE}/n1/priority`);
      await settle();
      (el.querySelector('[data-notes-more]') as HTMLButtonElement).click();
      http.expectNone((r) => r.url === BASE && r.method === 'GET' && !isSide(r));
      priority.flush(noteFixture({ dueDate: TODAY, priority: 'HIGH' }));
      // Primeiro a lista inteira (a prioridade mudou a ordem)...
      const first = listRequest();
      expect(first.request.params.get('page')).toBe('0');
      first.flush({ content: [noteFixture({ dueDate: TODAY, priority: 'HIGH' })], page: 0, size: 50, total: 2 });
      // ...depois a página pedida.
      const more = listRequest();
      expect(more.request.params.get('page')).toBe('1');
      more.flush({ content: [noteFixture({ id: 'n2', dueDate: TODAY, title: 'Lavar' })], page: 1, size: 50, total: 2 });
      await settle();
      expect(el.querySelectorAll('[data-note-card]')).toHaveLength(2);
    });

    /** Mudança em voo (prioridade) com um "Carregar mais" tocado no meio; devolve o PATCH. */
    async function holdMore(): Promise<TestRequest> {
      fixture.componentInstance.load();
      listRequest().flush({ content: [noteFixture({ dueDate: TODAY })], page: 0, size: 50, total: 2 });
      await settle();
      openMenu();
      await settle();
      (el.querySelector('[data-note-menu-item="prioritize"]') as HTMLButtonElement).click();
      const priority = http.expectOne(`${BASE}/n1/priority`);
      await settle();
      (el.querySelector('[data-notes-more]') as HTMLButtonElement).click();
      return priority;
    }

    it('"Carregar mais" em espera não sai se a lista inteira falhou: o erro continua na tela', async () => {
      (await holdMore()).flush(noteFixture({ dueDate: TODAY, priority: 'HIGH' }));
      listRequest().flush({ message: 'fora do ar' }, { status: 500, statusText: 'Server Error' });
      await settle();
      http.expectNone((r) => r.url === BASE && r.method === 'GET' && !isSide(r));
      expect(el.querySelector('app-alert-banner')).not.toBeNull();
    });

    it('"Carregar mais" em espera não sai quando a lista nova já veio inteira', async () => {
      (await holdMore()).flush(noteFixture({ dueDate: TODAY, priority: 'HIGH' }));
      listRequest().flush({ content: [noteFixture({ dueDate: TODAY, priority: 'HIGH' })], page: 0, size: 50, total: 1 });
      await settle();
      http.expectNone((r) => r.url === BASE && r.method === 'GET' && !isSide(r));
      expect(el.querySelector('[data-notes-more]')).toBeNull();
      expect(el.querySelectorAll('[data-note-card]')).toHaveLength(1);
    });

    describe('detalhe com uma lista lenta em voo', () => {
      /** A nota no mural, a lista lenta saindo e o detalhe aberto pelo cartão. */
      async function openDetail(note: ReturnType<typeof noteFixture>): Promise<TestRequest> {
        fixture.componentInstance.state.items.set([note]);
        fixture.componentInstance.load();
        const slow = listRequest();
        await settle();
        (el.querySelector('[data-note-card] [data-note-open]') as HTMLButtonElement).click();
        await settle();
        http.expectOne(`${BASE}/n1/history`).flush([]);
        await settle();
        return slow;
      }

      it('reabrir pelo detalhe: a resposta lenta não pinta a nota de feita de novo', async () => {
        const done = noteFixture({ dueDate: TODAY, status: 'DONE', resolution: 'Trocado' });
        const slow = await openDetail(done);
        (document.querySelector('[data-note-toggle-row] [data-note-check]') as HTMLButtonElement).click();
        http.expectOne(`${BASE}/n1/reopen`).flush(noteFixture({ dueDate: TODAY }));
        await settle();
        // O detalhe recarrega o histórico depois de reabrir.
        http.expectOne(`${BASE}/n1/history`).flush([]);
        slow.flush({ content: [done], page: 0, size: 50, total: 1 });
        await settle();
        expect(el.querySelector('[data-note-card]')?.hasAttribute('data-resolved')).toBe(false);
        listRequest().flush({ content: [noteFixture({ dueDate: TODAY })], page: 0, size: 50, total: 1 });
        await flushRefresh();
      });

      it('arquivar pelo detalhe: a resposta lenta não devolve o cartão', async () => {
        const slow = await openDetail(noteFixture({ dueDate: TODAY }));
        (document.querySelector('[data-note-delete]') as HTMLButtonElement).click();
        await settle();
        (document.querySelector('[data-note-confirm-delete]') as HTMLButtonElement).click();
        http.expectOne((r) => r.url === `${BASE}/n1` && r.method === 'DELETE').flush(null);
        await settle();
        slow.flush({ content: [noteFixture({ dueDate: TODAY })], page: 0, size: 50, total: 1 });
        await settle();
        expect(el.querySelectorAll('[data-note-card]')).toHaveLength(0);
        listRequest().flush({ content: [], page: 0, size: 50, total: 0 });
        await flushRefresh();
      });
    });

    it('reabrir pelo "Para hoje" com uma lista lenta em voo: a nota não volta a aparecer feita', async () => {
      const done = noteFixture({ dueDate: TODAY, status: 'DONE', resolution: 'Trocado' });
      fixture.componentInstance.state.items.set([done]);
      fixture.componentInstance.todayState.items.set([done]);
      fixture.componentInstance.load();
      const slow = listRequest();
      await settle();
      (el.querySelector('[data-today-item] input') as HTMLInputElement).click();
      const req = http.expectOne(`${BASE}/n1/status`);
      expect(req.request.body).toEqual({ status: 'OPEN' });
      req.flush(noteFixture({ dueDate: TODAY }));
      await settle();
      // A resposta lenta saiu antes do reabrir: ainda traz a nota feita, e é descartada.
      slow.flush({ content: [done], page: 0, size: 50, total: 1 });
      await settle();
      expect(el.querySelector('[data-note-card]')?.hasAttribute('data-resolved')).toBe(false);
      listRequest().flush({ content: [noteFixture({ dueDate: TODAY })], page: 0, size: 50, total: 1 });
      await settle();
      expect(el.querySelector('[data-note-card]')?.hasAttribute('data-resolved')).toBe(false);
      await flushRefresh();
    });

    it('menu "Priorizar": PATCH da prioridade, e o cartão aparece no grupo "Prioridade"', async () => {
      expect(el.querySelector('[data-notes-priority]')).toBeNull();
      openMenu();
      await settle();
      (el.querySelector('[data-note-menu-item="prioritize"]') as HTMLButtonElement).click();
      const req = http.expectOne(`${BASE}/n1/priority`);
      expect(req.request.body).toEqual({ priority: 'HIGH' });
      req.flush(noteFixture({ dueDate: TODAY, priority: 'HIGH' }));
      listRequest().flush({ content: [noteFixture({ dueDate: TODAY, priority: 'HIGH' })], page: 0, size: 50, total: 1 });
      await settle();
      const group = el.querySelector('[data-notes-priority]') as HTMLElement;
      expect(group.textContent).toContain('Prioridade');
      expect(group.querySelector('[data-note-card] [data-note-flag]')).not.toBeNull();
    });

    it('chip "Arquivadas": lista as arquivadas de todas as datas, com "Desarquivar" em cada uma', async () => {
      const chip = el.querySelector('[data-notes-archived]') as HTMLButtonElement;
      expect(chip.getAttribute('aria-pressed')).toBe('false');
      chip.click();
      await settle();
      const req = listRequest();
      expect(req.request.params.get('archived')).toBe('true');
      expect(req.request.params.has('from')).toBe(false);
      req.flush({ content: [noteFixture({ archivedAt: '2026-12-16T12:00:00Z' })], page: 0, size: 100, total: 1 });
      await settle();
      expect(chip.getAttribute('aria-pressed')).toBe('true');
      expect(el.querySelector('[data-notes-heading]')?.textContent).toContain('Arquivadas');
      const action = el.querySelector('[data-note-card] [data-note-action]') as HTMLButtonElement;
      expect(action.getAttribute('aria-label')).toBe('Desarquivar: Trocar pneu');
      action.click();
      await settle();
      http.expectOne(`${BASE}/n1/unarchive`).flush(noteFixture());
      await settle();
      expect(el.querySelectorAll('[data-note-card]')).toHaveLength(0);
      expect(el.querySelector('[data-note-undo-toast]')?.textContent).toContain('desarquivada');
      await flushRefresh();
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
