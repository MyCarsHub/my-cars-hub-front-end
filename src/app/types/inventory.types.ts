/**
 * Inventário de itens do veículo (back-end PR #754, `vehicles.inventory`). Datas são `Instant` (UTC).
 * `status`/`quantity` nulos = item ainda não conferido neste carro.
 */
export type InventoryStatus = 'PRESENT' | 'MISSING' | 'DAMAGED';
export type InventorySource = 'MANUAL' | 'CHECKIN' | 'CHECKOUT' | 'VISTORIA';
export type InventoryChange =
  | 'OK'
  | 'MISSING'
  | 'SHORT'
  | 'DAMAGED'
  | 'FOUND'
  | 'ADDED'
  | 'NOT_CHECKED'
  | 'PENDING';

export interface InventoryItem {
  id: string;
  /** Código dos dez itens padrão (`SPARE_TIRE`...); `null` nos itens da locadora. */
  code: string | null;
  name: string;
  defaultQuantity: number;
  sortOrder: number;
  active: boolean;
}

export interface CreateInventoryItemRequest {
  name: string;
  defaultQuantity: number | null;
  sortOrder: number | null;
}

export interface UpdateInventoryItemRequest {
  name: string;
  defaultQuantity: number;
  active: boolean;
  sortOrder: number | null;
}

export interface InventoryPhoto {
  id: string;
  /** URL assinada que expira; `null` quando o Storage não respondeu (o backend ainda manda a foto). */
  url: string | null;
  createdAt: string;
}

export interface VehicleInventoryItem {
  itemId: string;
  code: string | null;
  name: string;
  defaultQuantity: number;
  itemActive: boolean;
  status: InventoryStatus | null;
  quantity: number | null;
  note: string | null;
  photos: InventoryPhoto[];
  updatedAt: string | null;
  updatedByName: string | null;
}

export interface VehicleInventory {
  vehicleId: string;
  items: VehicleInventoryItem[];
  checkedCount: number;
  missingCount: number;
  damagedCount: number;
}

export interface InventoryLineRequest {
  itemId: string;
  status: InventoryStatus;
  quantity: number | null;
  note: string | null;
}

export interface UpdateVehicleInventoryRequest {
  source: InventorySource;
  rentalId: string | null;
  inspectionId: string | null;
  items: InventoryLineRequest[];
}

export interface InventoryEvent {
  id: string;
  itemId: string;
  itemName: string;
  source: InventorySource;
  oldStatus: InventoryStatus | null;
  newStatus: InventoryStatus;
  oldQuantity: number | null;
  newQuantity: number;
  oldNote: string | null;
  newNote: string | null;
  rentalId: string | null;
  inspectionId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface RentalInventoryDiffLine {
  itemId: string;
  itemName: string;
  change: InventoryChange;
  startStatus: InventoryStatus | null;
  startQuantity: number | null;
  returnStatus: InventoryStatus | null;
  returnQuantity: number | null;
  missingQuantity: number;
  returnNote: string | null;
}

export interface RentalInventoryDiff {
  rentalId: string;
  vehicleId: string;
  startConfirmedAt: string | null;
  startConfirmedByName: string | null;
  returnConfirmedAt: string | null;
  returnConfirmedByName: string | null;
  missingCount: number;
  damagedCount: number;
  lines: RentalInventoryDiffLine[];
}

/** Área do proprietário: só leitura, sem observação nem foto. `status` em texto. */
export interface OwnerAreaInventoryItem {
  itemId: string;
  name: string;
  status: string | null;
  quantity: number | null;
  updatedAt: string | null;
}
