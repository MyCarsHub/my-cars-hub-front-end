import { Injectable, signal } from '@angular/core';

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
