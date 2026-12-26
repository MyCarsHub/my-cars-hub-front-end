import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FineForm } from './fine-form';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import { stubMedia } from '../../components/core/bottom-sheet/sheet.testing';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * Redesenho das multas (canvas "Multas: redesenho (15/12)", MultRedForm): Veículo e Motorista
 * em lista com busca, aberto pela página do carro o carro já vem escolhido, e "Quem pagou?" sai
 * do formulário (a decisão fica no detalhe).
 */
const VEHICLES = [{ id: 'veh-1', plate: 'RTA2C81', brand: 'chevrolet', model: 'onix 1.0' }];
const DRIVERS = [{ id: 'drv-1', name: 'carlos menezes' }];
const page = (content: unknown[]) => of({ content, total: content.length, page: 0, size: 500 });

async function mount(query: Record<string, string> = {}, next = false) {
  TestBed.resetTestingModule();
  const create = vi.fn().mockReturnValue(of({ id: 'f-1' }));
  const rentalSuggestion = vi
    .fn()
    .mockReturnValue(of({ match: 'NONE', rentalId: null, driverId: null, candidates: [] }));
  await TestBed.configureTestingModule({
    imports: [FineForm],
    providers: [
      ...lookProviders(next),
      provideRouter([]),
      ApiErrorService,
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: { get: () => null },
            queryParamMap: { get: (k: string) => query[k] ?? null },
          },
        },
      },
      { provide: FinesService, useValue: { getOne: vi.fn(), create, update: vi.fn(), rentalSuggestion } },
      { provide: VehiclesService, useValue: { list: vi.fn().mockReturnValue(page(VEHICLES)) } },
      { provide: DriverService, useValue: { list: vi.fn().mockReturnValue(page(DRIVERS)) } },
      {
        provide: NotificationService,
        useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() },
      },
    ],
  }).compileComponents();
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(FineForm);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, create };
}

describe.each(LOOKS)('FineForm — vencimento ($look)', ({ next }) => {
  afterEach(() => vi.unstubAllGlobals());

  it('é o campo de data do app no visual novo, e a data digitada fica no formulário', async () => {
    stubMedia('64rem');
    const { fixture, el } = await mount({}, next);
    const due = el.querySelector<HTMLInputElement>('#fine-due')!;
    expect(due.type).toBe('date');
    expect(!!due.closest('app-date-field')).toBe(next);
    due.value = '2026-09-30';
    due.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const { form } = fixture.componentInstance as unknown as {
      form: { controls: { dueDate: { value: string } } };
    };
    expect(form.controls.dueDate.value).toBe('2026-09-30');
  });
});

describe('FineForm — redesenho (MultRedForm)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('aberta pela página do carro: o carro já vem escolhido', async () => {
    const { fixture, el } = await mount({ vehicleId: 'veh-1' });
    const form = (fixture.componentInstance as unknown as { form: { controls: { vehicleId: { value: string } } } }).form;
    expect(form.controls.vehicleId.value).toBe('veh-1');
    expect(el.querySelector('[data-testid="fine-vehicle"]')?.textContent).toContain('RTA-2C81');
  });

  it('veículo e motorista são listas com busca, e não há "Quem pagou?" nem situação no cadastro', async () => {
    const { el } = await mount();
    expect(el.querySelector('app-search-select[data-field="vehicle"]')).not.toBeNull();
    expect(el.querySelector('app-search-select[data-field="driver"]')).not.toBeNull();
    expect(el.querySelector('app-paid-by-field')).toBeNull();
    expect(el.querySelector('select[formControlName="status"]')).toBeNull();
    expect(el.textContent).toContain('Carro e quem estava com ele');
  });

  it('gravidade e pontos num campo só', async () => {
    const { el } = await mount();
    const option = Array.from(
      el.querySelectorAll<HTMLOptionElement>('select[formControlName="severity"] option'),
    ).find((o) => o.value === 'GRAVISSIMA');
    expect(option?.textContent?.trim()).toBe('Gravíssima · 7 pontos');
    expect(el.querySelector('input[formControlName="points"]')).toBeNull();
  });
});
