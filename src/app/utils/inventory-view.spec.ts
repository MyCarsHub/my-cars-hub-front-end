import { describe, expect, it } from 'vitest';

import { invItem } from '../components/inventory/inventory.testing';
import { InventoryEvent, RentalInventoryDiffLine } from '../types/inventory.types';
import {
  diffLineDetail,
  draftFromItems,
  inventoryChangeChip,
  inventoryEventChange,
  inventoryLines,
  inventoryStamp,
  inventoryStatusChip,
  isInventoryProblem,
  INVENTORY_RETURN_FROZEN,
  rentalCheckConflictMessage,
  uncheckedItems,
  withStatus,
} from './inventory-view';

describe('inventory-view', () => {
  it('chips: estado com cor só no chip; nunca conferido é neutro; texto da área do proprietário também', () => {
    expect(inventoryStatusChip('PRESENT')).toEqual({ label: 'Presente', tone: 'green' });
    expect(inventoryStatusChip('MISSING')).toEqual({ label: 'Faltando', tone: 'orange' });
    expect(inventoryStatusChip('DAMAGED')).toEqual({ label: 'Avariado', tone: 'amber' });
    expect(inventoryStatusChip(null)).toEqual({ label: 'Não conferido', tone: 'neutral' });
    expect(inventoryStatusChip('QUALQUER')).toEqual({ label: 'Não conferido', tone: 'neutral' });
  });

  it('diff: os oito valores do backend têm rótulo; só MISSING, SHORT e DAMAGED são problema', () => {
    const all = ['OK', 'MISSING', 'SHORT', 'DAMAGED', 'FOUND', 'ADDED', 'NOT_CHECKED', 'PENDING'] as const;
    for (const c of all) expect(inventoryChangeChip(c).label.length, c).toBeGreaterThan(0);
    expect(all.filter(isInventoryProblem)).toEqual(['MISSING', 'SHORT', 'DAMAGED']);
  });

  it('frase do diff conta as unidades', () => {
    const base: RentalInventoryDiffLine = {
      itemId: 'i', itemName: 'Chave reserva', change: 'SHORT', startStatus: 'PRESENT', startQuantity: 2,
      returnStatus: 'PRESENT', returnQuantity: 1, missingQuantity: 1, returnNote: null,
    };
    expect(diffLineDetail(base)).toBe('Saiu com 2, voltou com 1 (faltam 1).');
    expect(diffLineDetail({ ...base, change: 'MISSING', returnQuantity: 0 })).toBe('Saiu com 2, não voltou.');
    expect(diffLineDetail({ ...base, change: 'DAMAGED', returnNote: 'rasgado' })).toBe('Voltou avariado: rasgado');
  });

  it('rascunho: começa do gravado; nunca conferido começa sem estado e com a quantidade padrão', () => {
    const d = draftFromItems([invItem(), invItem({ itemId: 'i2', status: null, quantity: null, defaultQuantity: 4 })]);
    expect(d['i1']).toEqual({ status: 'PRESENT', quantity: 1, note: '' });
    expect(d['i2']).toEqual({ status: null, quantity: 4, note: '' });
  });

  it('faltando zera a quantidade; voltar a presente repõe a padrão', () => {
    const missing = withStatus({ status: 'PRESENT', quantity: 2, note: '' }, 'MISSING', 2);
    expect(missing).toEqual({ status: 'MISSING', quantity: 0, note: '' });
    expect(withStatus(missing, 'PRESENT', 2).quantity).toBe(2);
  });

  it('edição manual manda só o que mudou; conferência do aluguel manda tudo', () => {
    const items = [invItem(), invItem({ itemId: 'i2', name: 'Macaco' })];
    const draft = { i1: { status: 'PRESENT' as const, quantity: 1, note: '' }, i2: { status: 'DAMAGED' as const, quantity: 1, note: ' amassado ' } };
    expect(inventoryLines(items, draft, true)).toEqual([
      { itemId: 'i2', status: 'DAMAGED', quantity: 1, note: 'amassado' },
    ]);
    expect(inventoryLines(items, draft, false).map((l) => l.itemId)).toEqual(['i1', 'i2']);
  });

  it('itens ativos sem estado travam a conferência', () => {
    const items = [invItem(), invItem({ itemId: 'i2', name: 'Macaco', status: null }), invItem({ itemId: 'i3', itemActive: false, status: null })];
    const draft = draftFromItems(items);
    expect(uncheckedItems(items, draft).map((i) => i.name)).toEqual(['Macaco']);
  });

  it('histórico: antes → depois e só a observação', () => {
    const e: InventoryEvent = {
      id: 'e', itemId: 'i', itemName: 'Estepe', source: 'CHECKOUT', oldStatus: 'PRESENT', newStatus: 'MISSING',
      oldQuantity: 1, newQuantity: 0, oldNote: null, newNote: null, rentalId: 'r', inspectionId: null,
      actorUserId: null, actorName: 'Ana', createdAt: '2026-12-17T16:40:00Z',
    };
    expect(inventoryEventChange(e)).toBe('presente (1) → faltando');
    expect(inventoryEventChange({ ...e, newStatus: 'PRESENT', newQuantity: 1, newNote: 'ok' })).toBe('Observação alterada');
  });

  it('instante UTC aparece no fuso da operação', () => {
    expect(inventoryStamp('2026-12-17T16:40:00Z')).toBe('17/12/2026 · 13:40');
    expect(inventoryStamp(null)).toBe('—');
  });

  it('409 da conferência: devolução de aluguel encerrado tem texto fixo; o resto usa a frase do servidor', () => {
    expect(rentalCheckConflictMessage('CHECKOUT', 'COMPLETED', 'x')).toBe(INVENTORY_RETURN_FROZEN);
    expect(rentalCheckConflictMessage('CHECKOUT', 'ACTIVE', 'Carro vendido.')).toBe('Carro vendido.');
    expect(rentalCheckConflictMessage('CHECKIN', 'COMPLETED', 'Estado.')).toBe('Estado.');
  });
});
