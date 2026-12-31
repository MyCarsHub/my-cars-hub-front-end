import { formatBRL } from '../types/dashboard.types';
import { LeftOutCar, PayoutChange, PayoutChangeFieldName } from '../types/owner-payout-edit.types';
import { MarkPeriodRequest, PayoutPeriodRef, PeriodStatement } from '../types/owner-period.types';
import { PayoutFrequency } from '../types/owner.types';
import { statementState } from './owner-payout-now';
import { fullDate, percentText } from './owners-view';
import { canMarkPeriod, dayMonth, frequencyNoun, periodContaining, periodRange, periodTitle } from './payout-periods';
import { pixDaysText } from './pix-days';
import { companyRoleLabel } from './role-labels';
import { formatDayMonth, formatFullDate, formatTime, parseServerTime } from './server-time';

/** Textos do repasse editável: datas escolhidas, o que ficou de fora e quem mudou o quê. */

/** Datas fora do ritmo do proprietário não são "a semana": mostra só o intervalo. */
export function payoutTitle(p: PayoutPeriodRef): string {
  const natural = periodContaining(p.frequency, p.start);
  return natural.start === p.start && natural.end === p.end ? periodTitle(p) : periodRange(p);
}

/** Por que o repasse, lido de novo, não pode mais ser marcado; null = pode. */
export function cannotMark(s: PeriodStatement, today: string): string | null {
  if (s.status === 'PAID') {
    const pix = s.paidOn ? `, com Pix em ${pixDaysText(s, dayMonth)}` : '';
    return `Alguém já marcou este repasse como feito${pix}. Nada foi marcado agora.`;
  }
  if (s.status !== 'PENDING') return 'Este repasse não tem mais nada para marcar.';
  if (canMarkPeriod(s.period, today) || statementState(s, today) === 'early') return null;
  if (s.complement !== undefined) return 'Ainda não há o que repassar neste período.';
  return `As datas mudaram: este repasse agora vai até ${dayMonth(s.period.end)} e só dá para marcar depois desse dia.`;
}

/**
 * O back devolve a marca que já existia, sem mudar nada: com valor ou dia diferente do enviado,
 * foi outra pessoa que marcou primeiro. Sem valor enviado (total negativo), só o dia conta.
 */
export function isOtherMark(s: PeriodStatement, sent: MarkPeriodRequest): boolean {
  if (s.status !== 'PAID') return false;
  return s.paidOn !== sent.paidOn || (sent.amountCents !== null && s.paidAmountCents !== sent.amountCents);
}

/** "Sugestão da semana", "da quinzena" ou "do mês". */
export function suggestionLabel(f: PayoutFrequency): string {
  return `Sugestão ${f === 'MONTHLY' ? 'do' : 'da'} ${frequencyNoun(f)}`;
}

/**
 * "menos 10% de taxa" ou "menos R$ 50,00 de taxa": o valor vem do back. "sem taxa" só quando o
 * proprietário não paga taxa; taxa fixa que não entrou neste período não diz nada.
 */
export function feeLess(feeType: string | null, feeValue: number | null, feeCents: number): string {
  if (feeType === 'PERCENT' && feeValue) return `menos ${percentText(feeValue)}% de taxa`;
  if (feeCents === 0) return feeValue ? '' : 'sem taxa';
  return `menos ${formatBRL(feeCents)} de taxa`;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

export function sinceLabel(since: string | null): string {
  return since ? `Conta desde ${fullDate(since)}` : 'Conta desde o início';
}

export function paymentsLabel(n: number): string {
  return n === 1 ? '1 pagamento' : `${n} pagamentos`;
}

export function leftOutReason(car: LeftOutCar, ownerName: string): string {
  return `O ${car.plate} só conta para ${firstName(ownerName)} desde ${fullDate(car.since)}.`;
}

/** "hoje às 10h18", "21/12 às 09h05" ou "21/12/2025 às 09h05". `today` é o dia de São Paulo. */
export function changeWhen(at: string, today: string): string {
  const date = parseServerTime(at);
  if (!date) return '';
  const day = formatFullDate(date);
  const time = formatTime(date).replace(':', 'h');
  if (day === fullDate(today)) return `hoje às ${time}`;
  const short = day.slice(6) === today.slice(0, 4) ? formatDayMonth(date) : day;
  return `${short} às ${time}`;
}

function field(c: PayoutChange, name: PayoutChangeFieldName) {
  return c.fields.find((f) => f.name === name) ?? null;
}

/** As datas de antes e de depois; a ponta que não mudou vem do período da linha. */
export function changedDates(c: PayoutChange): { from: string | null; to: string | null } {
  const start = field(c, 'start');
  const end = field(c, 'end');
  const range = (a: string | null | undefined, b: string | null | undefined) =>
    a && b ? periodRange({ start: a, end: b }) : null;
  return {
    from: range(start ? start.from : c.periodStart, end ? end.from : c.periodEnd),
    to: range(start ? start.to : c.periodStart, end ? end.to : c.periodEnd),
  };
}

const NOBODY = 'Alguém da equipe';

/** "Marina, Dono, mudou as datas hoje às 10h18. Antes: 07/12 a 13/12." */
export function datesChangedLine(changes: readonly PayoutChange[], today: string): string | null {
  const last = changes.find((c) => c.kind === 'DATES');
  if (!last) return null;
  const who = [last.byName ?? NOBODY, last.byRole ? companyRoleLabel(last.byRole) : null];
  const before = changedDates(last).from;
  return (
    `${who.filter(Boolean).join(', ')}${last.byRole ? ',' : ''} mudou as datas ${changeWhen(last.at, today)}.` +
    (before ? ` Antes: ${before}.` : '')
  );
}

export interface ChangeView {
  title: string;
  who: string;
  lines: string[];
}

function verb(c: PayoutChange): string {
  switch (c.kind) {
    case 'MARKED':
      return 'marcou como repassado';
    case 'EDITED':
      return 'editou o repasse';
    case 'UNMARKED':
      return 'desfez o repasse';
    case 'RECEIPT':
      return field(c, 'receipt')?.from ? 'trocou o comprovante' : 'anexou o comprovante';
    case 'DATES':
      return 'mudou as datas';
    case 'CAR_SINCE':
      return `mudou desde quando o ${c.plate ?? 'carro'} conta`;
    case 'COMPLEMENT':
      return 'repassou a diferença';
    case 'COMPLEMENT_UNDONE':
      return 'desfez o repasse da diferença';
    default:
      return 'mudou o repasse';
  }
}

const money = (cents: string | null) => (cents === null ? '—' : formatBRL(Number(cents)));
const since = (day: string | null) => (day ? fullDate(day) : 'o início');

function lines(c: PayoutChange): string[] {
  const amount = field(c, 'amountCents');
  const paidOn = field(c, 'paidOn');
  if (c.kind === 'MARKED' || c.kind === 'COMPLEMENT') {
    const parts = [
      paidOn?.to ? `Pix em ${dayMonth(paidOn.to)}` : null,
      amount?.to != null ? money(amount.to) : null,
    ].filter(Boolean);
    return parts.length ? [parts.join(', ')] : [];
  }
  if (c.kind === 'DATES') {
    const { from, to } = changedDates(c);
    return from && to ? [`De ${from} para ${to}`] : [];
  }
  if (c.kind === 'CAR_SINCE') {
    const s = field(c, 'since');
    return s ? [`Antes desde ${since(s.from)}, agora desde ${since(s.to)}`] : [];
  }
  if (c.kind === 'UNMARKED' || c.kind === 'COMPLEMENT_UNDONE') return [];
  const out: string[] = [];
  if (amount) out.push(`Valor: de ${money(amount.from)} para ${money(amount.to)}`);
  if (paidOn) {
    const day = (d: string | null) => (d ? dayMonth(d) : '—');
    out.push(`Dia do Pix: de ${day(paidOn.from)} para ${day(paidOn.to)}`);
  }
  const receipt = field(c, 'receipt');
  if (receipt?.to) out.push(receipt.to);
  return out;
}

export function changeView(c: PayoutChange, today: string): ChangeView {
  return {
    title: `${c.byName ?? NOBODY} ${verb(c)}`,
    who: [c.byRole ? companyRoleLabel(c.byRole) : null, changeWhen(c.at, today)]
      .filter(Boolean)
      .join(', '),
    lines: lines(c),
  };
}
