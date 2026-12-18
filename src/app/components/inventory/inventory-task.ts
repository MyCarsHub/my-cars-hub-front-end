import { InventorySource, VehicleInventoryItem } from '../../types/inventory.types';
import { NOTE_BODY_MAX, NOTE_TITLE_MAX, NoteRequest } from '../../types/note.types';
import { INVENTORY_SOURCE_LABEL, InventoryDraft } from '../../utils/inventory-view';

/** Início da linha de cada item no corpo da tarefa; também é como se reconhece a tarefa. */
const BULLET = '• ';

/** Itens que a conferência deixou faltando ou avariados, na ordem do catálogo. */
export function attentionItems(
  items: readonly VehicleInventoryItem[],
  draft: InventoryDraft,
): VehicleInventoryItem[] {
  return items.filter((i) => {
    const s = draft[i.itemId]?.status;
    return s === 'MISSING' || s === 'DAMAGED';
  });
}

function names(list: readonly VehicleInventoryItem[]): string {
  const quoted = list.map((i) => `«${i.name}»`);
  if (quoted.length <= 1) return quoted.join('');
  return `${quoted.slice(0, -1).join(', ')} e ${quoted[quoted.length - 1]}`;
}

function verb(items: readonly VehicleInventoryItem[], draft: InventoryDraft): string {
  const missing = items.some((i) => draft[i.itemId]?.status === 'MISSING');
  const damaged = items.some((i) => draft[i.itemId]?.status === 'DAMAGED');
  if (missing && damaged) return 'repor ou consertar';
  return missing ? 'repor' : 'consertar ou trocar';
}

/** «para repor «Macaco»» / «para repor ou consertar 2 itens: «Macaco» e «Tapetes»». */
function what(items: readonly VehicleInventoryItem[], draft: InventoryDraft): string {
  const list = attentionItems(items, draft);
  const v = verb(list, draft);
  return list.length === 1 ? `${v} ${names(list)}` : `${v} ${list.length} itens: ${names(list)}`;
}

/**
 * O item já tem tarefa aberta em Anotações. Cada texto é título + corpo da nota: o título é
 * cortado no limite e pode perder itens, mas o corpo traz uma linha «• Nome: …» por item.
 */
export function hasOpenTask(item: VehicleInventoryItem, openTexts: readonly string[]): boolean {
  const quoted = `«${item.name}»`;
  const bullet = `${BULLET}${item.name}:`;
  return openTexts.some((t) => t.includes(quoted) || t.includes(bullet));
}

/** «Já existe uma tarefa aberta em Anotações para «Macaco».»; `null` quando nenhum item tem. */
export function openTaskLine(
  items: readonly VehicleInventoryItem[],
  draft: InventoryDraft,
  openTitles: readonly string[],
): string | null {
  const covered = attentionItems(items, draft).filter((i) => hasOpenTask(i, openTitles));
  if (covered.length === 0) return null;
  const head = covered.length > 1 ? 'Já existem tarefas abertas' : 'Já existe uma tarefa aberta';
  return `${head} em Anotações para ${names(covered)}.`;
}

/** Texto da caixinha do resumo; `null` quando nada precisa de atenção. */
export function restockTaskLabel(
  items: readonly VehicleInventoryItem[],
  draft: InventoryDraft,
): string | null {
  if (attentionItems(items, draft).length === 0) return null;
  return `Criar uma tarefa em Anotações para ${what(items, draft)}`;
}

/**
 * A tarefa em Anotações, vinculada ao carro: título curto e uma linha por item com o estado e
 * a observação da conferência. `null` quando nada ficou faltando nem avariado.
 */
export function restockTask(
  items: readonly VehicleInventoryItem[],
  draft: InventoryDraft,
  vehicleId: string,
  source: InventorySource,
): NoteRequest | null {
  const list = attentionItems(items, draft);
  if (list.length === 0) return null;
  const w = what(items, draft);
  const title = (w.charAt(0).toUpperCase() + w.slice(1)).slice(0, NOTE_TITLE_MAX);
  const lines = list.map((i) => {
    const d = draft[i.itemId];
    const state = d?.status === 'MISSING' ? 'faltando' : 'avariado';
    const note = d?.note.trim();
    return `${BULLET}${i.name}: ${state}${note ? `. ${note}` : '.'}`;
  });
  const body = [...lines, '', `Criada na conferência do inventário (${INVENTORY_SOURCE_LABEL[source]}).`]
    .join('\n')
    .slice(0, NOTE_BODY_MAX);
  return { title, body, kind: 'TASK', dueDate: null, linkType: 'VEHICLE', linkId: vehicleId };
}
