import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { EMPTY, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RentalForm } from './rental-form';
import { RentalService } from './rental.service';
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

  type FormLike = { form: { controls: { automaticCharge: { value: boolean } } } };

  function mount(opts: { connected: boolean | null; role?: string }): void {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    localStorage.clear();
    vi.spyOn(SessionService.prototype, 'getCompanyRoleFromToken').mockReturnValue(opts.role ?? 'OWNER');
    const status = signal<{ connected: boolean } | null>(null);
    const value = opts.connected === null ? null : { connected: opts.connected };
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
        { provide: VehiclesService, useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) } },
        { provide: DriverService, useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) } },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        {
          provide: RentalService,
          useValue: {
            getById: () => EMPTY,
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
            load: () => {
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

  const automatic = (): boolean =>
    (fixture.componentInstance as unknown as FormLike).form.controls.automaticCharge.value;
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
});
