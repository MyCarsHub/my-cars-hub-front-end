import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { FipeService } from '../../services/fipe.service';
import { InsurancesService } from '../../services/insurances.service';
import { NotificationService } from '../../services/notification.service';
import { VehicleIpvaService } from '../../services/vehicle-ipva.service';
import { VehiclesService } from '../../services/vehicles.service';
import { VehicleForm } from './vehicle-form';
import { VEHICLE_LOOKUPS } from './vehicle-lookups.flags';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';

/**
 * FEAT-0697: câmbio no cadastro e na edição (FEAT-0695) e o valor FIPE SOMENTE LEITURA
 * (FEAT-0085) com "Atualizar FIPE" só na edição.
 */
describe.each(LOOKS)('VehicleForm — câmbio e valor FIPE (FEAT-0697) ($look)', ({ next }) => {
  const FIPE = {
    code: '004001-0',
    price: 9876543,
    referenceMonth: 'dezembro de 2026',
    checkedAt: '2026-12-18T09:30:00',
  };

  function vehicle(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      id: 'veh-1',
      plate: 'RDC4A21',
      type: 'CAR',
      brand: 'Chevrolet',
      model: 'Onix 1.0',
      yearManufacture: 2022,
      yearModel: 2022,
      chassis: null,
      hodometer: 1000,
      licensingExpiration: null,
      renavam: null,
      color: null,
      purchaseDate: null,
      purchasePrice: null,
      ipvaAmount: null,
      ipvaDueDate: null,
      ipvaStatus: null,
      fuel: null,
      activeFinancing: null,
      sale: null,
      transmission: null,
      fipe: null,
      ...extra,
    };
  }

  afterEach(() => TestBed.resetTestingModule());

  async function setup(
    routeId: string | null,
    stored: Record<string, unknown> = vehicle(),
    fipeCatalog = false,
  ) {
    const update = vi.fn().mockReturnValue(of(stored));
    const create = vi.fn().mockReturnValue(of({ ...stored, id: 'veh-novo' }));
    const refreshFipe = vi
      .fn()
      .mockReturnValue(of({ ...stored, fipe: { ...FIPE, price: 10000000 } }));
    await TestBed.configureTestingModule({
      imports: [VehicleForm],
      providers: [
        ...lookProviders(next),
        provideRouter([{ path: '**', children: [] }]),
        ApiErrorService,
        { provide: VEHICLE_LOOKUPS, useValue: { fipeCatalog, plateLookup: false } },
        {
          provide: VehiclesService,
          useValue: {
            getOne: vi.fn().mockReturnValue(of(stored)),
            update,
            create,
            refreshFipe,
            createFinancing: vi.fn(),
            listDocuments: vi.fn().mockReturnValue(of([])),
            plateLookupUnavailable: signal(false),
          },
        },
        { provide: InsurancesService, useValue: { create: vi.fn() } },
        {
          provide: VehicleIpvaService,
          useValue: { listYears: () => of([]), add: vi.fn(), update: vi.fn(), remove: vi.fn() },
        },
        {
          provide: FipeService,
          useValue: { brands: () => of([]), models: () => of([]), years: () => of([]) },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: (k: string) => (k === 'id' ? routeId : null) },
              queryParamMap: { get: () => null },
            },
          },
        },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() },
        },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(VehicleForm);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const cmp = fixture.componentInstance as unknown as {
      submit: () => void;
      form: { patchValue: (v: unknown) => void };
    };
    return { fixture, el, cmp, update, create, refreshFipe };
  }

  const transmissionSelect = (el: HTMLElement) =>
    el.querySelector('#veiculo-transmission') as HTMLSelectElement;

  it('shows the four pt-BR options after "Não informado", in a 16px select at least 48px tall', async () => {
    const { el } = await setup(null);
    const select = transmissionSelect(el);
    expect(Array.from(select.options).map((o) => o.textContent?.trim())).toEqual([
      'Não informado',
      'Manual',
      'Automático',
      'CVT',
      'Automatizado',
    ]);
    expect(select.className).toContain('text-base');
    expect(select.className).toContain('min-h-12');
    expect(select.closest('app-form-field')?.querySelector('label')?.textContent).toContain(
      'Câmbio',
    );
  });

  it('create: the chosen câmbio goes in the payload; empty goes as null', async () => {
    const { fixture, el, cmp, create } = await setup(null);
    cmp.form.patchValue({
      plate: 'ABC1D23',
      brand: 'Fiat',
      model: 'Mobi',
      yearManufacture: 2022,
      yearModel: 2022,
      hodometer: '1.000',
    });
    const select = transmissionSelect(el);
    select.value = 'AUTOMATIC';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    cmp.submit();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].transmission).toBe('AUTOMATIC');
  });

  it('create without câmbio sends null, and there is no FIPE block before the vehicle exists', async () => {
    const { el, cmp, create } = await setup(null);
    cmp.form.patchValue({
      plate: 'ABC1D23',
      brand: 'Fiat',
      model: 'Mobi',
      yearManufacture: 2022,
      yearModel: 2022,
      hodometer: '1.000',
    });
    cmp.submit();
    expect(create.mock.calls[0][0].transmission).toBeNull();
    expect(el.querySelector('[data-fipe-value]')).toBeNull();
  });

  it('edit preloads the stored câmbio, locks the empty option, and saving unchanged keeps it', async () => {
    const { el, cmp, update } = await setup('veh-1', vehicle({ transmission: 'CVT' }));
    const select = transmissionSelect(el);
    expect(select.value).toBe('CVT');
    expect(select.options[0].disabled).toBe(true);
    cmp.submit();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1].transmission).toBe('CVT');
  });

  it('edit of a vehicle without câmbio keeps the empty option open and sends null (not informed)', async () => {
    const { el, cmp, update } = await setup('veh-1');
    expect(transmissionSelect(el).value).toBe('');
    expect(transmissionSelect(el).options[0].disabled).toBe(false);
    cmp.submit();
    expect(update.mock.calls[0][1].transmission).toBeNull();
  });

  it('edit shows the stored FIPE read-only, formatted from cents, with no field to type it', async () => {
    const { el, cmp, update } = await setup('veh-1', vehicle({ fipe: FIPE }));
    const block = el.querySelector('[data-fipe-value]') as HTMLElement;
    expect(block.querySelector('[data-fipe-price]')?.textContent?.trim()).toBe(`${next ? 'FIPE, ' : ''}R$\u00a098.765,43`);
    expect(block.querySelector('[data-fipe-meta]')?.textContent?.trim()).toBe(
      next
        ? 'Dezembro de 2026. Toque para atualizar'
        : 'Referência dezembro de 2026 · consultado em 18/12/2026',
    );
    expect(block.textContent).toMatch(/consultado em 18\/12\/2026/i);
    expect(block.querySelectorAll('input, select, textarea')).toHaveLength(0);
    cmp.submit();
    expect(Object.keys(update.mock.calls[0][1])).not.toContain('fipe');
  });

  it('"Atualizar FIPE" posts with an empty body for a stored snapshot and shows the new value', async () => {
    const { fixture, el, refreshFipe } = await setup('veh-1', vehicle({ fipe: FIPE }));
    (el.querySelector('[data-fipe-refresh]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(refreshFipe).toHaveBeenCalledWith('veh-1', null);
    expect(el.querySelector('[data-fipe-price]')?.textContent?.trim()).toBe(`${next ? 'FIPE, ' : ''}R$\u00a0100.000,00`);
  });

  it('prod flag off (fipeCatalog=false) and no stored snapshot: no FIPE block, no dead action', async () => {
    const { el } = await setup('veh-1', vehicle(), false);
    expect(el.querySelector('[data-fipe-value]')).toBeNull();
    expect(el.querySelector('[data-fipe-refresh]')).toBeNull();
  });

  it('catalogue on and no snapshot: the block shows, the action waits for brand, model and year', async () => {
    const { el } = await setup('veh-1', vehicle(), true);
    expect(el.querySelector('[data-fipe-value]')).not.toBeNull();
    expect((el.querySelector('[data-fipe-refresh]') as HTMLButtonElement).disabled).toBe(true);
  });
});
