/**
 * Prestação de contas por e-mail ao proprietário. Espelha
 * `insights/ownerpayouts/statementemail` do back (PR #753).
 */

/** A chave da empresa: "Enviar prestação de contas por e-mail ao proprietário". Nasce desligada. */
export interface OwnerStatementEmailSettings {
  enabled: boolean;
}

/** Um proprietário: a chave da empresa, se ele tem e-mail e se pediu para não receber. */
export interface OwnerStatementEmailOwner {
  companyEnabled: boolean;
  hasEmail: boolean;
  optedOut: boolean;
}

/** SENT ou FAILED (o provedor recusou: tente de novo depois do intervalo). */
export type StatementEmailSendStatus = 'SENT' | 'FAILED';

/** Resultado do "Enviar por e-mail" de um período encerrado. */
export interface StatementEmailSend {
  period: string;
  status: StatementEmailSendStatus;
  /** Quando saiu; nulo se falhou. */
  sentAt: string | null;
  /** Envios do período, contando os automáticos. */
  attempts: number;
}
