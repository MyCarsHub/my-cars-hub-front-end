import { describe, expect, it } from 'vitest';

import {
  ProgressFacts,
  Step,
  StepKey,
  StepState,
  currentStep,
  handoverLabel,
  openByDefault,
  progressHero,
  stepLine,
} from './rental-progress';

const step = (key: StepKey, state: StepState, panel: Step['panel'] = null): Step => ({
  key,
  title: key,
  description: '',
  state,
  visible: true,
  panel,
  badge: null,
  showActionButton: false,
  actionLabel: '',
  actionKind: 'activate',
});

const facts = (over: Partial<ProgressFacts> = {}): ProgressFacts => ({
  status: 'RESERVED',
  driverName: 'JOSÉ DA SILVA',
  createdAt: '2026-12-20T10:00:00',
  pickup: '2026-12-23T09:00:00',
  since: null,
  today: '2026-12-21',
  automaticCharge: false,
  operator: true,
  contract: null,
  signature: null,
  photos: { done: 0, total: 6 },
  ...over,
});

const reserved = [
  step('RESERVED', 'done'),
  step('CONTRACT', 'pending', 'contract'),
  step('CHECKIN', 'pending', 'checkin'),
  step('ACTIVATE', 'pending'),
  step('CHECKOUT', 'blocked', 'checkout'),
];

describe('rental progress', () => {
  it('the step in hand is the first open one, and the return is never it', () => {
    expect(currentStep(reserved, 'RESERVED')).toBe('CONTRACT');
    expect(
      currentStep([step('CONTRACT', 'done'), step('CHECKOUT', 'pending')], 'ACTIVE'),
    ).toBeNull();
    expect(currentStep(reserved, 'CANCELED')).toBeNull();
  });

  it('opens contract and pickup before the car leaves, only the step in hand after', () => {
    expect([...openByDefault(reserved, 'RESERVED')]).toEqual(['CONTRACT', 'CHECKIN']);
    expect([...openByDefault(reserved, 'ACTIVE')]).toEqual(['CONTRACT']);
    expect(openByDefault(reserved, 'COMPLETED').size).toBe(0);
  });

  it('says what is missing and when the car leaves', () => {
    expect(progressHero(facts(), 'CONTRACT')).toEqual({
      lead: 'Falta o',
      strong: 'contrato',
      text:
        'Depois da assinatura, falta a vistoria de retirada. ' +
        'A entrega do carro é na quarta, 23/12, às 09:00.',
    });
  });

  it('a handover that already passed is told in the past', () => {
    expect(progressHero(facts({ pickup: '2026-12-19' }), 'CONTRACT').text).toContain(
      'A entrega do carro era no sábado, 19/12.',
    );
  });

  it('running with nothing open calls the driver by the first name', () => {
    const hero = progressHero(facts({ status: 'ACTIVE', since: '2026-10-07' }), null);
    expect(hero).toMatchObject({ lead: 'Tudo em dia com', strong: 'José' });
    expect(hero.text).toContain('O carro está com José desde 07/10.');
  });

  it('finished and canceled say so', () => {
    expect(progressHero(facts({ status: 'COMPLETED' }), null).strong).toBe('concluído');
    // Overdue charges may still be collected: a canceled rental promises nothing about money.
    expect(progressHero(facts({ status: 'CANCELED' }), null)).toEqual({
      lead: 'Aluguel',
      strong: 'cancelado',
      text: '',
    });
  });

  it('leaves out the hour nobody informed', () => {
    expect(handoverLabel('2026-12-21')).toBe('na segunda, 21/12');
  });

  it('a contract never sent asks for it', () => {
    expect(stepLine(reserved[1], facts()).badge?.label).toBe('Falta o contrato');
  });
});
