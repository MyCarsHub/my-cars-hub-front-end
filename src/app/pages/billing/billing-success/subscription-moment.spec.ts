import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AddCompanyReturnNote } from '../../../services/add-company-return-note';
import { BillingService } from '../../../services/billing.service';
import { SessionService } from '../../../services/session.service';
import type { BillingSummary, SubscriptionResponse } from '../../../types/billing.types';
import { SubscriptionMoment } from './subscription-moment';

const SUB = {
  planCode: 'PRO_MONTHLY_STRIPE',
  planName: 'PRO',
  status: 'ACTIVE',
  currentPeriodStart: '2026-12-24T15:00:00',
  currentPeriodEnd: '2027-01-24T15:00:00',
} as SubscriptionResponse;

const invoice = (createdAt: string, amountCents: number, status = 'PAID') => ({
  ref: createdAt, number: null, createdAt, amountCents, status,
  cardBrand: null, cardLast4: null, pdfUrl: null, hostedUrl: null,
});

const SUMMARY = {
  // O preço de tabela: nunca pode aparecer como valor pago.
  plan: { code: 'PRO_MONTHLY_STRIPE', name: 'PRO', period: 'MONTHLY', price: 149.9, vehicleLimit: 25, contactOnly: false },
  usage: { vehicles: 0, vehicleLimit: 25 },
  currentPeriodEnd: '2027-01-24T15:00:00',
  cancelAtPeriodEnd: false,
  nextChargeAmountCents: 14990,
  invoices: [invoice('2026-12-24T15:00:02', 7495)],
} as unknown as BillingSummary;

describe('SubscriptionMoment', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-24T15:01:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  function render(
    summary: Partial<BillingSummary> | null = {},
    added: AddCompanyReturnNote | null = null,
    sub: Partial<SubscriptionResponse> = {},
  ) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: BillingService,
          useValue: {
            loadSummary: () => (summary ? of({ ...SUMMARY, ...summary }) : throwError(() => new Error('x'))),
          },
        },
        { provide: SessionService, useValue: { getItem: () => 'Locadora Exemplo' } },
      ],
    });
    const fixture = TestBed.createComponent(SubscriptionMoment);
    fixture.componentRef.setInput('subscription', { ...SUB, ...sub });
    fixture.componentRef.setInput('added', added);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = (sel: string) => el.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    return { el, text };
  }

  it('com cupom na primeira cobrança: mostra o valor da fatura, e o cheio só na próxima', () => {
    const { text } = render();
    expect(text('h1')).toBe('Seu Pro está ativo.');
    expect(text('[data-moment-paid]')).toBe('Pago hojeR$ 74,95');
    expect(text('[data-moment-next]')).toBe('Próxima cobrança24/01/2027, R$ 149,90');
    expect(text('.status')).toBe('Ativa desde 24/12/2026');
  });

  it('sem a fatura paga deste período não inventa o valor', () => {
    const invoices = [invoice('2026-12-24T15:00:02', 14990, 'OPEN'), invoice('2026-11-24T15:00:00', 9990)];
    expect(render({ invoices }).el.querySelector('[data-moment-paid]')).toBeNull();
  });

  it('aberta em outro dia, a linha diz a data', () => {
    vi.setSystemTime(new Date('2026-12-26T15:00:00Z'));
    expect(render().text('[data-moment-paid]')).toContain('Pago em 24/12/2026');
  });

  it('só anuncia a ativação quando o período acabou de começar; reaberta depois, diz que está ativa', () => {
    expect(render().text('.lead')).toBe('Sua assinatura foi ativada com sucesso.');
    TestBed.resetTestingModule();
    expect(render({}, null, { currentPeriodStart: '2026-12-10T15:00:00' }).text('.lead')).toBe('Sua assinatura está ativa.');
    TestBed.resetTestingModule();
    expect(render({}, null, { currentPeriodStart: null }).text('.lead')).toBe('Sua assinatura está ativa.');
  });

  it('uma bolinha por vaga, com o bônus, e apagadas as que já têm carro', () => {
    const { el, text } = render({ usage: { vehicles: 3, vehicleLimit: 25, bonusVehicles: 5 } });
    expect(text('.slots')).toBe('30 vagas para carros27 livres');
    expect(el.querySelectorAll('.dots i').length).toBe(30);
    expect(el.querySelectorAll('.dots .used').length).toBe(3);
  });

  it('plano sem limite: sem vagas; cancelamento marcado: sem próxima cobrança', () => {
    const { el } = render({ usage: { vehicles: 3, vehicleLimit: null }, cancelAtPeriodEnd: true });
    expect(el.querySelector('[data-moment-slots]')).toBeNull();
    expect(el.querySelector('[data-moment-next]')).toBeNull();
  });

  it('o resumo falhou: a confirmação e a saída continuam', () => {
    const { el, text } = render(null);
    expect(text('h1')).toBe('Seu Pro está ativo.');
    expect(el.querySelector('dl')).toBeNull();
    expect(el.querySelectorAll('a[href="/dashboard"]').length).toBe(2);
  });

  it('empresa adicionada: diz em qual está e como voltar', () => {
    const added = { companyId: 'c2', companyName: 'Locadora Modelo', previousCompanyName: 'Locadora Exemplo' };
    const { text } = render({}, added as AddCompanyReturnNote);
    expect(text('[data-testid="added-company-now-in"]')).toBe(
      'Agora você está na Locadora Modelo. Para voltar à Locadora Exemplo, abra Suas empresas no menu.',
    );
  });
});
