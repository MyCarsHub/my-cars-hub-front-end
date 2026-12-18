/**
 * Contrato do preço da busca de multas no admin (FEAT-0684, back em produção) e do saldo da
 * Direct Data (V199). Todo dinheiro vem em centavos inteiros e é calculado no servidor: a tela só
 * mostra o que recebe.
 */

/** Uma fonte da Direct Data com o custo por consulta. `code`: RENAINF, ESTADUAL, RADAR… */
export interface FineLookupPricingSource {
  readonly code: string;
  readonly label: string;
  readonly costCents: number;
  readonly enabled: boolean;
}

/** Uma versão da tabela (a em vigor ou a agendada para o próximo mês). */
export interface FineLookupPricingVersion {
  /** `yyyy-MM-dd`. */
  readonly effectiveFrom: string;
  readonly marginCents: number;
  readonly sources: readonly FineLookupPricingSource[];
  /** Soma do custo das fontes ligadas (o preço sem a margem), somada no servidor. */
  readonly sourcesCostCents: number;
  readonly unitCents: number;
}

/**
 * `GET` e `PUT /admin/finance/fines-lookup-pricing`. Depois do `PUT`, `scheduled.effectiveFrom` diz
 * quando a mudança vale: o dia 1 do primeiro mês depois do aviso de 30 dias às locadoras.
 */
export interface FineLookupPricing extends FineLookupPricingVersion {
  readonly scheduled: FineLookupPricingVersion | null;
}

/** Corpo do `PUT` e do `POST /preview`. */
export interface FineLookupPricingRequest {
  readonly marginCents: number;
  readonly sources: readonly {
    readonly code: string;
    readonly costCents: number;
    readonly enabled: boolean;
  }[];
}

/** `POST /admin/finance/fines-lookup-pricing/preview`. */
export interface FineLookupPricingPreview {
  readonly proposed: FineLookupPricingVersion;
  readonly unitCentsBefore: number;
  readonly deltaCents: number;
  readonly example: {
    readonly vehicles: number;
    /** `WEEKLY`, `BIWEEKLY`, `MONTHLY`… */
    readonly frequency: string;
    readonly lookupsPerMonth: number;
    readonly monthlyCentsBefore: number;
    readonly monthlyCents: number;
  };
}

/** Uma linha de `GET /history`: um campo alterado. `field`: `marginCents`, `RENAINF.costCents`, `RADAR.enabled`. */
export interface FineLookupPricingChange {
  readonly id: string;
  /** Instante ISO. */
  readonly changedAt: string;
  readonly changedBy: string | null;
  readonly changedByName: string | null;
  readonly effectiveFrom: string;
  readonly field: string;
  readonly oldValue: string | null;
  readonly newValue: string | null;
}

export interface ProviderBalanceTopup {
  readonly id: string;
  readonly amountCents: number;
  /** Instante ISO. */
  readonly toppedUpAt: string;
  readonly note: string | null;
  readonly createdBy: string | null;
}

/** `GET /admin/finance/directd-balance`: saldo ESTIMADO pelo gasto das buscas. */
export interface ProviderBalance {
  readonly provider: string;
  readonly balanceCents: number;
  readonly toppedUpCents: number;
  readonly spentCents: number;
  readonly trackingSince: string | null;
  readonly avgDailySpendCents: number;
  readonly daysLeft: number | null;
  readonly alertThresholdCents: number;
  readonly low: boolean;
  readonly lastAlertSentAt: string | null;
  readonly topups: readonly ProviderBalanceTopup[];
}

export interface ProviderBalanceTopupRequest {
  readonly amountCents: number;
  readonly note: string | null;
}

/** `POST /admin/finance/directd-balance/topups/preview`: valor da recarga em centavos (> 0). */
export interface ProviderBalanceTopupPreviewRequest {
  readonly amountCents: number;
}

/** Prévia sem gravar: o saldo estimado de agora e o que ficaria com a recarga (centavos). */
export interface ProviderBalanceTopupPreview {
  readonly balanceBeforeCents: number;
  readonly balanceAfterCents: number;
}
