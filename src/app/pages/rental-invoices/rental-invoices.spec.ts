import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { stubMedia } from '../../components/core/bottom-sheet/sheet.testing';
import { NotificationService } from '../../services/notification.service';
import { markFeaturesChanged } from '../../services/features-session';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { RentalInvoiceItem, RentalInvoiceMonth } from '../../types/rental-invoice.types';
import { RentalInvoices } from './rental-invoices';
import {
  ADDRESS,
  BEATRIZ,
  CARLOS,
  CPF,
  DEBORA,
  DEPOSIT,
  issueData,
  item,
  mark,
  month,
} from './rental-invoices.testing';

const API = '/rental-invoices';

describe('Notas do aluguel', () => {
  let fixture: ComponentFixture<RentalInvoices>;
  let http: HttpTestingController;
  let host: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-25T15:00:00Z') });
    sessionStorage.clear();
    localStorage.clear();
    sessionStorage.setItem('features', '["RENTAL_INVOICES","NEW_INTERFACE"]');
    markFeaturesChanged();
  });
  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function setup(query: Record<string, string> = {}): void {
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RentalInvoices);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  const list = () =>
    http.expectOne((r) => r.url.endsWith(API) && r.method === 'GET');
  const issue = (id: string) => http.expectOne((r) => r.url.endsWith(`${API}/${id}/issue-data`));

  function answer(page: RentalInvoiceMonth): void {
    list().flush(page);
    fixture.detectChanges();
  }

  const q = <T extends HTMLElement>(sel: string): T | null => host.querySelector<T>(sel);
  const id = (name: string) => q(`[data-testid="${name}"]`);
  const text = () => (host.textContent ?? '').replace(/\s+/g, ' ');
  function click(el: HTMLElement | null | undefined): void {
    expect(el, 'elemento a clicar').toBeTruthy();
    el?.click();
    fixture.detectChanges();
  }
  function openRow(name: string): void {
    const row = [...host.querySelectorAll<HTMLElement>('[data-invoice-open]')].find((b) =>
      b.textContent?.includes(name),
    );
    click(row);
  }
  function openNote(row: RentalInvoiceItem): void {
    openRow((row.driver.name ?? 'Motorista').split(' ')[0]);
    issue(row.chargeId).flush(issueData(row));
    fixture.detectChanges();
  }
  function type(testId: string, value: string): void {
    const input = id(testId) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  /** O que o jsdom não anima some no tempo da saída da folha. */
  function settle(): void {
    vi.advanceTimersByTime(1500);
    fixture.detectChanges();
  }

  describe('o mês', () => {
    it('pede o mês de hoje e mostra os números do servidor, sem somar nada', () => {
      setup();
      const request = list();
      expect(request.request.params.get('month')).toBe('2027-01');
      expect(id('invoices-info')).toBeNull();
      // De propósito diferente da soma das linhas.
      request.flush(
        month({
          summary: {
            total: 3,
            toIssue: 2,
            toIssueCents: 999900,
            missingData: 1,
            issued: 1,
            notNeeded: 0,
          },
        }),
      );
      fixture.detectChanges();
      settle();
      expect(q('[data-kpi="amount"]')?.textContent).toContain('9.999');
      expect(q('[data-kpi="missing"]')?.textContent).toContain('Débora, sem endereço');
      expect(id('invoices-footer')?.textContent).toContain('3 cobranças em janeiro');
    });

    it('a falha é da tela: o aviso geral do app não entra por cima', () => {
      setup();
      const request = list();
      expect(request.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
      request.flush('x', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(id('invoices-error')?.textContent).toContain('Não foi possível carregar as notas');
      expect(TestBed.inject(NotificationService).notifications()).toEqual([]);
      click(id('invoices-error')?.querySelector('button'));
      answer(month());
      expect(id('invoices-list')).toBeTruthy();
    });

    it('as separadas ficam à parte, com aviso, e só na aba Todas', () => {
      setup();
      answer(month());
      expect(id('invoices-separate')?.textContent).toContain('não entram no valor a emitir');
      expect(id('invoices-separate')?.textContent).toContain('Caução');
      const emitir = [...host.querySelectorAll<HTMLElement>('button, [role="radio"]')].find((b) =>
        /^\s*A emitir\s*2/.test(b.textContent ?? ''),
      );
      click(emitir);
      expect(id('invoices-separate')).toBeNull();
      expect(host.querySelectorAll('[data-invoice-open]').length).toBeLessThan(6);
      expect(text()).not.toContain('Beatriz');
    });

    it('mês antes de janeiro de 2027 ou depois de 2100 no endereço não vai ao servidor', () => {
      setup({ mes: '2026-12' });
      expect(list().request.params.get('month')).toBe('2027-01');
      fixture.detectChanges();
      expect(text()).toContain('começam em janeiro de 2027');
      fixture.destroy();
      TestBed.resetTestingModule();
      setup({ mes: '2101-01' });
      expect(list().request.params.get('month')).toBe('2027-01');
      fixture.detectChanges();
      expect(text()).toContain('Este mês ainda não pode ser aberto');
    });

    it('a recusa do mês pelo servidor aparece em português', () => {
      setup();
      list().flush(
        { message: 'x', code: 'RENTAL_INVOICE_MONTH_TOO_EARLY', fieldErrors: { month: 'As notas começam em 01/2027.' } },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();
      expect(id('invoices-error')?.textContent).toContain('As notas começam em 01/2027.');
    });

    it('trocar de mês cancela a resposta atrasada', () => {
      setup();
      const late = list();
      click(q('[data-period-next]'));
      expect(late.cancelled).toBe(true);
      expect(list().request.params.get('month')).toBe('2027-02');
    });

    it('mês vazio, tudo emitido, busca sem resultado e cobrança sem vencimento', () => {
      setup();
      const zero = { total: 0, toIssue: 0, toIssueCents: 0, missingData: 0, issued: 0, notNeeded: 0 };
      answer(month({ items: [], separate: [], summary: zero, withoutDueDate: 2 }));
      expect(id('invoices-empty')?.textContent).toContain('Nenhuma cobrança em janeiro');
      expect(id('invoices-undated')?.textContent).toContain('2 cobranças abertas');
      fixture.destroy();
      TestBed.resetTestingModule();

      setup();
      const done = { ...zero, total: 10, issued: 9, notNeeded: 1 };
      answer(month({ items: [BEATRIZ], summary: done }));
      expect(id('invoices-resolved')?.textContent).toContain(
        '9 notas marcadas como emitidas e 1 cobrança que não precisa.',
      );
      fixture.destroy();
      TestBed.resetTestingModule();

      setup({ busca: 'Marcos' });
      const request = list();
      expect(request.request.params.get('q')).toBe('Marcos');
      request.flush(month({ items: [] }));
      fixture.detectChanges();
      expect(id('invoices-no-match')?.textContent).toContain('Nada encontrado para “Marcos”');
    });

    it('linha de cobrança excluída, sem aluguel, carro nem motorista, não quebra', () => {
      setup();
      const gone = item('x', null, {
        rentalId: null,
        dueDate: null,
        periodStart: null,
        periodEnd: null,
        driver: { id: null, name: null, maskedDocument: null },
        vehicle: { id: null, name: null, year: null, plate: null, thirdParty: false },
        status: 'ISSUED',
        mark: mark('9'),
        chargeState: 'DELETED',
      });
      answer(month({ items: [gone] }));
      expect(text()).toContain('Motorista excluído');
      expect(text()).toContain('Cobrança excluída');
      expect(text()).not.toContain('null');
      expect(text()).not.toContain('undefined');
    });
  });

  it('marcada em nome de um motorista apagado: a linha fica, sem nome', () => {
    setup();
    const erased = { ...BEATRIZ, driver: { id: null, name: null, maskedDocument: null } };
    answer(month({ items: [erased] }));
    expect(text()).toContain('Motorista excluído');
    openRow('Motorista excluído');
    issue('c3').flush(issueData(erased, { document: null, address: null }));
    fixture.detectChanges();
    expect(id('invoice-issued')?.textContent).toContain('Nota 14');
    expect(id('invoice-field-amount')).toBeTruthy();
    expect(text()).not.toContain('Falta preencher');
    expect(text()).not.toMatch(/null|undefined/);
  });

  describe('permissão', () => {
    it('quem só consulta lê e copia, e não acha como marcar', () => {
      setup();
      answer(month({ canManage: false }));
      expect(host.querySelectorAll('app-actions-menu').length).toBe(0);
      openRow('Carlos');
      issue('c1').flush(issueData(CARLOS, { canManage: false }));
      fixture.detectChanges();
      expect(id('invoice-view-only')?.textContent).toContain('Você só consulta');
      expect(id('invoice-copy-all')).toBeTruthy();
      expect(id('invoice-copy-document')).toBeTruthy();
      expect(id('invoice-mark')).toBeNull();
      expect(id('invoice-skip')).toBeNull();
    });

    it('a chave sai com a página aberta: volta ao Dashboard', () => {
      setup();
      answer(month());
      const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      sessionStorage.setItem('features', '["NEW_INTERFACE"]');
      markFeaturesChanged();
      fixture.detectChanges();
      TestBed.tick();
      expect(go).toHaveBeenCalledWith(['/dashboard']);
    });
  });

  describe('dados pessoais', () => {
    it('só chegam quando a pessoa abre a nota, e somem ao fechar', () => {
      setup();
      answer(month());
      http.expectNone((r) => r.url.includes('issue-data'));
      openNote(CARLOS);
      expect(text()).toContain(CPF);
      expect(text()).toContain(ADDRESS);
      click(id('bottom-sheet-close'));
      settle();
      expect(text()).not.toContain(CPF);
      expect(text()).not.toContain(ADDRESS);
      expect(JSON.stringify(fixture.componentInstance['note']())).toBe('null');
    });

    it('não vão para o endereço, o armazenamento, o console nem os avisos', async () => {
      setup();
      const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const logs = (['log', 'info', 'warn', 'error'] as const).map((k) =>
        vi.spyOn(console, k).mockImplementation(() => undefined),
      );
      answer(month());
      openNote(CARLOS);
      vi.stubGlobal('navigator', { clipboard: undefined });
      click(id('invoice-copy-document'));
      await vi.advanceTimersByTimeAsync(10);
      fixture.detectChanges();
      const toasts = TestBed.inject(NotificationService).notifications();
      expect(toasts.length).toBe(1);
      const everywhere = JSON.stringify([
        go.mock.calls,
        { ...sessionStorage },
        { ...localStorage },
        logs.map((l) => l.mock.calls),
        toasts,
      ]);
      expect(everywhere).toContain('c1');
      expect(everywhere).not.toContain('000.000');
      expect(everywhere).not.toContain('Rua de Teste');
      logs.forEach((l) => l.mockRestore());
    });

    it('trocar de cobrança apaga os dados da anterior e cancela a resposta atrasada', () => {
      setup();
      answer(month());
      openRow('Carlos');
      const late = issue('c1');
      openRow('Beatriz');
      expect(late.cancelled).toBe(true);
      issue('c3').flush(issueData(BEATRIZ, { document: '111.111.111-11' }));
      fixture.detectChanges();
      openRow('Carlos');
      expect(text()).not.toContain('111.111.111-11');
    });

    it('um CPF digitado na busca não entra no endereço', () => {
      setup();
      answer(month());
      const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      fixture.componentInstance['onQuery'](CPF);
      expect(go.mock.calls[0][1]?.queryParams?.['busca']).toBeNull();
    });
  });

  describe('a nota', () => {
    it('falta dado: aviso, o campo sem botão de copiar e o link que conserta', () => {
      setup();
      answer(month());
      openRow('Débora');
      issue('c2').flush(issueData(DEBORA, { address: null }));
      fixture.detectChanges();
      expect(id('invoice-missing')?.textContent).toContain('Falta o endereço de Débora');
      expect(id('invoice-field-address')?.textContent).toContain('Falta preencher');
      expect(id('invoice-copy-address')).toBeNull();
      expect(id('invoice-copy-all')).toBeNull();
      expect(id('invoice-fix')?.getAttribute('href')).toBe('/motoristas/d-c2/editar');
    });

    it.each([
      ['CANCELED', 'cancelada'],
      ['RENEGOTIATED', 'acordo'],
      ['REFUNDED', 'devolvido'],
      ['DISPUTED', 'contestou'],
      ['RELEASED', 'dispensada sem pagamento'],
      ['DELETED', 'excluída'],
    ] as const)('chargeState %s: uma linha clara na nota marcada', (state, words) => {
      setup();
      const row = { ...BEATRIZ, chargeState: state };
      answer(month({ items: [row] }));
      openNote(row);
      expect(id('invoice-charge-state')?.textContent).toContain(words);
      expect(id('invoice-charge-state')?.textContent).toContain('continua anotada');
    });

    it('parcela de acordo: avisa que já existe nota antes de emitir', () => {
      setup();
      const row = item('a1', 'Eduardo Amostra', { kind: 'AGREEMENT', originalNotes: ['17'] });
      answer(month({ items: [], separate: [row], summary: { ...month().summary, total: 0 } }));
      fixture.componentInstance['open'](row, 'mark');
      fixture.detectChanges();
      expect(id('invoice-originals')?.textContent).toContain('Já existe a nota 17');
    });

    it('a caução não pede os dados do motorista: só marca ou dispensa', () => {
      setup();
      answer(month());
      fixture.componentInstance['open'](DEPOSIT);
      fixture.detectChanges();
      http.expectNone((r) => r.url.includes('issue-data'));
      expect(text()).toContain('Confirme com seu contador se a caução leva nota');
      expect(id('invoice-mark')).toBeTruthy();
      expect(id('invoice-skip')).toBeTruthy();
    });

    it('aberta pelo aluguel: a nota diz o mês, com uma leitura só', () => {
      setup({ nota: 'c9' });
      http.expectNone((r) => r.url.endsWith(API));
      issue('c9').flush(issueData(item('c9', 'Carlos Fictício', { competence: '2027-02-02' })));
      fixture.detectChanges();
      expect(list().request.params.get('month')).toBe('2027-02');
      http.expectNone((r) => r.url.includes('issue-data'));
    });

    it('link de uma cobrança que não está nas notas: avisa, fecha e abre o mês', () => {
      setup({ nota: 'zz' });
      issue('zz').flush({ message: 'x' }, { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();
      expect(TestBed.inject(NotificationService).notifications()[0].message).toContain(
        'não está nas notas',
      );
      expect(list().request.params.get('month')).toBe('2027-01');
    });
  });

  describe('marcar', () => {
    function toMark(): void {
      setup();
      answer(month());
      openNote(CARLOS);
      click(id('invoice-mark'));
    }
    const post = () => http.expectOne((r) => r.url.endsWith(`${API}/c1/issued`));

    it('valida antes de enviar e não envia duas vezes', () => {
      toMark();
      click(id('invoice-save'));
      expect(text()).toContain('Preencha o número que está na nota.');
      type('invoice-number', '17a');
      expect(text()).toContain('Use só números.');
      http.expectNone((r) => r.method === 'POST');
      type('invoice-number', '17');
      const form = id('invoice-number')?.closest('form');
      form?.dispatchEvent(new Event('submit', { cancelable: true }));
      form?.dispatchEvent(new Event('submit', { cancelable: true }));
      const request = post();
      expect(request.request.body).toEqual({
        scope: 'CHARGE',
        noteNumber: '17',
        issuedOn: '2027-01-25',
      });
    });

    it('marcada: apaga os dados, atualiza a linha e oferece a próxima', () => {
      toMark();
      type('invoice-number', '17');
      click(id('invoice-save'));
      const issued = { ...CARLOS, status: 'ISSUED' as const, mark: mark('17') };
      const summary = { ...month().summary, toIssue: 1, toIssueCents: 59000, issued: 2 };
      post().flush({
        month: '2027-01',
        item: issued,
        summary,
        next: { chargeId: 'c2', driverName: 'Débora Teste', amountCents: 59000 },
      });
      fixture.detectChanges();
      expect(id('invoice-done')?.textContent).toContain('Nota 17 anotada');
      expect(id('invoice-done')?.textContent).toContain('Falta 1 em janeiro.');
      expect(fixture.componentInstance['noteView']()?.['data']()).toBeNull();
      list().flush(month({ items: [issued, DEBORA, BEATRIZ], summary }));
      fixture.detectChanges();
      expect(id('invoice-done')).toBeTruthy();
      click(id('invoice-next'));
      expect(issue('c2')).toBeTruthy();
    });

    it('no computador a nota fica ao lado da lista, e a marcada não volta sozinha para os dados', () => {
      stubMedia('min-width: 90rem', 'min-width: 80rem', 'min-width: 64rem');
      toMark();
      expect(host.querySelector('app-bottom-sheet')).toBeNull();
      expect(host.querySelector('[data-row][aria-current="true"]')?.textContent).toContain('Carlos');
      type('invoice-number', '17');
      click(id('invoice-save'));
      const issued = { ...CARLOS, status: 'ISSUED' as const, mark: mark('17') };
      post().flush({ month: '2027-01', item: issued, summary: month().summary, next: null });
      fixture.detectChanges();
      list().flush(month({ items: [issued, DEBORA, BEATRIZ] }));
      fixture.detectChanges();
      settle();
      http.expectNone((r) => r.url.includes('issue-data'));
      expect(id('invoice-done')?.textContent).toContain('Nota 17 anotada');
      expect(id('invoices-info')).toBeNull();
    });

    it('409 número já usado: no campo, com o que o servidor disse, e os campos ficam', () => {
      toMark();
      type('invoice-number', '14');
      click(id('invoice-save'));
      post().flush(
        {
          message: 'A nota 14 já está na cobrança de Beatriz Modelo.',
          code: 'RENTAL_INVOICE_NUMBER_USED',
          fieldErrors: { noteNumber: 'A nota 14 já está na cobrança de Beatriz Modelo.' },
        },
        { status: 409, statusText: 'Conflict' },
      );
      fixture.detectChanges();
      const input = id('invoice-number') as HTMLInputElement;
      expect(input.value).toBe('14');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(text()).toContain('A nota 14 já está na cobrança de Beatriz Modelo.');
      expect(id('invoice-failure')).toBeNull();
    });

    it('400 da data: no campo da data', () => {
      toMark();
      type('invoice-number', '17');
      click(id('invoice-save'));
      post().flush(
        { message: 'x', code: 'RENTAL_INVOICE_DATE_INVALID', fieldErrors: { issuedOn: 'A data é antes do aluguel.' } },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();
      expect(text()).toContain('A data é antes do aluguel.');
    });

    it('409 mudou: avisa, recarrega a lista e volta para a nota', () => {
      toMark();
      type('invoice-number', '17');
      click(id('invoice-save'));
      post().flush(
        { message: 'x', code: 'RENTAL_INVOICE_CHANGED' },
        { status: 409, statusText: 'Conflict' },
      );
      fixture.detectChanges();
      expect(id('invoice-failure')?.textContent).toContain('Outra pessoa mudou');
      expect(TestBed.inject(NotificationService).notifications()).toHaveLength(0);
      expect(id('invoice-number')).toBeNull();
      list().flush(month({ items: [{ ...CARLOS, status: 'ISSUED', mark: mark('20') }] }));
      fixture.detectChanges();
      expect(id('invoice-issued')?.textContent).toContain('Nota 20');
    });

    it('409 ocupado e queda da rede: pede para tentar de novo com os campos no lugar', () => {
      toMark();
      type('invoice-number', '17');
      click(id('invoice-save'));
      post().flush(
        { message: 'x', code: 'RENTAL_INVOICE_BUSY' },
        { status: 409, statusText: 'Conflict' },
      );
      fixture.detectChanges();
      expect(id('invoice-failure')?.textContent).toContain('tente de novo');
      expect((id('invoice-number') as HTMLInputElement).value).toBe('17');
      click(id('invoice-save'));
      post().flush('x', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(id('invoice-failure')?.textContent).toContain('Não foi possível salvar agora');
    });

    it('corrigir abre com o número e a data anotados e usa PATCH', () => {
      setup();
      answer(month());
      fixture.componentInstance['open'](BEATRIZ, 'mark');
      fixture.detectChanges();
      expect((id('invoice-number') as HTMLInputElement).value).toBe('14');
      type('invoice-number', '15');
      click(id('invoice-save'));
      const request = http.expectOne((r) => r.url.endsWith(`${API}/c3/issued`));
      expect(request.request.method).toBe('PATCH');
      expect(request.request.body.issuedOn).toBe('2027-01-12');
    });
  });

  describe('não precisa e desfazer', () => {
    it('não precisa: pede o motivo, "Outro" pede o texto, e o aviso desfaz', () => {
      setup();
      answer(month());
      fixture.componentInstance['open'](CARLOS, 'skip');
      fixture.detectChanges();
      click(id('invoice-save'));
      expect(text()).toContain('Escolha o motivo.');
      const other = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')].at(-1);
      click(other);
      other?.dispatchEvent(new Event('change', { bubbles: true }));
      fixture.detectChanges();
      click(id('invoice-save'));
      expect(text()).toContain('Escreva o motivo.');
      type('invoice-reason-text', 'Nota emitida em papel');
      click(id('invoice-save'));
      const request = http.expectOne((r) => r.url.endsWith(`${API}/c1/not-needed`));
      expect(request.request.body).toEqual({
        scope: 'CHARGE',
        reasonCode: 'OTHER',
        reasonText: 'Nota emitida em papel',
      });
      const row: RentalInvoiceItem = { ...CARLOS, status: 'NOT_NEEDED', mark: mark('') };
      request.flush({ month: '2027-01', item: row, summary: month().summary, next: null });
      list().flush(month({ items: [row] }));
      settle();
      const toast = TestBed.inject(NotificationService)
        .notifications()
        .find((n) => n.message === 'Saiu de A emitir');
      toast?.action?.run();
      expect(
        http.expectOne((r) => r.method === 'DELETE' && r.url.endsWith(`${API}/c1/mark`)),
      ).toBeTruthy();
    });

    it('desfazer uma nota pede confirmação e tira a linha que saiu do mês', () => {
      setup();
      answer(month());
      fixture.componentInstance['askUndo'](BEATRIZ);
      fixture.detectChanges();
      expect(text()).toContain('Desfazer a nota 14?');
      expect(text()).toContain('Isto não cancela a nota no site do governo.');
      http.expectNone((r) => r.method === 'DELETE');
      fixture.componentInstance['confirmUndo']();
      http
        .expectOne((r) => r.method === 'DELETE')
        .flush({ month: '2027-01', item: null, summary: month().summary, next: null });
      fixture.detectChanges();
      expect([...host.querySelectorAll('[data-invoice-open]')].map((b) => b.textContent)).not.toEqual(
        expect.arrayContaining([expect.stringContaining('Beatriz')]),
      );
    });
  });

  describe('planilha', () => {
    it('baixa pela chamada autenticada, conta as linhas e esquece o arquivo ao fechar', async () => {
      setup();
      answer(month());
      const make = vi.fn((_blob: Blob) => 'blob:x');
      Object.assign(URL, { createObjectURL: make, revokeObjectURL: vi.fn() });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      click(id('invoices-export'));
      click(id('invoice-export-save'));
      const request = http.expectOne((r) => r.url.endsWith(`${API}/export`));
      expect(request.request.params.get('scope')).toBe('ALL');
      expect(request.request.responseType).toBe('blob');
      const csv = '\ufeff"a";"b"\r\n"1";"x\r\ny"\r\n"2";"z"\r\n';
      // O jsdom não tem `Blob.text`.
      request.flush(Object.assign(new Blob([csv]), { text: () => Promise.resolve(csv) }));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(id('invoice-export-done')).toBeTruthy();
      });
      expect(id('invoice-export-done')?.textContent).toContain('notas-2027-01.csv');
      expect(id('invoice-export-done')?.textContent).toContain('2 linhas');
      expect(make).toHaveBeenCalledTimes(1);
    });
  });
});
