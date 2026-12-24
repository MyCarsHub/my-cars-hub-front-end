import { SegmentedTabsOption } from '../../../components/core/segmented-tabs/segmented-tabs';
import { CouponDuration } from '../../../types/admin-coupon.types';

export type DiscountKind = 'AMOUNT' | 'PERCENT';
export type Audience = 'COMPANY' | 'OPEN';

/** Teto de meses do servidor (`AdminCouponService.MAX_MONTHS`). */
export const MAX_MONTHS = 36;

export const AUDIENCE_OPTIONS: readonly SegmentedTabsOption<Audience>[] = [
  { value: 'COMPANY', label: 'Uma empresa', testId: 'coupon-audience-company' },
  { value: 'OPEN', label: 'Qualquer pessoa', testId: 'coupon-audience-open' },
];

export const KIND_OPTIONS: readonly SegmentedTabsOption<DiscountKind>[] = [
  { value: 'AMOUNT', label: 'Em R$', testId: 'coupon-kind-amount' },
  { value: 'PERCENT', label: 'Em %', testId: 'coupon-kind-percent' },
];

export const DURATION_OPTIONS: readonly SegmentedTabsOption<CouponDuration>[] = [
  { value: 'ONCE', label: 'Uma vez', testId: 'coupon-duration-once' },
  { value: 'REPEATING', label: 'Por meses', testId: 'coupon-duration-repeating' },
  { value: 'FOREVER', label: 'Para sempre', testId: 'coupon-duration-forever' },
];

/** Código que só vale em plano anual: o servidor aceita este número de meses e nenhum outro. */
export const YEARLY_CODE_MONTHS = 12;

interface MonthsRule {
  min: number;
  max: number;
  error: string;
}

export const ANY_MONTHS: MonthsRule = { min: 1, max: MAX_MONTHS, error: `De 1 a ${MAX_MONTHS} meses.` };
export const YEARLY_CODE_ONLY: MonthsRule = {
  min: YEARLY_CODE_MONTHS,
  max: YEARLY_CODE_MONTHS,
  error: `Código para plano anual precisa durar ${YEARLY_CODE_MONTHS} meses.`,
};

/**
 * `yearlyOnly` = o cupom só cobre planos anuais. No código aberto a regra é certa; na empresa, só a
 * prévia diz se vira código ou desconto direto na assinatura, então a dica avisa dos dois casos.
 */
export function durationHint(duration: CouponDuration, yearlyOnly: boolean, open: boolean): string {
  switch (duration) {
    case 'ONCE':
      return 'O desconto entra só na próxima fatura do cliente.';
    case 'FOREVER':
      return 'O desconto começa na próxima fatura e vale em todas, até você desativar o cupom.';
    default: {
      const start = 'O desconto começa na próxima fatura do cliente.';
      if (!yearlyOnly) return `${ANY_MONTHS.error} ${start}`;
      return open
        ? `${YEARLY_CODE_ONLY.error} ${start}`
        : `${ANY_MONTHS.error} Se virar código, plano anual precisa de ${YEARLY_CODE_MONTHS}. ${start}`;
    }
  }
}
