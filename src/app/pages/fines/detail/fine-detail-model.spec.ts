import { describe, expect, it } from 'vitest';

import type { Fine } from '../../../types/fine.types';
import { fineNextStep, fineSubtitle, fineTimeline, fineWhoPaysTile } from './fine-detail-model';

/**
 * Redesenho das multas (canvas "Multas: redesenho (15/12)"): o Próximo passo, o Histórico e o
 * cartão "quem paga" saem da multa como o servidor a devolve. Nada inventado: um passo sem data
 * no servidor fica sem data na tela.
 */
const RENTAL = { id: 'rent-1', driverId: 'drv-1', status: 'ACTIVE', startDate: '2026-12-01', endDate: '2026-12-31' };

const BASE: Fine = {
  id: 'fine-1',
  createdDate: '2026-12-04T08:00:00',
  modifyDate: null,
  companyId: 'co-1',
  vehicleId: 'veh-1',
  driverId: 'drv-1',
  infractionCode: null,
  description: 'Avançar sinal vermelho',
  infractionDate: '2026-12-03T18:42:00',
  location: null,
  amountCents: 29_347,
  points: 7,
  severity: 'GRAVISSIMA',
  dueDate: '2026-12-22',
  status: 'PENDING',
  paidDate: null,
  notes: null,
  source: 'DIRECTD',
  issuingAgency: 'DETRAN-SP',
  rentalId: 'rent-1',
  rental: RENTAL,
  responsibilityPending: false,
  paidBy: 'DRIVER',
  driverCharge: null,
};

const states = (f: Fine) => fineTimeline(f, 'carlos menezes').map((s) => `${s.key}:${s.state}`);

describe('fineTimeline — histórico pelo status', () => {
  it('motorista assume sem cobrança: a cobrança é o passo atual e o pagamento vem depois', () => {
    expect(states(BASE)).toEqual(['found:done', 'who:done', 'charge:current', 'payment:future']);
    const steps = fineTimeline(BASE, 'carlos menezes');
    expect(steps[0]).toMatchObject({ label: 'Encontrada na busca de multas', when: '04/12' });
    expect(steps[1]).toMatchObject({ label: 'Quem paga: Motorista', detail: 'Carlos Menezes' });
    expect(steps[2]).toMatchObject({ label: 'Cobrança ao motorista: a gerar', detail: 'R$\u00a0293,47 por Pix' });
    expect(steps[3].label).toBe('Pagamento: aguardando');
  });

  it('quem paga ainda a decidir é o passo atual', () => {
    expect(states({ ...BASE, responsibilityPending: true })).toEqual([
      'found:done',
      'who:current',
      'payment:future',
    ]);
  });

  it('cadastro manual da locadora: cadastrada, quem paga, pagamento', () => {
    const steps = fineTimeline({ ...BASE, source: 'MANUAL', paidBy: 'COMPANY' }, null);
    expect(steps.map((s) => s.label)).toEqual([
      'Cadastrada',
      'Quem paga: Locadora',
      'Pagamento: aguardando',
    ]);
    expect(steps[2].state).toBe('current');
  });

  it('cobrança gerada: passo feito, com o status e o link da cobrança', () => {
    const charged = {
      ...BASE,
      driverCharge: { id: 'adj-1', status: 'PENDING', amountCents: 29_347, dueDate: '2999-12-22' },
    };
    const charge = fineTimeline(charged, null).find((s) => s.key === 'charge');
    expect(charge).toMatchObject({ state: 'done', chargeId: 'adj-1' });
    expect(charge?.chip?.label).toBe('Pendente');
  });

  it('em recurso: o recurso é o passo atual', () => {
    expect(states({ ...BASE, paidBy: 'COMPANY', status: 'CONTESTED' })).toEqual([
      'found:done',
      'who:done',
      'appeal:current',
      'payment:future',
    ]);
    const step = fineTimeline({ ...BASE, paidBy: 'COMPANY', status: 'CONTESTED' }, null).find((x) => x.key === 'appeal');
    expect(step?.label).toBe('Recorrida');
  });

  it('paga: tudo feito, com a data do pagamento', () => {
    const steps = fineTimeline({ ...BASE, paidBy: 'COMPANY', status: 'PAID', paidDate: '2026-12-10' }, null);
    expect(steps.every((s) => s.state === 'done')).toBe(true);
    expect(steps.at(-1)).toMatchObject({ label: 'Paga', when: '10/12' });
  });

  it('cancelada fecha o histórico', () => {
    const steps = fineTimeline({ ...BASE, paidBy: 'COMPANY', status: 'CANCELED' }, null);
    expect(steps.at(-1)).toMatchObject({ label: 'Cancelada', state: 'done' });
  });
});

describe('fineNextStep — uma frase e um botão', () => {
  it('quem paga a decidir: decidir', () => {
    expect(fineNextStep({ ...BASE, responsibilityPending: true })).toMatchObject({
      action: 'decide',
      button: 'Decidir quem paga',
    });
  });

  it('motorista assume sem cobrança: cobrar', () => {
    expect(fineNextStep(BASE)).toEqual({
      text: 'O motorista vai assumir. Gere a cobrança de R$\u00a0293,47 por Pix.',
      action: 'charge',
      button: 'Cobrar do motorista',
    });
  });

  it('cobrança encerrada: cobrar de novo', () => {
    const ended = {
      ...BASE,
      driverCharge: { id: 'adj-1', status: 'CANCELED', amountCents: 29_347, dueDate: '2026-12-22' },
    };
    expect(fineNextStep(ended)).toMatchObject({ action: 'charge' });
  });

  it('cobrança viva e não paga: ver a cobrança', () => {
    const charged = {
      ...BASE,
      driverCharge: { id: 'adj-1', status: 'PENDING', amountCents: 29_347, dueDate: '2026-12-22' },
    };
    expect(fineNextStep(charged)).toMatchObject({ action: 'open-charge', button: 'Ver cobrança' });
  });

  it('em aberto: pagar até o vencimento e marcar como paga', () => {
    expect(fineNextStep({ ...BASE, paidBy: 'COMPANY' })).toEqual({
      text: 'Pague até 22/12 e marque a multa como paga.',
      action: 'pay',
      button: 'Marcar como paga',
    });
  });

  it('paga e cancelada: só a frase, sem botão', () => {
    expect(fineNextStep({ ...BASE, status: 'PAID', paidDate: '2026-12-10' })).toMatchObject({
      action: null,
      text: 'Multa paga em 10/12/2026.',
    });
    expect(fineNextStep({ ...BASE, status: 'CANCELED' }).action).toBeNull();
  });
});

describe('fineWhoPaysTile', () => {
  it('motorista: verde, quanto já foi cobrado e o andamento', () => {
    expect(fineWhoPaysTile(BASE, 'carlos menezes')).toMatchObject({
      variant: 'emerald',
      label: 'Motorista assume',
      value: 'R$\u00a00,00 cobrado',
      detail: 'Carlos Menezes · cobrança a gerar',
      progress: 0,
    });
  });

  it('cobrança paga enche a barra', () => {
    const paid = {
      ...BASE,
      driverCharge: { id: 'adj-1', status: 'PAID', amountCents: 29_347, dueDate: '2026-12-22' },
    };
    expect(fineWhoPaysTile(paid, null)).toMatchObject({ value: 'R$\u00a0293,47 cobrado', progress: 1 });
  });

  it('a decidir: cartão escuro que abre a decisão', () => {
    expect(fineWhoPaysTile({ ...BASE, responsibilityPending: true }, null)).toMatchObject({
      variant: 'white',
      value: 'A decidir',
      progress: null,
    });
  });

  it('locadora assume', () => {
    expect(fineWhoPaysTile({ ...BASE, paidBy: 'COMPANY' }, null)).toMatchObject({
      variant: 'emerald',
      label: 'Quem paga',
      value: 'Locadora',
    });
  });
});

describe('órgão só com o código (prod 15/12: "na busca do 126200")', () => {
  const CODE: Fine = { ...BASE, issuingAgency: '126200' };

  it('a frase fica genérica, sem o código cru', () => {
    expect(fineSubtitle(CODE)).toBe('Encontrada em 04/12 na busca de multas');
  });

  it('o Histórico rotula o código como código', () => {
    const found = fineTimeline(CODE, null).find((s) => s.key === 'found');
    expect(found?.detail).toBe('Órgão (código) 126200');
  });
});

describe('fineSubtitle', () => {
  it('achada pela busca: dia e órgão', () => {
    expect(fineSubtitle(BASE)).toBe('Encontrada em 04/12 na busca do DETRAN-SP');
  });
  it('manual: dia do cadastro', () => {
    expect(fineSubtitle({ ...BASE, source: 'MANUAL' })).toBe('Cadastrada em 04/12');
  });
});

describe('fineTimeline — recursos e datas do servidor (V211)', () => {
  const appeal = {
    id: 'ap-1',
    fineId: 'fine-1',
    instance: 'DEFESA_PREVIA',
    agency: null,
    protocolNumber: null,
    filedDate: '2026-12-10',
    deadline: null,
    result: 'REJECTED',
    resultDate: '2026-12-16',
    createdDate: '2026-12-10T09:00:00',
    documents: [],
  };

  it('indeferido: registrado e indeferido feitos, com chip; a multa volta a esperar o pagamento', () => {
    const fine: Fine = {
      ...BASE,
      paidBy: 'COMPANY',
      appeals: [appeal],
      timeline: [
        { type: 'RESPONSIBILITY_DECIDED', date: '2026-12-05', detail: 'COMPANY', appealId: null },
        { type: 'APPEAL_FILED', date: '2026-12-10', detail: 'DEFESA_PREVIA', appealId: 'ap-1' },
        { type: 'APPEAL_REJECTED', date: '2026-12-16', detail: 'DEFESA_PREVIA', appealId: 'ap-1' },
      ],
    };
    const steps = fineTimeline(fine, null);
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      'found:done',
      'who:done',
      'appeal-filed-ap-1:done',
      'appeal-answer-ap-1:done',
      'payment:current',
    ]);
    expect(steps.find((s) => s.key === 'who')?.when).toBe('05/12');
    const answer = steps.find((s) => s.key === 'appeal-answer-ap-1');
    expect(answer?.label).toBe('Recurso indeferido');
    expect(answer?.chip).toEqual({ label: 'Indeferido', tone: 'red' });
    expect(steps.find((s) => s.key === 'appeal-filed-ap-1')?.detail).toBe('Defesa prévia');
  });

  it('em recurso: a próxima ação é registrar a resposta no recurso', () => {
    expect(fineNextStep({ ...BASE, paidBy: 'COMPANY', status: 'CONTESTED' }).text).toContain('registre a resposta');
  });
});
