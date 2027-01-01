import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../../services/api-error.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import type { RefreshFipeRequest, VehicleFipe } from '../../../../types/vehicle.types';
import { provideUiNextOn, renderNext } from '../../../../services/ui-next.testing';
import { VehicleFipeValue } from './vehicle-fipe-value';

describe('VehicleFipeValue (FEAT-0697)', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function render(opts: {
    fipe?: VehicleFipe | null;
    coordinates?: RefreshFipeRequest | null;
    readOnly?: boolean;
    refresh?: ReturnType<typeof vi.fn>;
  }) {
    const refreshFipe = opts.refresh ?? vi.fn();
    await TestBed.configureTestingModule({
      imports: [VehicleFipeValue],
      providers: [provideUiNextOn(), ApiErrorService, { provide: VehiclesService, useValue: { refreshFipe } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(VehicleFipeValue);
    fixture.componentRef.setInput('vehicleId', 'veh-9');
    fixture.componentRef.setInput('fipe', opts.fipe ?? null);
    fixture.componentRef.setInput('coordinates', opts.coordinates ?? null);
    fixture.componentRef.setInput('readOnly', opts.readOnly ?? false);
    const emitted: (VehicleFipe | null)[] = [];
    fixture.componentInstance.refreshed.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = () => el.querySelector('[data-fipe-refresh]') as HTMLButtonElement | null;
    return { fixture, el, button, refreshFipe, emitted };
  }

  it('never consulted and no catalogue choice: says so and keeps the action disabled with the reason', async () => {
    const { el, button } = await render({});
    expect(el.querySelector('[data-fipe-price]')?.textContent?.trim()).toBe(
      'FIPE ainda não consultada',
    );
    expect(button()?.disabled).toBe(true);
    expect(el.querySelector('[data-fipe-hint]')?.textContent).toContain('marca, modelo e ano');
  });

  it('first lookup sends the catalogue coordinates and emits the new snapshot', async () => {
    const coords = { brandCode: '21', modelCode: '473', yearCode: '2022-1' };
    const snapshot = {
      code: '001',
      price: 5000000,
      referenceMonth: 'dezembro de 2026',
      checkedAt: '2026-12-19T08:00:00',
    };
    const refresh = vi.fn().mockReturnValue(of({ id: 'veh-9', fipe: snapshot }));
    const { fixture, button, emitted } = await render({ coordinates: coords, refresh });
    expect(button()?.disabled).toBe(false);
    button()!.click();
    fixture.detectChanges();
    expect(refresh).toHaveBeenCalledWith('veh-9', coords);
    expect(emitted).toEqual([snapshot]);
  });

  it('a checked vehicle the catalogue lacks reads as such, not as R$ 0,00', async () => {
    const { el } = await render({
      fipe: { code: null, price: null, referenceMonth: null, checkedAt: '2026-12-01T10:00:00' },
    });
    expect(el.querySelector('[data-fipe-price]')?.textContent?.trim()).toBe(
      'A tabela FIPE não tem este veículo.',
    );
    expect(el.querySelector('[data-fipe-checked]')?.textContent?.trim()).toBe(
      'Consultado em 01/12/2026',
    );
  });

  it('a server refusal is shown inline, and the button comes back', async () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: { message: 'Escolha marca, modelo e ano da FIPE.' },
    });
    const refresh = vi.fn().mockReturnValue(throwError(() => err));
    const fipe = {
      code: '001',
      price: 100,
      referenceMonth: null,
      checkedAt: '2026-12-01T10:00:00',
    };
    const { fixture, el, button, emitted } = await render({ fipe, refresh });
    button()!.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-fipe-error]')?.textContent?.trim()).toBe(
      'Escolha marca, modelo e ano da FIPE.',
    );
    expect(button()?.disabled).toBe(false);
    expect(emitted).toEqual([]);
  });

  it('sold vehicle: value only, no action', async () => {
    const fipe = {
      code: '001',
      price: 100,
      referenceMonth: null,
      checkedAt: '2026-12-01T10:00:00',
    };
    const { button, el } = await render({ fipe, readOnly: true });
    expect(button()).toBeNull();
    expect(el.querySelector('[data-fipe-price]')?.textContent?.trim()).toBe('FIPE, R$\u00a01,00');
  });
});

describe('VehicleFipeValue, a linha da consulta', () => {
  const fipe = {
    code: '001',
    price: 100,
    referenceMonth: '2026-12',
    checkedAt: '2026-12-18T10:00:00',
  };
  const line = (inputs: Record<string, unknown>) => {
    const f = renderNext(VehicleFipeValue, { vehicleId: 'v', ...inputs }, [
      ApiErrorService,
      { provide: VehiclesService, useValue: {} },
    ]);
    const el = f.nativeElement as HTMLElement;
    return ['[data-fipe-meta]', '[data-fipe-checked]'].map((s) =>
      el.querySelector(s)?.textContent?.trim(),
    );
  };

  it('diz o mês por extenso e o que o toque faz, com a data da consulta embaixo', () => {
    expect(line({ fipe })).toEqual([
      'Dezembro de 2026. Toque para atualizar',
      'Consultado em 18/12/2026',
    ]);
  });

  it('vendido não convida a tocar', () => {
    expect(line({ fipe, readOnly: true })[0]).toBe('Dezembro de 2026');
  });

  it('sem o mês, fica só o convite', () => {
    expect(line({ fipe: { ...fipe, referenceMonth: null } })[0]).toBe('Toque para atualizar');
  });
});
