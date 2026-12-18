import { describe, expect, it } from 'vitest';

import { invItem } from '../components/inventory/inventory.testing';
import {
  countDraft,
  countTiles,
  groupTiles,
  inventoryDay,
  lastCheck,
  lastCheckLine,
  ownerTiles,
  sortTiles,
  vehicleTiles,
} from './inventory-board';

describe('inventory-board', () => {
  const items = [
    invItem({ itemId: 'a', name: 'Estepe' }),
    invItem({ itemId: 'b', name: 'Macaco', status: 'MISSING', quantity: 0 }),
    invItem({ itemId: 'c', name: 'Tapetes', code: 'FLOOR_MATS', quantity: 4, defaultQuantity: 4, photos: [
      { id: 'p1', url: null, createdAt: '2026-12-01T00:00:00Z' },
      { id: 'p2', url: null, createdAt: '2026-12-01T00:00:00Z' },
    ] }),
    invItem({ itemId: 'd', name: 'Tag', status: null, quantity: null }),
    invItem({ itemId: 'e', name: 'Triângulo', status: 'DAMAGED', quantity: 1 }),
    invItem({ itemId: 'f', name: 'Desligado', itemActive: false, status: null, quantity: null }),
    invItem({ itemId: 'g', name: 'Desligado com estado', itemActive: false, status: 'PRESENT' }),
  ];

  it('ladrilhos: desligado sem estado some; selo de quantidade só acima de 1; nome acessível completo', () => {
    const tiles = vehicleTiles(items);
    expect(tiles.map((t) => t.itemId)).toEqual(['a', 'b', 'c', 'd', 'e', 'g']);
    const mats = tiles.find((t) => t.itemId === 'c')!;
    expect(mats.quantity).toBe(4);
    expect(mats.aria).toBe('Tapetes, Presente, 4 unidades, 2 fotos');
    expect(tiles.find((t) => t.itemId === 'a')!.quantity).toBeNull();
    expect(tiles.find((t) => t.itemId === 'd')!.state).toBe('TODO');
  });

  it('faltando sobe, depois avariado, falta conferir e presentes; a ordem do catálogo fica dentro do grupo', () => {
    const sorted = sortTiles(vehicleTiles(items)).map((t) => t.itemId);
    expect(sorted).toEqual(['b', 'e', 'd', 'a', 'c', 'g']);
    expect(groupTiles(sortTiles(vehicleTiles(items))).map((g) => `${g.label} ${g.tiles.length}`)).toEqual([
      'Faltando 1',
      'Avariados 1',
      'Falta conferir 1',
      'Presentes 3',
    ]);
  });

  it('contadores do quadro e do rascunho', () => {
    expect(countTiles(vehicleTiles(items))).toEqual({ present: 3, missing: 1, damaged: 1, todo: 1, total: 6, checked: 5 });
    const active = items.filter((i) => i.itemActive);
    const draft = { a: { status: 'MISSING' as const, quantity: 0, note: '' } };
    expect(countDraft(active, draft)).toEqual({ present: 0, missing: 1, damaged: 0, skipped: 4, total: 5 });
  });

  it('área do proprietário: texto de estado desconhecido vira «Falta conferir»', () => {
    const tiles = ownerTiles([
      { itemId: 'x', name: 'Estepe', status: 'PRESENT', quantity: 1, updatedAt: null },
      { itemId: 'y', name: 'Macaco', status: 'OUTRO', quantity: null, updatedAt: null },
    ]);
    expect(tiles.map((t) => t.state)).toEqual(['PRESENT', 'TODO']);
  });

  it('última conferência: a mais recente, com quem fez; dia curto sem o ano corrente', () => {
    const now = new Date('2026-12-17T12:00:00Z');
    const last = lastCheck([
      invItem({ updatedAt: '2026-12-10T12:00:00Z', updatedByName: 'Bruno' }),
      invItem({ updatedAt: '2026-12-12T15:00:00Z', updatedByName: 'Ana' }),
      invItem({ updatedAt: null }),
    ]);
    expect(lastCheckLine(last, now)).toBe('Última conferência em 12 de dez, por Ana');
    expect(lastCheckLine(null, now)).toBe('Nenhum item conferido ainda.');
    expect(inventoryDay('2025-03-02T15:00:00Z', now)).toBe('2 de mar de 2025');
    expect(inventoryDay('quebrado', now)).toBe('');
  });
});
