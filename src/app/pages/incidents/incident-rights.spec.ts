import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionSet, STAFF_SETS, signInOwner, signInStaff } from '../../services/staff-access.testing';
import type { VehicleIncident } from '../../types/vehicle-incident.types';
import { incidentLocks } from './form/incident-locks';
import { incidentRights } from './incident-rights';
import type { OfferedTransition } from './incident-status-card';

const incident = (over: Partial<VehicleIncident> = {}) =>
  ({
    id: 's1',
    incidentTypeLabel: 'Colisão',
    occurredAt: '2026-12-10T10:00:00',
    location: null,
    description: 'Batida leve',
    atFaultParty: 'DRIVER',
    estimatedCostCents: 80_000,
    deductibleCents: null,
    actualCostCents: null,
    indemnifiedAmountCents: null,
    ...over,
  }) as unknown as VehicleIncident;

const plain = { needsActualCost: false, needsIndemnified: false } as OfferedTransition;
const asksCost = { needsActualCost: true, needsIndemnified: false } as OfferedTransition;

const OFFICE: PermissionSet = STAFF_SETS.Oficina;
const MONEY: PermissionSet = STAFF_SETS.Financeiro;

describe('incidentRights.step', () => {
  beforeEach(() => sessionStorage.clear());
  const step = (offered: OfferedTransition, over: Partial<VehicleIncident> = {}) =>
    TestBed.runInInjectionContext(() => incidentRights()).step(incident(over), offered);

  it('who changes the incident takes the steps without a value', () => {
    signInStaff(OFFICE);
    expect(step(plain)).toBe(true);
    expect(step(asksCost)).toBe(false);
    // The value is already there: the step asks nothing of this person.
    expect(step(asksCost, { actualCostCents: 90_000 })).toBe(true);
  });

  it('who changes the expenses takes only the steps that ask a value', () => {
    signInStaff(MONEY);
    expect(step(plain)).toBe(false);
    expect(step(asksCost)).toBe(true);
  });

  it('who only sees takes none; the owner takes all', () => {
    signInStaff({ ...STAFF_SETS['Sem nada'], INSPECTIONS: 'VIEW' });
    expect([step(plain), step(asksCost)]).toEqual([false, false]);
    signInOwner();
    expect([step(plain), step(asksCost)]).toEqual([true, true]);
  });
});

describe('incidentLocks', () => {
  beforeEach(() => sessionStorage.clear());
  const locks = (record: VehicleIncident | null) =>
    TestBed.runInInjectionContext(() => incidentLocks(signal(record), signal('Ana')));

  it('each half is locked for who changes only the other', () => {
    signInStaff(OFFICE);
    const office = locks(incident());
    expect(office.report()).toBeNull();
    expect(office.values()?.rows.map((r) => r.value.replace(/\s/g, ' '))).toContain('R$ 800,00');
    signInStaff(MONEY);
    const money = locks(incident());
    expect(money.values()).toBeNull();
    expect(money.report()?.rows).toContainEqual({ label: 'Motorista', value: 'Ana' });
  });

  it('a new one and the owner have nothing locked', () => {
    signInStaff(OFFICE);
    expect(locks(null).values()).toBeNull();
    signInOwner();
    const all = locks(incident());
    expect([all.values(), all.report()]).toEqual([null, null]);
  });
});
