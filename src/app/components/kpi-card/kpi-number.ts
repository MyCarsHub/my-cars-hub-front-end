import { formatBrl } from '../../pipes/brl.pipe';

/**
 * How a numeric `value`/`countTo` becomes text. The count-up animates the NUMBER and formats
 * every frame, so the last frame is exactly the final formatted value.
 *
 * - `integer`: 1.234
 * - `decimal`: 1.234,5 (see `decimals`, default 1)
 * Money follows the owner rule of 18/11/2026: full pt-BR WITH cents everywhere a person reads a
 * value (card, table, tooltip); only a chart AXIS abbreviates. All three money texts below come
 * from the one formatter, `formatBrl` (`pipes/brl.pipe.ts`).
 *
 * - `brl`: value in reais  -> R$ 1.234,00
 * - `brl-cents`: value in cents -> R$ 12,34
 * - `brl-cents-whole`: DEPRECATED alias of `brl-cents` (cents -> R$ 45.900,00). It used to drop
 *   the cents; kept so existing callers compile while the page lots move to `brl-cents`
 * - `brl-cents-compact`: cents as an AXIS label only (150000 -> R$ 1,5k; 1000000 -> R$ 10k; 5000 -> R$ 50)
 * - `percent`: value is already in percent points (62.5 -> 62,5%; 50 -> 50%; `decimals` fixes the digits)
 * - `ratio`: value is 0..1 (0.625 -> 63%)
 */
export type KpiNumberFormat = 'integer' | 'decimal' | 'brl' | 'brl-cents' | 'brl-cents-compact' | 'brl-cents-whole' | 'percent' | 'ratio';

const decimalFormatter = (digits: number, min = digits) =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: digits }); // gate-ok: fe-money-format moved from kpi-card.ts; counts and percents only, money goes through formatBrl
/** Percent without `decimals`: up to one decimal, none when whole (50%, 66,7%). */
const percentText = (n: number, decimals: number | null): string =>
  `${(decimals === null ? decimalFormatter(1, 0) : decimalFormatter(decimals)).format(n)}%`;

/** R$ 10k / R$ 1,5k / R$ 50: one decimal at most, none when whole. */
function compactBrl(reais: number): string {
  const abs = Math.abs(reais);
  const sign = reais < 0 ? '-' : '';
  if (abs >= 1000) return `${sign}R$ ${decimalFormatter(1, 0).format(Math.round(abs / 100) / 10)}k`;
  return `${sign}R$ ${decimalFormatter(0).format(Math.round(abs))}`;
}

/** Pure: the text of `n` in `kind`. Exported so specs and pages share the one rule. */
export function formatKpiNumber(kind: KpiNumberFormat, n: number, decimals: number | null = null): string {
  switch (kind) {
    case 'integer':
      return decimalFormatter(0).format(Math.round(n));
    case 'decimal':
      return decimalFormatter(decimals ?? 1).format(n);
    case 'brl':
      return formatBrl(n, 'reais');
    case 'brl-cents':
    case 'brl-cents-whole':
      return formatBrl(n, 'cents');
    case 'brl-cents-compact':
      return compactBrl(n / 100);
    case 'percent':
      return percentText(n, decimals);
    case 'ratio':
      return percentText(n * 100, decimals);
  }
}
