import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { everyTestAsOwner } from '../../services/staff-access.testing';
import type { VehicleListItem } from '../../types/vehicle.types';
import { LISTED_VEHICLE, openVehiclesList } from './vehicles-list.testing';

/**
 * Detran passo 1 na lista de Veículos: a linha "N carros com dados pendentes" com "Ver só esses"
 * (`missingDetranData=true`; N é o `total` da página) e o fato "Dados pendentes" no carro.
 */
function item(id: string, missingDetranData?: boolean, sold = false): VehicleListItem {
  return {
    ...LISTED_VEHICLE,
    id,
    sold,
    ...(missingDetranData === undefined ? {} : { missingDetranData }),
  };
}

everyTestAsOwner();

describe('VehiclesList — Detran passo 1', () => {
  const toggle = () => document.querySelector<HTMLButtonElement>('[data-detran-only-toggle]');

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('mostra a linha com a contagem do back e "Ver só esses"', () => {
    const { service } = openVehiclesList([item('v1', true)], { missing: of(47) });
    expect(service.countMissingDetranData).toHaveBeenCalledTimes(1);
    expect(toggle()!.textContent).toContain('47 carros com dados pendentes');
    expect(toggle()!.textContent).toContain('Complete para alugar e buscar multas');
    expect(toggle()!.textContent).toContain('Ver só esses');
  });

  it('singular para um carro', () => {
    openVehiclesList([item('v1', true)], { missing: of(1) });
    expect(toggle()!.textContent).toContain('1 carro com dados pendentes');
  });

  it('sem carro faltando, não há linha', () => {
    openVehiclesList([item('v1', false)], { missing: of(0) });
    expect(toggle()).toBeNull();
  });

  it('contagem que falhou: sem linha e sem toast (o erro é reivindicado)', () => {
    vi.useFakeTimers();
    const error = new HttpErrorResponse({ status: 404, error: { message: 'x' } });
    const { notify } = openVehiclesList([item('v1', false)], { missing: throwError(() => error) });
    expect(toggle()).toBeNull();
    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('"Ver só esses" recarrega com missingDetranData=true; "Mostrar todos" volta', () => {
    const { fixture, asked } = openVehiclesList([item('v1', true)], { missing: of(3) });
    expect(asked()['missingDetranData']).toBeUndefined();

    toggle()!.click();
    fixture.detectChanges();
    expect(asked()).toMatchObject({ missingDetranData: true, page: 0 });
    expect(toggle()!.textContent).toContain('Mostrar todos');
    expect(toggle()!.getAttribute('aria-pressed')).toBe('true');

    toggle()!.click();
    fixture.detectChanges();
    expect(asked()['missingDetranData']).toBeUndefined();
    expect(toggle()!.textContent).toContain('Ver só esses');
  });

  it('modo Vendidos esconde a linha e desliga o recorte', () => {
    const { fixture, asked, filter } = openVehiclesList([item('v1', true)], { missing: of(3) });
    toggle()!.click();
    fixture.detectChanges();
    filter('Frota', 'true');
    expect(toggle()).toBeNull();
    expect(asked()).toMatchObject({ sold: true, missingDetranData: undefined });
  });

  it('"Dados pendentes" só no carro com dado faltando', () => {
    const notes = openVehiclesList([item('v1', true), item('v2', false), item('v3')])
      .cards()
      .map((card) => card.querySelector('[data-vehicle-note]')?.textContent ?? null);
    expect(notes).toEqual(['Dados pendentes', null, null]);
  });

  it('carro vendido nunca diz que falta dado, mesmo se o dado chegar marcado', () => {
    const { host } = openVehiclesList([item('v9', true, true)]);
    expect(host.querySelector('app-data-list')!.textContent).not.toContain('Dados pendentes');
  });
});
