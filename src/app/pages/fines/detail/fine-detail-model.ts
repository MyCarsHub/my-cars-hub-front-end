import type { KpiCardVariant } from '../../../components/kpi-card/kpi-card';
import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import { EXPENSE_PAID_BY_LABELS, paidByOrDefault } from '../../../types/expense-paid-by.types';
import type { Fine, FineStatus } from '../../../types/fine.types';
import { FineAppeal, appealResultChip } from '../../../types/fine-appeal.types';
import { appealTitle } from './fine-appeal-model';
import { adjustmentStatusMeta } from '../../../utils/adjustments-view';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPersonName } from '../../../utils/display-format';
import { brlFromCents, fineAgency, fineAgencyText, fullDate, isAutoFine, shortDate } from '../../../utils/fine-display';
import { FINE_STATUS_META } from '../../../utils/status-maps';
import { driverChargeRow, isChargeIssuing, responsibilityLabel } from '../responsibility/fine-responsibility';

/**
 * Redesenho das multas (canvas "Multas: redesenho (15/12)", prancha MultRedDetalhe): o que o
 * detalhe diz, derivado só da multa como o servidor a devolve. Um passo sem data no servidor
 * (a decisão de quem paga, o recurso) fica sem data na tela: não se inventa data.
 */

export type FineStepState = 'done' | 'current' | 'future';

export interface FineTimelineStep {
  /** 'infraction', 'found', 'who', 'charge', 'appeal-filed-<id>', 'appeal-answer-<id>', 'appeal', 'payment'. */
  readonly key: string;
  readonly state: FineStepState;
  /** "04/12", "Agora" no passo atual sem data, ou vazio. */
  readonly when: string;
  readonly label: string;
  readonly detail: string;
  readonly chip: { readonly label: string; readonly tone: StatusChipTone } | null;
  /** A cobrança ao motorista, quando o passo é ela (o link "Ver cobrança"). */
  readonly chargeId: string | null;
  readonly pixUrl: string | null;
}

type Draft = Omit<FineTimelineStep, 'state' | 'chip' | 'chargeId' | 'pixUrl'> &
  Partial<Pick<FineTimelineStep, 'chip' | 'chargeId' | 'pixUrl'>> & { readonly done: boolean };

/** Status de ajuste em que o motorista já pagou a cobrança. */
const CHARGE_PAID = 'PAID';

/** O dia de um passo do histórico do servidor (V211), ou vazio quando não veio. */
function eventDay(fine: Fine, type: string, appealId: string | null = null): string {
  const e = (fine.timeline ?? []).find(
    (x) => x.type === type && (appealId === null || x.appealId === appealId),
  );
  return e ? shortDate(e.date) : '';
}

/** Sem `seesCharges` o servidor não manda a cobrança ao motorista: o passo dela não existe. */
export function fineTimeline(fine: Fine, driverName: string | null, seesCharges = true): FineTimelineStep[] {
  const drafts: Draft[] = [];
  const infraction = eventDay(fine, 'INFRACTION');
  if (infraction) {
    drafts.push({ key: 'infraction', done: true, when: infraction, label: 'Infração', detail: fine.location ?? '' });
  }
  drafts.push(
    {
      key: 'found',
      done: true,
      when: eventDay(fine, 'REGISTERED') || shortDate(fine.createdDate),
      label: isAutoFine(fine) ? 'Encontrada na busca de multas' : 'Cadastrada',
      detail: isAutoFine(fine) ? fineAgencyText(fine.issuingAgency) : 'Cadastro manual',
    },
  );

  const closed = fine.status === 'PAID' || fine.status === 'CANCELED';
  if (fine.responsibilityPending) {
    drafts.push({
      key: 'who',
      done: false,
      when: '',
      label: 'Quem paga: a decidir',
      detail: 'Locadora, proprietário ou motorista',
    });
  } else {
    const paidBy = paidByOrDefault(fine.paidBy);
    drafts.push({
      key: 'who',
      done: true,
      when: eventDay(fine, 'RESPONSIBILITY_DECIDED'),
      label: `Quem paga: ${responsibilityLabel(fine)}`,
      detail: paidBy === 'DRIVER' ? formatPersonName(driverName ?? '') : '',
    });
  }

  const row = driverChargeRow(fine);
  if (row.kind === 'offer' && !closed && seesCharges) {
    drafts.push({
      key: 'charge',
      done: false,
      when: '',
      label: 'Cobrança ao motorista: a gerar',
      detail: `${brlFromCents(fine.amountCents)} por Pix`,
    });
  } else if (row.kind === 'charged' || row.kind === 'ended') {
    const c = row.charge;
    const meta = adjustmentStatusMeta(c.status, c.dueDate, todayInBusinessTz());
    drafts.push({
      key: 'charge',
      done: row.kind === 'charged' || closed,
      when: '',
      label: row.kind === 'charged' ? 'Cobrança ao motorista' : 'Cobrança ao motorista: encerrada',
      detail: `${brlFromCents(c.amountCents)} · vence ${shortDate(c.dueDate)} · Pix`,
      chip: { label: meta.label, tone: meta.tone },
      chargeId: c.id,
      pixUrl: row.kind === 'charged' && meta.open ? (c.pixUrl ?? null) : null,
    });
  }

  const appeals = fine.appeals ?? [];
  drafts.push(...appeals.flatMap((a) => appealSteps(fine, a)));
  if (fine.status === 'CONTESTED' && appeals.length === 0) {
    // Resposta antiga, sem o registro do recurso (V211): só a situação.
    drafts.push({
      key: 'appeal',
      done: false,
      when: '',
      label: 'Recorrida',
      detail: 'Aguardando a resposta do órgão',
    });
  }

  drafts.push(paymentStep(fine));
  return withStates(drafts);
}

/** Um recurso no histórico: registrado e, depois, a resposta do órgão (ou a espera por ela). */
function appealSteps(fine: Fine, a: FineAppeal): Draft[] {
  const filed: Draft = {
    key: `appeal-filed-${a.id}`,
    done: true,
    when: eventDay(fine, 'APPEAL_FILED', a.id) || shortDate(a.filedDate),
    label: 'Recurso registrado',
    detail: [appealTitle(a), a.protocolNumber ? `protocolo ${a.protocolNumber}` : '']
      .filter(Boolean)
      .join(' · '),
  };
  if (a.result === 'PENDING') {
    return [
      filed,
      {
        key: 'appeal',
        done: false,
        when: '',
        label: 'Resposta do órgão',
        detail: a.deadline
          ? `Prazo ${shortDate(a.deadline)}. Deferido: multa Cancelada. Indeferido: volta para Em aberto.`
          : 'Deferido: multa Cancelada. Indeferido: volta para Em aberto.',
      },
    ];
  }
  const accepted = a.result === 'ACCEPTED';
  const type = accepted ? 'APPEAL_ACCEPTED' : 'APPEAL_REJECTED';
  return [
    filed,
    {
      key: `appeal-answer-${a.id}`,
      done: true,
      when: eventDay(fine, type, a.id) || shortDate(a.resultDate),
      label: accepted ? 'Recurso deferido' : 'Recurso indeferido',
      detail: accepted ? 'Multa cancelada pelo órgão' : 'A multa volta para Em aberto',
      chip: appealResultChip(a.result),
    },
  ];
}

function paymentStep(fine: Fine): Draft {
  if (fine.status === 'PAID') {
    return { key: 'payment', done: true, when: eventDay(fine, 'PAID') || shortDate(fine.paidDate), label: 'Paga', detail: '' };
  }
  if (fine.status === 'CANCELED') {
    return { key: 'payment', done: true, when: '', label: 'Cancelada', detail: '' };
  }
  return {
    key: 'payment',
    done: false,
    when: '',
    label: 'Pagamento: aguardando',
    detail: fine.dueDate ? `Vence ${shortDate(fine.dueDate)}` : '',
  };
}

/** O primeiro passo não feito é o atual; os seguintes, futuros. */
function withStates(drafts: readonly Draft[]): FineTimelineStep[] {
  const current = drafts.findIndex((d) => !d.done);
  return drafts.map(({ done: _done, ...d }, i) => {
    const state: FineStepState =
      current === -1 || i < current ? 'done' : i === current ? 'current' : 'future';
    return {
      ...d,
      state,
      when: d.when || (state === 'current' ? 'Agora' : ''),
      chip: d.chip ?? null,
      chargeId: d.chargeId ?? null,
      pixUrl: d.pixUrl ?? null,
    };
  });
}

export type FineNextAction = 'decide' | 'charge' | 'open-charge' | 'pay';

export interface FineNextStep {
  readonly text: string;
  readonly action: FineNextAction | null;
  readonly button: string;
}

export function fineNextStep(fine: Fine): FineNextStep {
  if (fine.status === 'PAID') {
    return { text: `Multa paga em ${fullDate(fine.paidDate)}.`, action: null, button: '' };
  }
  if (fine.status === 'CANCELED') {
    return { text: 'Multa cancelada. Nada a fazer.', action: null, button: '' };
  }
  if (fine.responsibilityPending) {
    return {
      text: 'Decida quem paga esta multa: locadora, proprietário ou motorista.',
      action: 'decide',
      button: 'Decidir quem paga',
    };
  }
  if (fine.status === 'CONTESTED') {
    return {
      text: 'Recurso registrado. Quando o órgão responder, registre a resposta no ⋮ do recurso, em Recursos.',
      action: null,
      button: '',
    };
  }
  const row = driverChargeRow(fine);
  if (row.kind === 'offer') {
    return {
      text: `O motorista vai assumir. Gere a cobrança de ${brlFromCents(fine.amountCents)} por Pix.`,
      action: 'charge',
      button: 'Cobrar do motorista',
    };
  }
  if (row.kind === 'ended') {
    return {
      text: 'A cobrança ao motorista foi encerrada. Gere outra para cobrar a multa.',
      action: 'charge',
      button: 'Cobrar do motorista',
    };
  }
  if (row.kind === 'charged' && row.charge.status !== CHARGE_PAID) {
    return {
      text: isChargeIssuing(row.charge)
        ? `A cobrança de ${brlFromCents(row.charge.amountCents)} ao motorista está sendo confirmada, vence ${shortDate(row.charge.dueDate)}.`
        : `Cobrança de ${brlFromCents(row.charge.amountCents)} enviada ao motorista, vence ${shortDate(row.charge.dueDate)}.`,
      action: 'open-charge',
      button: 'Ver cobrança',
    };
  }
  return {
    text: fine.dueDate
      ? `Pague até ${shortDate(fine.dueDate)} e marque a multa como paga.`
      : 'Pague a multa e marque como paga.',
    action: 'pay',
    button: 'Marcar como paga',
  };
}

export interface FineWhoPaysTile {
  readonly variant: KpiCardVariant;
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  /** 0..1 do que o motorista já pagou; `null` sem barra. */
  readonly progress: number | null;
}

export function fineWhoPaysTile(fine: Fine, driverName: string | null): FineWhoPaysTile {
  if (fine.responsibilityPending) {
    return { variant: 'white', label: 'Quem paga', value: 'A decidir', detail: 'Toque para decidir', progress: null };
  }
  const paidBy = paidByOrDefault(fine.paidBy);
  if (paidBy !== 'DRIVER') {
    return {
      variant: 'emerald',
      label: 'Quem paga',
      value: EXPENSE_PAID_BY_LABELS[paidBy],
      detail: paidBy === 'OWNER' ? 'Cobrada do proprietário' : 'Entra nas despesas do carro',
      progress: null,
    };
  }
  const row = driverChargeRow(fine);
  const live = row.kind === 'charged' ? row.charge : null;
  const name = formatPersonName(driverName ?? '') || 'Motorista';
  if (!live && (fine.status === 'PAID' || fine.status === 'CANCELED')) {
    // Encerrada sem cobrança viva: não há mais nada a gerar.
    const charge = row.kind === 'ended' ? 'cobrança encerrada' : 'sem cobrança';
    const detail = driverName ? `${name}, ${charge}` : charge.charAt(0).toUpperCase() + charge.slice(1);
    return { variant: 'emerald', label: 'Quem paga', value: 'Motorista', detail, progress: null };
  }
  let state = 'cobrança a gerar';
  if (live) {
    const meta = adjustmentStatusMeta(live.status, live.dueDate, todayInBusinessTz());
    state = `cobrança ${meta.label.toLowerCase()}`;
  } else if (!fine.rental) {
    state = 'sem aluguel na data';
  }
  const paid = live?.status === CHARGE_PAID;
  return {
    variant: 'emerald',
    label: 'Motorista assume',
    value: `${brlFromCents(live?.amountCents ?? 0)} cobrado`,
    detail: `${name} · ${state}`,
    progress: paid ? 1 : 0,
  };
}

/**
 * "Encontrada em 04/12 na busca do DETRAN-SP" ou "Cadastrada em 04/12". Com só o código do
 * órgão, a frase fica genérica: o código vai para o cartão Origem, com rótulo.
 */
export function fineSubtitle(fine: Fine): string {
  const day = shortDate(fine.createdDate);
  if (!isAutoFine(fine)) return `Cadastrada em ${day}`;
  const agency = fineAgency(fine.issuingAgency);
  return agency?.kind === 'name'
    ? `Encontrada em ${day} na busca do ${agency.text}`
    : `Encontrada em ${day} na busca de multas`;
}

const STATUS_TONE: Readonly<Record<FineStatus, StatusChipTone>> = {
  PENDING: 'amber',
  PAID: 'green',
  CONTESTED: 'blue',
  CANCELED: 'neutral',
};

/** O único chip do título: a situação da multa. */
export function fineStatusChip(status: FineStatus): { label: string; tone: StatusChipTone } {
  return { label: FINE_STATUS_META[status].label, tone: STATUS_TONE[status] };
}

/** "vence 22/12", "venceu 22/12", "paga em 10/12" ou "sem vencimento". */
export function fineAmountCaption(fine: Fine, today: string): string {
  if (fine.status === 'PAID') return `paga em ${shortDate(fine.paidDate)}`;
  if (!fine.dueDate) return 'sem vencimento';
  const late = fine.status === 'PENDING' && fine.dueDate < today;
  return `${late ? 'venceu' : 'vence'} ${shortDate(fine.dueDate)}`;
}
