import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, map } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { DockStore } from '../../../components/core/dock/dock.store';
import { SessionService } from '../../../services/session.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { DriverEarnings } from '../driver-earnings';
import { DriverExpenses } from '../driver-expenses';
import { DriverFinanceClock } from '../driver-finance.clock';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from '../driver-finance.source';
import { FakeFinanceSource, TODAY, expense, income } from '../driver-finance.testing';
import type { LedgerItem } from '../driver-finance.types';

class Source extends FakeFinanceSource {
  readonly reads: Subject<LedgerItem[]>[] = [];
  slow = false;
  override list(...args: Parameters<FakeFinanceSource['list']>): Observable<LedgerItem[]> {
    if (!this.slow) return super.list(...args);
    this.listCalls.push(args[0]);
    const answer = new Subject<LedgerItem[]>();
    this.reads.push(answer);
    return answer;
  }
}

describe('Ganhos e Custos no visual novo', () => {
  let source: Source;
  let fixture: ComponentFixture<unknown>;

  const q = <E extends HTMLElement>(sel: string) => document.body.querySelector<E>(sel);
  const text = (el: Element | null | undefined) =>
    (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const page = () => text(document.body);
  const rows = () => [...document.body.querySelectorAll('app-money-records li')];
  const kpi = (key: string) => text(q(`[data-kpi="${key}"]`));
  const press = (el: HTMLElement | null | undefined) => {
    el!.click();
    fixture.detectChanges();
  };
  const button = (label: string) =>
    [...document.body.querySelectorAll('button')].find((b) => text(b) === label);
  const tab = (label: string) =>
    [...document.body.querySelectorAll<HTMLElement>('[role="radio"]')].find((b) =>
      text(b).startsWith(label),
    );
  const pick = (sel: string, value: string) => {
    const select = q<HTMLSelectElement>(sel)!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  function launch(value: string, opener = '[data-action="new"]'): void {
    press(q(opener));
    const amount = q<HTMLInputElement>('[data-entry] [data-amount-box]')!;
    amount.value = value;
    amount.dispatchEvent(new Event('input'));
    press(q('[data-action="save"]'));
  }

  function mount(component: Type<unknown>, today = () => TODAY): void {
    TestBed.configureTestingModule({
      imports: [component],
      providers: [
        provideRouter([]),
        provideUiNextOn(),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: today },
      ],
    });
    fixture = TestBed.createComponent(component);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    source = new Source();
  });

  it('lê o mês atual, uma vez, e só o que é da tela', () => {
    source.items = [income()];
    mount(DriverEarnings);
    expect(source.listCalls).toEqual([{ from: '2026-10-01', to: '2026-10-31', type: 'INCOME' }]);
    expect(source.dashboardCalls).toEqual([{ from: '2026-10-01', to: '2026-10-31' }]);
  });

  it('os números são os do servidor, mesmo quando a lista diz outra coisa', () => {
    source.items = [income()];
    const dashboard = source.dashboard.bind(source);
    source.dashboard = (from, to) =>
      dashboard(from, to).pipe(
        map((d) => ({ ...d, totals: { ...d.totals, incomeCents: 412000 } })),
      );
    mount(DriverEarnings);
    expect(kpi('period')).toContain('4.120');
    expect(kpi('period')).toContain('Em outubro');
  });

  it('sem os números do período: traço nos cartões, a lista fica e dá para tentar de novo', () => {
    source.items = [income()];
    const dashboard = source.dashboard.bind(source);
    source.dashboard = () => new Observable((o) => o.error(new Error('x')));
    mount(DriverEarnings);
    expect(rows()).toHaveLength(1);
    expect(kpi('today')).toContain('—');
    expect(kpi('today')).not.toContain('0,00');
    expect(q('[data-numbers-failed]')).not.toBeNull();
    source.dashboard = dashboard;
    press(q('[data-numbers-failed] button'));
    expect(q('[data-numbers-failed]')).toBeNull();
    expect(kpi('today')).toContain('186');
  });

  it('primeiro uso: só o convite; o + da barra abre o mesmo lançamento', () => {
    mount(DriverEarnings);
    expect(text(q('[data-state="empty"]'))).toContain('Você ainda não lançou nenhum ganho.');
    expect(q('[data-action="first"]')).not.toBeNull();
    expect(q('[data-action="new"]')).toBeNull();
    expect(q('app-list-kpis')).toBeNull();
    TestBed.inject(DockStore).offer()!.run();
    fixture.detectChanges();
    expect(q('[data-entry]')).not.toBeNull();
  });

  it('com a barra de baixo na tela, só o + dela é laranja', () => {
    source.items = [income()];
    mount(DriverEarnings);
    TestBed.inject(DockStore).visible.set(true);
    fixture.detectChanges();
    expect(q('[data-action="new"]')).toBeNull();
  });

  it('nada neste período, mas já lançou antes: a lista vazia não é o primeiro uso', () => {
    source.items = [income({ date: '2026-09-25' })];
    mount(DriverEarnings);
    expect(q('[data-action="first"]')).toBeNull();
    expect(page()).toContain('Nenhum lançamento neste período.');
    pick('[data-period]', 'monthPast');
    expect(source.listCalls.at(-1)).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
      type: 'INCOME',
    });
    expect(rows()).toHaveLength(1);
  });

  it('falha na leitura: avisa e tenta de novo', () => {
    source.mode = 'error';
    source.items = [income()];
    mount(DriverEarnings);
    expect(page()).toContain('Não foi possível carregar seus ganhos.');
    source.mode = 'ok';
    press(button('Tentar de novo'));
    expect(rows()).toHaveLength(1);
  });

  it('salvou, e a releitura falhou: a lista fica, com aviso e um jeito de tentar de novo', () => {
    source.items = [income()];
    mount(DriverEarnings);
    source.slow = true;
    launch('50,00');
    source.reads[0].error(new Error('x'));
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);
    expect(kpi('today')).toContain('186');
    expect(q('[data-stale]')).not.toBeNull();
    source.slow = false;
    press(q('[data-stale] button'));
    expect(q('[data-stale]')).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it('o primeiro lançamento salvou e a releitura falhou: não volta a dizer que nunca lançou', () => {
    mount(DriverEarnings);
    source.slow = true;
    launch('50,00', '[data-action="first"]');
    source.reads[0].error(new Error('x'));
    fixture.detectChanges();
    expect(page()).not.toContain('Você ainda não lançou');
    expect(q('[data-stale]')).not.toBeNull();
  });

  it('a aba escolhida não existe no período novo: volta para Todos', () => {
    source.items = [
      expense({ category: 'FINE' }),
      expense({ id: 'c2', date: '2026-09-10' }),
      expense({ id: 'c3', date: '2026-09-11' }),
    ];
    mount(DriverExpenses);
    press(tab('Multa'));
    expect(rows()).toHaveLength(1);
    pick('[data-period]', 'monthPast');
    expect(rows()).toHaveLength(2);
    expect(text(q('[role="radio"][aria-checked="true"]'))).toBe('Todos 2');
  });

  it('a aba de sempre fica escolhida, mesmo sem nada no período novo', () => {
    source.items = [expense(), expense({ id: 'c2', category: 'FOOD', date: '2026-09-10' })];
    mount(DriverExpenses);
    press(tab('Combustível'));
    pick('[data-period]', 'monthPast');
    expect(rows()).toHaveLength(0);
    expect(text(q('[role="radio"][aria-checked="true"]'))).toBe('Combustível 0');
  });

  it('as categorias sem nada ficam depois das usadas', () => {
    source.items = [expense({ category: 'FOOD' }), expense({ id: 'c2', category: 'FINE' })];
    mount(DriverExpenses);
    const tabs = [...document.body.querySelectorAll('[role="radio"]')].map((t) => text(t));
    expect(tabs[0]).toBe('Todos 2');
    const counts = tabs.slice(1).map((t) => Number(t.split(' ').at(-1)));
    expect(counts.slice(0, 2)).toEqual([1, 1]);
    expect(counts.slice(2).every((n) => n === 0)).toBe(true);
  });

  it('trocar de período volta para a primeira página', () => {
    const many = (date: string, tag: string) =>
      Array.from({ length: 17 }, (_, i) => income({ id: `${tag}${i}`, date, amount: 1000 + i }));
    source.items = [...many(TODAY, 'a'), ...many('2026-09-10', 'b')];
    mount(DriverEarnings);
    press(button('Próxima'));
    expect(page()).toMatch(/9.{1,3}16 de 17/);
    pick('[data-period]', 'monthPast');
    expect(page()).toMatch(/1.{1,3}8 de 17/);
  });

  it('sem os números do servidor, o último km sai da lista', () => {
    source.items = [
      expense({ id: 'c1', date: '2026-10-02', odometerKm: 48100 }),
      expense({ id: 'c2', date: '2026-10-09', odometerKm: 48900 }),
      expense({ id: 'c3', date: '2026-10-10', odometerKm: null }),
    ];
    source.dashboard = () => new Observable((o) => o.error(new Error('x')));
    mount(DriverExpenses);
    press(q('[data-action="new"]'));
    expect(page()).toContain('Último registro: 48.900 km.');
  });

  it('virou o dia: a próxima cobrança do aluguel é lida de novo', () => {
    let today = TODAY;
    source.items = [income()];
    let reads = 0;
    const context = source.context.bind(source);
    source.context = () => {
      reads++;
      return context();
    };
    mount(DriverEarnings, () => today);
    expect(reads).toBe(1);
    today = '2026-10-11';
    fixture.debugElement
      .query((e) => e.name === 'app-money-page')
      .injector.get(DriverFinanceClock)
      .refresh();
    fixture.detectChanges();
    expect(reads).toBe(2);
  });

  it('trocar de período: a resposta do período anterior não entra', () => {
    source.slow = true;
    mount(DriverEarnings);
    pick('[data-period]', '7d');
    source.reads[1].next([income({ id: 'novo' })]);
    source.reads[1].complete();
    source.reads[0].next([income({ id: 'a' }), income({ id: 'b' })]);
    source.reads[0].complete();
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);
  });

  it('trocar de empresa: a resposta da anterior não entra', () => {
    source.slow = true;
    mount(DriverEarnings);
    TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra');
    source.reads[0].next([income()]);
    source.reads[0].complete();
    fixture.detectChanges();
    TestBed.inject(SessionService).removeItem('selectedCompanyId');
    expect(rows()).toHaveLength(0);
    expect(TestBed.inject(DockStore).offer()).toBeNull();
  });

  it('abas por app com a contagem, busca por dia sem acento e "Limpar filtros"', () => {
    source.items = [
      income(),
      income({ id: 'g2', app: '99' }),
      income({ id: 'g3', app: null, date: '2026-10-08' }),
    ];
    mount(DriverEarnings);
    expect(text(tab('Todos'))).toBe('Todos 3');
    expect(text(tab('Sem app'))).toBe('Sem app 1');
    press(tab('99'));
    expect(rows()).toHaveLength(1);
    press(tab('inDrive'));
    expect(page()).toContain('Nenhum lançamento encontrado com estes filtros.');
    press(button('Limpar filtros'));
    expect(rows()).toHaveLength(3);
  });

  it('oito por página, e apagar o último da página volta para a anterior', () => {
    source.items = Array.from({ length: 9 }, (_, i) => income({ id: `g${i}`, amount: 1000 + i }));
    mount(DriverEarnings);
    expect(rows()).toHaveLength(8);
    press(button('Próxima'));
    expect(rows()).toHaveLength(1);
    press(rows()[0] as HTMLElement);
    press(q('app-ledger-entry-form app-actions-menu button'));
    press(q('[data-action="remove"]'));
    expect(source.removed).toEqual([]);
    press(button('Excluir'));
    expect(source.removed).toHaveLength(1);
    expect(rows()).toHaveLength(8);
  });

  it('salvar relê a lista e os números', () => {
    source.items = [income()];
    mount(DriverEarnings);
    press(q('[data-action="new"]'));
    const amount = q<HTMLInputElement>('[data-entry] [data-amount-box]')!;
    amount.value = '50,00';
    amount.dispatchEvent(new Event('input'));
    press(q('[data-action="save"]'));
    expect(source.listCalls).toHaveLength(2);
    expect(rows()).toHaveLength(2);
    expect(kpi('today')).toContain('236');
  });

  it('o aluguel só aparece para quem aluga, e leva ao aluguel dele', () => {
    source.items = [income()];
    source.contextValue = {
      ...source.contextValue,
      rental: {
        rentalId: 'r1',
        vehicleLabel: 'VW Gol',
        plate: 'ABC1D23',
        periodAmount: 65000,
        periodDays: 7,
        startDate: null,
        nextCharge: { amount: 65000, dueDate: '2026-10-15' },
        charges: [],
      },
    };
    mount(DriverEarnings);
    expect(q('[data-rent]')!.getAttribute('href')).toBe('/alugueis/r1');
    expect(text(q('[data-rent]'))).toContain('Vence quinta, 15/10, em 5 dias');
    fixture.destroy();
    TestBed.resetTestingModule();
    source.contextValue = { ...source.contextValue, rental: null };
    mount(DriverEarnings);
    expect(q('[data-rent]')).toBeNull();
  });

  it('Custos: categorias, km no painel e para onde foi o dinheiro', () => {
    source.items = [
      expense(),
      expense({ id: 'c2', category: 'FOOD', amount: 3200, odometerKm: null }),
      income({ amount: 412000 }),
    ];
    mount(DriverExpenses);
    expect(source.listCalls[0].type).toBe('EXPENSE');
    expect(rows()).toHaveLength(2);
    expect(page()).toContain('48.320 km no painel');
    expect(page()).toContain('Para onde foi o dinheiro');
    expect(page()).toContain('De R$ 4.120,00 que você ganhou');
    expect(q('[data-rates]')).toBeNull();
  });

  it('nenhum número usa verde ou vermelho', () => {
    source.items = [income(), expense({ amount: 900000 })];
    mount(DriverExpenses);
    expect(kpi('left')).toContain('Saiu mais do que entrou');
    expect(q('app-money-page')!.innerHTML).not.toMatch(/text-(emerald|rose|red|success)/);
  });
});
