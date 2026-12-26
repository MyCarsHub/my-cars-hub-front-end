import { describe, expect, it } from 'vitest';

import { ACTIVE_PLAN, FAILED_PLAN, driverPlan } from './plan.testing';
import { cardText, dayOf, planView } from './plan-view';

const TODAY = '2026-12-21';
const trial = (over: object) => ({
  state: 'AVAILABLE' as const,
  days: 7,
  endsAt: null,
  cardRequired: false,
  ...over,
});

describe('what the plan page says in each state', () => {
  it('free with the trial open: starts with no card, and promises no charge', () => {
    const view = planView(driverPlan(), TODAY);
    expect(view.main).toEqual({
      act: 'trial',
      label: 'Testar 7 dias grátis',
      short: 'Testar',
    });
    expect(view.other?.act).toBe('subscribe');
    expect(view.text).toContain('sem cartão');
  });

  it('the days of the trial are the ones of the server', () => {
    expect(planView(driverPlan({ trial: trial({ days: 14 }) }), TODAY).main?.label).toBe(
      'Testar 14 dias grátis',
    );
  });

  it('a trial that asks for a card does not exist: the payment page charges at once', () => {
    const view = planView(driverPlan({ trial: trial({ cardRequired: true }) }), TODAY);
    expect(view.main?.act).toBe('subscribe');
    expect(`${view.text} ${view.bar}`).not.toMatch(/grátis|primeira cobrança/);
    expect(view.trial).toBe(false);
  });

  it('trial running: subscribing charges now and ends the trial, and he reads it before', () => {
    const running = {
      status: 'TRIAL' as const,
      trial: trial({ state: 'RUNNING', endsAt: '2026-12-28T15:00:00' }),
    };
    expect(planView(driverPlan(running), TODAY).text).toContain(
      'Se assinar agora, a cobrança é feita na hora e o teste acaba.',
    );
    const closed = planView(
      driverPlan({ ...running, saleState: 'CAP_REACHED', onSale: false }),
      TODAY,
    );
    expect(closed.main).toBeNull();
    expect(closed.text).not.toContain('Se assinar');
  });

  it('trial running: until when, and that nothing is charged at the end', () => {
    const view = planView(
      driverPlan({
        status: 'TRIAL',
        trial: trial({ state: 'RUNNING', endsAt: '2026-12-28T15:00:00' }),
      }),
      TODAY,
    );
    expect(view.chip).toBe('Teste grátis');
    expect(view.text).toContain('28/12/2026');
    expect(view.text).toContain('sem cobrança');
    expect(view.bar).toBe('7 dias de teste');
    expect(view.main?.act).toBe('subscribe');
  });

  it('trial used: only the subscription', () => {
    const view = planView(driverPlan({ trial: trial({ state: 'USED' }) }), TODAY);
    expect(view.text).toContain('Seu teste grátis terminou.');
    expect(view.main?.act).toBe('subscribe');
    expect(view.other).toBeNull();
  });

  it.each([
    ['CAP_REACHED', 'As vagas do plano acabaram por enquanto.'],
    ['SIGN_UP_CLOSED', 'O plano ainda não foi aberto para você.'],
    ['NOT_ON_SALE', 'O plano ainda não está à venda.'],
  ] as const)('%s has its own sentence and no button', (saleState, sentence) => {
    const view = planView(
      driverPlan({ saleState, onSale: false, trial: trial({ state: 'UNAVAILABLE' }) }),
      TODAY,
    );
    expect(view.text).toContain(sentence);
    expect(view.main).toBeNull();
    expect(view.other).toBeNull();
  });

  it('a server without the offer fields: `onSale` decides, and no trial is promised', () => {
    const old = { ...driverPlan(), saleState: undefined, trial: undefined };
    expect(planView(old, TODAY).main).toEqual({ act: 'subscribe', label: 'Assinar' });
    expect(planView(old, TODAY).text).not.toContain('grátis');
    expect(planView({ ...old, onSale: false }, TODAY).main).toBeNull();
  });

  it('active: the next charge in the day of here, with what will be charged', () => {
    const view = planView(ACTIVE_PLAN, TODAY);
    expect(view.chip).toBe('Ativo');
    expect(view.text).toMatch(/^Próxima cobrança em 20\/01\/2027, R\$\s30,26\.$/);
    expect(view.main).toBeNull();
  });

  it('cancelled: until when it is worth, and the way to keep it', () => {
    const view = planView({ ...ACTIVE_PLAN, cancelAtPeriodEnd: true }, TODAY);
    expect(view.text).toContain('Vale até 20/01/2027');
    expect(view.main?.act).toBe('reactivate');
  });

  it('payment failed: the reason, how much, and two ways out', () => {
    const view = planView(FAILED_PLAN, TODAY);
    expect(view.text).toMatch(/O cartão não tinha limite\. Falta pagar R\$\s24,90\./);
    expect(view.main?.act).toBe('pay');
    expect(view.other?.act).toBe('card');
    expect(planView({ ...FAILED_PLAN, openInvoice: null }, TODAY).main?.act).toBe('card');
  });

  it('a payment left open goes on from where it was', () => {
    const view = planView(driverPlan({ checkoutPending: true }), TODAY);
    expect(view.main?.label).toBe('Continuar pagamento');
    expect(view.text).toContain('Se já pagou, não pague de novo');
  });

  it.each([
    ['trial open', driverPlan(), 'Testar', 'Depois de 7 dias grátis'],
    ['payment left open', driverPlan({ checkoutPending: true }), 'Continuar', 'Pagamento aberto'],
    ['refused', FAILED_PLAN, 'Pagar', 'Pagamento recusado'],
    ['cancelled', { ...ACTIVE_PLAN, cancelAtPeriodEnd: true }, 'Manter', 'Vale até 20/01/2027'],
  ])('%s: one short word in the bar, so the price beside it is not cut', (_name, plan, word, line) => {
    const view = planView(plan, TODAY);
    expect(view.main?.short).toBe(word);
    expect(view.bar).toBe(line);
  });

  it('reads the moments of the server as UTC', () => {
    expect(dayOf('2027-01-21T02:30:00')).toBe('2027-01-20');
    expect(dayOf(null)).toBeNull();
  });

  it('names the card without inventing anything', () => {
    expect(cardText(ACTIVE_PLAN)).toBe('Visa final 4242, vence 08/29');
    expect(cardText(driverPlan())).toBeNull();
  });
});
