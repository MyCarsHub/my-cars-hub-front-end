import type { DriverFine } from '../../../types/driver-fine.types';

export function driverFine(over: Partial<DriverFine> = {}): DriverFine {
  return {
    id: 'f-1',
    source: 'MANUAL',
    editable: true,
    description: 'Velocidade até 20% acima',
    infractionDate: '2026-12-03T08:15:00',
    amountCents: 13016,
    severity: 'MEDIA',
    points: 4,
    infractionCode: null,
    location: 'Av. Exemplo, 100',
    dueDate: '2027-01-12',
    status: 'PENDING',
    paidDate: null,
    notes: null,
    autoNumber: null,
    issuingAgency: null,
    createdDate: '2026-12-05T10:00:00',
    ...over,
  };
}

export const PAID_FINE = driverFine({
  id: 'f-2',
  source: 'LOOKUP',
  editable: false,
  description: 'Não usar o cinto',
  infractionDate: '2026-08-11T18:00:00',
  amountCents: 19523,
  severity: 'GRAVE',
  points: 5,
  dueDate: '2026-09-02',
  status: 'PAID',
  paidDate: '2026-09-01',
  autoNumber: 'AB12345',
  issuingAgency: 'DETRAN-SP',
});
