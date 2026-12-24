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

export const DURATION_HINT: Record<CouponDuration, string> = {
  ONCE: 'O desconto entra só na próxima fatura do cliente.',
  REPEATING: `De 1 a ${MAX_MONTHS} meses. O desconto começa na próxima fatura do cliente.`,
  FOREVER: 'O desconto começa na próxima fatura e vale em todas, até você desativar o cupom.',
};
