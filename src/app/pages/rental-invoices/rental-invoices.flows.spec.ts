import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../services/session.service';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import type { RentalInvoiceItem } from '../../types/rental-invoice.types';
import { InvoiceWrites } from './invoice-writes';
import {
  ADDRESS,
  BEATRIZ,
  CARLOS,
  CPF,
  DEBORA,
  invoicesPage,
  issueData,
  item,
  mark,
  month,
  result,
} from './rental-invoices.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const ONLY_SEES = 'Seu acesso só permite ver as notas. Peça a quem cuida da conta para marcar.';
const NO_CHARGES = 'Seu acesso não inclui as cobranças.';
const CARLOS_ID = '11111111-1111-4111-8111-111111111111';
const ISSUED: RentalInvoiceItem = { ...CARLOS, status: 'ISSUED', mark: mark('17') };
const SKIPPED: RentalInvoiceItem = { ...CARLOS, status: 'NOT_NEEDED', mark: mark('') };
const FEBRUARY = month({
  month: '2027-02',
  items: [item('f1', 'Gustavo Teste')],
  separate: [],
});

describe('Notas do aluguel: o que acontece no caminho', () => {
  const page = invoicesPage();
  const { setup, list, lists, issue, issues, writes, answer, reply, q, id, text, click } = page;
  const { names, openRow, openNote, open, type, search, pickReason, saveCarlos, chipOf } = page;
  const { toasts, said, settle, wide } = page;

  const confirmUndo = (): void =>
    click(
      [...page.host.querySelectorAll<HTMLElement>('app-confirm-dialog button')].find(
        (b) => b.textContent?.trim() === 'Desfazer',
      ),
    );
  function askUndo(row: RentalInvoiceItem): void {
    page.fixture.componentInstance['askUndo'](row);
    page.fixture.detectChanges();
  }
  /** Carlos marcado como "não precisa", com o aviso de desfazer na tela. */
  function skipCarlos(): void {
    setup();
    answer(month());
    open(CARLOS, 'skip');
    pickReason();
    click(id('invoice-save'));
    reply(writes()[0], result(SKIPPED));
    answer(month({ items: [SKIPPED, DEBORA, BEATRIZ] }));
    settle();
  }

  describe('uma marca a caminho termina', () => {
    it('tocar outra linha: o pedido segue e a linha certa muda', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      openRow('Beatriz');
      issue('c3').flush(issueData(BEATRIZ));
      expect(saving.cancelled).toBe(false);
      reply(saving, result(ISSUED));
      expect(chipOf('Carlos')).toBe('Emitida');
      expect(id('invoice-issued')?.textContent).toContain('Nota 14');
      expect(said()).toEqual(['Nota 17 anotada para Carlos']);
      expect(lists()).toHaveLength(1);
    });

    it('trocar de mês: o pedido segue e a resposta não mexe no mês da tela', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      click(q('[data-period-next]'));
      expect(saving.cancelled).toBe(false);
      answer(FEBRUARY);
      reply(saving, result(ISSUED));
      expect(names()).toEqual(['Gustavo']);
      expect(lists()).toHaveLength(0);
      expect(said()).toEqual(['Nota 17 anotada para Carlos em janeiro']);
    });

    it('a falha de uma marca que saiu da tela é avisada, com o motivo', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      click(q('[data-period-next]'));
      answer(FEBRUARY);
      reply(saving, { message: ONLY_SEES }, 403);
      expect(said()).toEqual([
        `Não foi possível salvar a nota de Carlos, de janeiro. ${ONLY_SEES}`,
      ]);
    });

    it('a mesma cobrança não recebe um segundo pedido, e a resposta mostra a nota de verdade', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      open(CARLOS, 'skip');
      pickReason();
      expect(id('invoice-save')?.getAttribute('aria-busy')).toBe('true');
      click(id('invoice-save'));
      expect(writes()).toHaveLength(0);
      reply(saving, result(ISSUED));
      expect(id('invoice-issued')?.textContent).toContain('Nota 17');
      expect(text()).not.toContain('Outra pessoa mudou');
    });

    it('sair da tela não cancela, e a volta não deixa marcar de novo', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      page.fixture.destroy();
      expect(saving.cancelled).toBe(false);
      page.mount();
      answer(month());
      open(CARLOS, 'mark');
      expect(id('invoice-save')?.getAttribute('aria-busy')).toBe('true');
      page.fixture.destroy();
      reply(saving, result(ISSUED));
      expect(said()).toEqual(['Nota 17 anotada para Carlos em janeiro']);
    });

    it('"não precisa" que termina em outro mês diz de quem e de que mês', () => {
      wide();
      setup();
      answer(month());
      open(CARLOS, 'skip');
      pickReason();
      click(id('invoice-save'));
      const [saving] = writes();
      click(q('[data-period-next]'));
      answer(FEBRUARY);
      reply(saving, result(SKIPPED));
      expect(said()).toEqual(['A cobrança de Carlos saiu de A emitir em janeiro']);
    });

    it('a correção que termina em outro mês também', () => {
      wide();
      setup();
      answer(month());
      open(BEATRIZ, 'mark');
      type('invoice-number', '15');
      click(id('invoice-save'));
      const [saving] = writes();
      click(q('[data-period-next]'));
      answer(FEBRUARY);
      reply(saving, result({ ...BEATRIZ, mark: mark('15') }));
      expect(said()).toEqual(['Nota 15 de Beatriz corrigida em janeiro']);
    });

    it('a lista chega com a minha marca antes da resposta: ninguém é acusado', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      page.fixture.componentInstance['load'](true);
      answer(month({ items: [ISSUED, DEBORA, BEATRIZ] }));
      expect(id('invoice-failure')).toBeNull();
      expect(id('invoice-number')).toBeTruthy();
      reply(saving, result(ISSUED));
      expect(id('invoice-done')).toBeTruthy();
      expect(text()).not.toContain('Outra pessoa mudou');
    });

    it('os dados chegam com a minha marca antes da resposta: também não', () => {
      wide();
      setup();
      answer(month());
      openRow('Carlos');
      const reading = issue('c1');
      // Pelos 3 pontos, com os dados ainda carregando.
      page.fixture.componentInstance['noteView']()?.['go']('mark');
      page.fixture.detectChanges();
      type('invoice-number', '17');
      click(id('invoice-save'));
      const [saving] = writes();
      reply(reading, issueData(ISSUED));
      expect(text()).not.toContain('Outra pessoa mudou');
      reply(saving, result(ISSUED));
      expect(id('invoice-done')).toBeTruthy();
    });

    it('a lista mudou durante a marca e ela falhou: a lista é lida de novo', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      page.fixture.componentInstance['load'](true);
      answer(month({ items: [DEBORA, BEATRIZ] }));
      expect(id('invoice-number')).toBeTruthy();
      reply(saving, 'x', 500);
      answer(month({ items: [DEBORA, BEATRIZ] }));
      expect(id('invoice-number')).toBeNull();
      expect(id('invoice-failure')?.textContent).toContain('saiu da lista');
    });
  });

  describe('403: o que o servidor disse, sem "tente de novo"', () => {
    it('na lista: a tela inteira dá lugar ao motivo', () => {
      setup();
      reply(list(), { message: NO_CHARGES }, 403);
      expect(id('invoices-denied')?.textContent).toContain(NO_CHARGES);
      expect(id('invoices-denied')?.querySelector('button')).toBeNull();
      expect(q('app-list-toolbar')).toBeNull();
      expect(q('app-list-kpis')).toBeNull();
      expect(text()).not.toMatch(/tent(e|ar) de novo/i);
    });

    it('um 403 que não é do nosso servidor segue como falha comum', () => {
      setup();
      reply(list(), '<html>Forbidden</html>', 403);
      expect(id('invoices-error')?.textContent).toContain('Tentar de novo');
      expect(text()).not.toContain('html');
    });

    it('ao abrir a nota', () => {
      setup();
      answer(month());
      openRow('Carlos');
      reply(issue('c1'), { message: NO_CHARGES }, 403);
      expect(id('invoice-denied')?.textContent).toContain(NO_CHARGES);
      expect(q('[data-load-retry]')).toBeNull();
    });

    it('ao marcar: a mensagem fica no lugar do botão e a lista é lida de novo', () => {
      setup();
      answer(month());
      reply(saveCarlos(), { message: ONLY_SEES }, 403);
      expect(id('invoice-failure')?.textContent?.trim()).toBe(ONLY_SEES);
      expect(id('invoice-save')).toBeNull();
      answer(month({ canManage: false }));
      expect(id('invoice-failure')?.textContent?.trim()).toBe(ONLY_SEES);
    });

    it('ao desfazer', () => {
      setup();
      answer(month());
      askUndo(BEATRIZ);
      confirmUndo();
      reply(writes()[0], { message: ONLY_SEES }, 403);
      expect(said()).toEqual([ONLY_SEES]);
      expect(lists()).toHaveLength(1);
    });

    it('na planilha, onde a resposta chega como arquivo', async () => {
      setup();
      answer(month());
      click(id('invoices-export'));
      click(id('invoice-export-save'));
      // O leitor de arquivo do jsdom anda no relógio de verdade.
      vi.useRealTimers();
      page.http
        .expectOne((r) => r.url.endsWith('/export'))
        .flush(new Blob([JSON.stringify({ message: NO_CHARGES })]), {
          status: 403,
          statusText: 'Forbidden',
        });
      await vi.waitFor(() => {
        page.fixture.detectChanges();
        expect(id('invoice-export-failed')?.textContent?.trim()).toBe(NO_CHARGES);
      });
      expect(id('invoice-export-save')).toBeNull();
    });
  });

  describe('a recarga em silêncio que falha', () => {
    it('mantém a lista, avisa, e o botão tenta de novo', () => {
      wide();
      setup();
      answer(month());
      reply(saveCarlos(), result(ISSUED));
      reply(list(), 'x', 503);
      expect(chipOf('Carlos')).toBe('Emitida');
      expect(id('invoice-done')).toBeTruthy();
      expect(id('invoices-stale')?.textContent).toContain('Não foi possível atualizar a lista');
      click(id('invoices-stale')?.querySelector('button'));
      answer(month({ items: [ISSUED, DEBORA, BEATRIZ] }));
      expect(id('invoices-stale')).toBeNull();
    });

    it('com "Marcar" aberto, Salvar continua valendo', () => {
      wide();
      setup();
      answer(month());
      open(CARLOS, 'mark');
      page.fixture.componentInstance['load'](true);
      reply(list(), 'x', 503);
      type('invoice-number', '17');
      click(id('invoice-save'));
      expect(writes()).toHaveLength(1);
    });

    it('quem perdeu a permissão com "Marcar" aberto lê o motivo, e nada é enviado', () => {
      wide();
      setup();
      answer(month());
      open(CARLOS, 'mark');
      page.fixture.componentInstance['load'](true);
      answer(month({ canManage: false }));
      expect(id('invoice-save')).toBeNull();
      expect(id('invoice-view-only')?.textContent).toContain('Você só consulta');
      type('invoice-number', '17');
      id('invoice-number')
        ?.closest('form')
        ?.dispatchEvent(new Event('submit', { cancelable: true }));
      expect(writes()).toHaveLength(0);
    });

    it('filtro que não carregou: a lista e os filtros voltam ao que estava', () => {
      setup();
      answer(month());
      page.fixture.componentInstance['applyFilters']({ paid: 'pagas', driverId: '', car: '' });
      page.fixture.detectChanges();
      reply(list(), 'x', 503);
      expect(names()).toHaveLength(3);
      expect(page.fixture.componentInstance['filterCount']()).toBe(0);
      click(id('invoices-stale')?.querySelector('button'));
      const again = list();
      expect(again.request.params.get('paid')).toBe('true');
      reply(again, month({ items: [BEATRIZ] }));
      expect(page.fixture.componentInstance['filterCount']()).toBe(1);
    });
  });

  describe('cada toque abre de novo', () => {
    it('depois de Voltar, "Marcar como emitida" na mesma linha abre o formulário', () => {
      wide();
      setup();
      answer(month());
      open(CARLOS, 'mark');
      click(id('invoice-back'));
      issues().forEach((r) => r.flush(issueData(CARLOS)));
      open(CARLOS, 'mark');
      expect(id('invoice-number')).toBeTruthy();
    });

    it('a linha recém-marcada abre a nota dela', () => {
      wide();
      setup();
      answer(month());
      openNote(CARLOS);
      click(id('invoice-mark'));
      type('invoice-number', '17');
      click(id('invoice-save'));
      reply(writes()[0], result(ISSUED));
      answer(month({ items: [ISSUED, DEBORA, BEATRIZ] }));
      expect(id('invoice-done')).toBeTruthy();
      openRow('Carlos');
      expect(id('invoice-done')).toBeNull();
      reply(issue('c1'), issueData(ISSUED));
      expect(id('invoice-issued')?.textContent).toContain('Nota 17');
    });
  });

  describe('desfazer', () => {
    it('o aviso desfaz a cobrança dele depois de trocar de mês, e diz o mês', () => {
      skipCarlos();
      click(q('[data-period-next]'));
      answer(FEBRUARY);
      toasts()
        .find((n) => n.action)
        ?.action?.run();
      const [undo] = writes();
      expect(undo.request.method).toBe('DELETE');
      expect(undo.request.url).toContain('/c1/mark');
      reply(undo, result(CARLOS));
      expect(names()).toEqual(['Gustavo']);
      expect(said()).toContain('A cobrança de Carlos voltou para A emitir em janeiro');
    });

    it('sair da tela leva o aviso com "Desfazer" embora', () => {
      skipCarlos();
      expect(toasts().some((n) => n.action)).toBe(true);
      page.fixture.destroy();
      expect(toasts().some((n) => n.action)).toBe(false);
    });

    it('falhou: a marca fica, com o aviso e o diálogo fechado', () => {
      setup();
      answer(month());
      askUndo(BEATRIZ);
      confirmUndo();
      reply(writes()[0], 'x', 500);
      expect(said()).toEqual(['Não foi possível desfazer agora. Tente de novo.']);
      expect(chipOf('Beatriz')).toBe('Emitida');
      settle();
      expect(text()).not.toContain('Desfazer a nota 14?');
    });

    it('já desfeita por outra pessoa: avisa e lê a lista de novo', () => {
      setup();
      answer(month());
      askUndo(BEATRIZ);
      confirmUndo();
      reply(writes()[0], { message: 'x', code: 'RENTAL_INVOICE_NOT_MARKED' }, 409);
      expect(said()[0]).toContain('Outra pessoa mudou esta cobrança');
      expect(lists()).toHaveLength(1);
    });

    it('com a marca ainda a caminho, avisa em vez de ficar calado', () => {
      wide();
      setup();
      answer(month());
      saveCarlos();
      askUndo(SKIPPED);
      expect(writes()).toHaveLength(0);
      expect(said()[0]).toContain('ainda está sendo salva');
    });
  });

  describe('busca', () => {
    it.each([
      ['debora', ['Débora']],
      ['OLIVEÍRA', ['Débora']],
      ['tst-2c12', ['Carlos', 'Débora', 'Beatriz']],
      ['argo', ['Carlos', 'Débora', 'Beatriz']],
      ['nota 14', ['Beatriz']],
      ['14', ['Beatriz']],
    ])('"%s" filtra aqui, como o servidor filtraria', (typed, expected) => {
      setup();
      answer(month());
      search(typed);
      expect(names()).toEqual(expected);
      expect(lists()).toHaveLength(0);
    });

    it('as abas contam só o que a busca achou', () => {
      setup();
      answer(month());
      search('beatriz');
      const tab = (name: string) =>
        [...page.host.querySelectorAll('[role="radio"], app-filter-chip-group button')].find((b) =>
          b.textContent?.trim().startsWith(name),
        );
      expect(tab('Todas')?.textContent).toMatch(/1/);
      expect(tab('Emitidas')?.textContent).toMatch(/1/);
      expect(tab('A emitir')?.textContent).not.toMatch(/2/);
    });

    it('nove algarismos seguidos não vão ao endereço, ao armazenamento nem ao servidor', () => {
      setup();
      answer(month());
      const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      for (const typed of ['123.456.789', '123.456.789-0', CPF, '12/345678-9', 'Ana 123 456 789']) {
        search(typed);
        expect(go.mock.calls.at(-1)?.[1]?.queryParams?.['busca'], typed).toBeNull();
      }
      search('TST-2C12');
      expect(go.mock.calls.at(-1)?.[1]?.queryParams?.['busca']).toBe('TST-2C12');
      expect(JSON.stringify({ ...sessionStorage })).not.toMatch(/123.?456/);
      expect(lists()).toHaveLength(0);
    });

    it('um CPF que já veio no endereço sai dele, mesmo com a nota aberta por link', () => {
      const go = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      setup({ busca: '12345678909', nota: CARLOS_ID });
      expect(go.mock.calls.at(-1)?.[1]?.queryParams?.['busca']).toBeNull();
      go.mockRestore();
    });
  });

  describe('filtros', () => {
    it('o botão conta com a busca junto, e aplicar pede ao servidor', () => {
      setup();
      answer(month());
      search('beatriz');
      page.fixture.componentInstance['filtering'].set(true);
      page.fixture.detectChanges();
      expect(q('[data-filter-apply]')?.textContent).toContain('Ver 1 cobrança');
      click(
        [
          ...page.host.querySelectorAll<HTMLElement>(
            'app-invoice-filters button, app-invoice-filters [role="radio"]',
          ),
        ].find((b) => b.textContent?.trim() === 'Pagas'),
      );
      const counting = list();
      expect(counting.request.params.has('q')).toBe(false);
      expect(counting.request.params.get('paid')).toBe('true');
      reply(counting, month({ items: [BEATRIZ, CARLOS] }));
      expect(q('[data-filter-apply]')?.textContent).toContain('Ver 1 cobrança');
      click(q('[data-filter-apply]'));
      settle();
      reply(list(), month({ items: [BEATRIZ, CARLOS] }));
      expect(names()).toEqual(['Beatriz']);
    });
  });

  describe('outra empresa', () => {
    const CARLOS_REF = { chargeId: 'c1', scope: 'CHARGE' } as const;

    it('ida e volta com a marca a caminho: a cobrança segue ocupada até a resposta', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      TestBed.inject(TenantResetRegistry).run();
      page.fixture.detectChanges();
      TestBed.inject(TenantResetRegistry).run();
      page.fixture.detectChanges();
      lists()
        .filter((r) => !r.cancelled)
        .forEach((r) => r.flush(month()));
      page.fixture.detectChanges();
      open(CARLOS, 'mark');
      type('invoice-number', '17');
      click(id('invoice-save'));
      expect(writes()).toHaveLength(0);
      reply(saving, result(ISSUED));
      expect(said()).toEqual([]);
      expect(TestBed.inject(InvoiceWrites).isBusy(CARLOS_REF)).toBe(false);
    });

    it('a resposta de uma sessão que não é mais esta não diz nem muda nada', () => {
      const token = (companyId: string) =>
        `x.${btoa(JSON.stringify({ sub: 'u', companyId, role: 'OWNER' }))}.y`;
      wide();
      setup();
      answer(month());
      const session = TestBed.inject(SessionService);
      session.setToken(token('a'));
      const saving = saveCarlos();
      session.setToken(token('b'));
      reply(saving, result(ISSUED));
      expect(said()).toEqual([]);
      expect(chipOf('Carlos')).not.toBe('Emitida');
      expect(id('invoice-done')).toBeNull();
      expect(TestBed.inject(InvoiceWrites).isBusy(CARLOS_REF)).toBe(false);
    });

    it('a nota, a lista e a planilha somem na hora', () => {
      wide();
      setup();
      answer(month());
      openNote(CARLOS);
      search('carlos');
      page.fixture.componentInstance['exporting'].set(true);
      page.fixture.detectChanges();
      TestBed.inject(TenantResetRegistry).run();
      page.fixture.detectChanges();
      expect(text()).not.toContain(CPF);
      expect(text()).not.toContain('Carlos');
      expect(q('app-invoice-export')).toBeNull();
      expect(q('app-invoice-note')).toBeNull();
      expect(page.fixture.componentInstance['query']()).toBe('');
    });

    it('a resposta de uma marca da empresa anterior não aparece', () => {
      wide();
      setup();
      answer(month());
      const saving = saveCarlos();
      TestBed.inject(TenantResetRegistry).run();
      page.fixture.detectChanges();
      if (!saving.cancelled) reply(saving, result(ISSUED));
      expect(said()).toEqual([]);
      expect(text()).not.toContain('Carlos');
    });
  });

  describe('o motorista da cobrança aberta mudou', () => {
    const MOVED: RentalInvoiceItem = {
      ...CARLOS,
      driver: { id: 'd-new', name: 'Paula Fictícia', maskedDocument: '***.***.***-11' },
    };

    function movedWhileOpen(): void {
      page.fixture.componentInstance['load'](true);
      answer(month({ items: [MOVED, DEBORA, BEATRIZ] }));
      page.fixture.detectChanges();
    }

    it('os dados do antigo somem e os do novo são pedidos', () => {
      wide();
      setup();
      answer(month());
      openNote(CARLOS);
      movedWhileOpen();
      expect(text()).not.toContain(CPF);
      expect(text()).not.toContain(ADDRESS);
      expect(id('invoice-copy-all')).toBeNull();
      expect(id('invoice-failure')?.textContent).toContain('O motorista desta cobrança mudou');
      reply(issue('c1'), issueData(MOVED, { document: '111.111.111-11' }));
      expect(id('invoice-field-document')?.textContent).toContain('111.111.111-11');
      expect(id('invoice-field-driver')?.textContent).toContain('Paula');
    });

    /** Salva a nota aberta e responde com `row`. */
    function saveAs(verb: string, row: RentalInvoiceItem): void {
      type('invoice-number', '15');
      click(id('invoice-save'));
      reply(
        page.http.expectOne((r) => r.method === verb && r.url.endsWith('/issued')),
        result(row),
      );
    }

    it('a correção voltou com outro motorista: os dados do antigo saem, com o aviso', () => {
      wide();
      setup();
      answer(month());
      openNote(BEATRIZ);
      expect(text()).toContain(CPF);
      page.fixture.componentInstance['noteView']()?.['go']('mark');
      page.fixture.detectChanges();
      const moved = { ...BEATRIZ, mark: mark('15'), driver: MOVED.driver };
      saveAs('PATCH', moved);
      expect(text()).not.toContain(CPF);
      expect(id('invoice-failure')?.textContent).toContain('O motorista desta cobrança mudou');
      reply(issue('c3'), issueData(moved, { document: '111.111.111-11' }));
      expect(id('invoice-field-driver')?.textContent).toContain('Paula');
    });

    it('a marca voltou com outro motorista: avisa em vez de festejar', () => {
      wide();
      setup();
      answer(month());
      open(CARLOS, 'mark');
      saveAs('POST', { ...MOVED, status: 'ISSUED', mark: mark('15') });
      expect(id('invoice-done')).toBeNull();
      expect(id('invoice-failure')?.textContent).toContain('O motorista desta cobrança mudou');
    });

    it('só a marca mudou, e o dado que faltava deixa de contar: nenhum aviso', () => {
      wide();
      setup();
      answer(month());
      open(DEBORA, 'mark');
      saveAs('POST', { ...DEBORA, status: 'ISSUED', missing: [], mark: mark('15') });
      expect(id('invoice-done')).toBeTruthy();
      expect(id('invoice-failure')).toBeNull();
    });

    it('a leitura do antigo, ainda a caminho, é cancelada', () => {
      wide();
      setup();
      answer(month());
      openRow('Carlos');
      const late = issue('c1');
      movedWhileOpen();
      expect(late.cancelled).toBe(true);
      expect(issues()).toHaveLength(1);
    });

    it('com "Marcar" aberto, volta para a nota antes de anotar', () => {
      wide();
      setup();
      answer(month());
      open(CARLOS, 'mark');
      movedWhileOpen();
      expect(id('invoice-number')).toBeNull();
      expect(id('invoice-failure')?.textContent).toContain('motorista');
    });

    it('a linha saiu da lista com "Marcar" aberto: volta para a nota, com aviso, e nada é enviado', () => {
      wide();
      setup();
      answer(month());
      openNote(CARLOS);
      click(id('invoice-mark'));
      page.fixture.componentInstance['load'](true);
      answer(month({ items: [DEBORA, BEATRIZ] }));
      expect(id('invoice-number')).toBeNull();
      expect(id('invoice-save')).toBeNull();
      expect(text()).not.toContain(CPF);
      expect(id('invoice-failure')?.textContent).toContain('saiu da lista');
      reply(issue('c1'), issueData(MOVED));
      expect(id('invoice-failure')?.textContent).toContain('O motorista desta cobrança mudou');
      expect(lists()).toHaveLength(0);
    });

    it('o mesmo com "Não precisa" aberto; os dados iguais mantêm o aviso', () => {
      wide();
      setup();
      answer(month());
      open(CARLOS, 'skip');
      page.fixture.componentInstance['load'](true);
      answer(month({ items: [DEBORA, BEATRIZ] }));
      expect(q('input[type="radio"][name*="reason"]')).toBeNull();
      expect(id('invoice-save')).toBeNull();
      reply(issue('c1'), issueData(CARLOS));
      expect(id('invoice-failure')?.textContent).toContain('saiu da lista');
    });

    it('a lista e a nota discordam sempre: cada uma é relida uma vez, e para', () => {
      wide();
      setup();
      answer(month());
      openRow('Carlos');
      let reads = 0;
      let listed = 0;
      for (let i = 0; i < 6; i++) {
        issues().forEach((r) => (reads++, r.flush(issueData(MOVED))));
        page.fixture.detectChanges();
        lists().forEach((r) => (listed++, r.flush(month())));
        page.fixture.detectChanges();
        page.fixture.detectChanges();
      }
      expect({ reads, listed }).toEqual({ reads: 2, listed: 1 });
      expect(id('invoice-failure')?.textContent).toContain('O motorista desta cobrança mudou');
    });

    it('a linha saiu da lista: os dados são lidos de novo', () => {
      wide();
      setup();
      answer(month());
      openNote(CARLOS);
      page.fixture.componentInstance['load'](true);
      answer(month({ items: [DEBORA] }));
      expect(text()).not.toContain(CPF);
      reply(issue('c1'), issueData(MOVED, { document: '111.111.111-11' }));
      expect(q('[data-testid="invoice-panel"] h2')?.textContent).toContain('Paula');
      expect(id('invoice-failure')?.textContent).toContain('motorista');
    });

    it('a nota chegou mais nova do que a linha: o título acompanha e a lista é lida de novo', () => {
      wide();
      setup();
      answer(month());
      openRow('Carlos');
      reply(issue('c1'), issueData(MOVED));
      expect(q('[data-testid="invoice-panel"] h2')?.textContent).toContain('Paula');
      expect(lists()).toHaveLength(1);
    });

    it('nada mudou: a nota fica como está, sem outra leitura', () => {
      wide();
      setup();
      answer(month());
      openNote(CARLOS);
      page.fixture.componentInstance['load'](true);
      answer(month());
      expect(text()).toContain(CPF);
      expect(issues()).toHaveLength(0);
    });
  });

  it.each(['../drivers/abc?x=', 'zz'])(
    'link com um id que não é id (%s): avisa e abre o mês',
    (nota) => {
      setup({ nota });
      expect(issues()).toHaveLength(0);
      expect(said()[0]).toContain('não está nas notas');
      expect(list().request.params.get('month')).toBe('2027-01');
    },
  );

  it('planilha que não dá para ler: avisa e o botão volta', async () => {
    setup();
    answer(month());
    click(id('invoices-export'));
    click(id('invoice-export-save'));
    page.http
      .expectOne((r) => r.url.endsWith('/export'))
      .flush(Object.assign(new Blob(['x']), { text: () => Promise.reject(new Error('x')) }));
    await vi.advanceTimersByTimeAsync(10);
    page.fixture.detectChanges();
    expect(id('invoice-export-failed')?.textContent).toContain('Não foi possível gerar a planilha');
    expect(id('invoice-export-save')?.getAttribute('aria-busy')).toBeNull();
  });
});
