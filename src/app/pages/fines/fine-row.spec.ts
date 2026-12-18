import { describe, expect, it } from 'vitest';

import type { FineListItem } from '../../types/fine.types';
import { fineRowView } from './fine-row';

/** A linha de baixo da lista de Multas: palavras do detalhe no lugar de "— · vence —". */
describe('fineRowView — motorista e vencimento', () => {
  const FINE: FineListItem = {
    id: 'f-1',
    vehicleId: 'v-1',
    driverId: null,
    description: 'Avançar sinal vermelho',
    infractionDate: '2026-12-03T18:42:00',
    amountCents: 29_347,
    severity: 'GRAVISSIMA',
    status: 'PENDING',
    dueDate: null,
    createdDate: '2026-12-04T08:00:00',
  };

  it('sem motorista e sem vencimento', () => {
    expect(fineRowView(FINE, undefined, null, '2026-12-18').meta).toBe('Sem motorista · sem vencimento');
  });

  it('com os dois', () => {
    const row = fineRowView({ ...FINE, dueDate: '2026-12-22' }, undefined, 'ANA SOUZA', '2026-12-18');
    expect(row.meta).toBe('Ana Souza · vence 22/12');
  });

  it('as colunas do computador seguem com o travessão', () => {
    const row = fineRowView(FINE, undefined, null, '2026-12-18');
    expect([row.driver, row.due]).toEqual(['—', '—']);
  });
});
