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

/** Os blocos da ordem do servidor: abertas HIGH, abertas NORMAL, depois as feitas. */
type Group = 'HIGH' | 'NORMAL' | 'DONE';

function groupOf(note: NoteDto): Group {
  if (note.status !== 'OPEN') return 'DONE';
  return note.priority === 'HIGH' ? 'HIGH' : 'NORMAL';
}

/**
 * Vizinho que o servidor aceita: só do mesmo bloco. A posição é contada por empresa, mas a lista
 * ordena por situação e prioridade antes dela; um vizinho de outro bloco tem posição invertida
 * e o `POST /move` responderia 409.
 */
function sameGroup(note: NoteDto | undefined, group: Group): string | null {
  return note && groupOf(note) === group ? note.id : null;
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
  const current: NotePriority = dragged.priority ?? 'NORMAL';
  const originalBefore = sameGroup(list[was - 1], current);
  const originalAfter = sameGroup(list[was + 1], current);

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
  const beforeId = sameGroup(rest[insert - 1], wanted);
  const afterId = sameGroup(rest[insert], wanted);
  const priority = wanted === current ? null : wanted;
  if (!priority && beforeId === originalBefore && afterId === originalAfter) return null;
  if (!priority && !beforeId && !afterId) return null;

  const moved: NoteDto = { ...dragged, priority: wanted };
  const next = [...rest.slice(0, insert), moved, ...rest.slice(insert)];
  return { request: { beforeId, afterId, priority }, next };
}

/**
 * "Mover para cima/baixo" do menu: uma posição dentro do próprio grupo, pelo mesmo `POST /move`
 * do arrasto (teclado e quem não arrasta, WCAG 2.5.7). `null` na ponta do grupo.
 */
export function planStep(list: readonly NoteDto[], id: string, dir: 'up' | 'down'): MovePlan | null {
  const note = list.find((n) => n.id === id);
  if (!note || note.status !== 'OPEN') return null;
  const group = list.filter((n) => groupOf(n) === groupOf(note));
  const at = group.indexOf(note);
  const other = group[dir === 'up' ? at - 1 : at + 1];
  if (!other) return null;
  return planMove(list, id, { kind: 'card', id: other.id, place: dir === 'up' ? 'before' : 'after' });
}
