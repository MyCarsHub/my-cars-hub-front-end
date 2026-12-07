/**
 * A conta da barra de etapas das telas de criação (Novo aluguel, Novo motorista).
 * Cada tela diz quais cards entram e quando cada um está pronto; a conta é a mesma.
 */
export type ProgressSegment = 'done' | 'current' | 'todo';

export interface CreateProgress {
  /** Cards com os campos obrigatórios válidos. */
  done: number;
  total: number;
  /** "Etapa X de N": o primeiro card ainda não pronto (o último, quando todos estão). */
  step: number;
  /** Inteiro, arredondado para baixo: 1 de 8 = 12%. */
  percent: number;
  segments: ProgressSegment[];
}

/**
 * O que a barra conta como feito. Um card que já abre pronto (os índices em `prefilled`) só
 * conta quando todos os de cima estão prontos: senão a barra abriria acima de 0% sem o usuário
 * ter feito nada (as pranchas abrem em 0%).
 */
export function progressDone(
  complete: readonly boolean[],
  prefilled: ReadonlySet<number>,
): boolean[] {
  let allAbove = true;
  return complete.map((ok, i) => {
    const done = ok && (!prefilled.has(i) || allAbove);
    allAbove = allAbove && ok;
    return done;
  });
}

/**
 * `cards[i]` = o card `i` tem tudo o que é obrigatório. Pronto é contado card a card (um card
 * do meio pode estar pronto antes de um de cima); a etapa atual é o primeiro que falta.
 */
export function createProgress(cards: readonly boolean[]): CreateProgress {
  const total = cards.length;
  const done = cards.filter(Boolean).length;
  const current = cards.findIndex((ok) => !ok);
  return {
    done,
    total,
    step: current >= 0 ? current + 1 : total,
    percent: total ? Math.floor((done * 100) / total) : 0,
    segments: cards.map((ok, i) => (ok ? 'done' : i === current ? 'current' : 'todo')),
  };
}
