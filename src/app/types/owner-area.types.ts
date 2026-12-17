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

export interface OwnerAreaPayoutMonthDto {
  month: string;
  /** PENDING ("A repassar") ou PAID ("Repassado"). */
  status: string | null;
  totalCents: number;
  paidAt: string | null;
  cars: OwnerAreaPayoutCarDto[] | null;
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

export interface OwnerPayoutMonth {
  month: string;
  status: 'PENDING' | 'PAID';
  totalCents: number;
  paidAt: string | null;
  cars: OwnerPayoutCar[];
}
