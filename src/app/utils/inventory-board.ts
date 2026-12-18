import {
  InventoryStatus,
  OwnerAreaInventoryItem,
  VehicleInventoryItem,
} from '../types/inventory.types';
import { BUSINESS_TIME_ZONE } from './business-clock';
import { INVENTORY_STATUS_LABEL, InventoryDraft } from './inventory-view';

/**
 * Quadro do inventário (canvas InvCel / InvDesk): cada item vira um ladrilho com um estado
 * só. «Falta conferir» é o item ativo que nunca recebeu estado neste carro.
 */
export type InventoryTileState = InventoryStatus | 'TODO';

/** Faltando sobe primeiro, depois avariado, o que falta conferir e, por último, o que está ok. */
export const INVENTORY_TILE_ORDER: readonly InventoryTileState[] = [
  'MISSING',
  'DAMAGED',
  'TODO',
  'PRESENT',
];

export const INVENTORY_TILE_LABEL: Readonly<Record<InventoryTileState, string>> = {
  ...INVENTORY_STATUS_LABEL,
  TODO: 'Falta conferir',
};

/** Nome do grupo e do filtro (plural). */
export const INVENTORY_GROUP_LABEL: Readonly<Record<InventoryTileState, string>> = {
  MISSING: 'Faltando',
  DAMAGED: 'Avariados',
  TODO: 'Falta conferir',
  PRESENT: 'Presentes',
};

/**
 * Cor do chip por estado (só o chip leva cor). Pastel sólido nos dois temas, como no canvas:
 * presente verde, faltando o laranja suave da marca, avariado âmbar, falta conferir neutro.
 * Classes inteiras, escritas por extenso, para o Tailwind achá-las.
 */
export const INVENTORY_CHIP_CLASS: Readonly<Record<InventoryTileState, string>> = {
  PRESENT: 'bg-success-100 text-success-900',
  MISSING: 'bg-brand-soft text-brand-strong',
  DAMAGED: 'bg-amber-100 text-amber-800',
  TODO: 'bg-surface-sunken dark:bg-surface-strong text-fg-muted',
};

/** Fundo do quadradinho do ícone nos contadores (mesma cor do chip; o neutro é a página). */
export const INVENTORY_GLYPH_CLASS: Readonly<Record<InventoryTileState, string>> = {
  PRESENT: 'bg-success-100 text-success-900',
  MISSING: 'bg-brand-soft text-brand-strong',
  DAMAGED: 'bg-amber-100 text-amber-800',
  TODO: 'bg-canvas text-fg-subtle',
};

export interface InventoryTile {
  readonly itemId: string;
  readonly code: string | null;
  readonly name: string;
  readonly state: InventoryTileState;
  /** Só quando passa de 1 (o selo «4×»). */
  readonly quantity: number | null;
  readonly photos: number;
  readonly note: string | null;
  /** Nome acessível do ladrilho inteiro: «Tapetes, Presente, 4 unidades, 2 fotos». */
  readonly aria: string;
}

function tileAria(name: string, state: InventoryTileState, quantity: number | null, photos: number): string {
  const parts = [name, INVENTORY_TILE_LABEL[state]];
  if (quantity !== null) parts.push(`${quantity} unidades`);
  if (photos > 0) parts.push(photos === 1 ? '1 foto' : `${photos} fotos`);
  return parts.join(', ');
}

function makeTile(
  itemId: string,
  code: string | null,
  name: string,
  status: InventoryStatus | null,
  quantity: number | null,
  photos: number,
  note: string | null,
): InventoryTile {
  const state: InventoryTileState = status ?? 'TODO';
  const qty = state !== 'MISSING' && quantity !== null && quantity > 1 ? quantity : null;
  return { itemId, code, name, state, quantity: qty, photos, note, aria: tileAria(name, state, qty, photos) };
}

/** Itens desligados no catálogo só aparecem se já tinham estado neste carro. */
export function vehicleTiles(items: readonly VehicleInventoryItem[]): InventoryTile[] {
  return items
    .filter((i) => i.itemActive || i.status !== null)
    .map((i) => makeTile(i.itemId, i.code, i.name, i.status, i.quantity, i.photos.length, i.note));
}

function ownerStatus(status: string | null): InventoryStatus | null {
  return status === 'PRESENT' || status === 'MISSING' || status === 'DAMAGED' ? status : null;
}

/** Área do proprietário: sem código, sem foto e sem observação (o backend não manda). */
export function ownerTiles(items: readonly OwnerAreaInventoryItem[]): InventoryTile[] {
  return items.map((i) => makeTile(i.itemId, null, i.name, ownerStatus(i.status), i.quantity, 0, null));
}

/** Ordem do quadro, estável dentro de cada estado (a ordem do catálogo fica). */
export function sortTiles(tiles: readonly InventoryTile[]): InventoryTile[] {
  const rank = (t: InventoryTile) => INVENTORY_TILE_ORDER.indexOf(t.state);
  return tiles
    .map((t, i) => ({ t, i }))
    .sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i)
    .map(({ t }) => t);
}

export interface InventoryTileGroup {
  readonly state: InventoryTileState;
  readonly label: string;
  readonly tiles: readonly InventoryTile[];
}

/** Só os grupos que têm item, na ordem do quadro. */
export function groupTiles(tiles: readonly InventoryTile[]): InventoryTileGroup[] {
  return INVENTORY_TILE_ORDER.map((state) => ({
    state,
    label: INVENTORY_GROUP_LABEL[state],
    tiles: tiles.filter((t) => t.state === state),
  })).filter((g) => g.tiles.length > 0);
}

export interface InventoryCounts {
  readonly present: number;
  readonly missing: number;
  readonly damaged: number;
  readonly todo: number;
  readonly total: number;
  readonly checked: number;
}

export function countTiles(tiles: readonly InventoryTile[]): InventoryCounts {
  const n = (s: InventoryTileState) => tiles.filter((t) => t.state === s).length;
  const todo = n('TODO');
  return {
    present: n('PRESENT'),
    missing: n('MISSING'),
    damaged: n('DAMAGED'),
    todo,
    total: tiles.length,
    checked: tiles.length - todo,
  };
}

/** Contagem do rascunho da conferência (o resumo antes de concluir). «Pulados» = sem estado. */
export function countDraft(
  items: readonly VehicleInventoryItem[],
  draft: InventoryDraft,
): Omit<InventoryCounts, 'todo' | 'checked'> & { skipped: number } {
  const of = (s: InventoryStatus) => items.filter((i) => draft[i.itemId]?.status === s).length;
  return {
    present: of('PRESENT'),
    missing: of('MISSING'),
    damaged: of('DAMAGED'),
    skipped: items.filter((i) => !draft[i.itemId]?.status).length,
    total: items.length,
  };
}

export interface InventoryLastCheck {
  readonly at: string;
  readonly by: string | null;
}

/** A mudança mais recente entre os itens (quando e por quem). */
export function lastCheck(items: readonly VehicleInventoryItem[]): InventoryLastCheck | null {
  let best: InventoryLastCheck | null = null;
  let bestMs = -Infinity;
  for (const i of items) {
    if (!i.updatedAt) continue;
    const ms = Date.parse(i.updatedAt);
    if (Number.isNaN(ms) || ms <= bestMs) continue;
    bestMs = ms;
    best = { at: i.updatedAt, by: i.updatedByName };
  }
  return best;
}

const DAY = new Intl.DateTimeFormat('pt-BR', {
  timeZone: BUSINESS_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** Instante UTC → «12 de dez» (com o ano só quando não é o ano de `now`). */
export function inventoryDay(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = Object.fromEntries(DAY.formatToParts(d).map((p) => [p.type, p.value]));
  const nowYear = Object.fromEntries(DAY.formatToParts(now).map((p) => [p.type, p.value]))['year'];
  const month = (parts['month'] ?? '').replace('.', '');
  const base = `${parts['day']} de ${month}`;
  return parts['year'] === nowYear ? base : `${base} de ${parts['year']}`;
}

/** «Última conferência em 12 de dez, por Ana» (ou o que der para dizer). */
export function lastCheckLine(last: InventoryLastCheck | null, now: Date = new Date()): string {
  if (!last) return 'Nenhum item conferido ainda.';
  const day = inventoryDay(last.at, now);
  return `Última conferência em ${day}${last.by ? `, por ${last.by}` : ''}`;
}
