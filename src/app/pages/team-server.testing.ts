import { HttpTestingController } from '@angular/common/http/testing';

import { noteFixture } from '../components/notes/notes.testing';
import { todayInBusinessTz } from '../utils/business-clock';
import type { PermissionSet } from '../services/staff-access.testing';
import { AccessNeed, both, change, satisfies, see } from '../services/staff-permissions';

/**
 * Test: the server of a company with one record of each kind, with the refusals and the hidden
 * fields of the real one (`StaffRoutePermissions` and `@StaffSees`). A screen that asks what the
 * person may not see is caught here (`refused`), and so is one that shows a hidden amount as zero.
 */

const DAY = '2026-12-26';
const NOW = '2026-12-01T10:00:00Z';

const NOTE = noteFixture({ dueDate: todayInBusinessTz() });
const ARCHIVABLE = noteFixture({ id: 'n2', title: 'Ligar para a oficina', status: 'DONE', dueDate: NOTE.dueDate });

const paged = (row: unknown) => ({
  content: row ? [row] : [],
  page: 0,
  number: 0,
  size: 20,
  total: row ? 1 : 0,
  totalElements: row ? 1 : 0,
  totalPages: 1,
});

const VEHICLE = {
  id: 'v1',
  companyId: 'c1',
  createdDate: NOW,
  modifyDate: null,
  plate: 'TST1A11',
  type: 'CAR',
  brand: 'Fiat',
  model: 'Argo',
  color: 'Branco',
  yearModel: 2023,
  yearManufacture: 2023,
  licensingExpiration: '2027-05-10',
  status: 'AVAILABLE',
  currentOdometer: 10000,
  purchasePrice: 5000000,
  ipvaAmount: 120000,
  ipvaDueDate: '2027-02-10',
  ipvaStatus: 'PENDING',
  ipvaExpired: false,
  activeFinancing: null,
  ownerId: 'o1',
  ownerName: 'dono exemplo',
  photoUrl: null,
  sold: false,
};

const DRIVER = {
  id: 'd1',
  createdDate: NOW,
  modifyDate: null,
  companyId: 'c1',
  userId: null,
  name: 'pessoa exemplo',
  rg: null,
  document: { type: 'CPF', value: '***.***.***-00' },
  address: null,
  contact: { email: 'pessoa@example.test', phone: '11999990000' },
  licenseNumber: '000',
  licenseCategory: 'B',
  licenseExpiry: '2028-01-01',
  status: 'WORKING',
  registrationStatus: 'COMPLETE',
  isAppDriver: true,
  thirdPartyContacts: [
    { id: 'k1', fullName: 'contato exemplo', phone: '11988880000', relationship: 'MOTHER' },
  ],
};

const charge = (id: string, extra: Record<string, unknown>) => ({
  id,
  kind: 'RENTAL_PERIOD',
  amount: 60000,
  status: 'PENDING',
  provider: 'INTERNAL',
  externalId: null,
  checkoutUrl: null,
  paidAt: null,
  dueDate: '2026-12-30',
  periodIndex: 1,
  ...extra,
});

const RENTAL = {
  id: 'r1',
  companyId: 'c1',
  createdDate: NOW,
  modifyDate: null,
  vehicleId: 'v1',
  driverId: 'd1',
  startDate: '2026-12-01',
  endDate: '2027-01-31',
  status: 'ACTIVE',
  activatedAt: NOW,
  billingFrequency: 'WEEKLY',
  periodRate: 60000,
  totalAmount: 240000,
  caucaoAmount: 50000,
  caucaoPaid: false,
  automaticCharge: false,
  firstPaymentDate: '2026-12-08',
  dailyInterestAmount: 0,
  charges: [
    charge('open', { status: 'PENDING' }),
    charge('paid', { status: 'PAID', paidAt: NOW, periodIndex: 2 }),
    charge('gateway', {
      provider: 'ASAAS',
      externalId: 'x1',
      checkoutUrl: 'https://pay.example.test/1',
      periodIndex: 3,
    }),
    charge('failed', { status: 'FAILED', dueDate: '2027-01-10', periodIndex: 4 }),
  ],
  overdueFee: null,
  kmAllowance: null,
  extraKmPrice: 100,
  lateFineType: 'PERCENT',
  lateFineValue: 200,
  notes: null,
};

export const RENTAL_ROW = {
  id: 'r1',
  vehicleId: 'v1',
  driverId: 'd1',
  startDate: '2026-12-01',
  endDate: '2027-01-31',
  totalAmount: 240000,
  caucaoAmount: 50000,
  status: 'ACTIVE',
  billingFrequency: 'WEEKLY',
  automaticCharge: false,
  vehiclePlate: 'TST1A11',
  vehicleBrand: 'Fiat',
  vehicleModel: 'Argo',
  driverName: 'pessoa exemplo',
};

const MAINTENANCE = {
  id: 'm1',
  createdDate: NOW,
  modifyDate: null,
  companyId: 'c1',
  vehicleId: 'v1',
  type: 'PREVENTIVE',
  description: 'Troca de óleo',
  serviceDate: DAY,
  hodometerReading: 10000,
  costCents: 28000,
  items: [
    { id: 'i1', position: 0, name: 'Óleo', quantity: 1, unitPriceCents: 28000, totalCents: 28000 },
  ],
  labourCostCents: 0,
  discountCents: 0,
  surchargeCents: 0,
  surchargeNote: null,
  provider: 'oficina exemplo',
  invoiceNumber: null,
  nextServiceDate: null,
  nextServiceHodometer: null,
  status: 'SCHEDULED',
  notes: null,
  paidBy: 'COMPANY',
};

const INSPECTION = {
  id: 'p1',
  companyId: 'c1',
  vehicleId: 'v1',
  rentalId: 'r1',
  kind: 'FLEET',
  performedBy: 'u9',
  performedAt: NOW,
  requiredAngles: ['FRONT'],
  capturedAngles: ['FRONT'],
  status: 'SUBMITTED',
  vehiclePlate: 'TST1A11',
  vehicleBrand: 'Fiat',
  vehicleModel: 'Argo',
  driverName: 'pessoa exemplo',
  driverPhone: '11999990000',
  photoCount: 1,
  odometerKm: 10000,
};

const INCIDENT = {
  id: 's1',
  createdDate: NOW,
  modifyDate: null,
  companyId: 'c1',
  vehicleId: 'v1',
  rentalId: 'r1',
  driverId: 'd1',
  insuranceId: null,
  incidentType: 'COLLISION',
  incidentTypeLabel: 'Colisão',
  occurredAt: '2026-12-20T10:00:00',
  location: 'rua exemplo',
  description: 'batida leve',
  atFaultParty: 'UNKNOWN',
  estimatedCostCents: 90000,
  actualCostCents: null,
  deductibleCents: 200000,
  indemnifiedAmountCents: null,
  netCostCents: null,
  insuranceClaimNumber: null,
  insuranceStatus: 'NOT_FILED',
  insuranceStatusLabel: 'Não acionado',
  resolutionStatus: 'OPEN',
  resolutionStatusLabel: 'Aberto',
  resolvedAt: null,
  thirdPartyName: null,
  thirdPartyDocument: null,
  thirdPartyPhone: null,
  thirdPartyPlate: null,
  notes: null,
  vehicleTakenOutOfService: false,
  paidBy: 'COMPANY',
};

const FINE = {
  id: 'f1',
  createdDate: NOW,
  modifyDate: null,
  companyId: 'c1',
  vehicleId: 'v1',
  driverId: 'd1',
  infractionCode: '7455',
  description: 'velocidade acima',
  infractionDate: '2026-12-10',
  location: 'avenida exemplo',
  amountCents: 13016,
  points: 4,
  severity: 'MEDIA',
  dueDate: '2027-01-20',
  status: 'PENDING',
  paidDate: null,
  notes: null,
  paidBy: 'COMPANY',
  source: 'MANUAL',
  rentalId: 'r1',
  responsibilityPending: true,
  driverCharge: null,
  appeals: [],
  timeline: [],
};

const EXPENSE = {
  id: 'e1',
  createdDate: NOW,
  modifyDate: null,
  companyId: 'c1',
  vehicleId: 'v1',
  vehicleLabel: 'TST1A11, Fiat Argo',
  category: 'WASHING',
  categoryLabel: 'Lavagem',
  description: 'lavagem completa',
  expenseDate: DAY,
  amountCents: 5000,
};

const ADJUSTMENT = {
  id: 'a1',
  driverId: 'd1',
  driverName: 'pessoa exemplo',
  description: 'pedágio',
  amountCents: 2500,
  dueDate: '2026-12-30',
  status: 'PENDING',
  paymentMethod: 'PIX',
  paidAt: null,
  paidAmountCents: null,
  createdAt: NOW,
  createdByName: 'quem criou',
  issuedAt: NOW,
  canceledAt: null,
  failureReason: null,
  pixAvailable: true,
  rentalId: 'r1',
  chargeId: 'c9',
  driver: {
    id: 'd1',
    name: 'pessoa exemplo',
    licenseCategory: 'B',
    phoneMasked: null,
    otherAdjustments: 0,
  },
  history: [],
};

const INSURANCE = {
  id: 'n1',
  createdDate: NOW,
  modifyDate: null,
  vehicleId: 'v1',
  vehiclePlate: 'TST1A11',
  vehicleBrand: 'Fiat',
  vehicleModel: 'Argo',
  vehicleYearModel: 2023,
  insurer: 'seguradora exemplo',
  policyNumber: '123',
  coverageType: 'COMPREHENSIVE',
  premiumAmount: 300000,
  deductibleAmount: 200000,
  startDate: '2026-06-01',
  endDate: '2027-06-01',
  paymentMethod: 'PIX',
  paymentMethodLabel: 'Pix',
  status: 'ACTIVE',
  cancelledDate: null,
  notes: null,
  daysToExpiry: 150,
  policyDocument: null,
  installments: [
    {
      id: 'ni1',
      insuranceId: 'n1',
      number: 1,
      dueDate: '2027-01-01',
      amountCents: 150000,
      paidDate: null,
      paidAmountCents: null,
      paid: false,
    },
    {
      id: 'ni2',
      insuranceId: 'n1',
      number: 2,
      dueDate: '2026-12-01',
      amountCents: 150000,
      paidDate: '2026-12-01',
      paidAmountCents: 150000,
      paid: true,
    },
  ],
};

const FINANCING = {
  id: 'g1',
  createdDate: NOW,
  modifyDate: null,
  vehicleId: 'v1',
  vehiclePlate: 'TST1A11',
  vehicleBrand: 'Fiat',
  vehicleModel: 'Argo',
  vehicleYearModel: 2023,
  contractDate: '2026-11-10',
  purchasePrice: 5000000,
  downPayment: 1000000,
  totalFinanced: 4000000,
  installments: 2,
  installmentAmount: 2000000,
  status: 'ACTIVE',
  paidOffDate: null,
  overdueInstallments: 0,
  schedule: [
    {
      id: 'gi1',
      number: 1,
      dueDate: '2026-12-10',
      amountCents: 2000000,
      paidDate: '2026-12-10',
      paidAmountCents: 2000000,
      status: 'PAID',
    },
    {
      id: 'gi2',
      number: 2,
      dueDate: '2027-01-10',
      amountCents: 2000000,
      paidDate: null,
      paidAmountCents: null,
      status: 'PENDING',
    },
  ],
};

const GERENCIA = {
  vehicle: {
    id: 'v1',
    plate: 'TST1A11',
    brand: 'Fiat',
    model: 'Argo',
    hodometer: 10000,
    licensingExpiration: '2027-05-10',
    type: 'CAR',
    status: 'AVAILABLE',
  },
  fines: { openCount: 1, openAmountCents: 13016 },
  maintenances: { openCount: 1, nextServiceDate: null },
  activeFinancing: null,
  licensing: { expiration: '2027-05-10', expiringSoon: false, expired: false },
  finance: {
    purchaseCostCents: 5000000,
    totalMaintenanceExpenseCents: 28000,
    totalFinancingPaidCents: null,
    financingDataIncomplete: false,
    financingPayoffUnknown: false,
    financed: false,
    downPaymentCents: null,
    purchasePriceMissing: false,
    totalRentalRevenueCents: 240000,
    totalRentalReceivedCents: 60000,
    totalInvestedCents: 5028000,
    saleValueCents: null,
    saleDate: null,
    resultCents: null,
    resultReceivedCents: null,
  },
  dates: {
    acquisitionDate: null,
    lastMaintenanceDate: null,
    nextMaintenanceDate: null,
    financingLastInstallmentDate: null,
  },
};

const IPVA_ROW = {
  vehicleId: 'v1',
  vehiclePlate: 'TST1A11',
  vehicleBrand: 'Fiat',
  vehicleModel: 'Argo',
  year: 2026,
  totalCents: 120000,
  paidCents: 0,
  openCents: 120000,
  installmentsCount: 1,
  paidCount: 0,
  overdueCount: 0,
  nextDueDate: '2027-02-10',
  status: 'PENDING',
};

const REIMBURSEMENT = {
  id: 'b1',
  vehicleId: 'v1',
  rentalId: null,
  driverId: null,
  kind: 'TOLL',
  occurredAt: DAY,
  description: 'pedágio',
  plaza: null,
  provider: null,
  amountCents: 1500,
  hasAttachment: false,
  createdDate: NOW,
  settled: false,
};

const OWNER = {
  id: 'o1',
  createdDate: NOW,
  fullName: 'dono exemplo',
  cpfMasked: '***.***.***-11',
  cnpjMasked: null,
  phone: '11977770000',
  email: 'dono@example.test',
  pixKeyMasked: '***11',
  feeType: 'PERCENT',
  feeValue: 1000,
  payoutFrequency: 'MONTHLY',
  administratorName: 'locadora exemplo',
  consentAt: NOW,
  vehicleCount: 1,
  complete: true,
  address: null,
};

const PERIOD = { key: '2026-12-01', frequency: 'MONTHLY', start: '2026-12-01', end: '2026-12-31' };

const STATEMENT = {
  ownerId: 'o1',
  ownerName: 'dono exemplo',
  administratorName: 'locadora exemplo',
  documentMasked: '***.***.***-11',
  pixKeyMasked: '***11',
  period: PERIOD,
  status: 'PENDING',
  feeType: 'PERCENT',
  feeValue: 1000,
  rentCents: 60000,
  feeCents: 6000,
  reimbursementsCents: 0,
  deductionsCents: 0,
  adjustmentsCents: 0,
  totalCents: 54000,
  feeRule: null,
  settledLater: false,
  paidOn: null,
  paidAmountCents: null,
  hasReceipt: false,
  markedAt: null,
  markedByName: null,
  cars: [
    {
      vehicleId: 'v1',
      plate: 'TST1A11',
      brand: 'Fiat',
      model: 'Argo',
      status: 'RECEIVED',
      rentLines: [],
      rentals: [],
      rentCents: 60000,
      feeType: 'PERCENT',
      feeValue: 1000,
      feeCents: 6000,
      netRentCents: 54000,
      reimbursements: [],
      reimbursementsCents: 0,
      expenses: [],
      expensesCents: 0,
      fines: [],
      ownerFinesCents: 0,
      deductionsCents: 0,
      totalCents: 54000,
      nextDueDate: null,
      carriedReimbursements: [],
      carriedExpenses: [],
      carriedFines: [],
      carriedNetCents: 0,
      adjustments: [],
      adjustmentsCents: 0,
      ownerSince: null,
    },
  ],
};

const PAYOUT_ROW = {
  ownerId: 'o1',
  ownerName: 'dono exemplo',
  month: '2026-12',
  period: PERIOD,
  carCount: 1,
  totalCents: 54000,
  status: 'PENDING',
  paidAt: null,
  paidOn: null,
  markedAt: null,
  carriedFromEarlierCents: 0,
  openCents: 54000,
  periods: [],
};

const PHOTO_SET = {
  vehicleType: 'CAR',
  required: [{ angle: 'FRONT', label: 'Frente' }],
  optional: [],
};

const INVOICE = {
  chargeId: 'c1',
  scope: 'CHARGE',
  rentalId: 'r1',
  kind: 'RENTAL_PERIOD',
  amountCents: 60000,
  dueDate: '2026-12-08',
  paidOn: '2026-12-08',
  refunded: false,
  periodStart: '2026-12-01',
  periodEnd: '2026-12-07',
  competence: '2026-12',
  driver: { id: 'd1', name: 'pessoa exemplo', maskedDocument: '***' },
  vehicle: { id: 'v1', name: 'Fiat Argo', year: 2023, plate: 'TST1A11', thirdParty: false },
  status: 'TO_ISSUE',
  mark: null,
  missing: [],
  chargeState: null,
  originalNotes: [],
};

const SUMMARY_ZERO = { all: 1, pending: 1, overdue: 0, paid: 0, canceled: 0 };

const V = see('VEHICLES');
const COSTS = both(see('VEHICLES'), see('EXPENSES'));

type Answer = [path: RegExp, need: AccessNeed | null, body: (canManage: boolean) => unknown];

/** What each reading asks and answers. The first that matches wins. */
const READS: readonly Answer[] = [
  [/^\/dashboard/, see('REPORTS'), () => ({})],
  [/^\/reports/, see('REPORTS'), () => ({})],
  [/^\/vehicles$/, V, () => paged(VEHICLE)],
  [/^\/vehicles\/v1$/, V, () => VEHICLE],
  [/^\/vehicles\/v1\/gerencia\/summary$/, see('VEHICLES', 'CHARGES', 'EXPENSES'), () => GERENCIA],
  [/^\/vehicles\/v1\/gerencia\/pendencias/, COSTS, () => []],
  [/^\/vehicles\/v1\/(ipva|insurances|financings?)/, COSTS, () => []],
  [
    /^\/vehicles\/v1\/inventory$/,
    V,
    () => ({ vehicleId: 'v1', items: [], checkedCount: 0, missingCount: 0, damagedCount: 0 }),
  ],
  [/^\/vehicles\/v1\/documents$/, V, () => []],
  [/^\/vehicles/, V, () => []],
  [/^\/drivers$/, see('DRIVERS'), () => paged({ ...DRIVER, email: null, phone: '11999990000' })],
  [/^\/drivers\/d1$/, see('DRIVERS'), () => DRIVER],
  [/^\/drivers\/d1\/standing/, see('DRIVERS', 'CHARGES'), () => ({ status: 'ON_TIME' })],
  [
    /^\/drivers\/d1\/documents$/,
    see('DRIVERS'),
    () => [
      {
        id: 'dd1',
        driverId: 'd1',
        kind: 'CNH',
        kindLabel: 'CNH',
        fileName: 'cnh.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 10,
        uploadedBy: null,
        createdDate: NOW,
      },
    ],
  ],
  [/^\/drivers/, see('DRIVERS'), () => []],
  [/^\/rentals$/, see('RENTALS'), () => paged(RENTAL_ROW)],
  [/^\/rentals\/r1$/, see('RENTALS'), () => RENTAL],
  [
    /^\/rentals\/r1\/(charges|agreements|overdue-preview|caucao)/,
    see('RENTALS', 'CHARGES'),
    () => [],
  ],
  [/^\/rentals\/r1\/contract\/preview/, see('RENTALS', 'CHARGES'), () => ({})],
  [/^\/rentals/, see('RENTALS'), () => []],
  [
    /^\/companies\/current\/integrations\/asaas\/rentals/,
    see('CHARGES'),
    () => ({ companyHasTwoAccounts: false }),
  ],
  [/^\/maintenances$/, see('MAINTENANCE'), () => paged(MAINTENANCE)],
  [/^\/maintenances\/m1$/, see('MAINTENANCE'), () => MAINTENANCE],
  [
    /^\/maintenances\/m1\/documents$/,
    see('MAINTENANCE'),
    () => [
      {
        id: 'md1',
        maintenanceId: 'm1',
        kind: 'OTHER',
        kindLabel: 'Outro',
        fileName: 'foto.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 10,
        uploadedBy: null,
        createdDate: NOW,
      },
    ],
  ],
  [
    /^\/inspections\/summary/,
    see('INSPECTIONS'),
    () => ({ pending: 0, submitted: 1, approved: 0, rejected: 0 }),
  ],
  // The automatic inspections of the fleet are only for who runs the company.
  [/^\/inspection-schedules/, null, () => []],
  [/^\/inspections$/, see('INSPECTIONS'), () => paged(INSPECTION)],
  [/^\/inspections\/p1$/, see('INSPECTIONS'), () => INSPECTION],
  [/^\/inspections\/by-vehicle\/v1\/photo-set/, see('INSPECTIONS'), () => PHOTO_SET],
  [/^\/inspections\/p1\/photos/, see('INSPECTIONS'), () => []],
  [/^\/inspections/, see('INSPECTIONS'), () => []],
  [
    /^\/vehicle-incidents\/summary/,
    see('INSPECTIONS'),
    () => ({
      openCount: 1,
      inRepairCount: 0,
      activeCount: 1,
      writtenOffCount: 0,
      totalEstimatedCostCents: 90000,
      totalActualCostCents: 0,
      insuranceFiledCount: 0,
      awaitingInsurerCount: 0,
      openEstimatedCostCents: 90000,
    }),
  ],
  [/^\/vehicle-incidents$/, see('INSPECTIONS'), () => paged(INCIDENT)],
  [/^\/vehicle-incidents\/s1$/, see('INSPECTIONS'), () => INCIDENT],
  [
    /^\/vehicle-incidents\/s1\/documents$/,
    see('INSPECTIONS'),
    () => [
      {
        id: 'sd1',
        incidentId: 's1',
        kind: 'OTHER',
        kindLabel: 'Outro',
        fileName: 'foto.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 10,
        uploadedBy: null,
        createdDate: NOW,
      },
    ],
  ],
  [/^\/vehicle-incidents/, see('INSPECTIONS'), () => []],
  [
    /^\/fines\/summary/,
    see('FINES'),
    () => ({
      openCount: 1,
      openCents: 13016,
      passedToDriverCount: 1,
      passedToDriverCents: 13016,
      dueSoonCount: 1,
      dueSoonCents: 13016,
      paidThisMonthCount: 0,
      paidThisMonthCents: 0,
      driverAssumedCount: 1,
      driverAssumedCents: 13016,
      driverAssumedPaidCents: 0,
      responsibilityPendingCount: 1,
      responsibilityPendingCents: 13016,
    }),
  ],
  [/^\/fines$/, see('FINES'), () => paged(FINE)],
  [/^\/fines\/f1$/, see('FINES'), () => FINE],
  [/^\/fines/, see('FINES'), () => []],
  [
    /^\/companies\/current\/fine-lookup-settings/,
    see('FINES'),
    () => ({
      frequency: 'MONTHLY',
      effectiveFrequency: 'MONTHLY',
      manualCapCents: 10000,
      manualCapMaxCents: 50000,
      paidFrequenciesAvailable: true,
      unavailableReason: null,
      lookupEnabled: true,
      priceCents: { MONTHLY: 536, MANUAL: 536 },
      unitPriceCents: 536,
      estimateVehicles: 1,
      estimatedMonthlyCents: { MONTHLY: 536 },
      dayOfMonth: 5,
      weekday: null,
      nextRunDate: '2027-01-05',
    }),
  ],
  [
    /^\/companies\/current\/fine-lookup\/usage/,
    see('FINES'),
    () => ({
      month: '2026-12',
      lookupEnabled: true,
      manualAvailable: true,
      unavailableReason: null,
      manualUnitPriceCents: 536,
      manualCapCents: 10000,
      manualSpentCents: 0,
      manualBilledCents: 0,
      manualLookups: 0,
      capWarningThresholdCents: 8000,
      capWarningSent: false,
      vehicleManualLimit: 3,
      vehiclesChecked: 1,
      newFines: 0,
      lookups: 1,
      lastRun: null,
      nextPassAt: null,
    }),
  ],
  [
    /^\/companies\/current\/fine-lookup\/vehicles\/v1$/,
    see('FINES'),
    () => ({
      vehicleId: 'v1',
      queryable: true,
      lastRun: null,
      manualLookupsThisMonth: 0,
      manualLimit: 3,
      priceCents: 536,
      canLookupNow: true,
      blockedReason: null,
      limitReason: null,
      limitAvailableOn: null,
    }),
  ],
  [/^\/companies\/current\/fine-lookup\/history/, see('FINES'), () => paged(null)],
  [/^\/companies\/current\/fine-lookup/, see('FINES'), () => ({})],
  [/^\/expenses$/, see('EXPENSES'), () => paged(EXPENSE)],
  [/^\/expenses\/e1$/, see('EXPENSES'), () => EXPENSE],
  [/^\/expenses/, see('EXPENSES'), () => ({})],
  [
    /^\/insurances\/summary/,
    see('EXPENSES'),
    () => ({
      activeCount: 1,
      expiringSoonCount: 0,
      expiredCount: 0,
      cancelledCount: 0,
      premiumTotalActive: 300000,
    }),
  ],
  [/^\/insurances$/, see('EXPENSES'), () => paged(INSURANCE)],
  [/^\/insurances\/n1$/, see('EXPENSES'), () => INSURANCE],
  [/^\/insurances/, see('EXPENSES'), () => ({})],
  [
    /^\/financings\/summary/,
    see('EXPENSES'),
    () => ({
      activeCount: 1,
      paidOffCount: 0,
      overdueInstallments: 0,
      totalFinancedActive: 4000000,
      monthlyInstallmentsActive: 2000000,
    }),
  ],
  [/^\/financings$/, see('EXPENSES'), () => paged(FINANCING)],
  [/^\/financings\/g1$/, see('EXPENSES'), () => FINANCING],
  [/^\/financings/, see('EXPENSES'), () => ({})],
  [
    /^\/ipva\/summary/,
    see('EXPENSES'),
    () => ({
      year: 2026,
      vehiclesWithIpva: 1,
      totalCents: 120000,
      paidCents: 0,
      openCents: 120000,
      overdueCount: 0,
      overdueCents: 0,
      nextDueDate: '2027-02-10',
    }),
  ],
  [/^\/ipva/, see('EXPENSES'), () => paged(IPVA_ROW)],
  [
    /^\/adjustments$/,
    see('CHARGES'),
    () => ({
      month: '2026-12',
      summary: {
        toReceiveCents: 2500,
        toReceiveCount: 1,
        toReceiveDrivers: 1,
        receivedCents: 0,
        receivedCount: 0,
        overdueCents: 0,
        overdueCount: 0,
      },
      statusCounts: SUMMARY_ZERO,
      page: paged(ADJUSTMENT),
    }),
  ],
  [
    /^\/charges\/due$/,
    see('CHARGES'),
    () => {
      const none = { count: 0, amountCents: 0, items: [] };
      return { today: '2026-12-31', upcomingUntil: '2027-01-07', overdue: none, dueToday: none, upcoming: none };
    },
  ],
  [/^\/adjustments\/a1$/, see('CHARGES'), () => ADJUSTMENT],
  [/^\/adjustments/, see('CHARGES'), () => ({})],
  [
    /^\/rental-invoices$/,
    see('CHARGES'),
    (canManage) => ({
      month: '2026-12',
      firstMonth: '2026-10',
      canManage,
      summary: {
        total: 1,
        toIssue: 1,
        toIssueCents: 60000,
        missingData: 0,
        issued: 0,
        notNeeded: 0,
      },
      tabs: { all: 1, toIssue: 1, missingData: 0, issued: 0, notNeeded: 0 },
      drivers: [{ id: 'd1', name: 'pessoa exemplo' }],
      items: [INVOICE],
      separate: [],
      withoutDueDate: 0,
    }),
  ],
  [/^\/owners$/, see('PAYOUTS'), () => [OWNER]],
  [/^\/owners\/o1$/, see('PAYOUTS'), () => ({ owner: OWNER, vehicles: [VEHICLE] })],
  // The access of a vehicle owner is only for who runs the company.
  [/^\/owners\/o1\/access/, null, () => ({ state: 'NONE' })],
  [/^\/owners\/o1\/payout-periods\/[^/]+$/, see('PAYOUTS'), () => STATEMENT],
  [
    /^\/owner-payouts|^\/owner-payout-periods/,
    see('PAYOUTS'),
    () => ({
      month: '2026-12',
      period: PERIOD,
      pendingCents: 54000,
      pendingCount: 1,
      paidCents: 0,
      paidCount: 0,
      ownerCount: 1,
      owners: [
        PAYOUT_ROW,
      ],
    }),
  ],
  [
    /^\/owners\/o1\/statement-email$/,
    see('PAYOUTS'),
    () => ({ companyEnabled: true, hasEmail: true, optedOut: false }),
  ],
  [
    /^\/owners\/o1\/payout-periods\/[^/]+\/statement-email$/,
    see('PAYOUTS'),
    () => ({ period: PERIOD.key, status: 'NONE', sentAt: null, attempts: 0 }),
  ],
  [/^\/owners\/o1\/payout-periods$/, see('PAYOUTS'), () => [PAYOUT_ROW]],
  [/^\/owners\/o1\/payouts$/, see('PAYOUTS'), () => [PAYOUT_ROW]],
  [
    /^\/owners\/o1\/payout-periods\/[^/]+\/details$/,
    see('PAYOUTS'),
    () => ({
      period: PERIOD,
      datesChosen: false,
      suggested: null,
      nextStart: '2027-01-01',
      markFrom: null,
      leftOut: null,
      receipt: null,
      changes: [],
    }),
  ],
  [/^\/owners/, see('PAYOUTS'), () => []],
  [/^\/owner-reimbursements/, see('PAYOUTS'), () => [REIMBURSEMENT]],
  [/^\/notes\/calendar/, see('NOTES'), () => []],
  [/^\/notes$/, see('NOTES'), () => ({ ...paged(NOTE), content: [NOTE, ARCHIVABLE] })],
  [/^\/notes/, see('NOTES'), () => paged(null)],
];

/** Fields the server leaves out of the answer for who does not see the area. */
const HIDDEN = {
  CHARGES: [
    'periodRate',
    'totalAmount',
    'caucaoAmount',
    'automaticCharge',
    'firstPaymentDate',
    'dailyInterestAmount',
    'lateFineType',
    'lateFineValue',
    'caucaoPaid',
    'charges',
    'overdueFee',
    'chargeSync',
    'extraKmPrice',
    'driverCharge',
    'driverAssumedPaidCents',
  ],
  EXPENSES: [
    'costCents',
    'unitPriceCents',
    'totalCents',
    'labourCostCents',
    'discountCents',
    'surchargeCents',
    'surchargeNote',
    'insuranceId',
    'estimatedCostCents',
    'actualCostCents',
    'deductibleCents',
    'indemnifiedAmountCents',
    'netCostCents',
    'totalEstimatedCostCents',
    'totalActualCostCents',
    'openEstimatedCostCents',
    'purchasePrice',
    'ipvaAmount',
    'ipvaDueDate',
    'ipvaStatus',
    'ipvaExpired',
    'activeFinancing',
  ],
  PAYOUTS: ['pixKeyMasked', 'feeType', 'feeValue', 'payoutFrequency'],
} as const;

function withoutHidden(body: unknown, set: PermissionSet): unknown {
  const hidden = Object.entries(HIDDEN)
    .filter(([area]) => !satisfies(see(area as keyof typeof HIDDEN), set))
    .flatMap(([, fields]) => fields as readonly string[]);
  if (!hidden.length) return body;
  return JSON.parse(
    JSON.stringify(body, (key, value: unknown) => (hidden.includes(key) ? undefined : value)),
  );
}

export interface TeamServer {
  /** Answers what is waiting. True while there was something. */
  answer(): boolean;
  readonly asked: ReadonlySet<string>;
  readonly refused: ReadonlySet<string>;
  /** Asked and without an answer here: `{}` went back. */
  readonly unknown: ReadonlySet<string>;
}

/** `set` null: owner, manager and the like, who see everything. */
export function teamServer(
  http: HttpTestingController,
  set: PermissionSet | null,
  { empty = false, change: patch = {} as Record<string, object> } = {},
): TeamServer {
  const asked = new Set<string>();
  const refused = new Set<string>();
  const unknown = new Set<string>();
  return {
    asked,
    refused,
    unknown,
    answer() {
      const waiting = http.match(() => true);
      for (const wait of waiting) {
        // An answer may close the reading of another.
        if (wait.cancelled) continue;
        const { request } = wait;
        const path = request.url.replace(/^.*?\/v1/, '').replace(/\?.*$/, '');
        asked.add(path);
        const found = READS.find(([pattern]) => pattern.test(path));
        if (!found) {
          unknown.add(`${request.method} ${path}`);
          wait.flush({});
          continue;
        }
        const [, need, body] = found;
        if (set && (need === null || !satisfies(need, set))) {
          refused.add(path);
          wait.flush({ code: 'STAFF_ACCESS_DENIED' }, { status: 403, statusText: 'Forbidden' });
          continue;
        }
        const full = body(!set || satisfies(change('CHARGES'), set));
        const list = full as { content?: unknown[] };
        const answer = empty && Array.isArray(list.content) ? paged(null) : full;
        const patched = patch[path] ? { ...(answer as object), ...patch[path] } : answer;
        wait.flush((set ? withoutHidden(patched, set) : patched) as object);
      }
      return waiting.length > 0;
    },
  };
}
