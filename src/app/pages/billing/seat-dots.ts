/** Acima disto as bolinhas viram textura: só o número conta. */
const MAX_DOTS = 104;

/** Uma bolinha por vaga do plano, na Assinatura e na confirmação do pagamento. */
export function seatDots<T>(total: number, dot: (index: number) => T): T[] {
  return total > MAX_DOTS ? [] : Array.from({ length: total }, (_, index) => dot(index));
}
