import type { OptionCard } from '../../../components/option-group/option-group';
import type { IconName } from '../../../components/core/icon/icon-set';
import type {
  ChargeResolutionDto,
  ChargeResolutionOutcome,
  ChargeResolutionRequest,
} from '../../../types/charge-resolution.types';
import type {
  RentalBillingFrequency,
  RentalChargeDto,
  RentalResponseDto,
} from '../../../types/rental.types';
import { nowHhMmInBusinessTz } from '../../../utils/business-clock';
import { addDaysIso, brDate, brDayMonth, brl, businessDayOf } from '../charges-flex/charges-flex';
import { chargeRow } from '../components/rental-charges-card/rental-charge-rows';
import { daysBetween } from '../components/rental-period-card/rental-period';

/**
 * "Resolver parcela", the pure part: what can be answered, what each answer does and how the page
 * tells it. Who decides is the server (`canResolve`); nothing here opens the action by itself.
 */

/** Both days included, as the server counts them. */
export interface ChargePeriod {
  readonly start: string;
  readonly end: string;
  readonly days: number;
}

/** The single charge covers the whole rental, whose last day is not charged. */
export function chargePeriod(
  charge: Pick<RentalChargeDto, 'kind' | 'periodStart' | 'periodEnd'>,
  rental: Pick<RentalResponseDto, 'startDate' | 'endDate'>,
): ChargePeriod | null {
  const own = charge.periodStart && charge.periodEnd;
  if (!own && charge.kind !== 'RENTAL_TOTAL') return null;
  const start = own ? charge.periodStart! : rental.startDate;
  const last = own ? charge.periodEnd! : addDaysIso(rental.endDate, -1);
  const end = last < start ? start : last;
  return { start, end, days: daysBetween(start, end) + 1 };
}

/** "Semana 10, de 07/12 a 13/12"; one day alone reads "Dia 3, 07/12". */
export function periodLine(name: string, period: ChargePeriod | null): string {
  if (!period) return name;
  return period.days === 1
    ? `${name}, ${brDayMonth(period.start)}`
    : `${name}, de ${brDayMonth(period.start)} a ${brDayMonth(period.end)}`;
}

/** "Venceu em 07/12, há 23 dias". */
export function overdueLine(charge: RentalChargeDto, today: string): string {
  const row = chargeRow(charge, today);
  return row.late ? `${row.line}, ${row.late.toLowerCase()}` : row.line;
}

/** The value of the days, rounded as the server rounds it. */
export function daysValueCents(amountCents: number, periodDays: number, daysUsed: number): number {
  return Math.max(1, Math.round((amountCents * daysUsed) / periodDays));
}

const OPTION: Record<ChargeResolutionOutcome, OptionCard> = {
  NOT_OWED: {
    value: 'NOT_OWED',
    label: 'O carro já tinha voltado',
    hint: 'Não cobra e não fica como dívida.',
  },
  DAYS_USED: { value: 'DAYS_USED', label: 'Usou só alguns dias', hint: 'Cobra só os dias usados.' },
  LOSS: { value: 'LOSS', label: 'Não vai pagar', hint: 'Vira perda e fica na ficha dele.' },
};

export const outcomeLabel = (outcome: ChargeResolutionOutcome): string => OPTION[outcome].label;

/** The answers the server accepts now, in the order of the question. The days need a known period. */
export function resolutionOptions(
  charge: RentalChargeDto,
  period: ChargePeriod | null,
): readonly OptionCard[] {
  const order: readonly ChargeResolutionOutcome[] = ['NOT_OWED', 'DAYS_USED', 'LOSS'];
  return order
    .filter((o) => charge.allowedOutcomes?.includes(o) && (o !== 'DAYS_USED' || !!period))
    .map((o) => OPTION[o]);
}

const PERIOD_NOUN: Record<RentalBillingFrequency, { readonly this: string; readonly the: string }> = {
  DAILY: { this: 'este dia', the: 'o dia' },
  WEEKLY: { this: 'esta semana', the: 'a semana' },
  MONTHLY: { this: 'este mês', the: 'o mês' },
};
const WHOLE_NOUN = { this: 'este aluguel', the: 'o aluguel' };

function nounOf(charge: RentalChargeDto, frequency: RentalBillingFrequency) {
  return charge.kind === 'RENTAL_TOTAL' ? WHOLE_NOUN : (PERIOD_NOUN[frequency] ?? WHOLE_NOUN);
}

/** "Até 07/12, quando esta semana começou." */
export function returnedHint(
  charge: RentalChargeDto,
  period: ChargePeriod,
  frequency: RentalBillingFrequency,
): string {
  return `Até ${brDayMonth(period.start)}, quando ${nounOf(charge, frequency).this} começou.`;
}

/** Why the day does not serve, or null. An empty day is no error: the button waits for it. */
export function returnedProblem(
  day: string,
  charge: RentalChargeDto,
  period: ChargePeriod,
  rental: Pick<RentalResponseDto, 'startDate' | 'billingFrequency'>,
  today: string,
): string | null {
  if (!day) return null;
  if (day > today) return 'O carro não pode ter voltado depois de hoje.';
  if (day < rental.startDate) {
    return `O aluguel começou em ${brDate(rental.startDate)}: a volta não pode ser antes.`;
  }
  if (day <= period.start) return null;
  const started = `Nesse dia ${nounOf(charge, rental.billingFrequency).the} já tinha começado.`;
  return resolutionOptions(charge, period).some((o) => o.value === 'DAYS_USED')
    ? `${started} Volte e escolha “Usou só alguns dias”.`
    : started;
}

export interface Effect {
  readonly icon: IconName;
  readonly text: string;
}

/** `of`: "de Rafael", or "do motorista" while the name has not arrived. */
export function driverOf(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0];
  return first && first !== '—' ? `de ${first}` : 'do motorista';
}

export function resolutionEffects(
  outcome: ChargeResolutionOutcome,
  amountCents: number,
  newCents: number | null,
  driver: string,
): readonly Effect[] {
  switch (outcome) {
    case 'NOT_OWED':
      return [
        { icon: 'check-circle', text: `A parcela de ${brl(amountCents)} deixa de ser cobrada.` },
        { icon: 'user', text: `Não fica como dívida na ficha ${driver}.` },
      ];
    case 'DAYS_USED':
      return [
        {
          icon: 'receipt',
          text:
            newCents === null
              ? 'A parcela continua atrasada até ele pagar.'
              : `A parcela passa de ${brl(amountCents)} para ${brl(newCents)} e continua atrasada.`,
        },
        { icon: 'clock', text: 'O valor de antes fica no histórico.' },
      ];
    case 'LOSS':
      return [
        { icon: 'money', text: 'Sai de “A receber” e não conta como recebido.' },
        { icon: 'users', text: 'Não entra no repasse do proprietário.' },
        { icon: 'user', text: `Fica na ficha ${driver} como dívida em aberto.` },
      ];
  }
}

/** What a chosen answer will do when the rental ends: "Vai virar perda, R$ 700,00". */
export function plannedLine(
  answer: Omit<ChargeResolutionRequest, 'expectedAmount'>,
  amountCents: number,
): string {
  switch (answer.outcome) {
    case 'NOT_OWED':
      return `Não vai ser cobrada, ${brl(amountCents)}`;
    case 'LOSS':
      return `Vai virar perda, ${brl(amountCents)}`;
    case 'DAYS_USED': {
      const n = answer.daysUsed ?? 0;
      return `Vai cobrar ${n} ${n === 1 ? 'dia' : 'dias'}, ${brl(answer.amount ?? 0)}`;
    }
  }
}

const sentence = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** What the row of the charge says under it: why, with the note, and who and when. */
export interface ResolutionNote {
  readonly why: string;
  readonly who: string;
}

export function resolutionNote(charge: RentalChargeDto, today: string): ResolutionNote | null {
  const r = charge.resolution;
  if (!r) return null;
  const at = businessDayOf(r.resolvedAt);
  const day = at ? (at.slice(0, 4) === today.slice(0, 4) ? brDayMonth(at) : brDate(at)) : '';
  if (r.outcome === 'LOSS' && charge.status === 'PAID') {
    const by = charge.settledBy?.name;
    return {
      why: day ? `Tinha virado perda em ${day}.` : 'Tinha virado perda.',
      who: by ? `Marcada como paga por ${by}` : '',
    };
  }
  const why = [sentence(whyOf(r)), r.note ? sentence(r.note.trim()) : ''].filter(Boolean).join(' ');
  const hour = at ? nowHhMmInBusinessTz(new Date(r.resolvedAt)) : '';
  const when = day ? `${day} às ${hour}` : '';
  return { why, who: [r.resolvedBy?.name, when].filter(Boolean).join(', ') };
}

function whyOf(r: ChargeResolutionDto): string {
  switch (r.outcome) {
    case 'NOT_OWED':
      return r.returnedOn
        ? `O carro já tinha voltado em ${brDayMonth(r.returnedOn)}`
        : 'O carro já tinha voltado';
    case 'DAYS_USED':
      return `Usou ${r.daysUsed} de ${r.periodDays} dias`;
    case 'LOSS':
      return 'Não vai pagar';
  }
}

/** The words of undoing, for the menu, the question and the notice after it. */
export interface UndoWords {
  readonly item: string;
  readonly title: string;
  readonly message: string;
  readonly done: string;
}

/** "A Semana 8", "O Dia 3". */
const withArticle = (name: string): string =>
  `${/^(Semana|Parcela)/.test(name) ? 'A' : 'O'} ${name}`;

export function undoWords(charge: RentalChargeDto, chargeName: string): UndoWords | null {
  const r = charge.resolution;
  if (!r) return null;
  const name = withArticle(chargeName);
  switch (r.outcome) {
    case 'NOT_OWED':
      return {
        item: 'Desfazer e voltar a cobrar',
        title: 'Voltar a cobrar?',
        message: `${name} volta a ficar atrasada, com o mesmo vencimento, e volta para “A receber”.`,
        done: 'A parcela voltou a ser cobrada.',
      };
    case 'DAYS_USED':
      return {
        item: 'Desfazer dias usados',
        title: 'Desfazer os dias usados?',
        message: `${name} volta a valer ${brl(r.originalAmountCents)} e continua atrasada, com o mesmo vencimento.`,
        done: `A parcela voltou para ${brl(r.originalAmountCents)}.`,
      };
    case 'LOSS':
      return {
        item: 'Desfazer perda',
        title: 'Desfazer a perda?',
        message: `${name} volta a ficar atrasada, com o mesmo vencimento, e volta para “A receber”.`,
        done: 'Perda desfeita.',
      };
  }
}

/** The notice right after an answer, the one that offers "Desfazer". */
export function resolvedNotice(charge: RentalChargeDto): string {
  switch (charge.resolution?.outcome) {
    case 'LOSS':
      return 'Perda registrada.';
    case 'NOT_OWED':
      return 'Parcela não será cobrada.';
    default:
      return `Parcela passou para ${brl(charge.amount)}.`;
  }
}

/** The refusals of the server in the words of the company. */
export const RESOLUTION_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  CHARGE_RESOLUTION_RENTAL_OPEN:
    'Este aluguel ainda está aberto. Resolva a parcela ao concluir ou depois de concluído.',
  CHARGE_RESOLUTION_ON_GATEWAY: 'Esta cobrança foi emitida pelo Asaas e segue por lá.',
  CHARGE_RESOLUTION_MAYBE_ON_GATEWAY:
    'Esta cobrança pode ter saído pelo Asaas. Confira a cobrança antes de resolver a parcela.',
  CHARGE_RESOLUTION_KIND: 'Só a parcela do aluguel pode ser resolvida.',
  CHARGE_RESOLUTION_NOT_OVERDUE: 'Esta parcela não está mais atrasada. Veja como ela ficou na lista.',
  CHARGE_BEING_ISSUED: 'Esta cobrança está sendo emitida agora. Espere um pouco e tente de novo.',
  CHARGE_ALREADY_RESOLVED:
    'Esta parcela já foi resolvida. Para escolher outra resposta, desfaça a primeira.',
  CHARGE_RESOLUTION_NO_PERIOD: 'Não sabemos quais dias esta parcela cobre. Escolha “Não vai pagar”.',
  CHARGE_RESOLUTION_NOT_FOUND: 'Esta resposta já tinha sido desfeita.',
  CHARGE_CHANGED: 'Esta parcela mudou enquanto você olhava. Veja como ela ficou na lista.',
};

/** After these the charge on the screen is old: the page reads it again. */
export const RESOLUTION_STALE_CODES: ReadonlySet<string> = new Set([
  'CHARGE_RESOLUTION_RENTAL_OPEN',
  'CHARGE_RESOLUTION_NOT_OVERDUE',
  'CHARGE_ALREADY_RESOLVED',
  'CHARGE_RESOLUTION_NOT_FOUND',
  'CHARGE_CHANGED',
]);
