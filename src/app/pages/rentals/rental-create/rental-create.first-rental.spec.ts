import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { EMPTY, Observable, of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { signInOwner } from '../../../services/staff-access.testing';
import { RentalCreate } from './rental-create';
import { VehiclesService } from '../../../services/vehicles.service';
import { DriverService } from '../../../services/driver.service';
import { CompanyContactGate, ContactReadiness } from '../../../services/company-contact-gate.service';
import { RentalService } from '../rental.service';
import { AsaasIntegrationService } from '../../company-settings/integrations/asaas-integration.service';
import { ContractTemplateService } from '../../company-settings/contract-template/contract-template-service';
import { faltamLabel } from './cards/first-rental';
import { BOTTOM_SHEET_LEAVE_MS } from '../../../components/core/bottom-sheet/bottom-sheet';
import { joinPt, missingLicenseParts } from './cards/before-start';

/**
 * Pranchas OnbPreflight ("Antes de começar, falta") e OnbAluguelCurto (1º aluguel curto, barra
 * "Faltam N"), 15/12. Só `Date` é falso (hoje = 20/11/2026).
 */

const LICENSED = { licenseNumber: '12345678901', licenseCategory: 'B', licenseExpiry: '2030-01-01' };
const DRIVERS = [
  { id: 'drv-1', name: 'Carlos Menezes', status: 'ACTIVE', licenseNumber: null, licenseCategory: 'B', licenseExpiry: null },
  { id: 'drv-2', name: 'João Pedro Alves', status: 'ACTIVE', ...LICENSED },
];
const VEHICLES = [{ id: 'veh-1', plate: 'RTA2C81', brand: 'Chevrolet', model: 'Onix 1.0', sold: false }];
const COMPLETE: ContactReadiness = { complete: true, missing: [], fillPath: '/configuracoes/contato' };

let ativacao: string | null = null;
let readinessAnswer: ContactReadiness = COMPLETE;
let ensureComplete = vi.fn(() => of(true));
const STORED = {
  id: 'drv-1',
  name: 'Carlos Menezes',
  contact: { email: 'c@x.com', phone: '11987654321' },
  status: 'AVAILABLE',
  licenseNumber: null,
  licenseCategory: 'B',
  licenseExpiry: null,
};
let getOne = vi.fn((): Observable<unknown> => of(STORED));
let update = vi.fn((_id: string, body: Record<string, unknown>): Observable<unknown> => of({ ...STORED, ...body }));

function providers(): unknown[] {
  return [
    provideRouter([{ path: '**', children: [] }]),
    {
      provide: ActivatedRoute,
      useValue: {
        snapshot: {
          paramMap: { get: () => null },
          queryParamMap: { get: (k: string) => (k === 'ativacao' ? ativacao : null) },
        },
      },
    },
    {
      provide: VehiclesService,
      useValue: { list: () => of({ content: VEHICLES, page: 0, size: 500, total: 1 }), getOne: () => EMPTY },
    },
    {
      provide: DriverService,
      useValue: {
        list: () => of({ content: DRIVERS, page: 0, size: 500, total: 2 }),
        getOne: () => getOne(),
        update: (id: string, body: Record<string, unknown>) => update(id, body),
      },
    },
    {
      provide: RentalService,
      useValue: {
        preflight: vi.fn(() => EMPTY),
        chargePreview: vi.fn(() => EMPTY),
        create: vi.fn(() => EMPTY),
        readiness: vi.fn(() => of({ missing: [] })),
      },
    },
    { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => of(null) } },
    { provide: ContractTemplateService, useValue: { get: (): Observable<unknown> => EMPTY } },
    {
      provide: CompanyContactGate,
      useValue: {
        ensureComplete: () => ensureComplete(),
        promptAfterServerRefusal: () => of(false),
        readiness: () => of(readinessAnswer),
      },
    },
  ];
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-20T12:00:00-03:00'));
  sessionStorage.clear();
  signInOwner();
  ativacao = null;
  readinessAnswer = COMPLETE;
  ensureComplete = vi.fn(() => of(true));
  getOne = vi.fn((): Observable<unknown> => of(STORED));
  update = vi.fn((_id: string, body: Record<string, unknown>): Observable<unknown> => of({ ...STORED, ...body }));
});

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  TestBed.resetTestingModule();
});

describe('RentalCreate — 1º aluguel e "Antes de começar"', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<RentalCreate>>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byId = (id: string): HTMLElement | null => el().querySelector(`[data-testid="${id}"]`);

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  async function mount(): Promise<void> {
    TestBed.configureTestingModule({ imports: [RentalCreate], providers: providers() });
    fixture = TestBed.createComponent(RentalCreate);
    await render();
  }
  function pickDriver(id: string): void {
    (fixture.componentInstance as unknown as { form: { patchValue(v: object): void } }).form.patchValue({
      driverId: id,
    });
  }

  describe('1º aluguel (?ativacao=1)', () => {
    it('barra "Passo 4 de 4", Contrato/Como cobrar/Observações em "Mais opções" e a barra "Faltam N"', async () => {
      ativacao = '1';
      await mount();
      expect(byId('rental-first-path')?.textContent).toContain('Passo 4 de 4');
      expect(byId('rental-more-options')).not.toBeNull();
      for (const c of ['rc-c6', 'rc-c7', 'rc-c8']) expect(el().querySelector(`#${c}`)).toBeNull();
      for (const c of ['rc-c1', 'rc-c2', 'rc-c3', 'rc-c4', 'rc-c5']) expect(el().querySelector(`#${c}`)).not.toBeNull();
      const bar = byId('rental-missing-bar')!;
      expect(bar.textContent).toMatch(/Faltam \d+/);
      expect(bar.textContent).toContain('Motorista e veículo');
      expect(byId('rental-missing-create')?.textContent?.trim()).toBe('Criar aluguel');
    });

    it('"Abrir" mostra os 3 cards dobrados', async () => {
      ativacao = '1';
      await mount();
      byId('rental-more-open')!.click();
      await render();
      expect(byId('rental-more-options')).toBeNull();
      for (const c of ['rc-c6', 'rc-c7', 'rc-c8']) expect(el().querySelector(`#${c}`)).not.toBeNull();
    });

    it('"Ir" para um card dobrado abre "Mais opções" antes de rolar', async () => {
      ativacao = '1';
      await mount();
      (fixture.componentInstance as unknown as { goToCard(n: number): void }).goToCard(6);
      await render();
      expect(el().querySelector('#rc-c7')).not.toBeNull();
    });

    it('sem ?ativacao=1 nada muda: 8 cards abertos, sem barra do caminho nem "Faltam N"', async () => {
      await mount();
      expect(byId('rental-first-path')).toBeNull();
      expect(byId('rental-more-options')).toBeNull();
      expect(byId('rental-missing-bar')).toBeNull();
      for (const c of ['rc-c6', 'rc-c7', 'rc-c8']) expect(el().querySelector(`#${c}`)).not.toBeNull();
    });
  });

  describe('"Antes de começar, falta"', () => {
    it('nada faltando: o cartão não aparece', async () => {
      await mount();
      pickDriver('drv-2');
      await render();
      expect(byId('before-start')).toBeNull();
    });

    it('motorista sem CNH: a linha diz o que falta e "Resolver" abre a folha da CNH aqui, sem navegar', async () => {
      await mount();
      pickDriver('drv-1');
      await render();
      const row = byId('before-start-cnh')!;
      expect(row.textContent).toContain('CNH do motorista');
      expect(row.textContent).toContain('Carlos Menezes ainda não tem número e validade');
      const resolve = byId('before-start-resolve-cnh')!;
      expect(resolve.tagName).toBe('BUTTON');
      expect(resolve.getAttribute('href')).toBeNull();
      resolve.click();
      await render();
      expect(byId('cnh-sheet')).not.toBeNull();
      expect(document.body.textContent).toContain('CNH de Carlos Menezes');
      expect(getOne).toHaveBeenCalledTimes(1);
      // A categoria gravada já vem preenchida.
      expect((byId('cnh-category') as HTMLSelectElement).value).toBe('B');
    });

    it('"Salvar CNH": PUT só com a CNH (e nome, contato e status gravados), a linha vira "Feito" e o aluguel fica', async () => {
      await mount();
      pickDriver('drv-1');
      await render();
      byId('before-start-resolve-cnh')!.click();
      await render();
      const number = byId('cnh-number') as HTMLInputElement;
      number.value = 'ab12cd34ef5';
      number.dispatchEvent(new Event('input'));
      const expiry = byId('cnh-expiry') as HTMLInputElement;
      expiry.value = '2031-05-10';
      expiry.dispatchEvent(new Event('input'));
      await render();
      byId('cnh-save')!.click();
      await render();
      expect(update).toHaveBeenCalledWith('drv-1', {
        name: 'Carlos Menezes',
        contact: { email: 'c@x.com', phone: '11987654321' },
        status: 'AVAILABLE',
        licenseNumber: 'AB12CD34EF5',
        licenseCategory: 'B',
        licenseExpiry: '2031-05-10',
      });
      expect(byId('before-start-cnh')?.textContent).toContain('Feito');
      expect(byId('before-start-resolve-cnh')).toBeNull();
      expect(el().querySelector('#rc-c1')).not.toBeNull();
    });

    async function openSheetAndFill(): Promise<void> {
      pickDriver('drv-1');
      await render();
      byId('before-start-resolve-cnh')!.click();
      await render();
      const number = byId('cnh-number') as HTMLInputElement;
      number.value = 'AB12CD34EF5';
      number.dispatchEvent(new Event('input'));
      const expiry = byId('cnh-expiry') as HTMLInputElement;
      expiry.value = '2031-05-10';
      expiry.dispatchEvent(new Event('input'));
      await render();
    }

    it('PUT recusado: o aviso aparece, a folha fica aberta e a linha não vira "Feito"', async () => {
      update = vi.fn((): Observable<unknown> => throwError(() => new HttpErrorResponse({ status: 500 })));
      await mount();
      await openSheetAndFill();
      byId('cnh-save')!.click();
      await render();
      expect(update).toHaveBeenCalledTimes(1);
      expect(byId('cnh-sheet')!.textContent).toContain('Não foi possível salvar a CNH.');
      expect(byId('before-start-cnh')?.textContent).not.toContain('Feito');
      expect(byId('before-start-resolve-cnh')).not.toBeNull();
    });

    it('"Cancelar": a folha fecha, nada é enviado e a linha continua com "Resolver"', async () => {
      await mount();
      await openSheetAndFill();
      byId('cnh-cancel')!.click();
      await new Promise((r) => setTimeout(r, BOTTOM_SHEET_LEAVE_MS + 50));
      await render();
      expect(byId('cnh-sheet')).toBeNull();
      expect(update).not.toHaveBeenCalled();
      expect(byId('before-start-resolve-cnh')).not.toBeNull();
    });

    it('GET do motorista falhou: "Salvar CNH" desligado e "Tentar de novo" carrega de novo', async () => {
      getOne = vi.fn((): Observable<unknown> => throwError(() => new HttpErrorResponse({ status: 500 })));
      await mount();
      pickDriver('drv-1');
      await render();
      byId('before-start-resolve-cnh')!.click();
      await render();
      expect((byId('cnh-save') as HTMLButtonElement).disabled).toBe(true);
      getOne.mockImplementation(() => of(STORED));
      byId('cnh-retry')!.click();
      await render();
      expect(getOne).toHaveBeenCalledTimes(2);
      expect(byId('cnh-retry')).toBeNull();
      expect((byId('cnh-save') as HTMLButtonElement).disabled).toBe(false);
    });

    it('CNH incompleta na folha: nada é enviado', async () => {
      await mount();
      pickDriver('drv-1');
      await render();
      byId('before-start-resolve-cnh')!.click();
      await render();
      byId('cnh-save')!.click();
      await render();
      expect(update).not.toHaveBeenCalled();
      expect(byId('cnh-sheet')).not.toBeNull();
    });

    it('dados da locadora incompletos: "Resolver" abre o aviso de contato e a linha vira "Feito"', async () => {
      readinessAnswer = {
        complete: false,
        missing: [
          { field: 'zipCode', label: 'CEP' },
          { field: 'street', label: 'rua' },
          { field: 'number', label: 'número' },
        ],
        fillPath: '/configuracoes/contato',
      };
      await mount();
      expect(byId('before-start-contact')?.textContent).toContain('O contrato precisa de CEP, rua e número');
      byId('before-start-resolve-contact')!.click();
      await render();
      expect(ensureComplete).toHaveBeenCalledTimes(1);
      expect(byId('before-start-contact')?.textContent).toContain('Feito');
    });

    it('saiu do aviso sem preencher: a linha continua com "Resolver"', async () => {
      readinessAnswer = { complete: false, missing: [{ field: 'zipCode', label: 'CEP' }], fillPath: '' };
      ensureComplete = vi.fn(() => of(false));
      await mount();
      byId('before-start-resolve-contact')!.click();
      await render();
      expect(byId('before-start-resolve-contact')).not.toBeNull();
    });
  });

  it('textos: "Falta 1"/"Faltam 2", lista em português e as partes da CNH', () => {
    expect(faltamLabel(1)).toBe('Falta 1');
    expect(faltamLabel(2)).toBe('Faltam 2');
    expect(joinPt(['a'])).toBe('a');
    expect(joinPt(['a', 'b', 'c'])).toBe('a, b e c');
    expect(
      missingLicenseParts({ id: 'x', name: 'X', licenseNumber: ' ', licenseCategory: null, licenseExpiry: '2030-01-01' }),
    ).toEqual(['número', 'categoria']);
  });
});
