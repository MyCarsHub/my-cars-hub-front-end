import { StatusChipTone } from '../components/core/status-chip/status-chip';
import {
  InventoryChange,
  InventoryEvent,
  InventoryLineRequest,
  InventorySource,
  InventoryStatus,
  RentalInventoryDiffLine,
  VehicleInventoryItem,
} from '../types/inventory.types';
import { BUSINESS_TIME_ZONE } from './business-clock';

export interface InventoryChip {
  label: string;
  tone: StatusChipTone;
}

export const INVENTORY_STATUS_LABEL: Readonly<Record<InventoryStatus, string>> = {
  PRESENT: 'Presente',
  MISSING: 'Faltando',
  DAMAGED: 'Avariado',
};

const STATUS_TONE: Readonly<Record<InventoryStatus, StatusChipTone>> = {
  PRESENT: 'green',
  MISSING: 'orange',
  DAMAGED: 'amber',
};

export const INVENTORY_STATUS_OPTIONS: readonly { value: InventoryStatus; label: string }[] = (
  ['PRESENT', 'MISSING', 'DAMAGED'] as const
).map((value) => ({ value, label: INVENTORY_STATUS_LABEL[value] }));

/** Chip do estado; `null` (nunca conferido) é neutro. Aceita o texto da área do proprietário. */
export function inventoryStatusChip(status: InventoryStatus | string | null | undefined): InventoryChip {
  if (status === 'PRESENT' || status === 'MISSING' || status === 'DAMAGED') {
    return { label: INVENTORY_STATUS_LABEL[status], tone: STATUS_TONE[status] };
  }
  return { label: 'Não conferido', tone: 'neutral' };
}

const CHANGE_CHIP: Readonly<Record<InventoryChange, InventoryChip>> = {
  OK: { label: 'Voltou', tone: 'green' },
  MISSING: { label: 'Faltando', tone: 'orange' },
  SHORT: { label: 'Faltou unidade', tone: 'orange' },
  DAMAGED: { label: 'Voltou avariado', tone: 'amber' },
  FOUND: { label: 'Apareceu', tone: 'green' },
  ADDED: { label: 'Item novo', tone: 'blue' },
  NOT_CHECKED: { label: 'Não conferido', tone: 'neutral' },
  PENDING: { label: 'Falta conferir', tone: 'neutral' },
};

export function inventoryChangeChip(change: InventoryChange): InventoryChip {
  return CHANGE_CHIP[change];
}

/** O que a devolução deve: faltando, faltou unidade ou voltou avariado. */
export function isInventoryProblem(change: InventoryChange): boolean {
  return change === 'MISSING' || change === 'SHORT' || change === 'DAMAGED';
}

/** Uma frase por linha do «faltando na devolução». */
export function diffLineDetail(line: RentalInventoryDiffLine): string {
  switch (line.change) {
    case 'MISSING':
      return `Saiu com ${line.startQuantity ?? 0}, não voltou.`;
    case 'SHORT':
      return `Saiu com ${line.startQuantity ?? 0}, voltou com ${line.returnQuantity ?? 0} (faltam ${line.missingQuantity}).`;
    case 'DAMAGED':
      return line.returnNote ? `Voltou avariado: ${line.returnNote}` : 'Voltou avariado.';
    default:
      return '';
  }
}

/** Devolução já conferida de aluguel encerrado: o backend congela e responde 409. */
export const INVENTORY_RETURN_FROZEN =
  'A devolução deste aluguel já foi conferida e o aluguel está encerrado. Não dá para conferir de novo.';

/**
 * Texto do aviso quando a conferência do aluguel volta 409. Devolução de aluguel encerrado é o caso
 * congelado (texto fixo); nos outros (estado do aluguel, carro vendido) vale a frase do servidor.
 */
export function rentalCheckConflictMessage(
  kind: 'CHECKIN' | 'CHECKOUT',
  rentalStatus: string,
  serverMessage: string,
): string {
  if (kind === 'CHECKOUT' && rentalStatus === 'COMPLETED') return INVENTORY_RETURN_FROZEN;
  return serverMessage;
}

export const INVENTORY_SOURCE_LABEL: Readonly<Record<InventorySource, string>> = {
  MANUAL: 'Edição manual',
  CHECKIN: 'Início do aluguel',
  CHECKOUT: 'Devolução',
  VISTORIA: 'Vistoria',
};

const STAMP = new Intl.DateTimeFormat('pt-BR', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Instante UTC do backend → «17/12/2026 · 13:40» no fuso da operação. */
export function inventoryStamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const parts = Object.fromEntries(STAMP.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts['day']}/${parts['month']}/${parts['year']} · ${parts['hour']}:${parts['minute']}`;
}

function stateText(status: InventoryStatus | null, quantity: number | null): string {
  if (!status) return 'não conferido';
  const label = INVENTORY_STATUS_LABEL[status].toLowerCase();
  return status === 'MISSING' ? label : `${label} (${quantity ?? 0})`;
}

/** «presente (1) → faltando». Observação mudou sozinha: diz isso. */
export function inventoryEventChange(e: InventoryEvent): string {
  const before = stateText(e.oldStatus, e.oldQuantity);
  const after = stateText(e.newStatus, e.newQuantity);
  if (before === after) return 'Observação alterada';
  return `${before} → ${after}`;
}

/** Uma linha em edição: estado escolhido (ou ainda nenhum), quantidade e observação. */
export interface InventoryDraftLine {
  status: InventoryStatus | null;
  quantity: number;
  note: string;
}

export type InventoryDraft = Readonly<Record<string, InventoryDraftLine>>;

/** Começa do estado gravado; item nunca conferido começa sem estado e com a quantidade padrão. */
export function draftFromItems(items: readonly VehicleInventoryItem[]): InventoryDraft {
  const out: Record<string, InventoryDraftLine> = {};
  for (const i of items) {
    out[i.itemId] = {
      status: i.status,
      quantity: i.quantity ?? i.defaultQuantity,
      note: i.note ?? '',
    };
  }
  return out;
}

/** Aplica a escolha de estado: faltando zera a quantidade; voltar a presente repõe a padrão. */
export function withStatus(
  line: InventoryDraftLine,
  status: InventoryStatus,
  defaultQuantity: number,
): InventoryDraftLine {
  if (status === 'MISSING') return { ...line, status, quantity: 0 };
  const quantity = line.quantity > 0 ? line.quantity : Math.max(1, defaultQuantity);
  return { ...line, status, quantity };
}

export function clampQuantity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(99, Math.max(0, Math.round(value)));
}

/** Itens ativos ainda sem estado (a conferência do aluguel exige todos). */
export function uncheckedItems(
  items: readonly VehicleInventoryItem[],
  draft: InventoryDraft,
): VehicleInventoryItem[] {
  return items.filter((i) => i.itemActive && !draft[i.itemId]?.status);
}

/**
 * Linhas do PUT. `onlyChanged` (edição manual): só o que mudou em relação ao gravado. Senão
 * (conferência do aluguel): todo item com estado.
 */
export function inventoryLines(
  items: readonly VehicleInventoryItem[],
  draft: InventoryDraft,
  onlyChanged: boolean,
): InventoryLineRequest[] {
  const out: InventoryLineRequest[] = [];
  for (const i of items) {
    const d = draft[i.itemId];
    if (!d?.status) continue;
    const note = d.note.trim() || null;
    const quantity = d.status === 'MISSING' ? 0 : clampQuantity(d.quantity);
    if (
      onlyChanged &&
      d.status === i.status &&
      quantity === (i.quantity ?? i.defaultQuantity) &&
      note === (i.note?.trim() || null)
    ) {
      continue;
    }
    out.push({ itemId: i.itemId, status: d.status, quantity, note });
  }
  return out;
}
