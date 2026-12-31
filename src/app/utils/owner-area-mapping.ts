import {
  OwnerAreaDriverDto,
  OwnerAreaFineDto,
  OwnerAreaPayoutMonthDto,
  OwnerAreaProfileDto,
  OwnerAreaVehicleDto,
  OwnerAreaWhoPays,
  OwnerCar,
  OwnerDriver,
  OwnerFine,
  OwnerPayoutMonth,
  OwnerPayoutPeriodStatus,
  OwnerPayoutStatus,
  OwnerProfile,
} from '../types/owner-area.types';

/** Texto limpo ou `null`: vazio e só espaços contam como "não liberado". */
const text = (v: string | null | undefined): string | null => {
  const t = (v ?? '').trim();
  return t.length > 0 ? t : null;
};

/** "Marca Modelo · 2022", o que existir. */
export function carTitle(brand: string | null, model: string | null, year?: number | null): string {
  const name = [text(brand), text(model)].filter(Boolean).join(' ');
  return [name, year ?? null].filter(Boolean).join(' · ') || 'Carro';
}

export function toOwnerProfile(dto: OwnerAreaProfileDto | null): OwnerProfile {
  return {
    ownerName: text(dto?.ownerName) ?? '',
    administratorName: text(dto?.companyName) ?? 'Sua locadora',
  };
}

/** Sem nome não há motorista a mostrar: os outros campos sozinhos não identificam ninguém. */
export function toOwnerDriver(dto: OwnerAreaDriverDto | null | undefined): OwnerDriver | null {
  const name = text(dto?.name);
  if (!dto || !name) return null;
  return {
    name,
    phone: text(dto.phone),
    email: text(dto.email),
    documentMasked: text(dto.documentMasked),
  };
}

export function toOwnerCar(dto: OwnerAreaVehicleDto): OwnerCar {
  const r = dto.currentRental;
  return {
    id: dto.id,
    plate: dto.plate,
    title: carTitle(dto.brand, dto.model, dto.yearModel),
    status: dto.status ?? 'AVAILABLE',
    rental: r ? { driver: toOwnerDriver(r.driver), startDate: r.startDate, endDate: r.endDate } : null,
  };
}

const WHO_PAYS: readonly OwnerAreaWhoPays[] = ['OWNER', 'DRIVER', 'COMPANY', 'PENDING'];

/** Valor desconhecido vira PENDING: "a locadora ainda não decidiu" nunca afirma um pagador. */
export function toWhoPays(raw: string | null | undefined): OwnerAreaWhoPays {
  return WHO_PAYS.find((w) => w === raw) ?? 'PENDING';
}

export function toOwnerFine(dto: OwnerAreaFineDto): OwnerFine {
  return {
    id: dto.id,
    plate: dto.plate ?? '',
    description: text(dto.description) ?? 'Multa de trânsito',
    infractionDate: dto.infractionDate,
    dueDate: dto.dueDate,
    amountCents: dto.amountCents ?? 0,
    status: dto.status ?? 'PENDING',
    whoPays: toWhoPays(dto.whoPays),
    driver: toOwnerDriver(dto.driver),
  };
}

export function toOwnerPayoutMonth(dto: OwnerAreaPayoutMonthDto): OwnerPayoutMonth {
  return {
    month: dto.month,
    status: toMonthStatus(dto.status),
    totalCents: dto.totalCents ?? 0,
    paidAt: dto.paidAt,
    cars: (dto.cars ?? []).map((c) => ({
      plate: c.plate,
      title: carTitle(c.brand, c.model),
      driverName: text(c.driverName),
      rentCents: c.rentCents ?? 0,
      expensesCents: c.expensesCents ?? 0,
      ownerFinesCents: c.ownerFinesCents ?? 0,
      feeCents: c.feeCents ?? 0,
      totalCents: c.totalCents ?? 0,
    })),
    periods: (dto.periods ?? []).map((p) => ({
      key: p.key,
      start: p.start,
      end: p.end,
      status: toPeriodStatus(p.status),
      totalCents: p.totalCents ?? 0,
      paidOn: p.paidOn,
      carriedCents: p.carriedCents ?? 0,
      ownCents: p.ownCents ?? p.totalCents ?? 0,
      paidInStart: p.paidInStart ?? null,
      paidInEnd: p.paidInEnd ?? null,
    })),
  };
}

/** Status desconhecido vira PENDING: a tela nunca afirma um repasse que não leu. */
function toMonthStatus(raw: string | null): OwnerPayoutStatus {
  return raw === 'PAID' || raw === 'PARTIAL' || raw === 'NOT_RECEIVED' ? raw : 'PENDING';
}

function toPeriodStatus(raw: string | null): OwnerPayoutPeriodStatus {
  return raw === 'PAID' || raw === 'PARTIAL' || raw === 'NOT_RECEIVED' ? raw : 'PENDING';
}

/** Multa que ainda pede atenção: em aberto (nem paga, nem cancelada, nem recorrida). */
export function isOpenFine(f: Pick<OwnerFine, 'status'>): boolean {
  return f.status === 'PENDING';
}
