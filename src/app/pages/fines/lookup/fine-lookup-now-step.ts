import { Signal, TemplateRef, effect, untracked } from '@angular/core';

/**
 * O que cada passo do modal "Buscar agora" mostra na moldura única (canvas "Multas: redesenho
 * (15/12)", `MultRedBuscarAgora`): título, subtítulo, rodapé de ações e se há envio em voo.
 * Escolher, confirmar e acompanhar trocam dentro da MESMA folha, sem abrir outra por cima.
 */
export interface LookupStepChrome {
  readonly title: string;
  readonly subtitle: string | null;
  readonly footer: TemplateRef<unknown> | null;
  readonly busy: boolean;
}

/**
 * Avisa o modal sempre que a moldura do passo muda. Num efeito, e não no meio da detecção:
 * o modal grava num sinal e redesenha na próxima volta, sem `ExpressionChanged`.
 */
export function emitStepChrome(
  read: () => LookupStepChrome,
  emit: (chrome: LookupStepChrome) => void,
): void {
  effect(() => {
    const chrome = read();
    untracked(() => emit(chrome));
  });
}

/** O tipo do rodapé lido por `viewChild`: `undefined` até o template existir. */
export type FooterQuery = Signal<TemplateRef<unknown> | undefined>;
