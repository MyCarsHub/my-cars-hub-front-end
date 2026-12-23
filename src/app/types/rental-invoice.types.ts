/** Notas do aluguel (`/v1/rental-invoices`). Dinheiro em centavos; datas `yyyy-MM-dd`; mês `yyyy-MM`. */

export type RentalInvoiceScope = 'CHARGE' | 'LATE_FEE';
export type RentalInvoiceStatus = 'TO_ISSUE' | 'MISSING_DATA' | 'ISSUED' | 'NOT_NEEDED';
export type RentalInvoiceMissing = 'DRIVER_DOCUMENT' | 'DRIVER_ADDRESS' | 'VEHICLE_DATA';
export type RentalInvoiceKind =
  | 'RENTAL_PERIOD'
  | 'RENTAL_TOTAL'
  | 'CAUCAO'
  | 'OVERDUE_FEE'
  | 'ADJUSTMENT'
  | 'OTHER_ADJUSTMENT'
  | 'AGREEMENT'
  | 'LATE_FEE';
export type RentalInvoiceChargeState =
  | 'CANCELED'
  | 'RENEGOTIATED'
  | 'REFUNDED'
  | 'DISPUTED'
  | 'RELEASED'
  | 'DELETED';
export type RentalInvoiceReason =
  | 'CAR_OWNER_ISSUES'
  | 'ACCOUNTANT_SAID_NO'
  | 'CHARGE_REFUNDED'
  | 'OTHER';

export interface RentalInvoiceMark {
  readonly noteNumber: string | null;
  readonly issuedOn: string | null;
  readonly reasonCode: RentalInvoiceReason | null;
  /** Já pronto para a tela. */
  readonly reasonText: string | null;
  readonly markedBy: string | null;
  readonly markedAt: string | null;
}

/** Uma cobrança do mês. Quem a identifica é `chargeId` + `scope`. Sem CPF inteiro nem endereço. */
export interface RentalInvoiceItem {
  readonly chargeId: string;
  readonly scope: RentalInvoiceScope;
  readonly rentalId: string | null;
  readonly kind: RentalInvoiceKind;
  readonly amountCents: number;
  readonly dueDate: string | null;
  readonly paidOn: string | null;
  readonly refunded: boolean;
  readonly periodStart: string | null;
  readonly periodEnd: string | null;
  readonly competence: string | null;
  readonly driver: {
    readonly id: string | null;
    readonly name: string | null;
    readonly maskedDocument: string | null;
  };
  readonly vehicle: {
    readonly id: string | null;
    readonly name: string | null;
    readonly year: number | null;
    readonly plate: string | null;
    readonly thirdParty: boolean;
    readonly photoUrl?: string | null;
  };
  readonly status: RentalInvoiceStatus;
  readonly mark: RentalInvoiceMark | null;
  readonly missing: readonly RentalInvoiceMissing[];
  readonly chargeState: RentalInvoiceChargeState | null;
  /** Só na parcela de acordo: notas já emitidas das cobranças que ela substituiu. */
  readonly originalNotes: readonly string[];
}

/** O mês inteiro, sem filtro. `toIssue` já inclui `missingData`. */
export interface RentalInvoiceSummary {
  readonly total: number;
  readonly toIssue: number;
  readonly toIssueCents: number;
  readonly missingData: number;
  readonly issued: number;
  readonly notNeeded: number;
}

export interface RentalInvoiceTabs {
  readonly all: number;
  readonly toIssue: number;
  readonly missingData: number;
  readonly issued: number;
  readonly notNeeded: number;
}

export interface RentalInvoiceMonth {
  readonly month: string;
  readonly firstMonth: string;
  readonly canManage: boolean;
  readonly summary: RentalInvoiceSummary;
  readonly tabs: RentalInvoiceTabs;
  readonly drivers: readonly { readonly id: string; readonly name: string }[];
  readonly items: readonly RentalInvoiceItem[];
  /** Caução, multas e atraso: nunca somados. */
  readonly separate: readonly RentalInvoiceItem[];
  /** Cobranças abertas sem vencimento: não têm mês e não estão em lista nenhuma. */
  readonly withoutDueDate: number;
}

export interface RentalInvoiceQuery {
  readonly month: string;
  readonly q?: string;
  readonly paid?: boolean | null;
  readonly driverId?: string;
  readonly ownerCar?: boolean | null;
}

/** CPF e endereço INTEIROS: só enquanto a nota está aberta, nunca guardado. */
export interface RentalInvoiceIssueData {
  readonly driverName: string | null;
  readonly documentType: 'CPF' | 'CNPJ' | null;
  readonly document: string | null;
  readonly address: string | null;
  readonly description: string | null;
  readonly amountCents: number;
  readonly competence: string | null;
  readonly serviceCode: string | null;
  readonly missing: readonly RentalInvoiceMissing[];
  readonly canManage: boolean;
  readonly item: RentalInvoiceItem;
}

export interface RentalInvoiceNext {
  readonly chargeId: string;
  readonly driverName: string | null;
  readonly amountCents: number;
}

export interface RentalInvoiceMarkResult {
  readonly month: string;
  /** Sem `photoUrl`. Nulo quando a cobrança saiu deste mês. */
  readonly item: RentalInvoiceItem | null;
  readonly summary: RentalInvoiceSummary;
  readonly next: RentalInvoiceNext | null;
}

/** Quem é a cobrança, para chamar o servidor. */
export interface RentalInvoiceRef {
  readonly chargeId: string;
  readonly scope: RentalInvoiceScope;
}
