import { NoteDto, NoteMoveRequest, NotePriority } from '../../types/note.types';

/** Onde o cartão foi solto: antes/depois de outro cartão, ou no topo do grupo "Prioridade". */
export type DropTarget =
  | { readonly kind: 'card'; readonly id: string; readonly place: 'before' | 'after' }
  | { readonly kind: 'priority' }
  | { readonly kind: 'archive' };

export interface MovePlan {
  readonly request: NoteMoveRequest;
  /** A lista já na ordem nova, para a tela mudar antes do servidor responder. */
  readonly next: readonly NoteDto[];
}

/** Pendente com prioridade alta: é o que mora no grupo "Prioridade". */
export function inPriorityGroup(note: NoteDto): boolean {
  return note.status === 'OPEN' && note.priority === 'HIGH';
}

/**
 * Calcula o `POST /move` de um arrasto: vizinho de cima (`beforeId`), de baixo (`afterId`) e a
 * prioridade quando o cartão troca de grupo. Devolve `null` quando nada mudaria (soltou no mesmo
 * lugar) ou quando o alvo não serve (nota feita: a ordem do servidor põe as abertas antes).
 */
export function planMove(list: readonly NoteDto[], draggedId: string, target: DropTarget): MovePlan | null {
  const dragged = list.find((n) => n.id === draggedId);
  if (!dragged || dragged.status !== 'OPEN' || target.kind === 'archive') return null;
  const rest = list.filter((n) => n.id !== draggedId);
  const was = list.indexOf(dragged);
  const originalBefore = list[was - 1]?.id ?? null;
  const originalAfter = list[was + 1]?.id ?? null;
  const current: NotePriority = dragged.priority ?? 'NORMAL';

  let insert: number;
  let wanted: NotePriority;
  if (target.kind === 'priority') {
    insert = 0;
    wanted = 'HIGH';
  } else {
    const idx = rest.findIndex((n) => n.id === target.id);
    if (idx < 0 || rest[idx].status !== 'OPEN') return null;
    insert = target.place === 'before' ? idx : idx + 1;
    wanted = inPriorityGroup(rest[idx]) ? 'HIGH' : 'NORMAL';
  }
  const beforeId = rest[insert - 1]?.id ?? null;
  const afterId = rest[insert]?.id ?? null;
  const priority = wanted === current ? null : wanted;
  if (!priority && beforeId === originalBefore && afterId === originalAfter) return null;
  if (!priority && !beforeId && !afterId) return null;

  const moved: NoteDto = { ...dragged, priority: wanted };
  const next = [...rest.slice(0, insert), moved, ...rest.slice(insert)];
  return { request: { beforeId, afterId, priority }, next };
}
