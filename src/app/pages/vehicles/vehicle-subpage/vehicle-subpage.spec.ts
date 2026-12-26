import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { By } from '@angular/platform-browser';
import { ApiErrorService } from '../../../services/api-error.service';
import { staffNoAccess } from '../../../services/api-error.testing';
import { VehiclesService } from '../../../services/vehicles.service';
import type { GerenciaSummary } from '../../../types/gerencia-summary.types';
import type { Vehicle } from '../../../types/vehicle.types';
import type { VehicleInventory } from '../../../types/inventory.types';
import { InventoryService } from '../../../services/inventory.service';
import type { VehiclePendencia } from '../../../types/vehicle-pendencia.types';
import { VehicleInventorySection } from '../components/vehicle-inventory/vehicle-inventory-section';
import { VehicleIpva } from '../components/vehicle-ipva/vehicle-ipva';
import { VehicleSubpage, subpageKind } from './vehicle-subpage';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

/** FEAT-0700, parte 2: os blocos que saíram da página do veículo, cada um na sua sub-página. */
describe('VehicleSubpage', () => {
  const vehicle = {
    id: 'veh-1',
    plate: 'RTA4B21',
    brand: 'Fiat',
    model: 'Argo',
    sale: null,
  } as unknown as Vehicle;

  const summary = {
    finance: {
      purchaseCostCents: 100,
      totalMaintenanceExpenseCents: 0,
      totalFinancingPaidCents: null,
      totalRentalRevenueCents: 0,
      totalRentalReceivedCents: 0,
      totalInvestedCents: 100,
      saleValueCents: null,
      saleDate: null,
      resultCents: -100,
      resultReceivedCents: -100,
      financingDataIncomplete: false,
      financingPayoffUnknown: false,
      financed: false,
      downPaymentCents: null,
      purchasePriceMissing: false,
    },
  } as unknown as GerenciaSummary;

  const pendencia: VehiclePendencia = {
    type: 'FINE',
    id: 'p-1',
    targetId: 't-1',
    description: 'Excesso de velocidade',
    dueDate: '2026-10-24',
    amountCents: 19_523,
    daysUntilDue: -6,
    urgency: 'OVERDUE',
    dueHodometer: null,
  };

  interface Options {
    /** `data.subpage` da rota: texto livre, como chega do roteador. */
    kind: string;
    query?: Record<string, string>;
    vehicle?: Observable<Vehicle>;
    pendencias?: Observable<VehiclePendencia[]>;
    summary?: Observable<GerenciaSummary>;
  }

  let fixture: ComponentFixture<VehicleSubpage>;
  let getOne: ReturnType<typeof vi.fn>;
  let getGerenciaSummary: ReturnType<typeof vi.fn>;
  let getPendencias: ReturnType<typeof vi.fn>;
  let inventoryRead: Subject<VehicleInventory>;
  const INVENTORY: VehicleInventory = {
    vehicleId: 'veh-1',
    items: [],
    checkedCount: 0,
    missingCount: 0,
    damagedCount: 0,
  };
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function setup(options: Options): Promise<void> {
    getOne = vi.fn(() => options.vehicle ?? of(vehicle));
    getGerenciaSummary = vi.fn(() => options.summary ?? of(summary));
    getPendencias = vi.fn(() => options.pendencias ?? of([pendencia]));
    inventoryRead = new Subject<VehicleInventory>();
    TestBed.configureTestingModule({
      imports: [VehicleSubpage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: 'veh-1' }),
              queryParamMap: convertToParamMap(options.query ?? {}),
              data: { subpage: options.kind },
            },
            queryParamMap: NEVER,
            paramMap: of(convertToParamMap({ id: 'veh-1' })),
          },
        },
        {
          provide: VehiclesService,
          useValue: {
            getOne,
            getGerenciaSummary,
            getPendencias,
            listDocuments: vi.fn(() => of([])),
          },
        },
        { provide: InventoryService, useValue: { vehicle: vi.fn(() => inventoryRead) } },
        {
          provide: ApiErrorService,
          useValue: {
            claim: vi.fn(),
            messageFor: (_: unknown, fallback?: string) => fallback ?? '',
          },
        },
      ],
    });
    fixture = TestBed.createComponent(VehicleSubpage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => vi.restoreAllMocks());

  it('a volta tem o carro e a placa e leva à página dele; título e linha de onde a página sai', async () => {
    await setup({ kind: 'documentos' });
    const back = host().querySelector('[data-back] a');
    expect(text(back)).toContain('Fiat Argo · RTA-4B21');
    expect(text(host())).toContain('Fiat Argo · Documentos e obrigações');
    expect(back?.getAttribute('href')).toBe('/veiculos/veh-1');
    expect(text(host().querySelector('h1'))).toBe('Documentos');
    expect(host().querySelector('app-vehicle-documents-card')).not.toBeNull();
  });

  it('IPVA abre no ano de ?ipva= (vindo da página IPVA da frota)', async () => {
    await setup({ kind: 'ipva', query: { ipva: '2025' } });
    const ipva = fixture.debugElement.query(By.directive(VehicleIpva));
    expect(ipva.componentInstance.focusYear()).toBe(2025);
  });

  it('Inventário com ?conferir=1 espera o inventário carregar, abre a conferência e limpa a URL', async () => {
    await setup({ kind: 'inventario', query: { conferir: '1' } });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    // Ainda lendo: a conferência não pode abrir sobre um inventário vazio.
    expect(host().querySelector('app-inventory-stepper')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();

    inventoryRead.next(INVENTORY);
    inventoryRead.complete();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host().querySelector('app-inventory-stepper')).not.toBeNull();
    // Recarregar ou voltar não reabre: o pedido sai da URL.
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { conferir: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('carro vendido: o inventário fica travado e a conferência não abre', async () => {
    const sold = {
      ...vehicle,
      sale: {
        id: 's',
        buyerName: 'M',
        saleDate: '2026-08-20',
        saleValueCents: 1,
        createdDate: '2026-08-20',
      },
    } as Vehicle;
    await setup({ kind: 'inventario', query: { conferir: '1' }, vehicle: of(sold) });
    inventoryRead.next(INVENTORY);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const section = fixture.debugElement.query(By.directive(VehicleInventorySection));
    expect(section.componentInstance.locked()).toBe(true);
    expect(host().querySelector('app-inventory-stepper')).toBeNull();
  });

  it('o rótulo da tarefa do inventário usa a mesma regra do nome do carro', async () => {
    await setup({
      kind: 'inventario',
      vehicle: of({ ...vehicle, brand: 'FIAT', model: 'FIAT ARGO' } as Vehicle),
    });
    const section = fixture.debugElement.query(By.directive(VehicleInventorySection));
    // A volta e a tarefa dizem o carro do mesmo jeito: "Fiat Argo · RTA-4B21".
    const back = text(host().querySelector('[data-back] a'));
    expect(back).toContain(section.componentInstance.vehicleLabel());
  });

  it('Retorno do carro lê o resumo e mostra o cartão do dinheiro', async () => {
    await setup({ kind: 'retorno' });
    expect(getGerenciaSummary).toHaveBeenCalledWith('veh-1');
    expect(host().querySelector('app-vehicle-money-hero')).not.toBeNull();
  });

  it('Pendências lê a lista e mostra todas', async () => {
    await setup({ kind: 'pendencias' });
    expect(getPendencias).toHaveBeenCalledWith('veh-1');
    expect(text(host().querySelector('app-vehicle-pendencias'))).toContain('Excesso de velocidade');
  });

  it('pendências que não são lista viram erro, nunca "Nada a resolver"', async () => {
    await setup({ kind: 'pendencias', pendencias: of({} as unknown as VehiclePendencia[]) });
    expect(host().querySelector('app-vehicle-pendencias')).toBeNull();
    expect(text(host().querySelector('[data-subpage-error]'))).toContain('pendências');
  });

  it.each([
    ['retorno', 'Seu acesso não mostra o retorno do carro.'],
    ['pendencias', 'Seu acesso não mostra as pendências.'],
  ])('%s sem acesso: diz só isso, sem falha nem tentar de novo', async (kind, message) => {
    await setup({ kind, summary: staffNoAccess(), pendencias: staffNoAccess() });
    expect(text(host().querySelector('[data-subpage-denied]'))).toBe(message);
    expect(host().querySelector('[data-subpage-error]')).toBeNull();
    expect(host().querySelector('[aria-label="Carregando"]')).toBeNull();
    expect(text(host())).not.toContain('Nada a resolver');
  });

  it.each(['retorno', 'pendencias'])('%s com 403 sem o código da equipe é falha', async (kind) => {
    const refused = throwError(() => new HttpErrorResponse({ status: 403 }));
    await setup({ kind, summary: refused, pendencias: refused });
    expect(host().querySelector('[data-subpage-denied]')).toBeNull();
    expect(text(host().querySelector('[data-subpage-error]'))).toContain('Tentar novamente');
  });

  it('falha ao ler o carro mostra o erro e tentar de novo relê', async () => {
    await setup({
      kind: 'documentos',
      vehicle: throwError(() => new HttpErrorResponse({ status: 500 })),
    });
    const banner = host().querySelector('[data-subpage-error]');
    expect(text(banner)).toContain('Veículo não encontrado.');
    getOne.mockReturnValue(of(vehicle));
    banner?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(host().querySelector('[data-subpage-error]')).toBeNull();
    expect(host().querySelector('app-vehicle-documents-card')).not.toBeNull();
  });

  it('Multas: o menu de 3 pontos mora na linha da volta e registra uma multa neste carro', async () => {
    await setup({ kind: 'multas' });
    const row = host().querySelector('[data-back]')?.parentElement;
    const menu = row?.querySelector<HTMLElement>('[data-subpage-actions]');
    expect(menu).not.toBeNull();
    // 360px: a volta encolhe e corta com reticências, numa linha só, ao lado do menu.
    const back = row?.querySelector<HTMLElement>('app-back-link[data-back]');
    expect(back?.className).toContain('min-w-0');
    expect(back?.querySelector('a span.truncate')?.textContent).toContain('Fiat Argo · RTA-4B21');
    menu!.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    const register = Array.from(host().querySelectorAll('a[role="menuitem"]')).find(
      (a) => text(a) === 'Registrar multa',
    );
    expect(register?.getAttribute('href')).toBe('/multas/novo?vehicleId=veh-1');
  });

  it('Multas (VdMultas): título e a lista do carro com o cartão da busca', async () => {
    await setup({ kind: 'multas' });
    expect(text(host().querySelector('h1'))).toBe('Multas');
    const fines = host().querySelector('app-vehicle-fines');
    expect(fines).not.toBeNull();
    expect(fines?.querySelector('app-vehicle-fine-lookup-card')).not.toBeNull();
  });

  it('rota sem sub-página conhecida cai em Pendências', () => {
    expect(subpageKind('ipva')).toBe('ipva');
    expect(subpageKind('nada')).toBe('pendencias');
    expect(subpageKind(undefined)).toBe('pendencias');
  });
});
