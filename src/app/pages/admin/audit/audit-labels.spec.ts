import { describe, expect, it } from 'vitest';

import {
  AUDIT_ACTIONS,
  auditActionLabel,
  auditActionTone,
  auditTargetLabel,
  fallbackActionLabel,
} from './audit-labels';

describe('audit-labels', () => {
  it('todo rótulo do mapa é português legível, sem código cru', () => {
    for (const [code, meta] of Object.entries(AUDIT_ACTIONS)) {
      expect(meta.label, code).not.toMatch(/_/);
      expect(meta.label.trim().length, code).toBeGreaterThan(0);
    }
  });

  it.each([
    'COMPANY_CONTACT_LOGGED', 'COMPANY_ASAAS_ENVIRONMENT_SWITCHED', 'COMPANY_VEHICLE_BONUS_GRANTED',
    'COMPANY_VEHICLE_BONUS_CHANGED', 'COMPANY_VEHICLE_BONUS_REMOVED', 'PARTNER_CREATED',
    'PARTNER_PLAN_CHANGED', 'PARTNER_REMOVED', 'SUBSCRIPTION_STRIPE_RELINKED',
    'SERVICE_INVOICE_ISSUE_DATA_REVEALED', 'SERVICE_INVOICE_SAVED', 'SERVICE_INVOICE_SENT',
    'SERVICE_INVOICE_PDF_REPLACED', 'SERVICE_INVOICE_CANCELLED', 'PLATFORM_COST_SCHEDULE_CREATED',
    'PLATFORM_COST_SCHEDULE_UPDATED', 'PLATFORM_COST_SCHEDULE_CHANGED', 'PLATFORM_COST_SCHEDULE_ENDED',
    'PROVIDER_BALANCE_TOPUP', 'PROVIDER_BALANCE_THRESHOLD_SET', 'FINE_LOOKUP_PRICING_CHANGED',
    'STRIPE_HISTORY_SYNCED', 'EXTRA_CHARGE_RESOLVED',
  ])('%s, do enum do backend, tem rótulo próprio', (code) => {
    expect(AUDIT_ACTIONS[code]).toBeDefined();
  });

  it('usa só os quatro tons da Auditoria', () => {
    const tones = new Set(Object.values(AUDIT_ACTIONS).map((m) => m.tone));
    for (const tone of tones) expect(['green', 'red', 'amber', 'neutral']).toContain(tone);
  });

  it.each([
    ['USER_REMOVED', 'Usuário excluído', 'red'],
    ['BLOG_POST_CREATED', 'Post criado', 'green'],
    ['COMPANY_STATUS_CHANGED', 'Situação da empresa alterada', 'amber'],
    ['CHARGE_ASAAS_COMPARED', 'Cobrança comparada com o Asaas', 'neutral'],
  ])('%s → "%s" (%s)', (code, label, tone) => {
    expect(auditActionLabel(code)).toBe(label);
    expect(auditActionTone(code)).toBe(tone);
  });

  it('código desconhecido vira frase pelo verbo, com o tom do verbo', () => {
    expect(fallbackActionLabel('COMPANY_PLAN_CHANGED')).toBe('Alteração de empresa plano');
    expect(auditActionLabel('VEHICLE_DELETED')).toBe('Exclusão de veículo');
    expect(auditActionTone('VEHICLE_DELETED')).toBe('red');
    expect(auditActionTone('VEHICLE_CREATED')).toBe('green');
  });

  it.each([
    ['INCIDENT_CREATED', 'Criação de sinistro'],
    ['INSPECTION_APPROVED', 'Aprovação de vistoria'],
    ['INSURANCE_POLICY_DOCUMENT_ATTACHED', 'Anexo de seguro apólice documento'],
  ])('%s, sem rótulo próprio, sai todo em português: "%s"', (code, label) => {
    expect(auditActionLabel(code)).toBe(label);
  });

  it('código desconhecido nunca mostra inglês, e nunca fica vazio', () => {
    expect(auditActionLabel('FOO_BAR_ZAPPED')).toBe('Ação registrada');
    expect(auditActionLabel('WIDGET_CREATED')).toBe('Criação');
    expect(auditActionLabel('VEHICLE_WIDGET_CREATED')).toBe('Criação');
    expect(auditTargetLabel('WIDGET')).toBe('Outro registro');
    expect(auditActionTone('FOO_BAR_ZAPPED')).toBe('neutral');
    expect(auditActionLabel('')).toBe('Ação sem nome');
    expect(auditActionLabel(null)).toBe('Ação sem nome');
  });

  it('traduz o tipo do alvo; desconhecido sai legível', () => {
    expect(auditTargetLabel('SUPPORT_TICKET')).toBe('Ticket de suporte');
    expect(auditTargetLabel('ANNOUNCEMENT')).toBe('Novidade');
    expect(auditTargetLabel('VEHICLE')).toBe('Veículo');
    expect(auditTargetLabel(null)).toBe('Sem alvo');
  });
});
