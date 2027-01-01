import { formatBrl } from '../../../pipes/brl.pipe';
import type { ChargeDue } from '../../../types/charges-due.types';
import type { ChargeKind, RentalChargeDto } from '../../../types/rental.types';
import { daysUntil } from '../../../utils/charges-due';
import { formatModel, formatPersonName, formatPlate } from '../../../utils/display-format';
import { isDateOnlyPayment } from '../rental-format';

/**
 * "Cobrar no WhatsApp", the pure part: the ready message and the lines of the sheet (canvas
 * "Avisos de vencimento", boards Zap*). Nothing here sends anything.
 */

/** What is being charged, up to the car. */
const SUBJECT: Record<ChargeKind, string> = {
  RENTAL_TOTAL: 'O aluguel do',
  RENTAL_PERIOD: 'O aluguel do',
  CAUCAO: 'A caução do aluguel do',
  OVERDUE_FEE: 'A multa por atraso na devolução do',
  ADJUSTMENT: 'O ajuste do aluguel do',
  AGREEMENT: 'A parcela do acordo do aluguel do',
};

/** Words that alone do not name a car: the next one comes along. */
const HALF_NAMES: ReadonlySet<string> = new Set(['grand', 'new', 'novo', 'nova', 'santa', 'range']);

const dayMonth = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** What the message states and the check may change, as it is written there. */
export interface MessageFacts {
  readonly valor: string;
  readonly vencimento: string | null;
  readonly link: string | null;
}

export const messageFacts = (charge: ChargeDue): MessageFacts => ({
  valor: formatBrl(charge.owedCents).replace(/^R\$\s/, ''),
  vencimento: charge.dueDate && dayMonth(charge.dueDate),
  link: charge.checkoutUrl,
});

/** `fact` on its own in the text: "600,00" is not in "1.600,00". */
function states(text: string, fact: string): boolean {
  const at = text.indexOf(fact);
  if (at < 0) return false;
  return !/[\d.]/.test(text.charAt(at - 1)) || states(text.slice(at + 1), fact);
}

/**
 * What the text of the person still says the old way: "o valor e o link"; `null` = nothing. `before`:
 * the facts when the person started to write.
 */
export function oldFacts(text: string, before: MessageFacts, now: MessageFacts): string | null {
  const old = (['valor', 'vencimento', 'link'] as const).filter((key) => {
    const was = before[key];
    const is = now[key];
    if (was === is) return false;
    return is === null ? was !== null && text.includes(was) : !states(text, is);
  });
  if (old.length === 0) return null;
  const words = old.map((key) => `o ${key}`);
  const last = words.pop()!;
  return words.length > 0 ? `${words.join(', ')} e ${last}` : last;
}

/** "Onix 1.0 Turbo" is "Onix": how people call the car. */
export function carName(model: string | null | undefined): string {
  const words = formatModel(model).split(' ').filter(Boolean);
  const size = HALF_NAMES.has(words[0]?.toLowerCase() ?? '') ? 2 : 1;
  return words.slice(0, size).join(' ') || 'carro';
}

/** "vence hoje, 31/12", "venceu em 28/12 e ainda aparece em aberto aqui". */
function dueWords(dueDate: string | null, today: string): string {
  if (!dueDate) return 'ainda aparece em aberto aqui';
  const left = daysUntil(dueDate, today);
  const day = dayMonth(dueDate);
  if (left < 0) return `venceu em ${day} e ainda aparece em aberto aqui`;
  if (left === 0) return `vence hoje, ${day}`;
  return left === 1 ? `vence amanhã, ${day}` : `vence em ${day}`;
}

export function chargeMessage(
  charge: ChargeDue,
  { company, today }: { readonly company: string | null; readonly today: string },
): string {
  const name = formatPersonName(charge.driverName).split(' ')[0];
  const hello = `${company ? `${company}: oi` : 'Oi'}${name ? `, ${name}` : ''}, tudo bem?`;
  const car = [carName(charge.vehicleModel), formatPlate(charge.vehiclePlate, { empty: ' ' }).trim()]
    .filter(Boolean)
    .join(' ');
  const what = `${SUBJECT[charge.kind] ?? SUBJECT.RENTAL_PERIOD} ${car} ${dueWords(charge.dueDate, today)}.`;
  const late = !charge.dueDate || charge.dueDate < today;
  const end = late
    ? 'Se já pagou, me avise por aqui. Se precisar combinar, é só responder.'
    : 'Se já pagou, pode desconsiderar. Qualquer dúvida, é só responder aqui.';
  return [
    hello,
    `${what} O valor é ${formatBrl(charge.owedCents)}.`,
    ...(charge.checkoutUrl
      ? [`Para pagar: ${charge.checkoutUrl}`, end]
      : ['Quando pagar, me mande o comprovante por aqui, por favor. Qualquer dúvida, é só responder.']),
  ].join('\n\n');
}

/** `digits`: the 10 or 11 of `nationalPhone`. */
export function whatsAppLink(digits: string, text?: string): string {
  const chat = `https://wa.me/55${digits}`;
  return text ? `${chat}?text=${encodeURIComponent(text)}` : chat;
}

/** Under the amount. `settled`: nothing is waited for any more. */
export function dueLine(dueDate: string | null, today: string, settled = false): string {
  if (!dueDate) return 'Sem data de vencimento';
  const left = daysUntil(dueDate, today);
  const day = dayMonth(dueDate);
  if (left < 0) {
    if (settled) return `Venceu em ${day}`;
    return `Venceu em ${day}, há ${left === -1 ? '1 dia' : `${-left} dias`}`;
  }
  const verb = settled ? 'Vencia' : 'Vence';
  if (left === 0) return `${verb} hoje, ${day}`;
  return left === 1 ? `${verb} amanhã, ${day}` : `${verb} em ${day}`;
}

/** "Pago hoje, às 08:40. Não precisa cobrar." */
export function paidLine(
  charge: Pick<RentalChargeDto, 'paidAt' | 'receivedOutside' | 'receivedOutsideOn'>,
  today: string,
): string {
  const on = (iso: string): string => (iso.slice(0, 10) === today ? 'hoje' : `em ${dayMonth(iso)}`);
  const rest = 'Não precisa cobrar.';
  if (charge.receivedOutside) {
    const day = charge.receivedOutsideOn ?? charge.paidAt;
    return day ? `Recebido por fora ${on(day)}. ${rest}` : `Já foi recebido por fora. ${rest}`;
  }
  if (!charge.paidAt) return `Já foi pago. ${rest}`;
  const hour = charge.paidAt.length > 10 && !isDateOnlyPayment(charge.paidAt);
  return `Pago ${on(charge.paidAt)}${hour ? `, às ${charge.paidAt.slice(11, 16)}` : ''}. ${rest}`;
}
