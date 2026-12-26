import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { STAFF_SETS, signInOwner, signInStaff } from '../../../services/staff-access.testing';
import type { Maintenance } from '../../../types/maintenance.types';
import { maintenanceLocks } from './maintenance-locks';

const stored = {
  id: 'm1',
  description: 'Troca de óleo',
  type: 'PREVENTIVE',
  status: 'DONE',
  serviceDate: '2026-12-10',
  items: [{ name: 'Filtro', quantity: 2, unitPriceCents: 2_500, totalCents: 5_000 }],
  labourCostCents: 10_000,
  discountCents: 1_000,
  surchargeCents: 0,
  costCents: 14_000,
} as unknown as Maintenance;

const locks = (record: Maintenance | null = stored) =>
  TestBed.runInInjectionContext(() => maintenanceLocks(signal(record)));

describe('maintenanceLocks', () => {
  beforeEach(() => sessionStorage.clear());

  it('who changes the service and not the expenses reads the cost', () => {
    signInStaff(STAFF_SETS.Administrativo);
    const { cost, service } = locks();
    expect(service()).toBeNull();
    expect(cost()?.why).toBe('Só quem pode mexer em gastos muda isto.');
    const rows = cost()!.rows.map(({ label, value }) => `${label}: ${value}`.replace(/\s/g, ' '));
    expect(rows).toContain('Filtro, 2 × R$ 25,00: R$ 50,00');
    expect(rows).toContain('Desconto: - R$ 10,00');
    expect(rows).toContain('Total: R$ 140,00');
  });

  it('a cost this access does not see is said once, not as empty amounts', () => {
    signInStaff(STAFF_SETS.Oficina);
    const hidden = { ...stored, items: [], labourCostCents: undefined, costCents: undefined } as unknown as Maintenance;
    expect(locks(hidden).cost()?.rows).toEqual([{ label: 'Custo', value: 'Seu acesso não mostra' }]);
  });

  it('who only corrects the cost reads the service', () => {
    signInStaff(STAFF_SETS.Financeiro);
    const { cost, service } = locks();
    expect(cost()).toBeNull();
    expect(service()?.rows.map((r) => r.value)).toContain('Troca de óleo');
  });

  it('a new one is free, and the owner has nothing locked', () => {
    signInStaff(STAFF_SETS.Administrativo);
    expect(locks(null).cost()).toBeNull();
    signInOwner();
    const { cost, service } = locks();
    expect([cost(), service()]).toEqual([null, null]);
  });
});
