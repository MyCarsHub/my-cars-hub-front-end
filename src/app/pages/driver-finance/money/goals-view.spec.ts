import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from '../driver-finance.source';
import { FakeFinanceSource, TODAY, income } from '../driver-finance.testing';
import type { DriverGoals, DriverGoalsState } from '../driver-finance.types';
import { DriverGoalsPage } from '../driver-goals';
import { goalCards, goalHero, goalWeekBars, goalWeeks } from './goals.model';

class SlowGoals extends FakeFinanceSource {
  readonly saves: Subject<DriverGoalsState>[] = [];
  override saveGoals(goals: DriverGoals): Observable<DriverGoalsState> {
    this.savedGoals.push(goals);
    const answer = new Subject<DriverGoalsState>();
    this.saves.push(answer);
    return answer;
  }
}

describe.each(LOOKS)('Metas, $look', ({ next }) => {
  let source: SlowGoals;
  let fixture: ComponentFixture<DriverGoalsPage>;
  const q = <E extends HTMLElement>(sel: string) => document.body.querySelector<E>(sel);
  const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');

  function mount(): void {
    TestBed.configureTestingModule({
      imports: [DriverGoalsPage],
      providers: [
        provideRouter([]),
        ...lookProviders(next),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    fixture = TestBed.createComponent(DriverGoalsPage);
    fixture.detectChanges();
  }
  const save = () => {
    q('[data-action="save"]')!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    source = new SlowGoals();
  });

  it('dois toques em salvar enviam uma vez só', () => {
    mount();
    save();
    save();
    expect(source.savedGoals).toEqual([{ dailyGoal: 30000, workDaysPerWeek: 6 }]);
  });

  it('salvar falhou: o que foi digitado fica, e dá para tentar de novo', () => {
    mount();
    const daily = q<HTMLInputElement>('#goal-daily')!;
    daily.value = '250,00';
    daily.dispatchEvent(new Event('input'));
    save();
    source.saves[0].error(new HttpErrorResponse({ status: 400 }));
    fixture.detectChanges();
    expect(text()).toContain('Não foi possível salvar. Tente novamente.');
    expect(q<HTMLInputElement>('#goal-daily')!.value).toBe('250,00');
    save();
    expect(source.savedGoals).toHaveLength(2);
  });

  it('a resposta de outra empresa não entra na tela', () => {
    mount();
    const success = vi.spyOn(TestBed.inject(NotificationService), 'success');
    save();
    TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra');
    source.saves[0].next({} as DriverGoalsState);
    fixture.detectChanges();
    TestBed.inject(SessionService).removeItem('selectedCompanyId');
    expect(success).not.toHaveBeenCalled();
  });

  if (!next) return;

  it('sem meta: mostra o que já entrou e convida a definir', () => {
    source.goalsValue = null;
    source.items = [income({ amount: 21000 })];
    mount();
    expect(q('[data-goal-hero]')!.textContent).toContain('210,00');
    expect(text()).toContain('Defina uma meta e veja aqui quanto falta.');
    expect(text()).toContain('Definir metas');
    expect(q('app-painted-ring')).toBeNull();
  });

  it('nada feito ainda hoje: o anel aparece vazio, em 0%', () => {
    mount();
    const ring = q('app-painted-ring');
    expect(ring?.getAttribute('aria-label')).toBe('0% da meta de hoje');
  });

  it('as barras crescem e os cartões da semana e do mês sobem', () => {
    source.items = [income()];
    mount();
    const cards = [...document.body.querySelectorAll('section[data-progress]')];
    expect(cards.map((c) => c.classList.contains('enter-up'))).toEqual([true, true]);
    expect(cards.map((c) => !!c.querySelector('[role="progressbar"] .bar-fill'))).toEqual([true, true]);
  });

  it('carregando e falha com repetir', () => {
    source.mode = 'error';
    mount();
    expect(text()).toContain('Não foi possível carregar suas metas.');
    source.mode = 'ok';
    q<HTMLButtonElement>('app-load-failed button')!.click();
    fixture.detectChanges();
    expect(q('[data-goal-hero]')).not.toBeNull();
  });
});

describe('as metas do servidor em texto', () => {
  const p = (incomeCents: number, goalCents: number, percent: number, from = '2026-12-21') => ({
    from,
    to: '2026-12-27',
    incomeCents,
    goalCents,
    percent,
    reached: incomeCents >= goalCents,
  });
  const goals = (today = p(21000, 25000, 84)): DriverGoalsState => ({
    goal: { dailyGoal: 25000, workDaysPerWeek: 6 },
    today,
    week: p(21000, 150000, 14),
    month: p(412000, 600000, 69),
    weekDays: [],
    lastWeeks: [p(172000, 150000, 115, '2026-12-14')],
  });
  const plain = (s: string) => s.replace(/\u00a0/g, ' ');

  it('falta, batida e valor que não veio', () => {
    expect(goalHero(goals())).toMatchObject({ label: 'Falta hoje', percent: 84 });
    expect(plain(goalHero(goals()).value)).toBe('R$ 40,00');
    const done = goalHero(goals(p(26000, 25000, 104)));
    expect(done.label).toBe('Meta do dia batida');
    expect(plain(done.value)).toBe('R$ 260,00');
    expect(goalHero(goals(p(Number.NaN, 25000, 0))).value).toBe('—');
    expect(plain(goalCards(goals())[1].status)).toBe('69% da meta, faltam R$ 1.880,00');
  });

  it('meta passada: a barra para em 100% e nunca "falta" um valor negativo', () => {
    const over = { ...goals(), week: p(300000, 150000, 200), month: p(412000, 400000, 103) };
    const [week, month] = goalCards(over);
    expect([week.pct, month.pct]).toEqual([100, 100]);
    expect(week.status).toBe('Meta batida, 200% da meta');
    // The server decides what "reached" is: even without it, what is left stops at zero.
    const late = { ...p(26000, 25000, 104), reached: false };
    expect(plain(goalHero(goals(late)).value)).toBe('R$ 0,00');
    expect(plain(goalCards({ ...goals(), week: late })[0].status)).toContain('faltam R$ 0,00');
  });

  it('a semana que bateu a meta diz "Meta batida"; a outra diz quanto fez', () => {
    const weeks = [p(172000, 150000, 115, '2026-12-07'), p(90000, 150000, 60, '2026-12-14')];
    expect(goalWeeks({ ...goals(), lastWeeks: weeks }).map((w) => [w.chip, w.hit])).toEqual([
      ['60% da meta', false],
      ['Meta batida', true],
    ]);
  });

  it('as semanas são uma fração da melhor, e a de agora é a última', () => {
    const { bars, title } = goalWeekBars(goals());
    expect(title).toBe('Suas 2 últimas semanas');
    expect(bars.map((b) => [b.label, Math.round(b.pct)])).toEqual([
      ['14/12', 100],
      ['Agora', 12],
    ]);
  });
});
