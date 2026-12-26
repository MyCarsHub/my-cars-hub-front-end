import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { IdleHero, RentedHero, VehicleHero } from '../../vehicle-page.model';
import { VehicleMainActionBar, vehicleMainAction } from './vehicle-main-action';
import { provideUiNextOn } from '../../../../services/ui-next.testing';
import { everyTestAsOwner } from '../../../../services/staff-access.testing';

everyTestAsOwner();

const rented: RentedHero = {
  kind: 'rented',
  tone: 'green',
  rentalId: 'r-1',
  driver: 'Carlos Souza',
  line: 'Cobranças em dia.',
  ring: { percent: 50, days: 5, unit: 'dias', aria: '5 dias para a devolução' },
  stats: [
    { label: 'início', value: '02/12' },
    { label: 'devolução', value: '24/12' },
    { label: 'frequência', value: 'Semanal' },
    { label: 'por semana', value: 'R$ 650,00' },
  ],
};

const available: IdleHero = {
  kind: 'idle',
  label: 'No pátio',
  big: '3 dias',
  line: 'Sem alugar desde 16/12.',
  action: {
    label: 'Novo aluguel',
    icon: 'plus',
    link: ['/alugueis', 'novo'],
    query: { vehicleId: 'veh-1' },
  },
};

describe('vehicleMainAction', () => {
  it('alugado: Ver aluguel, com frequência, devolução e o valor do período', () => {
    expect(vehicleMainAction(rented, false)).toEqual({
      caption: 'Semanal · devolve 24/12',
      value: 'R$ 650,00',
      label: 'Ver aluguel',
      icon: 'key',
      link: ['/alugueis', 'r-1'],
      query: null,
    });
  });

  it('o valor do período é lido pelo rótulo, não pela posição', () => {
    const reordered: RentedHero = { ...rented, stats: [...rented.stats].reverse() };
    expect(vehicleMainAction(reordered, false)?.value).toBe('R$ 650,00');
    const monthly: RentedHero = {
      ...rented,
      stats: [
        { label: 'por mês', value: 'R$ 2.400,00' },
        { label: 'frequência', value: 'Mensal' },
      ],
    };
    expect(vehicleMainAction(monthly, false)?.value).toBe('R$ 2.400,00');
  });

  it('no pátio: Novo aluguel deste carro, com ?vehicleId=', () => {
    const a = vehicleMainAction(available, false);
    expect(a?.label).toBe('Novo aluguel');
    expect(a?.caption).toBe('No pátio');
    expect(a?.value).toBe('3 dias');
    expect(a?.query).toEqual({ vehicleId: 'veh-1' });
  });

  it('vendido, estado sem ação (inativo) ou sem cartão: sem ação principal', () => {
    expect(vehicleMainAction(rented, true)).toBeNull();
    expect(vehicleMainAction({ ...available, action: null }, false)).toBeNull();
    expect(vehicleMainAction(null, false)).toBeNull();
  });
});

@Component({
  imports: [VehicleMainActionBar],
  template: `<app-vehicle-main-action-bar [hero]="hero()" [sold]="sold()" />`,
})
class Host {
  readonly hero = signal<VehicleHero | null>(available);
  readonly sold = signal(false);
}

describe.each([
  { look: 'visual de hoje', on: false },
  { look: 'visual novo', on: true },
])('VehicleMainActionBar ($look)', ({ on }) => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [...(on ? [provideUiNextOn()] : []), provideRouter([])],
    }),
  );

  function render(init: (h: Host) => void = () => undefined) {
    const fixture = TestBed.createComponent(Host);
    init(fixture.componentInstance);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('a barra só existe abaixo de lg e mostra legenda, valor e a ação', () => {
    const { root } = render();
    const bar = root.querySelector<HTMLElement>('app-sticky-action-bar')!;
    expect(bar.className).toContain('lg:hidden');
    expect(bar.textContent).toContain('No pátio');
    expect(bar.textContent).toContain('3 dias');
    expect(bar.querySelector('[data-action]')?.textContent?.trim()).toBe('Novo aluguel');
  });

  it('o botão navega levando a query string (a barra compartilhada não leva)', () => {
    const { root } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    root.querySelector<HTMLButtonElement>('[data-action]')!.click();
    expect(navigate).toHaveBeenCalledWith(['/alugueis', 'novo'], {
      queryParams: { vehicleId: 'veh-1' },
    });
  });

  it('vendido não tem barra', () => {
    const { root } = render((h) => h.sold.set(true));
    expect(root.querySelector('app-sticky-action-bar')).toBeNull();
  });
});
