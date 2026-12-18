/** Como a tela pede a lista de novo: inteira (página 0) ou a próxima página ("Carregar mais"). */
export interface NoteLoadReplay {
  readonly first: () => void;
  readonly more: () => void;
}

/**
 * Quem pode escrever a lista da tela: só a resposta do pedido mais novo, e nunca uma resposta
 * que saiu antes de uma mudança otimista (arquivar, mover, prioridade, concluir, reabrir). Essa
 * resposta mostra a lista de antes da mudança e devolveria o cartão arquivado, a ordem velha ou
 * a nota feita de novo; ela é descartada e o mesmo pedido sai de novo quando as mudanças em voo
 * terminam. "Carregar mais" também espera a lista inteira que ainda está em voo, para não
 * descartá-la nem somar uma página a uma lista velha.
 */
export class NoteLoadGate {
  private latest = 0;
  /** O pedido cuja resposta ainda vale (0: nenhum) e a página dele. */
  private live = 0;
  private livePage = 0;
  private changes = 0;
  private wantFirst = false;
  private wantMore = false;

  constructor(private readonly replay: NoteLoadReplay) {}

  /**
   * Um pedido da página `page` vai sair. `null`: ele espera e sai sozinho depois.
   * Lista inteira nova (filtro, busca, salvar): um "Carregar mais" que esperava pela lista
   * anterior não vale mais. Só a recarga da própria mudança (`keepMore`) o mantém na fila.
   */
  start(page: number, keepMore = false): number | null {
    if (page === 0 && !keepMore) this.wantMore = false;
    const firstInFlight = this.live !== 0 && this.livePage === 0;
    if (this.changes > 0 || (page > 0 && firstInFlight)) {
      this.want(page);
      return null;
    }
    this.live = ++this.latest;
    this.livePage = page;
    return this.live;
  }

  /** A resposta do pedido `ticket` chegou: `true` quando ela ainda é a que a tela mostra. */
  accept(ticket: number): boolean {
    if (ticket !== this.live) return false;
    this.live = 0;
    return true;
  }

  /** A resposta aceita já está na tela: o pedido que esperava por ela sai agora. */
  landed(): void {
    this.flush();
  }

  /** Uma mudança otimista começou: a resposta em voo já nasceu velha. */
  begin(): void {
    this.changes++;
    if (this.live) {
      this.want(this.livePage);
      this.live = 0;
    }
  }

  /** A mudança terminou (deu certo ou não): sem outra em voo, o pedido que esperava sai agora. */
  settle(): void {
    this.changes = Math.max(0, this.changes - 1);
    this.flush();
  }

  private want(page: number): void {
    if (page === 0) this.wantFirst = true;
    else this.wantMore = true;
  }

  /**
   * Primeiro a lista inteira; a próxima página só depois que ela chegar. O `first` da tela
   * pede a página 0 com `keepMore`, então o "Carregar mais" em espera continua na fila.
   */
  private flush(): void {
    if (this.changes > 0 || this.live !== 0) return;
    if (this.wantFirst) {
      this.wantFirst = false;
      this.replay.first();
      return;
    }
    if (this.wantMore) {
      this.wantMore = false;
      this.replay.more();
    }
  }
}
