/**
 * Contrato do Buscador de multas nas Integrações (FEAT-0676, back-end PR #777):
 * `GET /companies/current/fine-lookup/stats` e `/history`. Todo dinheiro vem em centavos, já
 * somado no servidor: a tela só formata.
 */

export type FineLookupStatsPeriod = 'MONTH' | 'QUARTER' | 'ALL';

/** `FineLookupStatsDto`. */
export interface FineLookupStats {
  readonly period: FineLookupStatsPeriod;
  /** Primeiro dia do período (`yyyy-MM-dd`, Brasília); `null` em `ALL`. */
  readonly from: string | null;
  readonly lookups: {
    readonly total: number;
    /** Automáticas (a passada agendada e a da devolução). */
    readonly scheduled: number;
    /** Avulsas ("Buscar agora"). */
    readonly oneOff: number;
    readonly billedCents: number;
  };
  readonly fines: {
    readonly count: number;
    readonly amountCents: number;
    readonly points: number;
    /** Carros distintos com essas multas. */
    readonly vehicles: number;
    /** Ainda sem pagar (`PENDING` ou `CONTESTED`). */
    readonly open: number;
  };
  /** Um item por mês com consulta ou multa, do mais recente ao mais antigo. */
  readonly months: readonly FineLookupStatsMonth[];
}

export interface FineLookupStatsMonth {
  /** `yyyy-MM`. */
  readonly month: string;
  readonly lookups: number;
  readonly scheduled: number;
  readonly oneOff: number;
  readonly billedCents: number;
  readonly finesFound: number;
}

/** `ONE_OFF`: uma busca avulsa; `SCHEDULED`: a passada automática de um dia, agrupada. */
export type FineLookupHistoryKind = 'ONE_OFF' | 'SCHEDULED';

/** `FineLookupHistoryPageDto.Item`. */
export interface FineLookupHistoryItem {
  readonly kind: FineLookupHistoryKind | string;
  /** `yyyy-MM-dd`. */
  readonly day: string;
  /** Instante ISO; `null` enquanto não terminou. */
  readonly finishedAt: string | null;
  /** `null` no grupo automático. */
  readonly runId: string | null;
  readonly vehicleId: string | null;
  readonly plate: string | null;
  readonly brand: string | null;
  readonly model: string | null;
  /** 1 na avulsa; carros consultados no grupo. */
  readonly lookups: number;
  /** Consultas sem resposta (falha, inválida, sem saldo, mal configurada). */
  readonly failed: number;
  /** Desfecho da avulsa (`COMPLETED`, `NOT_FOUND`, `PENDING`, `FAILED`…); `null` no grupo. */
  readonly outcome: string | null;
  readonly finesFound: number;
  /** Valor cobrado como gravado; `null` = não cobrado. */
  readonly billedCents: number | null;
}

/** `FineLookupHistoryPageDto`: `page` começa em 0. */
export interface FineLookupHistoryPage {
  readonly content: readonly FineLookupHistoryItem[];
  readonly page: number;
  readonly size: number;
  readonly total: number;
}
