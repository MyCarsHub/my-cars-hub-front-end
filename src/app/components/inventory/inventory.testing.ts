import { VehicleInventory, VehicleInventoryItem } from '../../types/inventory.types';

/** Item de inventário para specs. */
export function invItem(over: Partial<VehicleInventoryItem> = {}): VehicleInventoryItem {
  return {
    itemId: 'i1',
    code: 'SPARE_TIRE',
    name: 'Estepe',
    defaultQuantity: 1,
    itemActive: true,
    status: 'PRESENT',
    quantity: 1,
    note: null,
    photos: [],
    updatedAt: null,
    updatedByName: null,
    ...over,
  };
}

export function invOf(items: VehicleInventoryItem[], vehicleId = 'v1'): VehicleInventory {
  return {
    vehicleId,
    items,
    checkedCount: items.filter((i) => i.status !== null).length,
    missingCount: items.filter((i) => i.status === 'MISSING').length,
    damagedCount: items.filter((i) => i.status === 'DAMAGED').length,
  };
}

/** Texto das folhas do elemento, separado por espaço (o Angular tira o espaço entre tags). */
export function words(el: Element): string {
  return Array.from(el.querySelectorAll('*'))
    .filter((n) => n.children.length === 0)
    .map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}
