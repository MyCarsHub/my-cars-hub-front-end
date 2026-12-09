import { describe, expect, it } from 'vitest';
import type { PlanResponse } from '../../../types/billing.types';
import {
  candidateLine,
  currentPlanOption,
  limitChangeLine,
  normalizePartnerCode,
  partnerBrl,
  partnerCodeError,
  partnerDay,
  partnerDayMonth,
  partnerLinkLabel,
  partnerPlanOptions,
  partnerShareMessage,
  partnerWhatsAppUrl,
  paysByCard,
  pendingStartLine,
  previewLinkLabel,
  referredChip,
  removedLine,
  sinceLine,
  suggestPartnerCode,
} from './partner-copy';

const plan = (over: Partial<PlanResponse>): PlanResponse => ({
  id: over.code ?? 'id',
  code: 'X',
  name: 'STARTER',
  period: 'MONTHLY',
  price: 79.9,
  vehicleLimit: 15,
  trialDays: 0,
  productExternalId: null,
  gateway: 'stripe',
  ...over,
});

const CATALOG: PlanResponse[] = [
  plan({ code: 'TRIAL_MONTHLY_STRIPE', name: 'TRIAL', price: 0, vehicleLimit: 3 }),
  plan({ code: 'SCALE_MONTHLY_STRIPE', name: 'SCALE', price: 299, vehicleLimit: 90 }),
  plan({ code: 'STARTER_YEARLY_STRIPE', name: 'STARTER', period: 'YEARLY', price: 799 }),
  plan({ code: 'STARTER_MONTHLY_STRIPE', name: 'STARTER', price: 79.9, vehicleLimit: 15 }),
  plan({ code: 'PRO_MONTHLY_ABACATE', name: 'PRO', gateway: 'abacate', price: 149.9, vehicleLimit: 25 }),
  plan({ code: 'PRO_MONTHLY_STRIPE', name: 'PRO', price: 149.9, vehicleLimit: 25 }),
  plan({ code: 'ENTERPRISE_MONTHLY_STRIPE', name: 'ENTERPRISE', contactOnly: true, vehicleLimit: null }),
];

describe('partner-copy', () => {
  describe('código do link', () => {
    it('sugere o código pelo nome, sem as palavras genéricas (canvas: FKM e MAISMIDIA)', () => {
      expect(suggestPartnerCode('FKM Veiculos')).toBe('FKM');
      expect(suggestPartnerCode('Mais Mídia')).toBe('MAISMIDIA');
      expect(suggestPartnerCode('Locadora Rota Sul Ltda')).toBe('ROTASUL');
    });

    it('nome só de palavras genéricas não fica vazio', () => {
      expect(suggestPartnerCode('Locadora de Veículos')).toBe('LOCADORADEVEICULOS');
    });

    it('normaliza: maiúsculas, sem acento, A-Z0-9_- e no máximo 20', () => {
      expect(normalizePartnerCode('fkm-çã 2')).toBe('FKM-CA2');
      expect(normalizePartnerCode('rota_sul!')).toBe('ROTA_SUL');
      expect(normalizePartnerCode('A'.repeat(30))).toHaveLength(20);
    });

    it('valida vazio, curto e caracteres', () => {
      expect(partnerCodeError('')).toBe('Informe o código do link.');
      expect(partnerCodeError('AB')).toBe('Pelo menos 3 letras ou números.');
      expect(partnerCodeError('FK M')).toBe('Só letras, números, _ e -.');
      expect(partnerCodeError('FK-M_1')).toBeNull();
      expect(partnerCodeError('FKM')).toBeNull();
    });

    it('a dica mostra o link que o código vai gerar', () => {
      expect(previewLinkLabel('FKM')).toBe('mycarshub.app.br/?ref=FKM');
    });
  });

  describe('link e WhatsApp', () => {
    const partner = { companyName: 'FKM Veiculos', link: 'https://www.mycarshub.app.br/?ref=FKM' };

    it('mostra o link sem protocolo e sem www', () => {
      expect(partnerLinkLabel(partner.link)).toBe('mycarshub.app.br/?ref=FKM');
    });

    it('a mensagem leva o link inteiro e o desconto de quem entra', () => {
      const msg = partnerShareMessage(partner);
      expect(msg).toContain('FKM Veiculos');
      expect(msg).toContain('30% de desconto no 1º mês do plano mensal');
      expect(msg.endsWith('https://www.mycarshub.app.br/?ref=FKM')).toBe(true);
    });

    it('o WhatsApp abre o wa.me com a mensagem codificada (como o convite)', () => {
      const url = partnerWhatsAppUrl(partner);
      expect(url.startsWith('https://wa.me/?text=')).toBe(true);
      expect(decodeURIComponent(url.slice('https://wa.me/?text='.length))).toBe(partnerShareMessage(partner));
    });
  });

  describe('datas e dinheiro', () => {
    it('data pura e instante do servidor', () => {
      expect(partnerDay('2026-11-10')).toBe('10/11/2026');
      expect(partnerDay('2026-11-10T15:00:00')).toBe('10/11/2026');
      expect(partnerDay('2026-12-08T14:00:00-03:00')).toBe('08/12/2026');
      expect(partnerDayMonth('2026-12-18')).toBe('18/12');
      expect(sinceLine({ since: '2026-11-10' })).toBe('Parceiro desde 10/11/2026');
    });

    it('agendada: "Começa em dd/mm" e "a cobrança no cartão para em dd/mm"', () => {
      expect(pendingStartLine({ pendingStartAt: '2026-12-18T15:00:00' })).toBe(
        'Começa em 18/12: a cobrança no cartão para em 18/12.',
      );
      expect(pendingStartLine({ pendingStartAt: null })).toBeNull();
    });

    it('removido: "Removido em dd/mm — 7 dias para assinar"', () => {
      expect(removedLine({ active: false, removedAt: '2026-12-08T10:00:00-03:00' })).toBe(
        'Removido em 08/12 — 7 dias para assinar',
      );
      expect(removedLine({ active: true, removedAt: null })).toBeNull();
    });

    it('receita em reais com espaço comum', () => {
      expect(partnerBrl(16086)).toBe('R$ 160,86');
      expect(partnerBrl(0)).toBe('R$ 0,00');
    });
  });

  describe('chip da indicada (cor só no chip)', () => {
    it.each([
      ['TRIALING', 'Teste', 'blue'],
      ['ACTIVE', 'Pagando', 'green'],
      ['PAST_DUE', 'Atrasada', 'amber'],
      ['EXPIRED', 'Bloqueada', 'red'],
      ['CANCELED', 'Cancelada', 'neutral'],
      ['PARTNER', 'Parceiro', 'orange'],
    ])('%s -> %s', (status, label, tone) => {
      expect(referredChip(status)).toEqual({ label, tone });
    });

    it('status desconhecido vira chip neutro com o código; sem assinatura, "Sem assinatura"', () => {
      expect(referredChip('NOVO')).toEqual({ label: 'NOVO', tone: 'neutral' });
      expect(referredChip(null)).toEqual({ label: 'Sem assinatura', tone: 'neutral' });
    });
  });

  describe('planos da folha', () => {
    it('só Starter, Pro e Scale, mensais da Stripe, nessa ordem', () => {
      const options = partnerPlanOptions(CATALOG);
      expect(options.map((o) => o.code)).toEqual([
        'STARTER_MONTHLY_STRIPE',
        'PRO_MONTHLY_STRIPE',
        'SCALE_MONTHLY_STRIPE',
      ]);
      expect(options.map((o) => o.hint)).toEqual(['Até 15 veículos', 'Até 25 veículos', 'Até 90 veículos']);
    });

    it('acha o plano atual pelo código ou, sem ele, pelo nome', () => {
      const options = partnerPlanOptions(CATALOG);
      expect(currentPlanOption(options, { planCode: 'PRO_MONTHLY_STRIPE', planName: 'Pro' })?.tier).toBe('PRO');
      expect(currentPlanOption(options, { planCode: 'OUTRO', planName: 'Scale' })?.tier).toBe('SCALE');
    });

    it('linha do limite só quando muda', () => {
      expect(limitChangeLine(15, 25)).toBe('O limite passa de 15 para 25 veículos agora.');
      expect(limitChangeLine(15, 15)).toBeNull();
      expect(limitChangeLine(null, 25)).toBeNull();
    });
  });

  describe('empresa achada na busca', () => {
    it('descreve o status e o plano', () => {
      expect(candidateLine({ subscriptionStatus: 'TRIALING', planName: 'Trial', documentMasked: null })).toBe(
        'Em teste · Trial',
      );
    });

    it('quem paga (ACTIVE/PAST_DUE) recebe o aviso do cartão', () => {
      expect(paysByCard({ subscriptionStatus: 'ACTIVE' })).toBe(true);
      expect(paysByCard({ subscriptionStatus: 'PAST_DUE' })).toBe(true);
      expect(paysByCard({ subscriptionStatus: 'TRIALING' })).toBe(false);
      expect(paysByCard({ subscriptionStatus: null })).toBe(false);
    });
  });
});
