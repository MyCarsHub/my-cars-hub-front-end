import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ContractIcon } from '../../../pages/company-settings/contract-template/contract-icon';
import { MembersIcon } from '../../../pages/company-settings/members/members-icon';
import { OwnerNavIcon } from '../../../pages/owner-area/owner-nav-icon';
import { VehicleIcon } from '../../../pages/vehicles/components/vehicle-icon/vehicle-icon';
import { renderNext } from '../../../services/ui-next.testing';
import { InventoryIcon } from '../../inventory/inventory-icon';
import { KpiGlyph } from '../../kpi-card/kpi-glyph';
import { ICON_SET, type IconDrawing, type IconName } from './icon-set';
import { LEGACY_ICONS, nearestIconSize } from './legacy-icons';

/** Nome de item que leva a cada desenho do inventário (lá o ícone sai do nome, não de uma chave). */
const ITEM_NAMES: Record<keyof typeof LEGACY_ICONS.inventory, string> = {
  spare: 'Estepe',
  jack: 'Macaco',
  wrench: 'Chave de roda',
  triangle: 'Triângulo',
  key: 'Chave reserva',
  document: 'CRLV',
  tag: 'Tag de pedágio',
  phone: 'Suporte de celular',
  cable: 'Cabo USB',
  mat: 'Tapetes',
  box: 'Guarda-chuvas de praia',
};

interface Legacy {
  readonly component: Type<unknown>;
  readonly names: Readonly<Record<string, IconName>>;
  readonly sized: boolean;
  readonly toName?: (old: string) => string;
}

const LEGACY: readonly Legacy[] = [
  { component: ContractIcon, names: LEGACY_ICONS.contract, sized: true },
  { component: MembersIcon, names: LEGACY_ICONS.members, sized: true },
  { component: KpiGlyph, names: LEGACY_ICONS.kpi, sized: false },
  { component: VehicleIcon, names: LEGACY_ICONS.vehicle, sized: true },
  {
    component: InventoryIcon,
    names: LEGACY_ICONS.inventory,
    sized: true,
    toName: (old) => ITEM_NAMES[old as keyof typeof ITEM_NAMES],
  },
  { component: OwnerNavIcon, names: LEGACY_ICONS.ownerNav, sized: false },
];

const CASES = LEGACY.flatMap(({ component, names, toName }) =>
  Object.entries(names).map(([old, name]) => ({
    title: `${component.name} ${old}`,
    component,
    input: toName ? toName(old) : old,
    name,
  })),
);

describe('the six older icon components', () => {
  it.each(CASES)('$title is $name of the set in the new look', ({ component, input, name }) => {
    const host = renderNext(component, { name: input }).nativeElement as HTMLElement;
    const [solid, soft]: IconDrawing = ICON_SET[name];
    const drawn = [...host.querySelectorAll('app-icon path')].map((p) => p.getAttribute('d'));

    expect(host.querySelectorAll('svg')).toHaveLength(1);
    expect(drawn).toEqual(soft ? [soft, solid] : [solid]);
    expect(host.querySelector('app-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  // The vehicle icon is only seen inside the shell and lost its line drawing (FEAT-0938).
  const withToday = CASES.filter((c) => c.component !== VehicleIcon);
  it.each(withToday)('$title keeps the line drawing in today’s look', ({ component, input }) => {
    const fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput('name', input);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const svg = host.querySelector('svg');

    expect(host.querySelector('app-icon')).toBeNull();
    expect(svg?.getAttribute('fill')).toBe('none');
    expect(svg?.getAttribute('stroke')).toBe('currentColor');
    expect(svg?.childElementCount).toBeGreaterThan(0);
  });

  it.each(LEGACY.filter((l) => l.sized))('snaps the size asked for to the scale', (legacy) => {
    const [first] = CASES.filter((c) => c.component === legacy.component);
    const host = renderNext(legacy.component, { name: first.input, size: 18 })
      .nativeElement as HTMLElement;
    expect(host.querySelector('svg')?.getAttribute('width')).toBe('20');
  });

  it('keeps the item key on the inventory icon, in both looks', () => {
    const host = renderNext(InventoryIcon, { name: 'Macaco' }).nativeElement as HTMLElement;
    expect(host.querySelector('[data-icon="jack"]')).not.toBeNull();
  });
});

describe('nearestIconSize', () => {
  it.each([
    [12, 16],
    [14, 16],
    [16, 16],
    [18, 20],
    [20, 20],
    [22, 24],
    [24, 24],
    [26, 28],
    [33, 28],
    [34, 40],
    [40, 40],
    [64, 40],
  ])('%i becomes %i', (asked, size) => {
    expect(nearestIconSize(asked)).toBe(size);
  });
});
