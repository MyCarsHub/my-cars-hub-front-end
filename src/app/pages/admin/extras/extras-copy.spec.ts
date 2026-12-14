import { describe, expect, it } from 'vitest';

import type { ExtraChargePoster, ExtraChargeRow } from '../../../types/admin-extra-charges.types';
import {
  ACTION_COPY,
  applyFilters,
  activeFilterCount,
  countLine,
  failureView,
  kindLabel,
  parseTally,
  periodLabel,
  posterView,
  resolutionMessage,
  rowActions,
  statusChip,
  whenAt,
  whenShort,
} from './extras-copy';

const ROW: ExtraChargeRow = {
  id: 'x-1',
  companyId: 'co-1',
  companyName: 'Clube do Manolo',
  kind: 'FINES_FREQUENCY_WEEKLY',
  periodMonth: '2026-11-01',
  quantity: 4,
  unitCents: 390,
  amountCents: 1560,
  status: 'FAILED',
  reason: 'MAX_ATTEMPTS:UNEXPECTED:SocketTimeoutException',
  attempts: 10,
  stripeInvoiceItemId: 'ii_1',
  stripeSubscriptionId: 'sub_1',
  createdDate: '2026-12-02T13:15:00',
  postedAt: null,
  closedAt: null,
  alertedAt: null,
  actions: ['ADOPT', 'WITHDRAW', 'CANCEL'],
};

/** 14/12/2026 15:00 em Brasília (18:00 UTC). */
const NOW = Date.UTC(2026, 11, 14, 18, 0);

describe('extras-copy', () => {
  it('tipo, período e chip em português (tipo novo aparece cru)', () => {
    expect(kindLabel('FINES_FREQUENCY_WEEKLY')).toBe('Multas semanal');
    expect(kindLabel('FINES_FREQUENCY_BIWEEKLY')).toBe('Multas quinzenal');
    expect(kindLabel('FINES_MANUAL_LOOKUP')).toBe('Consulta de multa avulsa');
    expect(kindLabel('NEW_KIND')).toBe('NEW_KIND');
    expect(periodLabel('2026-10-01')).toBe('out/2026');
    expect(periodLabel(null)).toBe('—');
    expect(statusChip('FAILED')).toEqual({ label: 'Falhou', tone: 'red' });
    expect(statusChip('POSTED')).toEqual({ label: 'Sem conferência', tone: 'amber' });
  });

  it('só as ações que a API manda, na ordem do desenho, e nenhuma sem plataforma.operar', () => {
    expect(rowActions({ ...ROW, actions: ['CANCEL', 'ADOPT', 'WITHDRAW'] }, true)).toEqual([
      'ADOPT',
      'WITHDRAW',
      'CANCEL',
    ]);
    expect(rowActions({ ...ROW, actions: ['CANCEL'] }, true)).toEqual(['CANCEL']);
    expect(rowActions(ROW, false)).toEqual([]);
  });

  it('motivo da falha em português com o código cru', () => {
    expect(failureView(ROW).sentence).toBe(
      'Desistiu depois de 10 tentativas. Pode ter ficado um item no Stripe.',
    );
    expect(failureView(ROW).code).toBe('MAX_ATTEMPTS:UNEXPECTED:SocketTimeoutException');
    expect(failureView({ ...ROW, stripeSubscriptionId: null }).sentence).toBe(
      'Não chegou a uma assinatura no Stripe.',
    );
    expect(failureView({ ...ROW, reason: 'STRIPE_REJECTED:resource_missing' }).sentence).toBe(
      'O Stripe recusou o item.',
    );
    expect(failureView({ ...ROW, status: 'POSTED', attempts: 5 }).sentence).toContain('5 vezes');
  });

  it('datas no fuso do negócio: hoje vira "hoje", outro dia vira dd/mm', () => {
    expect(whenShort('2026-12-14T17:45:00', NOW)).toBe('hoje, 14:45');
    expect(whenShort('2026-12-02T13:15:00', NOW)).toBe('02/12, 10:15');
    expect(whenShort(null, NOW)).toBe('—');
    expect(whenAt('2026-12-02T13:15:00')).toBe('02/12 às 10:15');
  });

  it('contagens da última passada no formato do job', () => {
    expect(
      parseTally('lancados=3 cancelados=0 retirados=0 faturados=2 falhas=0 fila_morta=1 alertas=0'),
    ).toEqual([
      { count: 3, label: 'lançados' },
      { count: 2, label: 'faturados' },
      { count: 0, label: 'falhas' },
      { count: 1, label: 'na fila morta' },
      { count: 0, label: 'alertas' },
    ]);
    expect(parseTally('ERRO:IllegalStateException')).toBeNull();
    expect(parseTally(null)).toBeNull();
  });

  describe('batimento', () => {
    const ok: ExtraChargePoster = {
      lastRunAt: '2026-12-14T17:45:00',
      lastOk: true,
      lastOkAt: '2026-12-14T17:45:00',
      lastSummary: 'lancados=3 faturados=2 falhas=0 fila_morta=1 alertas=0',
      stale: false,
      staleReason: null,
    };

    it('em dia: chip verde, sem aviso', () => {
      const v = posterView(ok, NOW);
      expect(v.chip).toEqual({ label: 'Em dia', tone: 'green' });
      expect(v.alert).toBeNull();
      expect(v.lastRun).toBe('hoje, 14:45');
      expect(v.result).toBe('Sem erro');
      expect(v.interval).toBe('15 min');
    });

    it('parado: chip vermelho e o motivo de cada staleReason', () => {
      const late = posterView({ ...ok, stale: true, staleReason: 'NO_RECENT_RUN' }, NOW);
      expect(late.chip).toEqual({ label: 'Parado', tone: 'red' });
      expect(late.alert?.title).toBe('Sem execução há mais de 1 hora.');
      expect(posterView({ ...ok, stale: true, staleReason: 'KILL_SWITCH' }, NOW).alert?.title).toBe(
        'Desligado na configuração (chave de emergência).',
      );
      expect(
        posterView({ ...ok, stale: true, staleReason: 'NO_STRIPE_KEY' }, NOW).alert?.title,
      ).toBe('Desligado: Stripe sem chave.');
    });

    it('passada que caiu mostra Erro e o código; sem batimento mostra "Sem execução"', () => {
      const err = posterView({ ...ok, lastOk: false, lastSummary: 'ERRO:IllegalStateException' }, NOW);
      expect(err.result).toBe('Erro');
      expect(err.tally).toBeNull();
      expect(err.errorCode).toBe('ERRO:IllegalStateException');
      const none = posterView(null, NOW);
      expect(none.chip.label).toBe('Sem execução');
      expect(none.lastRun).toBe('—');
    });
  });

  it('filtros na tela, contagem e linha de contagem', () => {
    const rows = [
      ROW,
      { ...ROW, id: 'x-2', status: 'POSTED' },
      { ...ROW, id: 'x-3', kind: 'FINES_MANUAL_LOOKUP' },
    ];
    expect(applyFilters(rows, { status: 'POSTED', kind: 'ALL' }).map((r) => r.id)).toEqual(['x-2']);
    expect(
      applyFilters(rows, { status: 'FAILED', kind: 'FINES_MANUAL_LOOKUP' }).map((r) => r.id),
    ).toEqual(['x-3']);
    expect(activeFilterCount({ status: 'FAILED', kind: 'ALL' })).toBe(1);
    expect(countLine(3, 3, 200)).toBe('3 linhas · mais antigas primeiro');
    expect(countLine(1, 3, 200)).toBe('1 de 3 linhas · mais antigas primeiro');
    expect(countLine(1, 1, 200)).toBe('1 linha · mais antigas primeiro');
    expect(countLine(200, 200, 200)).toBe('200 linhas · as 200 mais antigas');
  });

  it('as folhas avisam cada recusa do servidor, sem prometer "nada muda" na retirada', () => {
    expect(ACTION_COPY.WITHDRAW.note).not.toMatch(/nada muda/i);
    expect(ACTION_COPY.WITHDRAW.note).toContain('usar Adotar');
    expect(ACTION_COPY.WITHDRAW.note).toContain('recarregar e conferir');
    expect(ACTION_COPY.ADOPT.note).toContain('não é mais a atual da empresa');
    expect(ACTION_COPY.ADOPT.note).toContain('usar Retirar');
    expect(ACTION_COPY.ADOPT.note).toContain('usar Cancelar');
    expect(ACTION_COPY.CANCEL.note).toContain('usar Retirar');
    expect(ACTION_COPY.CANCEL.note).toContain('já entrou numa fatura');
    expect(ACTION_COPY.CANCEL.note).toContain('usar Adotar');
  });

  it('mensagem de sucesso pelo que o servidor diz', () => {
    const base = { id: 'x', fromStatus: 'FAILED', stripeState: 'PENDING', stripeInvoiceItemId: 'ii', amountCents: 1 };
    expect(resolutionMessage({ ...base, action: 'WITHDRAW', toStatus: 'CANCELED' })).toBe(
      'Item retirado do Stripe e linha cancelada.',
    );
    expect(resolutionMessage({ ...base, action: 'ADOPT', toStatus: 'INVOICED' })).toBe(
      'Linha adotada: já está numa fatura.',
    );
    expect(resolutionMessage({ ...base, action: 'ADOPT', toStatus: 'POSTED' })).toBe(
      'Linha adotada: lançada no Stripe.',
    );
    expect(resolutionMessage({ ...base, action: 'CANCEL', toStatus: 'CANCELED' })).toBe('Linha cancelada.');
  });
});
