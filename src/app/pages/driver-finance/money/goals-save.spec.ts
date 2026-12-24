import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationService } from '../../../services/notification.service';
import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import { DriverFinanceClock } from '../driver-finance.clock';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from '../driver-finance.source';
import { FakeFinanceSource, TODAY, income } from '../driver-finance.testing';
import type { DriverGoals, DriverGoalsState } from '../driver-finance.types';
import { DriverGoalsPage } from '../driver-goals';

class SlowGoals extends FakeFinanceSource {
  readonly saves: Subject<DriverGoalsState>[] = [];
  reads = 0;
  override goals(): Observable<DriverGoalsState> {
    this.reads++;
    return super.goals();
  }
  override saveGoals(goals: DriverGoals): Observable<DriverGoalsState> {
    this.savedGoals.push(goals);
    const answer = new Subject<DriverGoalsState>();
    this.saves.push(answer);
    return answer;
  }
}

const lost = (status: number) => new HttpErrorResponse({ status });

/** A goal that may be saved is never called "not saved", in either look. */
describe.each(LOOKS)('salvar as metas sem resposta, $look', ({ next }) => {
  let source: SlowGoals;
  let fixture: ComponentFixture<DriverGoalsPage>;
  let today: string;
  const q = <E extends HTMLElement>(sel: string) => document.body.querySelector<E>(sel);
  const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
  const daily = () => q<HTMLInputElement>('#goal-daily')!;

  beforeEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    today = TODAY;
    source = new SlowGoals();
    TestBed.configureTestingModule({
      imports: [DriverGoalsPage],
      providers: [
        provideRouter([]),
        ...lookProviders(next),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => today },
      ],
    });
    fixture = TestBed.createComponent(DriverGoalsPage);
    fixture.detectChanges();
  });

  function save(value = '250,00'): void {
    daily().value = value;
    daily().dispatchEvent(new Event('input'));
    q('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
  }
  function fail(status: number): void {
    source.saves.at(-1)!.error(lost(status));
    fixture.detectChanges();
  }
  function check(): void {
    q('[data-action="check"]')!.click();
    fixture.detectChanges();
  }
  function turnDay(): void {
    today = '2026-10-11';
    source.today = today;
    source.items = [income({ id: 'novo', date: today, amount: 7700 })];
    fixture.debugElement.injector.get(DriverFinanceClock).refresh();
    fixture.detectChanges();
  }

  it('dois envios do formulário mandam uma vez só', () => {
    const form = q('form')!;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(source.savedGoals).toHaveLength(1);
  });

  it.each([0, 500, 503])('sem resposta (%i): pode ter sido salvo, e nada digitado se perde', (status) => {
    save();
    fail(status);
    expect(text()).toContain('As metas podem ter sido salvas.');
    expect(text()).not.toContain('Não foi possível salvar');
    expect(daily().value).toBe('250,00');
  });

  it('recusado: aí sim não foi salvo, e não há o que conferir', () => {
    save();
    fail(400);
    expect(text()).toContain('Não foi possível salvar');
    expect(text()).not.toContain('podem ter sido salvas');
    expect(q('[data-action="check"]')).toBeNull();
  });

  it('conferir: o servidor já tem a meta digitada', () => {
    const success = vi.spyOn(TestBed.inject(NotificationService), 'success');
    save();
    fail(0);
    source.goalsValue = { dailyGoal: 25000, workDaysPerWeek: 6 };
    check();
    expect(success).toHaveBeenCalledWith('Metas salvas.');
    expect(q('[data-action="check"]')).toBeNull();
    expect(text()).not.toContain('podem ter sido salvas');
  });

  it('conferir: o servidor ficou com a meta de antes, e o que foi digitado continua', () => {
    save();
    fail(500);
    check();
    expect(text()).toContain('As metas não foram salvas. Salve de novo.');
    expect(daily().value).toBe('250,00');
    save();
    expect(source.savedGoals).toHaveLength(2);
  });

  it('conferir sem conexão: diz que não conferiu e deixa tentar outra vez', () => {
    save();
    fail(0);
    source.failGoals = true;
    check();
    expect(text()).toContain('Não foi possível conferir agora. As metas podem ter sido salvas.');
    expect(q('[data-action="check"]')).not.toBeNull();
  });

  it('a pessoa saiu antes da resposta: a falha é avisada, e o pedido não é cancelado', () => {
    const error = vi.spyOn(TestBed.inject(NotificationService), 'error');
    save();
    fixture.destroy();
    expect(source.saves[0].observed).toBe(true);
    source.saves[0].error(lost(0));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('podem ter sido salvas'));
  });

  it('virou o dia durante um salvar que falhou: o progresso é o do dia novo', () => {
    save();
    turnDay();
    expect(source.reads).toBe(1);
    fail(400);
    expect(source.reads).toBe(2);
    expect(text()).toMatch(/R\$\s77/);
    expect(daily().value).toBe('250,00');
  });

  it('o salvar cortou uma leitura e falhou: ela é feita de novo', () => {
    source.mode = 'never';
    turnDay();
    expect(source.reads).toBe(2);
    source.mode = 'ok';
    save();
    fail(400);
    expect(source.reads).toBe(3);
    expect(text()).toMatch(/R\$\s77/);
  });

  it('sem virar o dia, um salvar que falhou não lê de novo', () => {
    save();
    fail(400);
    expect(source.reads).toBe(1);
  });
});
