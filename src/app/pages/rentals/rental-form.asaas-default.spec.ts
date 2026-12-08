import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { EMPTY, Observable, Subject, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RentalForm } from './rental-form';
import { RentalService } from './rental.service';
import { RentalDraftService } from './rental-draft.service';
import { CompanyContactGate } from '../../services/company-contact-gate.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { SessionService } from '../../services/session.service';
import { AsaasIntegrationService } from '../company-settings/integrations/asaas-integration.service';
import { ContractTemplateService } from '../company-settings/contract-template/contract-template-service';

/**
 * Onboarding v2 (pranchas OnbFxCobrPropAsaas / OnbFxCobrPropSemAsaas, 07/12): no cadastro,
 * "Cobrança automática" vem ligada só com o Asaas conectado; sem ele, desligada e com um lembrete
 * de uma linha para o dono, que nunca trava.
 */
describe('RentalForm — padrão da cobrança automática pelo Asaas', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<RentalForm>>;

  type Toggle = { value: boolean; setValue(v: boolean): void; markAsDirty(): void };
  type Picker = { value: string };
  type FormLike = {
    form: { controls: { automaticCharge: Toggle; vehicleId: Picker; driverId: Picker } };
  };

  interface MountOptions {
    connected: boolean | null;
    role?: string;
    /** Edição (`/alugueis/:id/editar`) com o aluguel que o servidor devolve. */
    editing?: { automaticCharge: boolean };
    /** O status do Asaas chega quando o teste mandar (`next`). */
    later?: Subject<{ connected: boolean }>;
    /** Query string da rota (`?vehicleId=` / `?driverId=`). */
    query?: Record<string, string>;
  }

  function mount(opts: MountOptions): void {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    localStorage.clear();
    vi.spyOn(SessionService.prototype, 'getCompanyRoleFromToken').mockReturnValue(opts.role ?? 'OWNER');
    const status = signal<{ connected: boolean } | null>(null);
    const value = opts.connected === null ? null : { connected: opts.connected };
    const rental = opts.editing
      ? {
          id: 'r-1',
          vehicleId: 'veh-1',
          driverId: 'drv-1',
          startDate: '2099-11-16',
          endDate: '2099-12-16',
          periodRate: 75_000,
          caucaoAmount: 150_000,
          status: 'RESERVED',
          charges: [],
          automaticCharge: opts.editing.automaticCharge,
        }
      : null;
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => (rental ? rental.id : null) },
              queryParamMap: { get: (k: string) => opts.query?.[k] ?? null },
            },
          },
        },
        // Os escolhidos precisam estar livres na lista: o formulário solta o que não está nela.
        {
          provide: VehiclesService,
          useValue: {
            list: () =>
              of({ content: [{ id: 'veh-7', plate: 'RSL4B21', brand: 'Hyundai', model: 'HB20' }], page: 0, size: 500, total: 1 }),
          },
        },
        {
          provide: DriverService,
          useValue: {
            list: () =>
              of({
                content: [
                  { id: 'drv-1', name: 'Carlos Mendes', status: 'ACTIVE' },
                  { id: 'drv-7', name: 'Ana Lima', status: 'ACTIVE' },
                ],
                page: 0,
                size: 500,
                total: 2,
              }),
          },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        {
          provide: RentalService,
          useValue: {
            getById: () => (rental ? of(rental) : EMPTY),
            preflight: () => of({ ok: true, issues: [], warnings: [], limits: null }),
            chargePreview: () => EMPTY,
            create: vi.fn(),
            update: vi.fn(),
          },
        },
        {
          provide: AsaasIntegrationService,
          useValue: {
            status,
            // Como o serviço de verdade: grava o status e devolve; `null` = a falha que não deixa status.
            load: (): Observable<unknown> => {
              if (opts.later) {
                return new Observable((sub) =>
                  opts.later!.subscribe((v) => {
                    status.set(v);
                    sub.next(v);
                  }),
                );
              }
              status.set(value);
              return value ? of(value) : EMPTY;
            },
          },
        },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
  }

  const toggle = (): Toggle =>
    (fixture.componentInstance as unknown as FormLike).form.controls.automaticCharge;
  const automatic = (): boolean => toggle().value;
  const reminder = (): HTMLElement | null =>
    fixture.nativeElement.querySelector('[data-testid="billing-connect-reminder"]');

  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });

  it('Asaas conectado: a chave já vem ligada e sem lembrete', () => {
    mount({ connected: true });
    expect(automatic()).toBe(true);
    expect(reminder()).toBeNull();
  });

  it('sem Asaas: desligada, com o lembrete de uma linha que leva à página do Asaas', () => {
    mount({ connected: false });
    expect(automatic()).toBe(false);
    const line = reminder()!;
    expect(line.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Para a cobrança sair sozinha, conecte o Asaas.',
    );
    expect(line.querySelector('a')!.getAttribute('href')).toBe('/configuracoes/integracoes/asaas');
  });

  it('quem não é o dono não vê o lembrete', () => {
    mount({ connected: false, role: 'MANAGER' });
    expect(reminder()).toBeNull();
  });

  it('status que não chegou (falha) não liga a chave nem mostra o lembrete', () => {
    mount({ connected: null });
    expect(automatic()).toBe(false);
    expect(reminder()).toBeNull();
  });

  it('edição: o padrão nunca muda o aluguel que já existe', () => {
    mount({ connected: true, editing: { automaticCharge: false } });
    expect(automatic()).toBe(false);
  });

  it('rascunho restaurado: fica o valor salvo, mesmo com o Asaas conectado', () => {
    vi.spyOn(RentalDraftService.prototype, 'load').mockReturnValue({ automaticCharge: false } as never);
    mount({ connected: true });
    expect(automatic()).toBe(false);
  });

  it('a chave que a pessoa já mexeu nunca é sobrescrita pelo status que chega depois', () => {
    const later = new Subject<{ connected: boolean }>();
    mount({ connected: null, later });
    toggle().setValue(true);
    toggle().markAsDirty();

    later.next({ connected: false });
    fixture.detectChanges();

    expect(automatic()).toBe(true);
  });

  it('"Começar do zero" volta com o padrão do Asaas (ligada com o Asaas conectado)', () => {
    vi.spyOn(RentalDraftService.prototype, 'load').mockReturnValue({ automaticCharge: false } as never);
    mount({ connected: true });
    expect(automatic()).toBe(false);

    const discard = (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => b.textContent?.trim() === 'Começar do zero',
    );
    discard!.click();
    fixture.detectChanges();

    expect(automatic()).toBe(true);
  });

  it('?vehicleId= e ?driverId= já chegam escolhidos, como no Novo aluguel em uma página', () => {
    mount({ connected: true, query: { vehicleId: 'veh-7', driverId: 'drv-7' } });
    const controls = (fixture.componentInstance as unknown as FormLike).form.controls;
    expect(controls.vehicleId.value).toBe('veh-7');
    expect(controls.driverId.value).toBe('drv-7');
  });

  it('o rascunho vence a query string', () => {
    vi.spyOn(RentalDraftService.prototype, 'load').mockReturnValue({ driverId: 'drv-1' } as never);
    mount({ connected: true, query: { driverId: 'drv-7' } });
    const controls = (fixture.componentInstance as unknown as FormLike).form.controls;
    expect(controls.driverId.value).toBe('drv-1');
  });
});
