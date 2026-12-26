import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionSet, STAFF_SETS, signInOwner, signInStaff } from '../../../../services/staff-access.testing';
import { sectionRights } from './section-access';
import type { VehicleSection } from './vehicle-sections.model';

const FORM = ['/veiculos', 'v1', 'editar'];
const row = (key: string, link: readonly string[] | null) => ({ key, link });
const SECTIONS = [
  {
    name: 'Dinheiro',
    rows: [row('return', FORM), row('expenses', ['/gastos']), row('ipva', ['/ipva'])],
  },
  { name: 'Proprietário', rows: [row('owner', FORM), row('payout', ['/proprietarios'])] },
  { name: 'Operação', rows: [row('odometer', FORM), row('fines', ['/multas'])] },
] as unknown as readonly VehicleSection[];

const seen = (set: PermissionSet | null) => {
  if (set) signInStaff(set);
  else signInOwner();
  const can = TestBed.runInInjectionContext(() => sectionRights());
  return can
    .of(SECTIONS)
    .map((s) => `${s.name}: ${s.rows.map((r) => (r.link ? r.key : `(${r.key})`)).join(' ')}`);
};

describe('sectionRights', () => {
  beforeEach(() => sessionStorage.clear());

  it('the rows of a hidden area go away, with the section when it was all', () => {
    expect(seen(STAFF_SETS.Oficina)).toEqual(['Operação: (odometer) fines']);
  });

  it('who sees the money and changes the car: the owner row stays, without the form', () => {
    expect(seen(STAFF_SETS.Administrativo)).toEqual([
      'Dinheiro: return expenses ipva',
      'Proprietário: (owner) payout',
      'Operação: odometer fines',
    ]);
  });

  it('the owner of the company has every row, as before', () => {
    expect(seen(null)).toEqual([
      'Dinheiro: return expenses ipva',
      'Proprietário: owner payout',
      'Operação: odometer fines',
    ]);
  });
});
