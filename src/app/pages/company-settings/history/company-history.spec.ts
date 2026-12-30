import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openListPage } from '../../../components/lists/list-page.testing';
import { CompanyHistoryService } from '../../../services/company-history.service';
import { CompanyMembersService } from '../../../services/company-members.service';
import { IMPERSONATION_STATE_KEY } from '../../../services/impersonation.context';
import { everyTestAsOwner, signInStaff } from '../../../services/staff-access.testing';
import type { CompanyHistoryQuery } from '../../../types/company-history.types';
import { DockStore } from '../../../components/core/dock/dock.store';
import { CompanyHistory } from './company-history';
import { ANA, EMPTY, RENTAL, page } from './history.testing';

everyTestAsOwner();

const flat = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const failure = (status: number) => throwError(() => new HttpErrorResponse({ status }));

async function open(url = '/lista', answer: unknown = of(page()), newLook = true) {
  const list = vi.fn((_query: CompanyHistoryQuery): unknown => answer);
  const opened = await openListPage(
    CompanyHistory,
    url,
    [
      { provide: CompanyHistoryService, useValue: { list } },
      { provide: CompanyMembersService, useValue: { members: signal([]) } },
    ],
    newLook,
  );
  const person = () => opened.el.querySelector<HTMLSelectElement>('[data-history-person] select')!;
  return { ...opened, list, person, last: () => list.mock.lastCall![0] };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T15:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  sessionStorage.removeItem(IMPERSONATION_STATE_KEY);
  TestBed.resetTestingModule();
});

describe('company history, the page', () => {
  it('opens in this month, by day, with who did it and what changed', async () => {
    const { el, kpi, tab, last } = await open();
    expect(last()).toMatchObject({ from: '2026-12-01', to: '2026-12-22', page: 0, size: 20 });
    expect([...el.querySelectorAll('li[data-group]')].map(flat)).toEqual([
      'Hoje, 22 de dezembro',
      'Ontem, 21 de dezembro',
      '20 de dezembro',
    ]);
    const cards = [...el.querySelectorAll('[data-card]')].map(flat);
    expect(cards[0]).toMatch(/Ana Paula deu baixa.*600,00.*Anderson Exemplo, TST-2C12/);
    expect(cards[0]).toContain('Dinheiro');
    expect(cards[1]).toContain('De R$ 650,00 para R$ 600,00');
    expect(cards[2]).toContain('Suporte MyCarsHub mudou o motorista');
    expect(cards[2]).toContain('CPF: alterado e mais 1');
    expect(cards[3]).toContain('Automático, às 06h00');
    expect(cards.join()).not.toContain('null');
    expect(flat(kpi('total'))).toMatch(/42.*De 3 pessoas/);
    expect(flat(tab('Dinheiro'))).toContain('23');
    expect(flat(el.querySelector('[data-history-start]'))).toBe(
      'O histórico começa em 20/12/2026.',
    );
    expect(el.querySelectorAll('[data-kpi]')).toHaveLength(4);
    expect(el.querySelector('a a, a button, button a, button button')).toBeNull();
    expect(el.textContent).not.toMatch(/[·•]/);
  });

  it('the tabs of Membros are links, with this page as the current one', async () => {
    const { el } = await open();
    const links = [...el.querySelectorAll('[data-people-tabs] a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/configuracoes/membros',
      '/configuracoes/membros/atividade',
    ]);
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page']);
  });

  it('invites like the Pessoas tab: the same button at the top and in the bar, and it opens there', async () => {
    const { el, router, settle } = await open();
    const top = el.querySelector<HTMLElement>('header app-list-create')!;
    expect(top.querySelector('button')?.getAttribute('aria-label')).toBe('Convidar pessoa');
    const dock = TestBed.inject(DockStore);
    expect(dock.offer()?.label()).toBe('Convidar pessoa');
    expect(dock.offer()?.icon?.()).toBe('plus');
    dock.offer()?.run();
    await settle();
    expect(router.url).toBe('/configuracoes/membros?convidar=pessoa');
  });

  it('who may not invite has no button, at the top or in the bar', async () => {
    signInStaff(null);
    const { el } = await open();
    expect(el.querySelector('app-list-create')).toBeNull();
    expect(TestBed.inject(DockStore).offer()).toBeNull();
  });

  it('the shares are rings with few actions too, as in the Pessoas tab', async () => {
    const summary = { total: 4, people: 1, money: 1, records: 3, deletions: 0 };
    const { el, kpi } = await open('/lista', of(page({ summary })));
    expect(flat(kpi('money').querySelector('[data-kpi-ring]'))).toBe('25%');
    expect(el.querySelector('[data-kpi-blocks]')).toBeNull();
  });

  it('person, period and tab come from the address', async () => {
    const { last, person } = await open(
      `/lista?de=2026-11-01&ate=2026-11-30&pessoa=${ANA}&tipo=dinheiro`,
    );
    expect(last()).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
      personId: ANA,
      type: 'MONEY',
    });
    expect(person().value).toBe(ANA);
  });

  it('a period the server refuses falls back to this month', async () => {
    const { last } = await open('/lista?de=2020-01-01&ate=2026-12-22&pessoa=qualquer');
    expect(last()).toMatchObject({ from: '2026-12-01', to: '2026-12-22', personId: undefined });
  });

  it('support and automatic are choices of the same filter', async () => {
    const { el, person, last, settle, router } = await open();
    expect([...person().options].map(flat)).toEqual([
      'Pessoa: todas',
      'Ana Paula Exemplo',
      'Suporte MyCarsHub',
      'Automático',
    ]);
    person().value = 'suporte';
    person().dispatchEvent(new Event('change'));
    await settle();
    expect(last()).toMatchObject({ who: 'SUPPORT', personId: undefined });
    expect(flat(el.querySelector('[data-history-person] [data-pill-text]'))).toBe(
      'Suporte MyCarsHub',
    );
    expect(router.url).toContain('pessoa=suporte');
  });

  it('whoever did nothing in the period stays chosen in the filter', async () => {
    const other = '99999999-2222-4333-8444-555555555555';
    const { person } = await open(`/lista?pessoa=${other}`);
    expect(person().value).toBe(other);
    expect(flat(person().selectedOptions[0])).toBe('Pessoa escolhida');
  });

  it('a tab asks the server, and the counts of the others stay', async () => {
    const { tab, last, settle, router } = await open();
    tab('Exclusões').click();
    await settle();
    expect(last().type).toBe('DELETION');
    expect(router.url).toContain('tipo=exclusoes');
    expect(flat(tab('Cadastros'))).toContain('17');
  });

  it('the search is sent, and never written in the address', async () => {
    const { el, last, settle, router } = await open();
    const box = el.querySelector<HTMLInputElement>('#history-search')!;
    box.value = 'Anderson';
    box.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(last().q).toBe('Anderson'));
    await settle();
    expect(router.url).not.toContain('Anderson');
  });

  describe('the search box is of who is typing', () => {
    async function typing() {
      const opened = await open('/lista?tipo=dinheiro');
      const box = opened.el.querySelector<HTMLInputElement>('#history-search')!;
      const type = async (text: string) => {
        box.value = text;
        box.dispatchEvent(new Event('input'));
        await opened.settle();
      };
      const clear = async () => {
        const buttons = [...opened.el.querySelectorAll('button')];
        buttons.find((button) => flat(button) === 'Limpar filtros')!.click();
        await opened.settle();
      };
      return { ...opened, box, type, clear };
    }

    it('keeps the space at the end after a pause, so the next word is not glued', async () => {
      const { box, type, last, settle } = await typing();
      await type('joao ');
      await vi.waitFor(() => expect(last().q).toBe('joao'));
      await settle();
      expect(box.value).toBe('joao ');
      await type(`${box.value}silva`);
      await vi.waitFor(() => expect(last().q).toBe('joao silva'));
    });

    it('back to one letter, the search ends and the letter stays', async () => {
      const { box, type, last, settle } = await typing();
      await type('jo');
      await vi.waitFor(() => expect(last().q).toBe('jo'));
      await type('j');
      await vi.waitFor(() => expect(last().q).toBeUndefined());
      await settle();
      expect(box.value).toBe('j');
    });

    it('"Limpar filtros" empties the box, even with one letter, and drops a search on its way', async () => {
      const { box, type, clear, last, list } = await typing();
      await type('j');
      await clear();
      expect(box.value).toBe('');
      await type('jo');
      await vi.waitFor(() => expect(last().q).toBe('jo'));
      await type('joao');
      await clear();
      const calls = list.mock.calls.length;
      await new Promise((done) => setTimeout(done, 400));
      expect(box.value).toBe('');
      expect(list.mock.calls).toHaveLength(calls);
      expect(last().q).toBeUndefined();
    });
  });

  it('the period only counts on the button of the sheet', async () => {
    const { el, list, last, settle } = await open();
    el.querySelector<HTMLButtonElement>('[data-history-period]')!.click();
    await settle();
    const sheet = document.querySelector<HTMLElement>('app-bottom-sheet')!;
    [...sheet.querySelectorAll('button')].find((b) => flat(b).includes('Mês passado'))!.click();
    await settle();
    expect(list).toHaveBeenCalledTimes(1);
    sheet.querySelector<HTMLButtonElement>('[data-history-period-apply]')!.click();
    await settle();
    expect(last()).toMatchObject({ from: '2026-11-01', to: '2026-11-30', page: 0 });
  });

  it('goes to the next page of the server', async () => {
    const { el, last, settle } = await open('/lista', of(page({ total: 42 })));
    el.querySelector<HTMLButtonElement>('[data-pager] button:last-of-type')!.click();
    await settle();
    expect(last().page).toBe(1);
  });

  it('a row opens the whole act, with the way to its record', async () => {
    const { el, settle } = await open();
    el.querySelectorAll<HTMLElement>('[data-card] [data-history-open]')[1].click();
    await settle();
    const facts = flat(document.querySelector('[data-history-facts]'));
    expect(facts).toMatch(/Quem fez ?Ana Paula Exemplo ?Perfil ?Financeiro/);
    expect(facts).toMatch(/Quando ?22\/12\/2026, às 10h09/);
    expect(facts).toMatch(/Antes ?R\$ 650,00 ?Depois ?R\$ 600,00/);
    const link = document.querySelector('[data-history-record]')!;
    expect(link.getAttribute('href')).toBe(`/alugueis/${RENTAL}`);
    expect(flat(link)).toBe('Abrir a cobrança');
  });

  it('a record that is gone keeps its name, without a link, and lists every change', async () => {
    const { el, settle } = await open();
    el.querySelectorAll<HTMLElement>('[data-card] [data-history-open]')[2].click();
    await settle();
    expect(flat(document.querySelector('[data-history-label]'))).toBe('Beatriz Modelo');
    expect(document.querySelector('[data-history-record]')).toBeNull();
    expect([...document.querySelectorAll('[data-history-change]')].map(flat)).toEqual([
      'CPF alterado',
      'Telefone (11) 90000-0000',
    ]);
    expect(flat(document.querySelector('[data-history-facts]'))).not.toContain('Perfil');
  });
});

describe('company history, the states', () => {
  it('loading: says so, without numbers that did not come', async () => {
    const { el, kpi } = await open('/lista', NEVER);
    expect(el.querySelector('[data-loading]')).not.toBeNull();
    expect(flat(kpi('total'))).not.toMatch(/\d/);
    expect(el.querySelector('[data-history-start]')).toBeNull();
  });

  it('empty: names the month and says what will come, without tabs', async () => {
    const { el } = await open('/lista', of(EMPTY));
    expect(flat(el.querySelector('[data-empty]'))).toContain('Nenhuma ação em dezembro');
    expect(el.querySelector('app-filter-chip-group')).toBeNull();
    expect(el.querySelector('[data-history-start]')).toBeNull();
    expect(el.querySelectorAll('[data-kpi]')).toHaveLength(4);
  });

  it('nothing with the filter: one touch clears it', async () => {
    const { el, last, settle } = await open(
      '/lista?tipo=exclusoes',
      of(page({ content: [], total: 0 })),
    );
    expect(flat(el.querySelector('[data-empty]'))).toContain('Nenhuma ação com esses filtros.');
    el.querySelector<HTMLButtonElement>('[data-list-way-out]')!.click();
    await settle();
    expect(last().type).toBeUndefined();
  });

  it('error: no cards, no old rows, and it tries again', async () => {
    const { el, list, settle } = await open('/lista', failure(0));
    expect(flat(el.querySelector('[data-error]'))).toContain('A atividade não abriu');
    expect(flat(el.querySelector('[data-error]'))).toContain('Nada foi perdido.');
    expect(el.querySelector('[data-kpi]')).toBeNull();
    list.mockReturnValue(of(page()));
    el.querySelector<HTMLButtonElement>('[data-list-way-out]')!.click();
    await settle();
    expect(el.querySelectorAll('[data-card]')).toHaveLength(4);
  });

  it('refused by the server: says who can, and offers nothing to try', async () => {
    const { el } = await open('/lista', failure(403));
    expect(el.textContent).toContain('só para o dono e os gerenciadores');
    expect(el.querySelector('[data-error], app-data-list')).toBeNull();
    // An invite button above "only the owner and the managers" would contradict it.
    expect(el.querySelector('app-list-create')).toBeNull();
    expect(TestBed.inject(DockStore).offer()).toBeNull();
  });

  it('the look of before keeps its header, without the line of the new one', async () => {
    const line = 'Quem fez o que nesta empresa.';
    expect((await open()).el.textContent).toContain(line);
    TestBed.resetTestingModule();
    const { el } = await open('/lista', of(page()), false);
    expect(el.textContent).not.toContain(line);
    expect(el.querySelector('app-list-create')).toBeNull();
  });

  it('a support session does not even ask', async () => {
    sessionStorage.setItem(IMPERSONATION_STATE_KEY, '{}');
    const { el, list } = await open();
    expect(list).not.toHaveBeenCalled();
    expect(el.querySelector('[data-people-tabs]')).toBeNull();
  });
});
