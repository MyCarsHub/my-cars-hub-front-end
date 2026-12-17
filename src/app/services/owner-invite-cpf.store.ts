import { Injectable } from '@angular/core';

/**
 * O CPF que a pessoa digitou no `/convite`, entregue ao `/convite/codigo` (aceite de proprietário
 * sem Google) para ela não digitar de novo.
 *
 * Só memória: nunca no estado do roteador (o `history.state` fica gravado no histórico do
 * navegador), nunca na URL, nunca em storage. Quem lê leva e apaga (`take`); recarregar a página
 * perde o CPF, e o campo apenas volta vazio.
 */
@Injectable({ providedIn: 'root' })
export class OwnerInviteCpfStore {
  private cpf: string | null = null;

  set(cpf: string): void {
    this.cpf = cpf || null;
  }

  /** Devolve o CPF guardado e apaga: a segunda leitura já vem vazia. */
  take(): string {
    const cpf = this.cpf ?? '';
    this.cpf = null;
    return cpf;
  }
}
