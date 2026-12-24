import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DockStore } from '../../components/core/dock/dock.store';
import { NotificationService } from '../../services/notification.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverDashboard } from './driver-dashboard';
import { DriverEarnings } from './driver-earnings';
import { DriverExpenses } from './driver-expenses';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from './driver-finance.source';
import { DriverGoalsPage } from './driver-goals';
import { FakeFinanceSource, TODAY, expense, income } from './driver-finance.testing';

/**
 * The owner's acceptance criteria for the finance screens (design_handoff_motorista
 * README, «Aceite»): launch in ≤ 3 touches from the Dashboard, edit and delete through the
 * same popup, and the four states (skeleton, erro com «Tentar novamente», vazio, vazio com
 * filtros) on Ganhos and Custos.
 */
describe.each(LOOKS)('driver finance screens, $look', ({ next }) => {
  let source: FakeFinanceSource;

  function mount<T>(component: Type<T>): ComponentFixture<T> {
    TestBed.configureTestingModule({
      imports: [component],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ...lookProviders(next),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return fixture;
  }

  /** The amount field, today and in the new look. */
  const AMOUNT = next ? '[data-entry] [data-amount-box]' : '[data-field="amount"]';

  const doc = () => document.body;
  const q = <E extends HTMLElement>(sel: string) => doc().querySelector<E>(sel);
  const qa = (sel: string) => Array.from(doc().querySelectorAll<HTMLElement>(sel));
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  describe('o + da barra de baixo', () => {
    it.each<[string, Type<unknown>, string]>([
      ['Dashboard, sem rolar', DriverDashboard, 'Lançar'],
      ['Ganhos vazio', DriverEarnings, next ? 'Lançar' : 'Novo ganho'],
      ['Custos vazio', DriverExpenses, next ? 'Lançar' : 'Novo custo'],
    ])('%s: a página pronta já oferece, e ele abre a folha', (_, page, label) => {
      const fixture = mount(page);
      const offer = TestBed.inject(DockStore).offer();
      expect(offer?.label()).toBe(label);
      expect(q(AMOUNT)).toBeNull();
      offer?.run();
      fixture.detectChanges();
      expect(q(AMOUNT)).not.toBeNull();
      fixture.destroy();
      expect(TestBed.inject(DockStore).offer()).toBeNull();
    });

    it.each<[string, 'never' | 'error']>([
      ['carregando', 'never'],
      ['com erro', 'error'],
    ])('%s: nada a oferecer', (_, mode) => {
      source.mode = mode;
      mount(DriverEarnings);
      expect(TestBed.inject(DockStore).offer()).toBeNull();
    });

    // The new look draws no floating button of its own: `money-page.spec.ts`.
    it.skipIf(next)('com a barra na tela o botão flutuante da lista sai', () => {
      source.items = [income({})];
      const fixture = mount(DriverEarnings);
      expect(q('[data-action="fab"]')).not.toBeNull();
      TestBed.inject(DockStore).visible.set(true);
      fixture.detectChanges();
      expect(q('[data-action="fab"]')).toBeNull();
    });
  });

  function confirmRemove(fixture: ComponentFixture<unknown>): void {
    qa('app-confirm-dialog button').find((b) => text(b) === 'Excluir')!.click();
    fixture.detectChanges();
  }

  function typeAmount(fixture: ComponentFixture<unknown>, value: string): void {
    const input = q<HTMLInputElement>(AMOUNT)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    source = new FakeFinanceSource();
    document.body.innerHTML = '';
  });

  describe('Dashboard — lançar em até 3 toques', () => {
    const launch = next ? '[data-home-launch]' : '[data-action="launch"]';

    it('Lançar → valor → Salvar grava um ganho de hoje', async () => {
      const fixture = mount(DriverDashboard);
      const toasts = TestBed.inject(NotificationService).notifications;

      // 1º toque
      q(launch)!.click();
      fixture.detectChanges();
      expect(q('[role="dialog"]')).not.toBeNull();
      // 2º toque: o valor (o foco já está nele)
      typeAmount(fixture, '150,50');
      // 3º toque
      q('[data-action="save"]')!.click();
      fixture.detectChanges();

      expect(source.created).toHaveLength(1);
      expect(source.created[0]).toMatchObject({ type: 'INCOME', amount: 15050, date: TODAY, app: 'UBER' });
      // In the new look the sheet leaves with its own motion.
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(q('[role="dialog"]')).toBeNull();
      });
      expect(toasts().map((t) => t.message)).toEqual(['Ganho de R$ 150,50 lançado.']);
    });

    it('a aba Custo do mesmo popup grava um custo', () => {
      const fixture = mount(DriverDashboard);
      q(launch)!.click();
      fixture.detectChanges();
      q(next ? '[data-testid="entry-EXPENSE"]' : '[data-tab="EXPENSE"]')!.click();
      fixture.detectChanges();
      typeAmount(fixture, '80');
      q('[data-action="save"]')!.click();
      fixture.detectChanges();
      expect(source.created[0]).toMatchObject({ type: 'EXPENSE', amount: 8000, category: 'FUEL' });
    });

    it('sem valor não salva e diz por quê', () => {
      const fixture = mount(DriverDashboard);
      q(launch)!.click();
      fixture.detectChanges();
      q('[data-action="save"]')!.click();
      fixture.detectChanges();
      expect(source.created).toHaveLength(0);
      expect(text(q(next ? '[data-entry] [role="alert"]' : '#ledger-amount-error'))).toBe('Informe o valor.');
    });

    it('mostra o lucro de hoje a partir do ledger', () => {
      source.items = [income({ amount: 26060 }), expense({ amount: 12000 })];
      mount(DriverDashboard);
      expect(text(q(next ? '[data-hero-profit]' : '[data-hero-net]'))).toBe(
        next ? 'Sobraram R$ 140,60.' : 'R$ 140,60',
      );
    });

    it('erro na carga mostra o aviso com «Tentar novamente»', () => {
      source.mode = 'error';
      const fixture = mount(DriverDashboard);
      const failed = next ? 'app-load-failed' : '[data-state="error"]';
      expect(text(q(failed))).toContain('Não foi possível carregar seus números.');
      source.mode = 'ok';
      q<HTMLButtonElement>(`${failed} button`)!.click();
      fixture.detectChanges();
      expect(q(next ? '[data-home-hero]' : '[data-hero]')).not.toBeNull();
      expect(q(failed)).toBeNull();
    });
  });

  describe('o dia aberto fora do mês do calendário', () => {
    const sheet = () => q('app-driver-day-sheet')!;
    const openToday = (fixture: ComponentFixture<unknown>) => {
      q<HTMLButtonElement>('button[aria-label^="Sábado, 10/10"]')!.click();
      fixture.detectChanges();
    };
    /** The calendar is moved to another month, in the way of each look. */
    const lastMonth = (fixture: ComponentFixture<unknown>) => {
      const click = (label: string) =>
        q<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
      if (next) {
        qa('[data-home-more] button').find((b) => text(b).includes('Calendário financeiro'))!.click();
        fixture.detectChanges();
      }
      click('Mês anterior');
      fixture.detectChanges();
      if (next) {
        click('Fechar');
        fixture.detectChanges();
      }
    };

    beforeEach(() => {
      source.items = [income({ amount: 15000 })];
    });

    it('calendário em outro mês: lê o mês daquele dia e mostra o ganho', () => {
      const fixture = mount(DriverDashboard);
      lastMonth(fixture);
      openToday(fixture);
      expect(text(sheet())).toContain('R$ 150,00');
      expect(source.calendarCalls.at(-1)).toBe('2026-10');
    });

    it('enquanto o mês não chega: esqueleto, nunca zero nem "Nenhum evento"', () => {
      const fixture = mount(DriverDashboard);
      lastMonth(fixture);
      const answer = new Subject<void>();
      source.slowMonths.set('2026-10', answer);
      openToday(fixture);
      expect(sheet().querySelector('[data-day-loading]')).not.toBeNull();
      expect(text(sheet())).not.toMatch(/R\$|Nenhum evento/);
      answer.next();
      fixture.detectChanges();
      expect(sheet().querySelector('[data-day-loading]')).toBeNull();
      expect(text(sheet())).toContain('R$ 150,00');
    });

    it('o calendário falhou na carga: tenta de novo, e o erro oferece repetir', () => {
      source.failMonths.add('2026-10');
      const fixture = mount(DriverDashboard);
      openToday(fixture);
      expect(text(sheet())).toContain('Não foi possível carregar este dia.');
      expect(text(sheet())).not.toMatch(/R\$|Nenhum evento/);
      source.failMonths.clear();
      sheet().querySelector<HTMLButtonElement>('[data-day-error] button')!.click();
      fixture.detectChanges();
      expect(text(sheet())).toContain('R$ 150,00');
    });

    it('salvar relê também o mês daquele dia', () => {
      const fixture = mount(DriverDashboard);
      lastMonth(fixture);
      openToday(fixture);
      sheet().querySelector<HTMLButtonElement>('button[aria-label^="Editar"]')!.click();
      fixture.detectChanges();
      source.items = [income({ amount: 17000 })];
      q('[data-action="save"]')!.click();
      fixture.detectChanges();
      openToday(fixture);
      expect(text(sheet())).toContain('R$ 170,00');
    });
  });

  if (next) {
    describe('Início no visual novo', () => {
      const row = (label: string) =>
        qa('[data-home-more] button').find((b) => text(b).includes(label))!;

      it('tocar no dia da semana abre a folha do dia; tocar no lançamento abre a edição', () => {
        source.items = [income({ amount: 15000 }), expense({ amount: 4000 })];
        const fixture = mount(DriverDashboard);
        const bars = qa('[data-home-week] [data-day-bars] button') as HTMLButtonElement[];
        expect(bars).toHaveLength(7);
        // 10/10/2026 é sábado: domingo ainda não chegou.
        expect(bars[6].disabled).toBe(true);
        bars[5].click();
        fixture.detectChanges();
        const day = q('app-driver-day-sheet')!;
        expect(text(day)).toContain('R$ 150,00');
        expect(text(day)).toContain('R$ 40,00');
        // The day opens in the same sheet as the others, and money has no colour of status.
        expect(day.querySelector('app-bottom-sheet')).not.toBeNull();
        expect(day.querySelector('app-members-sheet')).toBeNull();
        expect(day.innerHTML).not.toMatch(/emerald|text-red|amber|rose/);
        day.querySelector<HTMLButtonElement>('button[aria-label^="Editar"]')!.click();
        fixture.detectChanges();
        expect(q(AMOUNT)).not.toBeNull();
      });

      it.each([
        ['Seus melhores dias', 'Seus melhores dias'],
        ['Média em cada app', 'Lançamentos sem o número de corridas não entram'],
        ['Calendário financeiro', 'Toque em um dia para ver o detalhe'],
      ])('«%s» abre a folha com o que a tela mostra hoje', (label, inside) => {
        source.items = [income()];
        const fixture = mount(DriverDashboard);
        expect(q('app-driver-home [role="dialog"]')).toBeNull();
        row(label).click();
        fixture.detectChanges();
        expect(text(q('app-driver-home [role="dialog"]'))).toContain(inside);
      });
    });
  }

  // The new look of these two pages is in `money/money-page.spec.ts`.
  describe.skipIf(next)('Ganhos', () => {
    it('editar abre o mesmo popup preenchido e salva por PUT', () => {
      source.items = [income()];
      const fixture = mount(DriverEarnings);
      qa('[data-row]')[0].click();
      fixture.detectChanges();
      expect(text(q('[role="dialog"] h2'))).toBe('Editar ganho');
      expect(q<HTMLInputElement>(AMOUNT)!.value).toBe('186,40');
      typeAmount(fixture, '200');
      q('[data-action="save"]')!.click();
      fixture.detectChanges();
      expect(source.updated).toEqual([
        { id: 'g1', request: expect.objectContaining({ amount: 20000, rides: 9, km: 112 }) },
      ]);
      expect(text(q('[data-total]'))).toBe('R$ 200,00');
    });

    it('excluir sai do mesmo popup e some da lista', () => {
      source.items = [income(), income({ id: 'g2', amount: 7420, app: '99' })];
      const fixture = mount(DriverEarnings);
      qa('[data-row]')[0].click();
      fixture.detectChanges();
      expect(text(q('[data-action="remove"]'))).toBe('Excluir ganho');
      q('[data-action="remove"]')!.click();
      fixture.detectChanges();
      expect(source.removed).toHaveLength(0);
      confirmRemove(fixture);
      expect(source.removed).toHaveLength(1);
      expect(qa('[data-row]')).toHaveLength(1);
    });

    it('carregando: esqueleto, sem lista', () => {
      source.mode = 'never';
      mount(DriverEarnings);
      expect(q('[data-state="loading"]')).not.toBeNull();
      expect(q('[data-row]')).toBeNull();
    });

    it('erro: aviso com «Tentar novamente» que recarrega', () => {
      source.mode = 'error';
      source.items = [income()];
      const fixture = mount(DriverEarnings);
      expect(text(q('[data-state="error"]'))).toContain('Não foi possível carregar seus ganhos.');
      source.mode = 'ok';
      q<HTMLButtonElement>('[data-state="error"] button')!.click();
      fixture.detectChanges();
      expect(qa('[data-row]')).toHaveLength(1);
    });

    it('vazio: convite para o primeiro ganho, sem FAB nem botão duplicado', () => {
      mount(DriverEarnings);
      expect(text(q('[data-state="empty"]'))).toContain('Você ainda não lançou nenhum ganho.');
      expect(q('[data-action="first"]')).not.toBeNull();
      expect(q('[data-action="new"]')).toBeNull();
      expect(q('[data-action="fab"]')).toBeNull();
    });

    it('vazio com filtros: «Limpar filtros» volta para 30 dias', () => {
      source.items = [income({ date: '2026-09-25' })];
      const fixture = mount(DriverEarnings);
      expect(q('[data-state="no-match"]')).not.toBeNull();
      q('[data-action="clear"]')!.click();
      fixture.detectChanges();
      expect(qa('[data-row]')).toHaveLength(1);
      expect(q('[data-period="30"]')!.getAttribute('aria-checked')).toBe('true');
    });
  });

  describe.skipIf(next)('Custos', () => {
    it('editar e excluir pelo mesmo popup', () => {
      source.items = [expense(), expense({ id: 'c2', category: 'TOLL_PARKING', amount: 1890 })];
      const fixture = mount(DriverExpenses);
      qa('[data-row]')[0].click();
      fixture.detectChanges();
      expect(text(q('[role="dialog"] h2'))).toBe('Editar custo');
      expect(text(q('#ledger-odometer-hint'))).toBe('Último registro: 48.320 km.');
      q('[data-action="remove"]')!.click();
      fixture.detectChanges();
      expect(source.removed).toHaveLength(0);
      confirmRemove(fixture);
      expect(source.removed).toHaveLength(1);
      expect(qa('[data-row]')).toHaveLength(1);
    });

    it('carregando, erro, vazio e vazio com filtros', () => {
      source.mode = 'never';
      let fixture = mount(DriverExpenses);
      expect(q('[data-state="loading"]')).not.toBeNull();
      fixture.destroy();
      TestBed.resetTestingModule();
      document.body.innerHTML = '';

      source.mode = 'error';
      fixture = mount(DriverExpenses);
      expect(text(q('[data-state="error"]'))).toContain('Tentar novamente');
      fixture.destroy();
      TestBed.resetTestingModule();
      document.body.innerHTML = '';

      source.mode = 'ok';
      fixture = mount(DriverExpenses);
      expect(text(q('[data-state="empty"]'))).toContain('Você ainda não lançou nenhum custo.');
      fixture.destroy();
      TestBed.resetTestingModule();
      document.body.innerHTML = '';

      source.items = [expense()];
      fixture = mount(DriverExpenses);
      q('[data-category="CAR_WASH"]')!.click();
      fixture.detectChanges();
      expect(text(q('[data-state="no-match"]'))).toContain('Nenhum custo com esses filtros.');
      q('[data-action="clear"]')!.click();
      fixture.detectChanges();
      expect(qa('[data-row]')).toHaveLength(1);
    });
  });

  describe('Metas', () => {
    it('semanal = dia × dias; mensal = semanal × 4; salva em centavos', () => {
      const fixture = mount(DriverGoalsPage);
      const input = q<HTMLInputElement>('[data-field="daily"]')!;
      input.value = '250';
      input.dispatchEvent(new Event('input'));
      q(next ? '[data-testid="days-5"]' : '[data-days="5"]')!.click();
      fixture.detectChanges();
      expect(text(q('[data-week-goal]'))).toBe('R$ 1.250,00');
      expect(text(q('[data-month-goal]'))).toBe('R$ 5.000,00');
      q('[data-action="save"]')!.click();
      fixture.detectChanges();
      expect(source.savedGoals).toEqual([{ dailyGoal: 25000, workDaysPerWeek: 5 }]);
    });

    it('meta zero não salva', () => {
      const fixture = mount(DriverGoalsPage);
      const input = q<HTMLInputElement>('[data-field="daily"]')!;
      input.value = '';
      input.dispatchEvent(new Event('input'));
      q('[data-action="save"]')!.click();
      fixture.detectChanges();
      expect(source.savedGoals).toHaveLength(0);
      expect(text(q('#goal-daily-error'))).toBe('Informe um valor maior que zero.');
    });
  });
});
