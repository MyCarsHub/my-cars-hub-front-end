import { describe, expect, it } from 'vitest';

import { MAX_DOCUMENT_BYTES } from '../components/documents/document-file-rules';
import { markPayoutErrors } from './mark-payout-errors';
import {
  ReimbursementDraft,
  attachmentError,
  draftFrom,
  emptyDraft,
  toReimbursementRequest,
  validateReimbursement,
} from './reimbursements';

const TODAY = '2026-12-16';

function draft(patch: Partial<ReimbursementDraft> = {}): ReimbursementDraft {
  return { ...emptyDraft('v1', '2026-12-08'), amount: '12,40', ...patch };
}

describe('reimbursements: validação do formulário', () => {
  it('rascunho completo passa', () => {
    expect(validateReimbursement(draft({ time: '14:32', plaza: 'Itapevi' }), TODAY)).toEqual({});
  });

  it('valor obrigatório, em pt-BR e maior que zero', () => {
    expect(validateReimbursement(draft({ amount: '' }), TODAY).amount).toBe('Informe o valor.');
    expect(validateReimbursement(draft({ amount: '12.40' }), TODAY).amount).toContain('Valor inválido');
    expect(validateReimbursement(draft({ amount: '0,00' }), TODAY).amount).toBe(
      'O valor precisa ser maior que zero.',
    );
    expect(validateReimbursement(draft({ amount: '1.250,90' }), TODAY).amount).toBeUndefined();
  });

  it('data obrigatória e nunca no futuro; hora opcional mas válida', () => {
    expect(validateReimbursement(draft({ date: '' }), TODAY).date).toBe('Informe a data.');
    expect(validateReimbursement(draft({ date: '2026-12-17' }), TODAY).date).toBe(
      'A data não pode ser no futuro.',
    );
    expect(validateReimbursement(draft({ date: TODAY }), TODAY).date).toBeUndefined();
    expect(validateReimbursement(draft({ time: '25:00' }), TODAY).time).toBe('Hora inválida.');
    expect(validateReimbursement(draft({ time: '' }), TODAY).time).toBeUndefined();
  });

  it('carro obrigatório e limites de texto do back', () => {
    expect(validateReimbursement(draft({ vehicleId: '' }), TODAY).vehicleId).toBe('Escolha o carro.');
    expect(validateReimbursement(draft({ plaza: 'x'.repeat(121) }), TODAY).plaza).toBe('Até 120 caracteres.');
    expect(validateReimbursement(draft({ provider: 'x'.repeat(121) }), TODAY).provider).toBeDefined();
    expect(validateReimbursement(draft({ description: 'x'.repeat(301) }), TODAY).description).toBeDefined();
  });

  it('payload: descrição automática, hora padrão ao meio-dia, centavos inteiros', () => {
    expect(toReimbursementRequest(draft({ plaza: ' Itapevi ', provider: 'CCR ViaOeste' }))).toEqual({
      vehicleId: 'v1',
      kind: 'TOLL',
      occurredAt: '2026-12-08T12:00:00',
      description: 'Pedágio · Itapevi',
      plaza: 'Itapevi',
      provider: 'CCR ViaOeste',
      amountCents: 1240,
    });
    const own = toReimbursementRequest(draft({ kind: 'FUEL', time: '08:05', description: 'Tanque cheio' }));
    expect(own).toMatchObject({ occurredAt: '2026-12-08T08:05:00', description: 'Tanque cheio', plaza: null });
  });

  it('edição volta ao mesmo rascunho', () => {
    const d = draftFrom({
      vehicleId: 'v1',
      kind: 'PARKING',
      occurredAt: '2026-12-09T18:40:00',
      description: 'Shopping',
      plaza: null,
      provider: 'Estapar',
      amountCents: 125050,
    });
    expect(d).toMatchObject({ date: '2026-12-09', time: '18:40', amount: '1.250,50', plaza: '', provider: 'Estapar' });
  });

  it('anexo: formatos e tamanho do back', () => {
    expect(attachmentError({ type: 'application/pdf', size: 1000 })).toBeNull();
    expect(attachmentError({ type: 'image/heic', size: 1000 })).toBeNull();
    expect(attachmentError({ type: 'image/gif', size: 1000 })).toContain('Formato inválido');
    expect(attachmentError({ type: 'image/png', size: MAX_DOCUMENT_BYTES })).toBeNull();
    expect(attachmentError({ type: 'image/png', size: MAX_DOCUMENT_BYTES + 1 })).toBe('Arquivo acima de 10 MB.');
  });
});

describe('marcar como repassado: validação', () => {
  it('valor e dia do Pix', () => {
    expect(markPayoutErrors('627,80', '2026-12-14', TODAY)).toEqual({});
    expect(markPayoutErrors('', '2026-12-14', TODAY).amount).toBe('Informe o valor repassado.');
    expect(markPayoutErrors('6.27,80', '2026-12-14', TODAY).amount).toContain('Valor inválido');
    expect(markPayoutErrors('627,80', '2026-12-17', TODAY).paidOn).toBe(
      'O dia do repasse não pode ser no futuro.',
    );
    expect(markPayoutErrors('627,80', '', TODAY).paidOn).toBe('Informe o dia do Pix.');
    expect(markPayoutErrors('627,80', '2026-12-06', TODAY, '2026-12-07').paidOn).toContain(
      'antes do início do período',
    );
    expect(markPayoutErrors('627,80', '2026-12-07', TODAY, '2026-12-07')).toEqual({});
  });
});
