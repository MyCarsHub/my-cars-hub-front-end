import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';

import { VehicleForm } from './vehicle-form';
import { VehiclesService } from '../../services/vehicles.service';
import { InsurancesService } from '../../services/insurances.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import { FipeService } from '../../services/fipe.service';
import { VehicleIpvaService } from '../../services/vehicle-ipva.service';
import { CompanyContactService } from '../../services/company-contact.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { OwnersService } from '../../services/owners.service';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { EMPTY_COMPANY_CONTACT, CompanyContactSnapshot } from '../../types/company-contact.types';
import type { CreateVehicleRequest, UpdateVehicleRequest } from '../../types/vehicle.types';
import { ownerSelect } from '../../components/vehicle-owner-picker/owner-picker.testing';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * Detran passo 1 (canvas 03/12 + contrato do back de 05/12) no formulário de veículo:
 * UF do emplacamento pré-preenchida com a UF da locadora no cadastro, "Em nome de quem
 * está o documento do carro?" e, desde os proprietários (canvas de 11/12), o proprietário
 * cadastrado em vez do CPF/CNPJ solto — o documento mascarado da leitura NUNCA volta.
 */

const VEHICLE_ID = 'veh-1';
const OWNERS = [
  { id: 'own-1', fullName: 'Antônio Ribeiro', cpfMasked: '***.***.**X-56', cnpjMasked: null },
  { id: 'own-2', fullName: 'Frota Sul Ltda', cpfMasked: null, cnpjMasked: '**.***.***/****-81' },
];

interface FormApi {
  form: {
    patchValue: (v: unknown) => void;
    controls: Record<string, { value: unknown; setValue: (v: unknown) => void; invalid: boolean }>;
  };
  submit: () => void;
  onOwnerChoice: (choice: string | null) => void;
}

function companySnapshot(
  addressUf: string | null,
  documentType: string | null = 'CNPJ',
): CompanyContactSnapshot {
  return {
    name: 'Locadora Exemplo',
    documentType,
    contact: { ...EMPTY_COMPANY_CONTACT, addressUf },
  };
}

function storedVehicle(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: VEHICLE_ID,
    companyId: 'c-1',
    plate: 'RTA4E12',
    type: 'CAR',
    brand: 'Chevrolet',
    model: 'Onix',
    yearManufacture: 2022,
    yearModel: 2023,
    chassis: null,
    hodometer: 45000,
    licensingExpiration: null,
    renavam: '01234567890',
    color: null,
    purchaseDate: null,
    purchasePrice: null,
    ipvaAmount: null,
    ipvaDueDate: null,
    ipvaStatus: null,
    ipvaExpired: false,
    status: 'AVAILABLE',
    fuel: null,
    activeFinancing: null,
    sale: null,
    createdDate: '2026-01-01',
    modifyDate: null,
    plateUf: 'SP',
    documentOwnerIsCompany: false,
    ownerDocumentType: 'CPF',
    ownerDocumentMasked: '***.***.**X-25',
    missingDetranData: false,
    ...overrides,
  };
}

describe.each(LOOKS)('VehicleForm — Detran passo 1 ($look)', ({ next }) => {
  let fixture: ReturnType<typeof TestBed.createComponent<VehicleForm>>;
  let create: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let loadCompany: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;

  function api(): FormApi {
    return fixture.componentInstance as unknown as FormApi;
  }

  function el<T extends HTMLElement>(selector: string): T | null {
    return fixture.nativeElement.querySelector(selector) as T | null;
  }

  async function setup(opts: {
    editing?: boolean;
    company?: Observable<CompanyContactSnapshot>;
    vehicle?: Record<string, unknown>;
    create?: Observable<unknown>;
  }): Promise<void> {
    create = vi.fn().mockReturnValue(opts.create ?? NEVER);
    update = vi.fn().mockReturnValue(NEVER);
    loadCompany = vi.fn().mockReturnValue(opts.company ?? of(companySnapshot('sp')));
    notifyError = vi.fn();
    await TestBed.configureTestingModule({
      imports: [VehicleForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        ApiErrorService,
        {
          provide: VehiclesService,
          useValue: {
            create,
            update,
            getOne: vi.fn().mockReturnValue(of(opts.vehicle ?? storedVehicle())),
            listDocuments: vi.fn().mockReturnValue(of([])),
            plateLookupUnavailable: signal(false),
          },
        },
        { provide: VehicleIpvaService, useValue: { listYears: vi.fn().mockReturnValue(of([])) } },
        { provide: InsurancesService, useValue: { create: vi.fn() } },
        { provide: FipeService, useValue: { brands: () => of([]), models: () => of([]), years: () => of([]) } },
        {
          provide: CompanyContactService,
          useValue: { load: loadCompany },
        },
        { provide: FleetActivationService, useValue: { markHasVehicles: vi.fn(), skip: vi.fn() } },
        { provide: OwnersService, useValue: { list: () => of(OWNERS), quickCreate: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => (opts.editing ? VEHICLE_ID : null) },
              queryParamMap: { get: () => null },
            },
          },
        },
        {
          provide: NotificationService,
          useValue: { error: notifyError, warning: vi.fn(), info: vi.fn(), success: vi.fn() },
        },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(VehicleForm);
    fixture.detectChanges();
  }

  function fillRequired(): void {
    api().form.patchValue({
      plate: 'ABC1D23',
      brand: 'Fiat',
      model: 'Mobi',
      yearManufacture: 2022,
      yearModel: 2022,
      hodometer: '1.000',
    });
  }

  function pickOwner(id: string): void {
    ownerSelect(fixture).pick(id);
  }

  function pickThirdParty(): void {
    const radios = fixture.nativeElement.querySelectorAll(
      '[data-document-owner] input[type="radio"]',
    ) as NodeListOf<HTMLInputElement>;
    expect(radios.length).toBe(2);
    radios[1].click();
    fixture.detectChanges();
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  /**
   * A leitura da empresa é enriquecimento: a falha não pode virar toast. Duas metades:
   * a requisição sai com `OWNED_HTTP_ERRORS` (o interceptor não toasta 0/403/5xx) e o
   * erro é reivindicado (a rede de segurança de 4xx fica quieta). Sem o claim, o
   * `scheduleSafetyNet` abaixo dispararia `notifications.error`.
   */
  async function expectSilentCompanyFailure(editing: boolean): Promise<void> {
    vi.useFakeTimers();
    const error = new HttpErrorResponse({ status: 404, error: { message: 'Empresa não encontrada.' } });
    await setup({ editing, company: throwError(() => error) });

    const context = loadCompany.mock.calls[0][0] as HttpContext;
    expect(context.get(OWNED_HTTP_ERRORS)).toBe(true);

    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
    expect(el('[data-document-owner]')).not.toBeNull();
  }

  describe('cadastro', () => {
    it('UF nasce com a UF do endereço da locadora (maiúscula), com a ajuda da rodada 2', async () => {
      await setup({});
      const select = el<HTMLSelectElement>('[data-plate-uf]')!;
      expect(select.value).toBe('SP');
      expect(fixture.nativeElement.textContent).toContain('Veio do endereço da sua empresa.');
    });

    it('RENAVAM traz a dica da busca de multas, no cadastro e na edição (FEAT-0625)', async () => {
      await setup({});
      const renavamHint = next ? 'Usado para buscar multas.' : 'Necessário para buscar multas sozinho.';
      const hint = el('#veiculo-renavam-hint');
      expect(hint?.textContent?.trim()).toBe(renavamHint);
      expect(el('#veiculo-renavam')?.getAttribute('aria-describedby')).toContain('veiculo-renavam-hint');
      TestBed.resetTestingModule();
      await setup({ editing: true });
      expect(el('#veiculo-renavam-hint')?.textContent?.trim()).toBe(renavamHint);
    });

    it('locadora sem endereço: UF vazia e a ajuda do CRLV', async () => {
      await setup({ company: of(companySnapshot(null)) });
      expect(el<HTMLSelectElement>('[data-plate-uf]')!.value).toBe('');
      expect(fixture.nativeElement.textContent).toContain('Veja no documento do carro (CRLV).');
    });

    it('falha ao ler a empresa: sem toast, sem pré-preencher, formulário de pé', async () => {
      await expectSilentCompanyFailure(false);
      expect(el<HTMLSelectElement>('[data-plate-uf]')!.value).toBe('');
    });

    it('corrida: a empresa responde DEPOIS de a pessoa escolher outra UF — a escolha fica', async () => {
      const company$ = new Subject<CompanyContactSnapshot>();
      await setup({ company: company$ });
      const select = el<HTMLSelectElement>('[data-plate-uf]')!;
      select.value = 'RJ';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      company$.next(companySnapshot('SP'));
      fixture.detectChanges();
      expect(api().form.controls['plateUf'].value).toBe('RJ');
      expect(select.value).toBe('RJ');
      // E a ajuda não finge que a UF veio da empresa.
      expect(fixture.nativeElement.textContent).toContain('Veja no documento do carro (CRLV).');
    });

    it('corrida: quem apagou a UF de propósito antes da resposta continua sem UF', async () => {
      const company$ = new Subject<CompanyContactSnapshot>();
      await setup({ company: company$ });
      const select = el<HTMLSelectElement>('[data-plate-uf]')!;
      select.value = 'RJ';
      select.dispatchEvent(new Event('change'));
      select.value = '';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      company$.next(companySnapshot('SP'));
      fixture.detectChanges();
      expect(api().form.controls['plateUf'].value).toBe('');
    });

    it('sem tipo de documento da empresa, a opção não arrisca "CNPJ"', async () => {
      await setup({ company: of(companySnapshot('SP', null)) });
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Usa o documento da Locadora Exemplo');
      expect(text).not.toContain('Usa o CNPJ');
    });

    it('locadora CPF: a opção diz CPF', async () => {
      await setup({ company: of(companySnapshot('SP', 'CPF')) });
      expect(fixture.nativeElement.textContent).toContain('Usa o CPF da Locadora Exemplo');
    });

    it.runIf(next)('selecionado tem borda verde, sem laranja e sem fundo tingido', async () => {
      await setup({});
      const card = (option: string) => el(`[data-testid="document-owner-${option}"]`)!.parentElement!;
      expect(card('COMPANY').className).toContain('next:border-emerald-700');
      expect(card('COMPANY').className).not.toMatch(/primary|\bbg-/);
      expect(card('THIRD_PARTY').className).toContain('next:border-edge-field');
    });

    it.runIf(!next)('selecionado tem só borda e anel laranja, sem fundo tingido (canvas)', async () => {
      await setup({});
      const selected = el('[data-owner-option="COMPANY"]')!;
      const other = el('[data-owner-option="THIRD_PARTY"]')!;
      expect(selected.className).toContain('border-primary-500');
      expect(selected.className).toContain('ring-primary-500');
      expect(selected.className).not.toMatch(/\bbg-primary-/);
      expect(other.className).toContain('border-edge-field');
    });

    it('"Da minha empresa" vem marcado, diz o documento usado, e o proprietário fica fechado', async () => {
      await setup({});
      const radios = fixture.nativeElement.querySelectorAll(
        '[data-document-owner] input[type="radio"]',
      ) as NodeListOf<HTMLInputElement>;
      expect(radios[0].checked).toBe(true);
      expect(radios[1].checked).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('Usa o CNPJ da Locadora Exemplo');
      expect(el('[data-owner-select]')).toBeNull();
    });

    it('POST leva a UF e "da minha empresa", sem proprietário nem documento', async () => {
      await setup({});
      fillRequired();
      api().submit();
      const payload = create.mock.calls[0][0] as CreateVehicleRequest;
      expect(payload.plateUf).toBe('SP');
      expect(payload.documentOwnerIsCompany).toBe(true);
      expect('ownerId' in payload).toBe(false);
      expect('ownerDocument' in payload).toBe(false);
    });

    it('"De outra pessoa": escolhe o proprietário e o POST leva o id, nunca um documento solto', async () => {
      await setup({});
      pickThirdParty();
      expect(ownerSelect(fixture).labels()).toContain(`Antônio Ribeiro${next ? ' ' : ' · '}CPF ***.***.**X-56`);
      pickOwner('own-2');

      fillRequired();
      api().submit();
      const payload = create.mock.calls[0][0] as CreateVehicleRequest;
      expect(payload.documentOwnerIsCompany).toBe(false);
      expect(payload.ownerId).toBe('own-2');
      expect('ownerDocument' in payload).toBe(false);
    });

    it('terceiro sem proprietário salva assim mesmo (o carro fica com o chip)', async () => {
      await setup({});
      pickThirdParty();
      fillRequired();
      api().submit();
      const payload = create.mock.calls[0][0] as CreateVehicleRequest;
      expect(payload.documentOwnerIsCompany).toBe(false);
      expect('ownerId' in payload).toBe(false);
    });

    it('voltar para "Da minha empresa" descarta o proprietário escolhido', async () => {
      await setup({});
      pickThirdParty();
      pickOwner('own-1');
      api().onOwnerChoice('COMPANY');
      fixture.detectChanges();
      fillRequired();
      api().submit();
      expect(create).toHaveBeenCalledTimes(1);
      expect('ownerId' in (create.mock.calls[0][0] as CreateVehicleRequest)).toBe(false);
    });

    it('UF sem endereço e sem escolha fica fora do POST', async () => {
      await setup({ company: of(companySnapshot(null)) });
      fillRequired();
      api().submit();
      expect('plateUf' in (create.mock.calls[0][0] as CreateVehicleRequest)).toBe(false);
    });

    it('os campos novos usam 16px (sem text-sm), para o iOS não dar zoom', async () => {
      await setup({});
      pickThirdParty();
      expect(el('[data-plate-uf]')!.className).not.toMatch(/\btext-(xs|sm)\b/);
      expect(el('[data-owner-select]')!.className).not.toMatch(/\btext-(xs|sm)\b/);
    });
  });

  describe('edição', () => {
    it('carro antigo com documento avulso: continua valendo, mascarado só como ajuda', async () => {
      await setup({ editing: true });
      expect(el<HTMLSelectElement>('[data-plate-uf]')!.value).toBe('SP');
      expect(ownerSelect(fixture).value()).toBe('');
      expect(fixture.nativeElement.textContent).toContain('Documento já informado: ***.***.**X-25');
    });

    it('carro com proprietário: vem escolhido, sem o aviso do avulso', async () => {
      await setup({ editing: true, vehicle: storedVehicle({ ownerId: 'own-1' }) });
      expect(ownerSelect(fixture).value()).toBe('own-1');
      expect(fixture.nativeElement.textContent).not.toContain('Documento já informado');
    });

    it('falha ao ler a empresa na edição também fica quieta', async () => {
      await expectSilentCompanyFailure(true);
      expect(el<HTMLSelectElement>('[data-plate-uf]')!.value).toBe('SP');
    });

    it('carro vendido: os rádios ficam desabilitados e a escolha não muda', async () => {
      await setup({
        editing: true,
        vehicle: storedVehicle({ sale: { id: 'sale-1', saleDate: '2026-11-01', salePrice: 1 } }),
      });
      const radios = fixture.nativeElement.querySelectorAll(
        '[data-document-owner] input[type="radio"]',
      ) as NodeListOf<HTMLInputElement>;
      expect(radios.length).toBe(2);
      expect(Array.from(radios).every((r) => r.disabled)).toBe(true);
      expect(el<HTMLSelectElement>('[data-plate-uf]')!.disabled).toBe(true);
      expect(ownerSelect(fixture).disabled()).toBe(true);

      api().onOwnerChoice('COMPANY');
      fixture.detectChanges();
      expect(api().form.controls['documentOwnerIsCompany'].value).toBe(false);
    });

    it('não pré-preenche UF de carro gravado sem UF', async () => {
      await setup({ editing: true, vehicle: storedVehicle({ plateUf: null }) });
      expect(el<HTMLSelectElement>('[data-plate-uf]')!.value).toBe('');
    });

    it('sem mudança, o PUT não leva UF, dono nem documento (null = não mexe)', async () => {
      await setup({ editing: true });
      api().submit();
      const payload = update.mock.calls[0][1] as UpdateVehicleRequest;
      expect('plateUf' in payload).toBe(false);
      expect('documentOwnerIsCompany' in payload).toBe(false);
      expect('ownerDocument' in payload).toBe(false);
      expect('ownerId' in payload).toBe(false);
      expect(JSON.stringify(payload)).not.toContain('***');
    });

    it('UF trocada vai; UF apagada vai como "" (limpa)', async () => {
      await setup({ editing: true });
      api().form.controls['plateUf'].setValue('RJ');
      api().submit();
      expect((update.mock.calls[0][1] as UpdateVehicleRequest).plateUf).toBe('RJ');

      api().form.controls['plateUf'].setValue('');
      (fixture.componentInstance as unknown as { saving: { set: (v: boolean) => void } }).saving.set(false);
      api().submit();
      expect((update.mock.calls[1][1] as UpdateVehicleRequest).plateUf).toBe('');
    });

    it('proprietário escolhido na edição vai como id; o mascarado nunca', async () => {
      await setup({ editing: true });
      pickOwner('own-1');
      api().submit();
      const payload = update.mock.calls[0][1] as UpdateVehicleRequest;
      expect(payload.ownerId).toBe('own-1');
      expect('ownerDocument' in payload).toBe(false);
      expect('documentOwnerIsCompany' in payload).toBe(false);
    });

    it('o mesmo proprietário de antes não vai de novo no PUT', async () => {
      await setup({ editing: true, vehicle: storedVehicle({ ownerId: 'own-1' }) });
      api().submit();
      expect('ownerId' in (update.mock.calls[0][1] as UpdateVehicleRequest)).toBe(false);
    });

    it('voltar para "Da minha empresa" manda documentOwnerIsCompany=true e nenhum documento', async () => {
      await setup({ editing: true });
      api().onOwnerChoice('COMPANY');
      fixture.detectChanges();
      api().submit();
      const payload = update.mock.calls[0][1] as UpdateVehicleRequest;
      expect(payload.documentOwnerIsCompany).toBe(true);
      expect('ownerDocument' in payload).toBe(false);
    });
  });
});
