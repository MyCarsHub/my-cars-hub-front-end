/** Proprietários e repasse (V188). CPF, CNPJ e Pix só chegam mascarados. */

export type OwnerFeeType = 'PERCENT' | 'FIXED_PER_CAR_PER_MONTH' | 'FIXED_PER_CAR_PER_PERIOD';
export type PayoutFrequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
export type PayoutStatus = 'PENDING' | 'PAID';

/**
 * Endereço opcional do proprietário (o contrato de terceiro o cita como LOCADOR). Cifrado no
 * backend; chega em texto, como o do motorista.
 */
export interface OwnerAddress {
  cep: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  uf: string | null;
}

export interface Owner {
  id: string;
  createdDate: string | null;
  fullName: string;
  cpfMasked: string | null;
  cnpjMasked: string | null;
  phone: string | null;
  email: string | null;
  pixKeyMasked: string | null;
  feeType: OwnerFeeType | null;
  /** PERCENT: centésimos de ponto (1500 = 15%); FIXED: centavos por carro por mês/período. */
  feeValue: number | null;
  payoutFrequency: PayoutFrequency | null;
  administratorName: string | null;
  consentAt: string | null;
  vehicleCount: number;
  /** Telefone, Pix e taxa preenchidos (o cadastro rápido deixa os três para depois). */
  complete: boolean;
  /** `null` = sem endereço cadastrado (ou backend anterior ao campo). */
  address?: OwnerAddress | null;
}

export interface OwnerVehicle {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  yearModel: number | null;
  status: string | null;
}

export interface OwnerDetail {
  owner: Owner;
  vehicles: OwnerVehicle[];
}

/** Na edição, CPF e Pix vazios mantêm o gravado; CNPJ `''` limpa, ausente mantém. */
export interface OwnerRequest {
  fullName: string;
  cpf: string | null;
  cnpj: string | null;
  phone: string;
  email: string | null;
  pixKey: string | null;
  feeType: OwnerFeeType;
  feeValue: number;
  payoutFrequency: PayoutFrequency;
  administratorName: string | null;
  consent: boolean;
  /** `null`/ausente: cadastro sem endereço, edição mantém o gravado. Todo em branco limpa. */
  address: OwnerAddress | null;
}

export interface OwnerQuickRequest {
  fullName: string;
  document: string;
  consent: boolean;
}

export interface PayoutLine {
  description: string | null;
  date: string;
  cents: number;
}

export interface PayoutFine {
  description: string | null;
  date: string;
  cents: number;
  payer: 'DRIVER' | 'OWNER' | 'COMPANY' | 'PENDING';
  driverId: string | null;
  /** Nome de hoje; "Motorista removido" quando o motorista não existe mais. */
  driverName: string | null;
  deductedCents: number;
}

export interface CarPayout {
  vehicleId: string;
  plate: string;
  brand: string | null;
  model: string | null;
  driverId: string | null;
  driverName: string | null;
  rentCents: number;
  rentPayments: number;
  expenses: PayoutLine[];
  expensesCents: number;
  fines: PayoutFine[];
  ownerFinesCents: number;
  feeType: OwnerFeeType | null;
  feeValue: number | null;
  feeCents: number;
  totalCents: number;
}

export interface OwnerPayoutMonth {
  ownerId: string;
  ownerName: string;
  documentMasked: string | null;
  pixKeyMasked: string | null;
  feeType: OwnerFeeType | null;
  feeValue: number | null;
  month: string;
  status: PayoutStatus;
  totalCents: number;
  paidAt: string | null;
  paidByName: string | null;
  cars: CarPayout[];
}

export interface OwnerPayoutRow {
  ownerId: string;
  ownerName: string;
  month: string;
  carCount: number;
  totalCents: number;
  status: PayoutStatus;
  paidAt: string | null;
}

export interface OwnerPayoutSummary {
  month: string;
  pendingCents: number;
  pendingCount: number;
  paidCents: number;
  paidCount: number;
  ownerCount: number;
  owners: OwnerPayoutRow[];
}
