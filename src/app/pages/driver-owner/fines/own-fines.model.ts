import type { ListKpis } from '../../../components/lists/list-kpis/list-kpis';
import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import type { DriverFine } from '../../../types/driver-fine.types';
import { fineAgencyText } from '../../../utils/fine-display';
import { FINE_SEVERITY_META, FINE_STATUS_META } from '../../../utils/status-maps';
import { ddmm, ddmmyyyy, plural } from '../../driver-finance/driver-finance.calc';

export type FineTab = 'ALL' | 'OPEN' | 'PAID';
export type FineOrder = 'NEW' | 'DUE' | 'AMOUNT';

export const FINE_TABS: readonly { value: FineTab; label: string }[] = [
  { value: 'ALL', label: 'Todas' },
  { value: 'OPEN', label: 'Em aberto' },
  { value: 'PAID', label: 'Pagas' },
];
export const FINE_ORDERS: readonly { value: FineOrder; label: string }[] = [
  { value: 'NEW', label: 'Mais recentes' },
  { value: 'DUE', label: 'Vencimento mais perto' },
  { value: 'AMOUNT', label: 'Maior valor' },
];

/** Who pays by the due date pays 80% (Código de Trânsito, art. 284). */
export const withDiscount = (cents: number): number => Math.round(cents * 0.8);

const isOpen = (fine: DriverFine): boolean =>
  fine.status === 'PENDING' || fine.status === 'CONTESTED';

export const inTab = (fine: DriverFine, tab: FineTab): boolean =>
  tab === 'ALL' || (tab === 'PAID' ? fine.status === 'PAID' : isOpen(fine));

export const isLate = (fine: DriverFine, today: string): boolean =>
  fine.status === 'PENDING' && !!fine.dueDate && fine.dueDate < today;

export const canPay = (fine: DriverFine): boolean => isOpen(fine);

const sum = (fines: readonly DriverFine[], of: (fine: DriverFine) => number): number =>
  fines.reduce((total, fine) => total + of(fine), 0);
const count = (fines: readonly DriverFine[]): string => plural(fines.length, 'multa', 'multas');

/** The four cards. They read the WHOLE list of the server (`everyPage`), never the page on screen. */
export function fineKpis(fines: readonly DriverFine[], today: string): ListKpis {
  const open = fines.filter(isOpen);
  const paid = fines.filter(
    (f) => f.status === 'PAID' && (f.paidDate ?? '').startsWith(today.slice(0, 4)),
  );
  const inTime = fines
    .filter((f) => f.status === 'PENDING' && !!f.dueDate && f.dueDate >= today)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const counted = fines.filter((f) => f.status !== 'CANCELED');
  const first = inTime[0]?.dueDate ?? null;
  return [
    {
      key: 'open',
      label: 'Em aberto',
      icon: 'alert',
      format: 'brl-cents',
      value: sum(open, (f) => f.amountCents),
      detail: count(open),
    },
    {
      key: 'paid',
      label: 'Pagas no ano',
      icon: 'check',
      format: 'brl-cents',
      value: sum(paid, (f) => f.amountCents),
      detail: count(paid),
    },
    {
      key: 'discount',
      label: 'Com desconto',
      icon: 'calendar',
      date: first,
      format: 'brl-cents',
      value: sum(inTime, (f) => withDiscount(f.amountCents)),
      detail: !first
        ? 'Nenhuma no prazo'
        : inTime.length === 1
          ? `Até ${ddmm(first)}`
          : `A 1ª até ${ddmm(first)}`,
    },
    {
      key: 'points',
      label: 'Pontos',
      icon: 'user',
      value: sum(counted, (f) => f.points ?? 0),
      detail: counted.length === 1 ? 'Desta multa' : `Destas ${counted.length} multas`,
    },
  ];
}

/** "Média, 4 pontos". */
export function severityText(fine: Pick<DriverFine, 'severity' | 'points'>): string {
  const severity = fine.severity ? FINE_SEVERITY_META[fine.severity]?.label : null;
  const points = fine.points === null ? null : plural(fine.points, 'ponto', 'pontos');
  return [severity, points].filter(Boolean).join(', ');
}

export function statusOf(
  fine: DriverFine,
  today: string,
): { readonly label: string; readonly tone: StatusChipTone } {
  if (isLate(fine, today)) return { label: 'Vencida', tone: 'red' };
  const label = FINE_STATUS_META[fine.status]?.label ?? 'Em aberto';
  const tone = ({ PENDING: 'amber', PAID: 'green', CONTESTED: 'blue', CANCELED: 'neutral' } as const)[
    fine.status
  ];
  return { label, tone: tone ?? 'neutral' };
}

/** "Vence 12/01", "Venceu 02/09" or "Paga em 01/09". */
export function dueText(fine: DriverFine, today: string): string | null {
  if (fine.status === 'PAID') return fine.paidDate ? `Paga em ${ddmm(fine.paidDate)}` : null;
  if (!fine.dueDate || fine.status === 'CANCELED') return null;
  return `${isLate(fine, today) ? 'Venceu' : 'Vence'} ${ddmm(fine.dueDate)}`;
}

/** "03/12/2026, 08:15"; midnight is what the server keeps when nobody knows the hour. */
export function momentText(moment: string): string {
  const hour = moment.slice(11, 16);
  return hour && hour !== '00:00' ? `${ddmmyyyy(moment.slice(0, 10))}, ${hour}` : ddmmyyyy(moment.slice(0, 10));
}

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** The search takes the words, the place, the day and the number of the fine. */
export function matchesFine(fine: DriverFine, query: string): boolean {
  const wanted = plain(query).trim();
  if (!wanted) return true;
  const day = fine.infractionDate.slice(0, 10);
  const text = [
    fine.description,
    fine.location,
    fine.autoNumber,
    fine.infractionCode,
    fineAgencyText(fine.issuingAgency),
    ddmmyyyy(day),
    severityText(fine),
  ];
  return plain(text.filter(Boolean).join(' ')).includes(wanted);
}

const FAR = '9999-12-31';
export function orderFines(fines: readonly DriverFine[], order: FineOrder): DriverFine[] {
  const by: Record<FineOrder, (a: DriverFine, b: DriverFine) => number> = {
    NEW: (a, b) => b.infractionDate.localeCompare(a.infractionDate),
    DUE: (a, b) =>
      (isOpen(a) ? (a.dueDate ?? FAR) : `${FAR}z`).localeCompare(isOpen(b) ? (b.dueDate ?? FAR) : `${FAR}z`),
    AMOUNT: (a, b) => b.amountCents - a.amountCents,
  };
  return [...fines].sort(by[order]);
}

/** What the sheet of one fine shows; only what has a value. */
export function fineFacts(fine: DriverFine, today: string): { label: string; value: string }[] {
  const facts: [string, string | null][] = [
    ['Quando foi', momentText(fine.infractionDate)],
    ['Gravidade', severityText(fine) || null],
    ['Onde', fine.location],
    ['Vencimento', fine.dueDate ? ddmmyyyy(fine.dueDate) : null],
    ['Paga em', fine.paidDate ? ddmmyyyy(fine.paidDate) : null],
    ['Situação', statusOf(fine, today).label],
    ['Número do auto', fine.autoNumber],
    ['Código da infração', fine.infractionCode],
    ['Órgão', fineAgencyText(fine.issuingAgency) || null],
    ['De onde veio', fine.source === 'LOOKUP' ? 'Busca de multas' : 'Lançada por você'],
    ['Observação', fine.notes],
  ];
  return facts.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}
