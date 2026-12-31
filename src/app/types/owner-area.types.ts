/**
 * Área do PROPRIETÁRIO DE VEÍCULO (`VEHICLE_OWNER`), `/v1/owner-area/**`. Só leitura.
 *
 * O `Dto` é o que o backend manda (`OwnerArea*Dto`); o resto é o que a tela usa, montado por
 * `OwnerAreaService`. Do motorista só o nome é garantido: telefone, e-mail e CPF mascarado vêm
 * `null` quando a locadora não libera esses campos ao proprietário.
 */

export interface OwnerAreaProfileDto {
  companyName: string | null;
  ownerName: string | null;
}

export interface OwnerAreaDriverDto {
  name: string | null;
  phone: string | null;
  email: string | null;
  documentMasked: string | null;
}

export interface OwnerAreaRentalDto {
  driver: OwnerAreaDriverDto | null;
  startDate: string | null;
  endDate: string | null;
}

export interface OwnerAreaVehicleDto {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  yearModel: number | null;
  status: string | null;
  currentRental: OwnerAreaRentalDto | null;
}

/** OWNER, DRIVER, COMPANY ou PENDING (a locadora ainda não decidiu). */
export type OwnerAreaWhoPays = 'OWNER' | 'DRIVER' | 'COMPANY' | 'PENDING';

export interface OwnerAreaFineDto {
  id: string;
  vehicleId: string | null;
  plate: string | null;
  description: string | null;
  infractionDate: string | null;
  amountCents: number;
  status: string | null;
  dueDate: string | null;
  whoPays: string | null;
  driver: OwnerAreaDriverDto | null;
}

export interface OwnerAreaPayoutCarDto {
  plate: string;
  brand: string | null;
  model: string | null;
  driverName: string | null;
  rentCents: number;
  expensesCents: number;
  ownerFinesCents: number;
  feeCents: number;
  totalCents: number;
}

/** Uma semana ou quinzena que termina no mês: PENDING, PAID ou NOT_RECEIVED (nada a repassar). */
export interface OwnerAreaPayoutPeriodDto {
  key: string;
  start: string;
  end: string;
  status: string | null;
  totalCents: number;
  paidOn: string | null;
  /** Parte do total que veio de períodos anteriores (já dentro de `totalCents`). */
  carriedCents?: number | null;
  /** O que tem data no período. */
  ownCents?: number | null;
  /** Pago junto com um período posterior: o início e o fim dele. */
  paidInStart?: string | null;
  paidInEnd?: string | null;
}

export interface OwnerAreaPayoutMonthDto {
  month: string;
  /**
   * PENDING ("A repassar"), PAID ("Repassado") ou, para quem recebe por semana ou quinzena,
   * PARTIAL (só alguns períodos do mês marcados).
   */
  status: string | null;
  totalCents: number;
  paidAt: string | null;
  cars: OwnerAreaPayoutCarDto[] | null;
  /** Os períodos que terminam no mês; ausente ou vazio para quem recebe por mês. */
  periods?: OwnerAreaPayoutPeriodDto[] | null;
}

// ---------------------------------------------------------------- view models

/** Contato do motorista que a locadora liberou; campo ausente = não liberado. */
export interface OwnerDriver {
  name: string;
  phone: string | null;
  email: string | null;
  documentMasked: string | null;
}

export interface OwnerProfile {
  ownerName: string;
  /** Quem administra os carros: a locadora. */
  administratorName: string;
}

export interface OwnerCar {
  id: string;
  plate: string;
  title: string;
  status: string;
  rental: { driver: OwnerDriver | null; startDate: string | null; endDate: string | null } | null;
}

export interface OwnerFine {
  id: string;
  plate: string;
  description: string;
  infractionDate: string | null;
  dueDate: string | null;
  amountCents: number;
  status: string;
  whoPays: OwnerAreaWhoPays;
  driver: OwnerDriver | null;
}

export interface OwnerPayoutCar {
  plate: string;
  title: string;
  driverName: string | null;
  rentCents: number;
  expensesCents: number;
  ownerFinesCents: number;
  feeCents: number;
  totalCents: number;
}

/** O mês: NOT_RECEIVED quando nenhum período dele recebeu ("Sem repasse"). */
export type OwnerPayoutStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'NOT_RECEIVED';
export type OwnerPayoutPeriodStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'NOT_RECEIVED';

export interface OwnerPayoutPeriod {
  key: string;
  start: string;
  end: string;
  status: OwnerPayoutPeriodStatus;
  totalCents: number;
  paidOn: string | null;
  carriedCents: number;
  ownCents: number;
  paidInStart: string | null;
  paidInEnd: string | null;
}

export interface OwnerPayoutMonth {
  month: string;
  status: OwnerPayoutStatus;
  totalCents: number;
  paidAt: string | null;
  cars: OwnerPayoutCar[];
  /** Vazio para quem recebe por mês (ou backend sem o campo). */
  periods: OwnerPayoutPeriod[];
}
