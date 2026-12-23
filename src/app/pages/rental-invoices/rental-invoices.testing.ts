import type {
  RentalInvoiceIssueData,
  RentalInvoiceItem,
  RentalInvoiceMark,
  RentalInvoiceMonth,
} from '../../types/rental-invoice.types';

/** Dados fictícios de Notas do aluguel para os specs. */
export const CPF = '000.000.000-00';
export const ADDRESS = 'Rua de Teste, 100, Centro, São Paulo/SP, CEP 00000-000';

export function mark(noteNumber: string, extra: Partial<RentalInvoiceMark> = {}): RentalInvoiceMark {
  return {
    noteNumber,
    issuedOn: '2027-01-12',
    reasonCode: null,
    reasonText: null,
    markedBy: 'Marina Exemplo',
    markedAt: '2027-01-12T12:00:00Z',
    ...extra,
  };
}

export function item(
  chargeId: string,
  driver: string | null,
  extra: Partial<RentalInvoiceItem> = {},
): RentalInvoiceItem {
  return {
    chargeId,
    scope: 'CHARGE',
    rentalId: `r-${chargeId}`,
    kind: 'RENTAL_PERIOD',
    amountCents: 68000,
    dueDate: '2027-01-18',
    paidOn: null,
    refunded: false,
    periodStart: '2027-01-18',
    periodEnd: '2027-01-24',
    competence: '2027-01-18',
    driver: { id: `d-${chargeId}`, name: driver, maskedDocument: '***.***.***-00' },
    vehicle: {
      id: `v-${chargeId}`,
      name: 'Fiat Argo Drive 1.0',
      year: 2023,
      plate: 'TST-2C12',
      thirdParty: false,
      photoUrl: null,
    },
    status: 'TO_ISSUE',
    mark: null,
    missing: [],
    chargeState: null,
    originalNotes: [],
    ...extra,
  };
}

export const CARLOS = item('c1', 'Carlos Fictício de Souza');
export const DEBORA = item('c2', 'Débora Teste Oliveira', {
  status: 'MISSING_DATA',
  missing: ['DRIVER_ADDRESS'],
});
export const BEATRIZ = item('c3', 'Beatriz Modelo Ferreira', {
  status: 'ISSUED',
  mark: mark('14'),
  paidOn: '2027-01-11',
  dueDate: '2027-01-11',
});
export const DEPOSIT = item('s1', 'Fernanda Exemplo Rocha', {
  kind: 'CAUCAO',
  amountCents: 100000,
  paidOn: '2027-01-22',
  periodStart: null,
  periodEnd: null,
});

export function month(extra: Partial<RentalInvoiceMonth> = {}): RentalInvoiceMonth {
  return {
    month: '2027-01',
    firstMonth: '2027-01',
    canManage: true,
    summary: { total: 3, toIssue: 2, toIssueCents: 127000, missingData: 1, issued: 1, notNeeded: 0 },
    tabs: { all: 3, toIssue: 2, missingData: 1, issued: 1, notNeeded: 0 },
    drivers: [
      { id: 'd-c1', name: 'Carlos Fictício de Souza' },
      { id: 'd-c2', name: 'Débora Teste Oliveira' },
    ],
    items: [CARLOS, DEBORA, BEATRIZ],
    separate: [DEPOSIT],
    withoutDueDate: 0,
    ...extra,
  };
}

export function issueData(
  row: RentalInvoiceItem,
  extra: Partial<RentalInvoiceIssueData> = {},
): RentalInvoiceIssueData {
  return {
    driverName: row.driver.name,
    documentType: 'CPF',
    document: CPF,
    address: ADDRESS,
    description: 'Locação do veículo Fiat Argo Drive 1.0, ano 2023, placa TST-2C12',
    amountCents: row.amountCents,
    competence: row.competence,
    serviceCode: '99.04.01',
    missing: row.missing,
    canManage: true,
    item: row,
    ...extra,
  };
}
