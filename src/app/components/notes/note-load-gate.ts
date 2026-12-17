/**
 * Quem pode escrever a lista da tela: só a resposta do pedido mais novo, e nunca uma resposta
 * que saiu antes de uma mudança otimista (arquivar, mover, prioridade, concluir). Essa resposta
 * mostra a lista de antes da mudança e devolveria o cartão arquivado ou a ordem velha; ela é
 * descartada e a lista é pedida de novo quando as mudanças em voo terminam.
 */
export class NoteLoadGate {
  private latest = 0;
  /** O pedido cuja resposta ainda vale (0: nenhum). */
  private live = 0;
  private changes = 0;
  private reloadWanted = false;

  constructor(private readonly reload: () => void) {}

  /** Um pedido da lista vai sair. `null`: há mudança em voo, a lista volta depois dela. */
  start(): number | null {
    if (this.changes > 0) {
      this.reloadWanted = true;
      return null;
    }
    this.live = ++this.latest;
    return this.live;
  }

  /** A resposta do pedido `ticket` chegou: `true` quando ela ainda é a que a tela mostra. */
  accept(ticket: number): boolean {
    if (ticket !== this.live) return false;
    this.live = 0;
    return true;
  }

  /** Uma mudança otimista começou: a resposta em voo já nasceu velha. */
  begin(): void {
    this.changes++;
    if (this.live) {
      this.live = 0;
      this.reloadWanted = true;
    }
  }

  /** A mudança terminou (deu certo ou não): sem outra em voo, a lista pedida no meio sai agora. */
  settle(): void {
    this.changes = Math.max(0, this.changes - 1);
    if (this.changes === 0 && this.reloadWanted) {
      this.reloadWanted = false;
      this.reload();
    }
  }
}
