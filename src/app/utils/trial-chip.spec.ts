import { describe, expect, it } from 'vitest';

import type { AccessStatus } from '../types/billing-access.types';
import { trialChipLabel } from './trial-chip';

const NOW = Date.parse('2026-12-08T12:00:00Z');

function access(overrides: Partial<AccessStatus> = {}): AccessStatus {
  return {
    status: 'TRIAL_ACTIVE',
    trialEndsAt: '2026-12-17T12:00:00',
    graceEndsAt: null,
    plan: {
      id: 'p-trial',
      code: 'TRIAL_MONTHLY_STRIPE',
      name: 'TRIAL',
      period: 'MONTHLY',
      price: 0,
      maxVehicles: 3,
      maxDrivers: 4,
    },
    blocked: false,
    reason: null,
    ...overrides,
  };
}

/** Prancha `OnbFxTesteMenuProp` (07/12): "Teste · 9 dias" ao lado do papel. */
describe('trialChipLabel', () => {
  it('plano de teste em andamento: "Teste · N dias"', () => {
    expect(trialChipLabel(access(), NOW)).toBe('Teste · 9 dias');
  });

  it('arredonda para cima, como o /billing (um resto de dia conta)', () => {
    expect(trialChipLabel(access({ trialEndsAt: '2026-12-08T13:00:00' }), NOW)).toBe(
      'Teste · 1 dia',
    );
  });

  it('plano pago em período de teste NÃO é o plano de teste: sem chip', () => {
    const pro = access();
    pro.plan = { ...pro.plan!, name: 'PRO', code: 'PRO_MONTHLY_STRIPE', price: 199 };
    expect(trialChipLabel(pro, NOW)).toBeNull();
  });

  it.each([
    ['assinatura ativa', access({ status: 'ACTIVE' })],
    ['teste vencido', access({ status: 'TRIAL_EXPIRED' })],
    ['prazo já passou', access({ trialEndsAt: '2026-12-08T11:00:00' })],
    ['sem data de fim', access({ trialEndsAt: null })],
    ['sem plano', access({ plan: null })],
  ])('%s: sem chip', (_label, value) => {
    expect(trialChipLabel(value, NOW)).toBeNull();
  });

  it('status ainda não carregado: sem chip', () => {
    expect(trialChipLabel(null, NOW)).toBeNull();
  });
});
