import type { StatusChipTone } from '../components/core/status-chip/status-chip';
import type { IconName } from '../components/core/icon/icon-set';
import type { ListKpis } from '../components/lists/list-kpis/list-kpis';
import { partsOf } from '../components/lists/list-kpis/list-kpis';
import type {
  RentalInvoiceChargeState,
  RentalInvoiceIssueData,
  RentalInvoiceItem,
  RentalInvoiceKind,
  RentalInvoiceMarkResult,
  RentalInvoiceMissing,
  RentalInvoiceMonth,
  RentalInvoiceReason,
  RentalInvoiceRef,
  RentalInvoiceTabs,
} from '../types/rental-invoice.types';
import { formatBrl } from '../pipes/brl.pipe';
import { fold, monthName, shiftMonth } from './expenses-view';
import { emissorAmount } from './nfse-emissor';
import { dayMonth, periodRange } from './payout-periods';

/** O primeiro e o último mês que o servidor aceita. */
export const FIRST_INVOICE_MONTH = '2027-01';
export const LAST_INVOICE_MONTH = '2100-12';
const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

/** O mês aberto sem endereço: o de hoje, ou o primeiro que existe. */
export function defaultMonth(today: string): string {
  const month = today.slice(0, 7);
  return month < FIRST_INVOICE_MONTH ? FIRST_INVOICE_MONTH : month;
}

/** O mês pedido no endereço, se o servidor o aceita; senão o que dizer do pedido. */
export function askedMonth(key: string): { month: string | null; notice: string | null } {
  if (!MONTH_KEY.test(key)) return { month: null, notice: null };
  if (key < FIRST_INVOICE_MONTH) {
    return { month: null, notice: 'As notas do aluguel começam em janeiro de 2027.' };
  }
  if (key > LAST_INVOICE_MONTH) {
    return { month: null, notice: 'Este mês ainda não pode ser aberto.' };
  }
  return { month: key, notice: null };
}

/** As setas vão até o mês seguinte ao de hoje. */
export function hasNextMonth(month: string, today: string): boolean {
  return month < shiftMonth(defaultMonth(today), 1);
}

/** "janeiro", sem o ano: o mês já está no seletor. */
export function monthWord(month: string): string {
  return monthName(month).split(' ', 1)[0];
}

/** Quem identifica a linha: uma multa por atraso tem o mesmo `chargeId` do aluguel dela. */
export function itemKey(ref: RentalInvoiceRef): string {
  return `${ref.chargeId}:${ref.scope}`;
}

export const NO_DRIVER = 'Motorista excluído';

export function firstName(name: string | null): string {
  return name?.trim().split(/\s+/)[0] || NO_DRIVER;
}

/** "Carlos Fictício", como cabe na linha do celular. */
export function shortName(name: string | null): string {
  return name?.trim().split(/\s+/).slice(0, 2).join(' ') || NO_DRIVER;
}

/** "Fiat Argo": marca e modelo, sem a versão. */
export function carModel(item: RentalInvoiceItem): string {
  if (item.vehicle.name) return item.vehicle.name.trim().split(/\s+/).slice(0, 2).join(' ');
  return item.chargeState === 'DELETED' ? 'Cobrança excluída' : 'Sem modelo';
}

/** "Fiat Argo, TST-2C12". */
export function carLine(item: RentalInvoiceItem): string {
  return [carModel(item), item.vehicle.plate].filter(Boolean).join(', ');
}

/** "Semana de 18/01 a 24/01", ou só as datas quando o período não tem sete dias. */
export function periodLine(item: RentalInvoiceItem): string {
  const { periodStart: start, periodEnd: end } = item;
  if (!start || !end) return '';
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
  const range = periodRange({ start, end });
  return days === 7 ? `Semana de ${range}` : `De ${range}`;
}

/** Quando venceu ou foi paga; `detail` só no computador. */
export function chargeMoment(
  item: RentalInvoiceItem,
  today: string,
): { readonly main: string; readonly detail: string | null } {
  const { dueDate: due, paidOn: paid } = item;
  if (!paid) {
    if (!due) return { main: 'Sem vencimento', detail: null };
    return { main: `${due < today ? 'Venceu' : 'Vence'} em ${dayMonth(due)}`, detail: null };
  }
  if (due && paid > due) {
    return { main: `Venceu em ${dayMonth(due)}`, detail: `paga em ${dayMonth(paid)}` };
  }
  const detail = due && paid < due ? 'antes do vencimento' : null;
  return { main: `Paga em ${dayMonth(paid)}`, detail };
}

/** O subtítulo da nota aberta. */
export function noteMoment(item: RentalInvoiceItem, today: string): string {
  if (item.paidOn) return `Paga em ${dayMonth(item.paidOn)}`;
  const { main } = chargeMoment(item, today);
  return item.dueDate && item.dueDate < today && !item.chargeState
    ? `${main} e ainda não foi paga`
    : main;
}

const MISSING_CHIP: Record<RentalInvoiceMissing, string> = {
  DRIVER_ADDRESS: 'Falta endereço',
  DRIVER_DOCUMENT: 'Falta CPF',
  VEHICLE_DATA: 'Falta o modelo',
};
const MISSING_SHORT: Record<RentalInvoiceMissing, string> = {
  DRIVER_ADDRESS: 'sem endereço',
  DRIVER_DOCUMENT: 'sem CPF',
  VEHICLE_DATA: 'sem modelo do carro',
};

export function invoiceChip(item: RentalInvoiceItem): { label: string; tone: StatusChipTone } {
  switch (item.status) {
    case 'ISSUED':
      return { label: 'Emitida', tone: 'green' };
    case 'NOT_NEEDED':
      return { label: 'Não precisa', tone: 'neutral' };
    case 'MISSING_DATA':
      return {
        label: item.missing.length === 1 ? MISSING_CHIP[item.missing[0]] : 'Faltam dados',
        tone: 'red',
      };
    default:
      return { label: 'A emitir', tone: 'amber' };
  }
}

/** "Nota 14, em 12/01" ou o motivo de não precisar. */
export function markLine(item: RentalInvoiceItem): string | null {
  const mark = item.mark;
  if (!mark) return null;
  if (item.status === 'ISSUED') {
    return `Nota ${mark.noteNumber}${mark.issuedOn ? `, em ${dayMonth(mark.issuedOn)}` : ''}`;
  }
  return mark.reasonText;
}

const STATE_LINE: Record<RentalInvoiceChargeState, string> = {
  CANCELED: 'Cobrança cancelada',
  RENEGOTIATED: 'Cobrança renegociada',
  LOSS: 'Perda registrada',
  REFUNDED: 'Cobrança devolvida',
  DISPUTED: 'Pagamento contestado',
  RELEASED: 'Cobrança dispensada',
  DELETED: 'Cobrança excluída',
};
const STATE_DETAIL: Record<RentalInvoiceChargeState, string> = {
  CANCELED: 'Esta cobrança foi cancelada.',
  RENEGOTIATED: 'Esta cobrança entrou em um acordo e deu lugar a outras.',
  LOSS: 'O motorista não vai pagar esta cobrança: ela foi registrada como perda.',
  REFUNDED: 'O pagamento desta cobrança foi devolvido.',
  DISPUTED: 'O motorista contestou o pagamento desta cobrança.',
  RELEASED: 'Esta cobrança foi dispensada sem pagamento.',
  DELETED: 'Esta cobrança foi excluída, com o aluguel dela.',
};

/** Um estado que esta versão não conhece. */
const UNKNOWN_STATE = 'A cobrança mudou de situação';

/** O que aconteceu com a cobrança, na linha da lista. */
export function chargeStateLine(item: RentalInvoiceItem): string | null {
  return item.chargeState ? (STATE_LINE[item.chargeState] ?? UNKNOWN_STATE) : null;
}

/** O mesmo, na nota aberta. A marca não muda sozinha. */
export function chargeStateDetail(item: RentalInvoiceItem): string | null {
  if (!item.chargeState) return null;
  const said = STATE_DETAIL[item.chargeState] ?? `${UNKNOWN_STATE}.`;
  if (item.status === 'ISSUED') return `${said} A nota continua anotada aqui.`;
  if (item.status === 'NOT_NEEDED') return `${said} A marca continua aqui.`;
  return said;
}

/** Antes de emitir a parcela de um acordo. */
export function originalNotesWarning(item: RentalInvoiceItem): string | null {
  const notes = item.originalNotes;
  if (item.mark || !notes.length) return null;
  if (notes.length === 1) {
    return `Já existe a nota ${notes[0]} de uma cobrança que virou este acordo. Confirme com seu contador antes de emitir outra.`;
  }
  const last = notes[notes.length - 1];
  return `Já existem as notas ${notes.slice(0, -1).join(', ')} e ${last} das cobranças que viraram este acordo. Confirme com seu contador antes de emitir outra.`;
}

const SEPARATE: Partial<
  Record<RentalInvoiceKind, { label: string; article: string; icon: IconName }>
> = {
  CAUCAO: { label: 'Caução', article: 'a caução', icon: 'key' },
  ADJUSTMENT: { label: 'Multa de trânsito', article: 'a multa de trânsito', icon: 'fine' },
  OVERDUE_FEE: { label: 'Multa por atraso', article: 'a multa por atraso', icon: 'clock' },
  LATE_FEE: { label: 'Multa por atraso', article: 'a multa por atraso', icon: 'clock' },
  OTHER_ADJUSTMENT: { label: 'Ajuste', article: 'este ajuste', icon: 'money' },
  AGREEMENT: { label: 'Parcela de acordo', article: 'esta parcela', icon: 'swap' },
};
const OTHER = { label: 'Outra cobrança', article: 'esta cobrança', icon: 'money' as const };

/** Caução, multas, atraso, ajuste e acordo: fora do valor a emitir. */
export function isSeparate(item: RentalInvoiceItem): boolean {
  return (
    item.scope === 'LATE_FEE' || (item.kind !== 'RENTAL_PERIOD' && item.kind !== 'RENTAL_TOTAL')
  );
}

export function separateKind(item: RentalInvoiceItem): {
  label: string;
  article: string;
  icon: IconName;
} {
  return (item.scope === 'LATE_FEE' ? SEPARATE.LATE_FEE : SEPARATE[item.kind]) ?? OTHER;
}

/** "Fernanda, 22/01", e o que já foi marcado nela. */
export function separateLine(item: RentalInvoiceItem): string {
  const day = item.paidOn ?? item.dueDate;
  const who = [firstName(item.driver.name), day && dayMonth(day)].filter(Boolean).join(', ');
  const mark =
    item.status === 'ISSUED'
      ? `Nota ${item.mark?.noteNumber ?? ''}`.trim()
      : item.status === 'NOT_NEEDED'
        ? 'Não precisa'
        : null;
  return [who, mark, chargeStateLine(item)].filter(Boolean).join('. ');
}

/** "Nota de Carlos" ou "Caução de Fernanda". */
export function noteTitle(item: RentalInvoiceItem): string {
  const what = isSeparate(item) ? separateKind(item).label : 'Nota';
  return item.driver.name ? `${what} de ${firstName(item.driver.name)}` : what;
}

/** Os cartões do mês. Só escolhem palavras: os números vêm prontos do servidor. */
export function invoiceKpis(page: RentalInvoiceMonth | null, month: string): ListKpis {
  const s = page?.summary ?? null;
  const word = monthWord(month);
  const notes = s ? s.toIssue + s.issued : null;
  const missing = page?.items.find((i) => i.status === 'MISSING_DATA') ?? null;
  return [
    {
      key: 'to-issue',
      label: 'A emitir',
      icon: 'receipt',
      value: s?.toIssue ?? null,
      detail: !s?.toIssue
        ? 'nenhuma cobrança'
        : `${s.toIssue === 1 ? 'cobrança' : 'cobranças'} de ${word}`,
    },
    {
      key: 'issued',
      label: 'Emitidas',
      icon: 'check',
      value: s?.issued ?? null,
      parts: partsOf(s?.issued ?? null, notes),
      detail: notes ? `de ${notes} ${notes === 1 ? 'nota' : 'notas'}` : 'nenhuma nota',
    },
    {
      key: 'amount',
      label: 'Valor a emitir',
      icon: 'money',
      value: s?.toIssueCents ?? null,
      format: 'brl-cents',
      detail: 'sem caução e multas',
    },
    {
      key: 'missing',
      label: 'Faltando dados',
      icon: 'user',
      value: s?.missingData ?? null,
      detail: missingDetail(s?.missingData ?? 0, s?.total ?? 0, missing),
    },
  ];
}

function missingDetail(count: number, total: number, first: RentalInvoiceItem | null): string {
  if (count === 0) return total > 0 ? 'cadastros completos' : 'nenhum cadastro';
  if (!first) return count === 1 ? 'cadastro incompleto' : 'cadastros incompletos';
  const name = firstName(first.driver.name);
  if (count > 1) return `${name} e mais ${count - 1}`;
  return first.missing.length === 1
    ? `${name}, ${MISSING_SHORT[first.missing[0]]}`
    : `${name}, sem alguns dados`;
}

export type InvoiceTab = '' | 'emitir' | 'faltando' | 'emitidas' | 'nao-precisa';

export const INVOICE_TABS: readonly {
  readonly value: InvoiceTab;
  readonly label: string;
  readonly count: keyof RentalInvoiceTabs;
}[] = [
  { value: '', label: 'Todas', count: 'all' },
  { value: 'emitir', label: 'A emitir', count: 'toIssue' },
  { value: 'faltando', label: 'Faltando dados', count: 'missingData' },
  { value: 'emitidas', label: 'Emitidas', count: 'issued' },
  { value: 'nao-precisa', label: 'Não precisa', count: 'notNeeded' },
];

export function inInvoiceTab(item: RentalInvoiceItem, tab: InvoiceTab): boolean {
  switch (tab) {
    case 'emitir':
      return item.status === 'TO_ISSUE' || item.status === 'MISSING_DATA';
    case 'faltando':
      return item.status === 'MISSING_DATA';
    case 'emitidas':
      return item.status === 'ISSUED';
    case 'nao-precisa':
      return item.status === 'NOT_NEEDED';
    default:
      return true;
  }
}

/** Uma aba sem linha nenhuma. */
export function emptyTabCopy(tab: InvoiceTab, month: string): { title: string; text: string } {
  const word = monthWord(month);
  switch (tab) {
    case 'emitir':
      return { title: 'Nada a emitir', text: `As cobranças de ${word} estão resolvidas.` };
    case 'faltando':
      return {
        title: 'Nenhum dado faltando',
        text: `Motoristas e carros de ${word} estão completos.`,
      };
    case 'emitidas':
      return { title: 'Nenhuma nota emitida', text: 'As notas que você marcar aparecem aqui.' };
    default:
      return {
        title: 'Nenhuma cobrança aqui',
        text: 'As cobranças que você tirar de A emitir aparecem aqui.',
      };
  }
}

/** "10 cobranças em janeiro"; na aba do que falta, "1 cobrança sem endereço". */
export function invoicesFooter(
  rows: readonly RentalInvoiceItem[],
  tab: InvoiceTab,
  month: string,
): string {
  const n = `${rows.length} ${rows.length === 1 ? 'cobrança' : 'cobranças'}`;
  if (tab !== 'faltando') return `${n} em ${monthWord(month)}`;
  const kinds = new Set(rows.flatMap((r) => r.missing));
  return kinds.size === 1 ? `${n} ${MISSING_SHORT[[...kinds][0]]}` : `${n} sem algum dado`;
}

export interface InvoiceFilters {
  readonly paid: '' | 'pagas' | 'vencidas';
  readonly driverId: string;
  readonly car: '' | 'locadora' | 'terceiros';
}

export const NO_INVOICE_FILTERS: InvoiceFilters = { paid: '', driverId: '', car: '' };

export function filtersOn(f: InvoiceFilters): number {
  return [f.paid, f.driverId, f.car].filter(Boolean).length;
}

/** Os filtros como o servidor os entende. */
export function filterQuery(f: InvoiceFilters): {
  paid: boolean | null;
  driverId: string;
  ownerCar: boolean | null;
} {
  return {
    paid: f.paid ? f.paid === 'pagas' : null,
    driverId: f.driverId,
    ownerCar: f.car ? f.car === 'terceiros' : null,
  };
}

export interface CopyField {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  /** Nulo quando o dado falta: não há o que copiar. */
  readonly copy: string | null;
  readonly numeric: boolean;
}

function brDate(iso: string): string {
  return iso.length === 7
    ? `${iso.slice(5)}/${iso.slice(0, 4)}`
    : `${dayMonth(iso)}/${iso.slice(0, 4)}`;
}

/** Os dados na ordem do site do governo. */
export function copyFields(data: RentalInvoiceIssueData, marked = !!data.item.mark): CopyField[] {
  const field = (
    key: string,
    label: string,
    value: string | null,
    { absent = 'Falta preencher', copy = value, numeric = false, missing = false } = {},
  ): CopyField => {
    const lacks = missing || !value;
    return { key, label, value: lacks ? absent : value, copy: lacks ? null : copy, numeric };
  };
  const lacks = (what: RentalInvoiceMissing) => data.missing.includes(what);
  const fields = [
    field('driver', 'Motorista', data.driverName),
    field('document', data.documentType === 'CNPJ' ? 'CNPJ' : 'CPF', data.document, {
      numeric: true,
      missing: lacks('DRIVER_DOCUMENT'),
    }),
    field('address', 'Endereço', data.address, { missing: lacks('DRIVER_ADDRESS') }),
    field('description', 'Descrição', data.description, {
      absent: lacks('VEHICLE_DATA') ? 'Falta o modelo do carro' : 'Falta preencher',
    }),
    field('amount', 'Valor', formatBrl(data.amountCents), {
      copy: emissorAmount(data.amountCents),
      numeric: true,
    }),
    field('competence', 'Competência', data.competence && brDate(data.competence), {
      numeric: true,
    }),
    field(
      'service',
      'Código do serviço',
      data.serviceCode && `${data.serviceCode}, locação de bens móveis`,
      {
        copy: data.serviceCode,
      },
    ),
  ];
  // Já marcada, o dado que sumiu (motorista ou aluguel apagados) não é algo a preencher.
  return marked ? fields.filter((f) => f.copy) : fields;
}

/** "Copiar tudo": uma linha por dado, só o que existe. */
export function copyAllText(fields: readonly CopyField[]): string {
  return fields
    .filter((f) => f.copy)
    .map((f) => `${f.label}: ${f.value}`)
    .join('\n');
}

export interface MissingNotice {
  readonly text: string;
  readonly action: string;
  readonly icon: IconName;
  /** A tela que conserta; nula quando o cadastro não existe mais. */
  readonly link: string | null;
}

/** O que falta para a nota sair e onde arrumar. O motorista vem antes do carro. */
export function missingNotice(
  item: RentalInvoiceItem,
  missing: readonly RentalInvoiceMissing[],
): MissingNotice | null {
  const name = firstName(item.driver.name);
  const address = missing.includes('DRIVER_ADDRESS');
  const document = missing.includes('DRIVER_DOCUMENT');
  if (address || document) {
    const text = !address
      ? `Falta o CPF ou CNPJ de ${name}. Ele identifica quem recebe a nota.`
      : document
        ? `Faltam o CPF e o endereço de ${name}. O site do governo pede os dois.`
        : `Falta o endereço de ${name}. O site do governo pede rua, cidade, estado e CEP.`;
    return {
      text,
      action: 'Completar o cadastro',
      icon: 'user',
      link: item.driver.id ? `/motoristas/${item.driver.id}/editar` : null,
    };
  }
  if (!missing.includes('VEHICLE_DATA')) return null;
  const plate = item.vehicle.plate ? ` ${item.vehicle.plate}` : '';
  return {
    text: `Falta o modelo do carro${plate}. Ele entra na descrição da nota.`,
    action: 'Completar o carro',
    icon: 'car',
    link: item.vehicle.id ? `/veiculos/${item.vehicle.id}/editar` : null,
  };
}

export const NOT_NEEDED_REASONS: { value: RentalInvoiceReason; label: string }[] = [
  { value: 'CAR_OWNER_ISSUES', label: 'O dono do carro emite a nota' },
  { value: 'ACCOUNTANT_SAID_NO', label: 'Meu contador disse que não precisa' },
  { value: 'CHARGE_REFUNDED', label: 'A cobrança foi devolvida' },
  { value: 'OTHER', label: 'Outro motivo' },
];

export function numberProblem(value: string): string | null {
  const text = value.trim();
  if (!text) return 'Preencha o número que está na nota.';
  if (!/^\d+$/.test(text)) return 'Use só números.';
  return text.length > 15 ? 'O número tem até 15 algarismos.' : null;
}

export function issuedOnProblem(iso: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Use dia, mês e ano, como 25/01/2027.';
  return iso > today ? 'A data não pode ser depois de hoje.' : null;
}

/** "Faltam 5 em janeiro." */
export function leftLine(toIssue: number, month: string): string {
  const word = monthWord(month);
  if (toIssue === 0) return `Não falta nenhuma em ${word}.`;
  return toIssue === 1 ? `Falta 1 em ${word}.` : `Faltam ${toIssue} em ${word}.`;
}

/** "9 notas marcadas como emitidas e 1 cobrança que não precisa." */
export function resolvedLine(issued: number, notNeeded: number): string {
  const notes =
    issued === 1 ? '1 nota marcada como emitida' : `${issued} notas marcadas como emitidas`;
  const skipped =
    notNeeded === 1 ? '1 cobrança que não precisa' : `${notNeeded} cobranças que não precisam`;
  return `${[issued ? notes : '', notNeeded ? skipped : ''].filter(Boolean).join(' e ')}.`;
}

/** Cobranças sem data não caem em mês nenhum; aqui a pessoa fica sabendo. */
export function withoutDueDateLine(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? '1 cobrança aberta está sem vencimento e não aparece em mês nenhum. Defina a data no aluguel.'
    : `${count} cobranças abertas estão sem vencimento e não aparecem em mês nenhum. Defina a data no aluguel.`;
}

/**
 * A busca que pode ir para o endereço. Nove algarismos seguidos, mesmo com pontos, traços, barras ou
 * espaços no meio, podem ser um CPF, inteiro ou pela metade.
 */
export function addressableQuery(text: string): string {
  const query = text.trim();
  return /\d{9}/.test(query.replace(/[^\p{L}\d]/gu, '')) ? '' : query;
}

/** A busca da lista, com a regra do servidor: motorista, carro, placa e "nota 14", sem acento. */
export function matchesSearch(item: RentalInvoiceItem, query: string): boolean {
  const note = item.mark?.noteNumber;
  const text = [item.driver.name, item.vehicle.name, item.vehicle.plate, note && `nota ${note}`];
  return fold(text.filter(Boolean).join(' ')).includes(fold(query.trim()));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O `?nota=` vai para o caminho da API: só um id de verdade serve. */
export function isChargeId(text: string): boolean {
  return UUID.test(text);
}

/** O que a nota aberta mostra ou copia: mudou, os dados lidos antes não valem mais. */
function copied(item: RentalInvoiceItem): string {
  const { driver, vehicle } = item;
  return JSON.stringify([
    [driver.name, driver.maskedDocument, vehicle.id, vehicle.name, vehicle.plate, vehicle.year],
    [item.amountCents, item.periodStart, item.periodEnd, item.competence, [...item.missing].sort()],
  ]);
}

/** O que avisar quando a cobrança aberta mudou no servidor; nulo quando está igual. */
export function changedNotice(seen: RentalInvoiceItem, now: RentalInvoiceItem): string | null {
  const check = now.mark ? 'Confira os dados.' : 'Confira os dados antes de emitir a nota.';
  if (seen.driver.id !== now.driver.id) return `O motorista desta cobrança mudou. ${check}`;
  if (!seen.mark !== !now.mark) return CHANGED_BY_OTHER;
  return copied(seen) === copied(now) ? null : `Os dados desta cobrança mudaram. ${check}`;
}

export const NOT_IN_INVOICES = 'Esta cobrança não está nas notas do aluguel.';
export const CHANGED_BY_OTHER = 'Outra pessoa mudou esta cobrança agora. A lista foi atualizada.';

export const LEFT_THE_LIST = 'Esta cobrança saiu da lista. Confira os dados antes de continuar.';

/** O que muda ao desfazer, dito antes. */
export function undoCopy(item: RentalInvoiceItem): { title: string; message: string } {
  const back = isSeparate(item)
    ? 'A marca sai desta cobrança.'
    : `A cobrança${item.driver.name ? ` de ${firstName(item.driver.name)}` : ''} volta para A emitir.`;
  return {
    title: `Desfazer a nota ${item.mark?.noteNumber ?? ''}?`.replace(' ?', '?'),
    message: `${back} Isto não cancela a nota no site do governo.`,
  };
}

/** O mês com a resposta de uma marca: a linha nova no lugar da velha, com a foto que já estava lá. */
export function mergeMark(
  page: RentalInvoiceMonth,
  ref: RentalInvoiceRef,
  result: RentalInvoiceMarkResult,
): RentalInvoiceMonth {
  const key = itemKey(ref);
  const put = (rows: readonly RentalInvoiceItem[]): RentalInvoiceItem[] =>
    rows.flatMap((row) => {
      if (itemKey(row) !== key) return [row];
      const item = result.item;
      return item
        ? [{ ...item, vehicle: { ...item.vehicle, photoUrl: row.vehicle.photoUrl } }]
        : [];
    });
  return {
    ...page,
    summary: result.summary,
    items: put(page.items),
    separate: put(page.separate),
  };
}

/** Quantas cobranças o CSV traz, sem o cabeçalho. Uma célula entre aspas pode ter quebra de linha. */
export function csvRowCount(csv: string): number {
  let quoted = false;
  let filled = false;
  let rows = 0;
  for (const char of csv) {
    if (char === '"') quoted = !quoted;
    if (char === '\n' && !quoted) {
      if (filled) rows++;
      filled = false;
    } else if (char.trim()) filled = true;
  }
  return Math.max(0, rows + (filled ? 1 : 0) - 1);
}
