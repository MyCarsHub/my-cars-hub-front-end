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

/**
 * No envio: SENT, FAILED (não saiu: tente de novo depois do intervalo) ou UNKNOWN (a resposta do
 * provedor se perdeu: pode ter chegado). Na consulta do período: NONE (nunca enviado), SENDING,
 * SENT, FAILED ou UNKNOWN; reenvio que falhou não tira o período de SENT nem de UNKNOWN.
 */
export type StatementEmailSendStatus = 'NONE' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';

/** O envio de um período (`StatementEmailSendDto`): `sentAt` é quando o período saiu, nulo se não saiu. */
export interface StatementEmailSend {
  period: string;
  status: StatementEmailSendStatus;
  /** Quando saiu; nulo se falhou. */
  sentAt: string | null;
  /** Envios do período, contando os automáticos. */
  attempts: number;
}
