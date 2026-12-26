import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { FipeService } from '../../services/fipe.service';
import { InsurancesService } from '../../services/insurances.service';
import { NotificationService } from '../../services/notification.service';
import { VehicleIpvaService } from '../../services/vehicle-ipva.service';
import { VehiclesService } from '../../services/vehicles.service';
import { VehicleForm } from './vehicle-form';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

/**
 * Trava no aluguel (08/12): the rental's "Completar" opens Editar veículo with `?abrir=renavam`
 * and `?voltar=/alugueis/novo`. The form shows "Voltar para o aluguel depois de salvar" and goes
 * back after saving — only to `/alugueis/novo…`, never to an outside or crafted URL.
 */
describe.each(LOOKS)('VehicleForm — voltar ao aluguel depois de salvar ($look)', ({ next }) => {
  const VEHICLE = {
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
    ipvaAmount: null,
    ipvaDueDate: null,
    ipvaStatus: null,
    fuel: null,
    activeFinancing: null,
    sale: null,
  };

  afterEach(() => TestBed.resetTestingModule());

  async function setup(query: Record<string, string>, routeId: string | null = VEHICLE.id) {
    const update = vi.fn().mockReturnValue(of(VEHICLE));
    await TestBed.configureTestingModule({
      imports: [VehicleForm],
      providers: [
        ...lookProviders(next),
        provideRouter([{ path: '**', children: [] }]),
        ApiErrorService,
        {
          provide: VehiclesService,
          useValue: {
            getOne: vi.fn().mockReturnValue(of(VEHICLE)),
            update,
            create: vi.fn(),
            createFinancing: vi.fn(),
            listDocuments: vi.fn().mockReturnValue(of([])),
            plateLookupUnavailable: signal(false),
          },
        },
        { provide: InsurancesService, useValue: { create: vi.fn() } },
        { provide: VehicleIpvaService, useValue: { listYears: () => of([]), add: vi.fn(), update: vi.fn(), remove: vi.fn() } },
        { provide: FipeService, useValue: { brands: () => of([]), models: () => of([]), years: () => of([]) } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: (k: string) => (k === 'id' ? routeId : null) },
              queryParamMap: { get: (k: string) => query[k] ?? null },
            },
          },
        },
        { provide: NotificationService, useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() } },
      ],
    }).compileComponents();
    const router = TestBed.inject(Router);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(VehicleForm);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const submit = (): void => (fixture.componentInstance as unknown as { submit: () => void }).submit();
    return { el, submit, update, navigate, navigateByUrl };
  }

  const returnLine = (el: HTMLElement) => el.querySelectorAll('[data-testid="return-to-rental"]');

  it('?abrir=renavam: the return line sits right above Documentação and saving goes back to the rental', async () => {
    const { el, submit, update, navigate, navigateByUrl } = await setup({ abrir: 'renavam', voltar: '/alugueis/novo' });
    expect(returnLine(el)).toHaveLength(1);
    const line = returnLine(el)[0];
    expect(line.textContent?.trim()).toBe('Voltar para o aluguel depois de salvar');
    expect(line.nextElementSibling?.textContent).toContain(next ? 'Documento' : 'Documentação');
    submit();
    expect(update).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).toHaveBeenCalledWith('/alugueis/novo');
    expect(navigate).not.toHaveBeenCalledWith(['/veiculos', 'veh-1']);
  });

  it('a field outside Documentação (cor): the line goes to the top, the return still works', async () => {
    const { el, submit, navigateByUrl } = await setup({ abrir: 'cor', voltar: '/alugueis/novo?vehicleId=veh-1' });
    expect(returnLine(el)).toHaveLength(1);
    expect(returnLine(el)[0].nextElementSibling?.textContent ?? '').not.toMatch(/^\s*3?\s*Documento|Documentação/);
    submit();
    expect(navigateByUrl).toHaveBeenCalledWith('/alugueis/novo?vehicleId=veh-1');
  });

  it.each([
    'https://evil.example/alugueis/novo',
    '//evil.example/alugueis/novo',
    '/alugueis/novo//evil.example',
    '/alugueis/novo/../../admin',
    '/veiculos',
    'javascript:alert(1)',
  ])('open redirect refused (%s): no return line, saving opens the vehicle detail', async (voltar) => {
    const { el, submit, navigate, navigateByUrl } = await setup({ abrir: 'renavam', voltar });
    expect(returnLine(el)).toHaveLength(0);
    submit();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/veiculos', 'veh-1']);
  });

  it('without "voltar" nothing changes: no line, saving opens the vehicle detail', async () => {
    const { el, submit, navigate, navigateByUrl } = await setup({});
    expect(returnLine(el)).toHaveLength(0);
    submit();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/veiculos', 'veh-1']);
  });
});
