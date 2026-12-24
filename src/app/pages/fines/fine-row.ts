import { StatusChipTone } from '../../components/core/status-chip/status-chip';
import { FineDriverCharge, FineListItem } from '../../types/fine.types';
import { VehicleListItem } from '../../types/vehicle.types';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { FINE_STATUS_META } from '../../utils/status-maps';
import { fineDriverId, isDriverChargeLive } from './responsibility/fine-responsibility';

/**
 * O ⋮ da lista leva ao detalhe já na ação: `/multas/:id?acao=cobrar` abre a cobrança ao
 * motorista e `/multas/:id?acao=paga` abre o "Marcar como paga". O detalhe é quem honra.
 */
export const FINE_DETAIL_ACTION_QUERY = { param: 'acao', charge: 'cobrar', paid: 'paga' } as const;

/** Uma linha da lista de Multas já pronta para a tela (canvas "Multas: redesenho (15/12)"). */
export interface FineRowView {
  readonly fine: FineListItem;
  readonly plate: string;
  readonly model: string;
  readonly driver: string;
  /** "22/12"; "—" sem vencimento. */
  readonly due: string;
  /** A linha de baixo no celular e no iPad: "Ana Souza · vence 22/12" / "Sem motorista · sem vencimento". */
  readonly meta: string;
  /** O mesmo, no visual novo: "Venceu em 17/12, com Anderson". */
  readonly note: string;
  readonly amount: string;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
  readonly ariaLabel: string;
  /** O ⋮ oferece "Cobrar do motorista" (ver {@link offersDriverCharge}). */
  readonly canCharge: boolean;
}

/**
 * "Cobrar do motorista" só faz sentido na multa em aberto, ligada a um aluguel (é dele o
 * motorista cobrado) e sem cobrança viva. O item da listagem não traz a cobrança: quando ela
 * existe, o detalhe recebe `?acao=cobrar` e avisa que já existe uma.
 */
export function offersDriverCharge(
  fine: Pick<FineListItem, 'status' | 'rental' | 'rentalId'> & {
    readonly driverCharge?: Pick<FineDriverCharge, 'status'> | null;
  },
): boolean {
  if (fine.status !== 'PENDING') return false;
  if (!fine.rental && !fine.rentalId) return false;
  return !(fine.driverCharge && isDriverChargeLive(fine.driverCharge));
}

const STATUS_TONE: Record<FineListItem['status'], StatusChipTone> = {
  PENDING: 'amber',
  PAID: 'green',
  CONTESTED: 'blue',
  CANCELED: 'neutral',
};

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * O chip único da linha. A decisão de quem paga vem antes de tudo (é o que o tile "A decidir"
 * filtra); depois o vencimento passado; depois "Com o motorista" para a multa em aberto que o
 * motorista paga; senão, o status da multa.
 */
export function fineRowStatus(
  fine: Pick<FineListItem, 'status' | 'dueDate' | 'paidBy' | 'responsibilityPending'>,
  todayIso: string,
): { label: string; tone: StatusChipTone } {
  if (fine.responsibilityPending) return { label: 'A decidir', tone: 'amber' };
  if (fine.status === 'PENDING') {
    if (fine.dueDate && fine.dueDate < todayIso) return { label: 'Vencida', tone: 'red' };
    if (fine.paidBy === 'DRIVER') return { label: 'Com o motorista', tone: 'blue' };
  }
  return { label: FINE_STATUS_META[fine.status]?.label ?? fine.status, tone: STATUS_TONE[fine.status] ?? 'neutral' };
}

/** "2026-12-22" vira "22/12". */
export function shortDate(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return '—';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Hoje em `yyyy-MM-dd`, no relógio do aparelho (o mesmo da tela antiga). */
export function todayIso(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/** As palavras do detalhe ("sem vencimento") no lugar do "—", que sozinho na frase não diz nada. */
export function fineRowMeta(driverName: string | null, dueDate: string | null | undefined): string {
  const driver = driverName ? formatPersonName(driverName) : 'Sem motorista';
  const due = dueDate && dueDate.length >= 10 ? `vence ${shortDate(dueDate)}` : 'sem vencimento';
  return `${driver} · ${due}`;
}

/** Visual novo: o vencimento e o primeiro nome de quem estava com o carro. */
export function fineRowNote(
  driverName: string | null,
  dueDate: string | null | undefined,
  today: string,
  hasDriver = false,
): string {
  // Um nome que ainda não chegou não é uma multa sem motorista.
  const unnamed = hasDriver ? 'com motorista' : 'sem motorista';
  const who = driverName ? `com ${formatPersonName(driverName).split(' ', 1)[0]}` : unnamed;
  if (!dueDate || dueDate.length < 10) return `Sem vencimento, ${who}`;
  return `${dueDate < today ? 'Venceu' : 'Vence'} em ${shortDate(dueDate)}, ${who}`;
}

export function fineRowView(
  fine: FineListItem,
  vehicle: VehicleListItem | undefined,
  driverName: string | null,
  today: string,
): FineRowView {
  const plate = vehicle ? formatPlate(vehicle.plate) : '—';
  return {
    fine,
    plate,
    model: vehicle ? formatVehicleLabel(vehicle.brand, vehicle.model) : '',
    driver: driverName ? formatPersonName(driverName) : '—',
    due: shortDate(fine.dueDate),
    meta: fineRowMeta(driverName, fine.dueDate),
    note: fineRowNote(driverName, fine.dueDate, today, !!fineDriverId(fine)),
    amount: fine.amountCents == null ? '—' : BRL.format(fine.amountCents / 100),
    status: fineRowStatus(fine, today),
    ariaLabel: `Multa ${plate}, ${fine.description}`,
    canCharge: offersDriverCharge(fine),
  };
}
