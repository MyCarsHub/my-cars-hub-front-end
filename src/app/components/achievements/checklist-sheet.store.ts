import { Injectable, signal } from '@angular/core';

/**
 * Pedido de uma vez para abrir a folha ao chegar no Dashboard: o "Ver os 4 passos" dos cartões
 * de próximo passo navega com `history.state[OPEN_CHECKLIST_STATE_KEY] = true`; o Dashboard abre
 * a folha e apaga a marca (não volta no Voltar nem na recarga).
 */
export const OPEN_CHECKLIST_STATE_KEY = 'openChecklistSheet';

/**
 * A folha "Comece por aqui" está aberta? (canvas "Checklist: onde fica", 08/12, opção A.)
 *
 * Quem abre: o chip "Passo X de 4" do menu e o link "Ver os passos" do cartão do nível no
 * Dashboard. Quem desenha: o menu (`ChecklistSheetHost`), uma vez só, fora da gaveta do
 * celular, para a folha abrir em qualquer tela e sobreviver ao fechamento da gaveta.
 */
@Injectable({ providedIn: 'root' })
export class ChecklistSheetStore {
  private readonly _open = signal(false);
  readonly isOpen = this._open.asReadonly();

  open(): void {
    this._open.set(true);
  }

  close(): void {
    this._open.set(false);
  }
}
