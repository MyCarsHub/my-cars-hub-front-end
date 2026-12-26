import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AbstractControl, FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { CompanyContactService } from '../../services/company-contact.service';
import { FipeService } from '../../services/fipe.service';
import { OwnersService } from '../../services/owners.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { InsurancesService } from '../../services/insurances.service';
import { NotificationService } from '../../services/notification.service';
import { VehicleIpvaService } from '../../services/vehicle-ipva.service';
import { VehiclesService } from '../../services/vehicles.service';
import { VehicleForm } from './vehicle-form';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * O `*` de cada campo diz exatamente o que trava o salvar. A regra de "obrigatório" é lida do
 * próprio validador (rejeita o valor vazio), nunca de uma lista escrita à mão — um validador novo
 * sem a marca, ou uma marca sem validador, quebra aqui.
 */
describe.each(LOOKS)('VehicleForm — o * acompanha o que trava o salvar ($look)', ({ next }) => {
  const VEHICLE_ID = 'veh-1';
  const HINT = 'Opcional agora. Se começar, preencha os campos marcados.';

  /** Controle do formulário principal → seletor do elemento que o usuário vê. */
  const MAIN_FIELDS: Readonly<Record<string, string | null>> = {
    plate: '#veiculo-plate',
    type: '#veiculo-type',
    brand: 'app-primary-input[formcontrolname="brand"] input',
    model: 'app-primary-input[formcontrolname="model"] input',
    yearManufacture: '#veiculo-year-manufacture',
    yearModel: '#veiculo-year-model',
    chassis: '#veiculo-chassis',
    hodometer: '#veiculo-hodometer',
    licensingExpiration: '#veiculo-licensing-expiration',
    renavam: '#veiculo-renavam',
    color: '#veiculo-color',
    purchaseDate: '#veiculo-purchase-date',
    purchasePrice: '#veiculo-purchase-price',
    fuel: '#veiculo-fuel',
    transmission: '#veiculo-transmission',
    plateUf: '#veiculo-plate-uf',
    // Os rádios não são um campo de texto: sempre têm valor.
    documentOwnerIsCompany: null,
    // Só existe com "De outra pessoa ou empresa": o proprietário cadastrado (canvas de 11/12).
    ownerId: '#veiculo-owner-select',
    // Só aparece quando o proprietário tem CPF e CNPJ, e nunca trava o salvar.
    ownerDocumentType: null,
  };
  const FINANCING_FIELDS: Readonly<Record<string, string>> = {
    contractDate: '#financiamento-contract-date',
    purchasePrice: '#financiamento-purchase-price',
    downPayment: '#financiamento-down-payment',
    installments: '#financiamento-installments',
    installmentAmount: '#financiamento-installment-amount',
  };
  const INSURANCE_FIELDS: Readonly<Record<string, string>> = {
    insurer: '#seguro-insurer',
    policyNumber: '#seguro-policy-number',
    coverageType: '#seguro-coverage-type',
    premiumAmount: '#seguro-premium-amount',
    deductibleAmount: '#seguro-deductible-amount',
    startDate: '#seguro-start-date',
    endDate: '#seguro-end-date',
    paymentMethod: '#seguro-payment-method',
    notes: '#seguro-notes',
  };
  const IPVA_FIELDS: Readonly<Record<string, string>> = {
    amount: '#veiculo-ipva-amount',
    installments: '#veiculo-ipva-installments',
    start: '#veiculo-ipva-start',
    dueDay: '#veiculo-ipva-due-day',
  };

  interface FormApi {
    form: FormGroup;
    financingForm: FormGroup;
    insuranceForm: FormGroup;
    ipvaSeries: FormGroup;
    moreDetails: () => boolean;
    onOwnerChoice: (choice: string) => void;
    toggleFinancing: () => void;
    toggleInsurance: () => void;
    toggleIpva: () => void;
    submit: () => void;
  }

  let fixture: ReturnType<typeof TestBed.createComponent<VehicleForm>>;
  let create: ReturnType<typeof vi.fn>;
  let ipvaAdd: ReturnType<typeof vi.fn>;
  const api = () => fixture.componentInstance as unknown as FormApi;
  const el = () => fixture.nativeElement as HTMLElement;

  async function setup(ativacao: boolean): Promise<void> {
    create = vi.fn().mockReturnValue(of({ id: VEHICLE_ID }));
    ipvaAdd = vi.fn();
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
            update: vi.fn().mockReturnValue(of({ id: VEHICLE_ID })),
            getOne: vi.fn(),
            plateLookupUnavailable: signal(false),
          },
        },
        {
          provide: VehicleIpvaService,
          useValue: { listYears: vi.fn().mockReturnValue(of([])), add: ipvaAdd },
        },
        { provide: InsurancesService, useValue: { create: vi.fn() } },
        { provide: FleetActivationService, useValue: { markHasVehicles: vi.fn(), skip: vi.fn() } },
        { provide: OwnersService, useValue: { list: () => of([]), quickCreate: vi.fn() } },
        {
          provide: CompanyContactService,
          useValue: { load: () => of({ name: 'Locadora', documentType: 'CNPJ', contact: null }) },
        },
        {
          provide: FipeService,
          useValue: { brands: () => of([]), models: () => of([]), years: () => of([]) },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => null },
              queryParamMap: { get: (k: string) => (ativacao && k === 'ativacao' ? '1' : null) },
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
    fixture = TestBed.createComponent(VehicleForm);
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  /** O validador do controle recusa o valor vazio — isto é, o campo trava o salvar vazio. */
  function rejectsEmpty(control: AbstractControl): boolean {
    return control.validator?.(new FormControl('')) != null;
  }

  /** Pelo id; no visual novo, a data e o proprietário levam o mesmo nome no `data-testid`. */
  const find = (selector: string) =>
    el().querySelector<HTMLElement>(
      selector.startsWith('#') ? `${selector}, [data-testid="${selector.slice(1)}"]` : selector,
    );

  /** `*` visível no rótulo do campo E `aria-required` no controle. */
  function marked(field: HTMLElement): { star: boolean; aria: boolean } {
    // Calendário e busca são botões: o * vem no rótulo ligado por `aria-labelledby`, e
    // `aria-required` não existe em botão.
    if (field.matches('button')) {
      const label = document.getElementById(field.getAttribute('aria-labelledby')!.split(' ')[0]);
      const star = !!label?.querySelector('[aria-hidden="true"]')?.textContent?.includes('*');
      return { star, aria: star };
    }
    const label =
      field.closest('app-primary-input')?.querySelector('label') ??
      el().querySelector(`label[for="${field.id}"]`);
    return {
      star: !!label?.querySelector('span[aria-hidden="true"]')?.textContent?.includes('*'),
      aria: field.getAttribute('aria-required') === 'true',
    };
  }

  function expectMarksMatchValidators(
    group: FormGroup,
    fields: Readonly<Record<string, string | null>>,
  ): void {
    // Controle novo sem entrada no mapa obriga a decidir a marca dele.
    expect(Object.keys(fields).sort()).toEqual(Object.keys(group.controls).sort());
    for (const [name, selector] of Object.entries(fields)) {
      const required = rejectsEmpty(group.controls[name]);
      if (selector === null) {
        expect(required, `${name} não pode ser obrigatório sem campo`).toBe(false);
        continue;
      }
      const field = find(selector);
      expect(field, `${name} (${selector}) na tela`).not.toBeNull();
      expect(marked(field!), name).toEqual({ star: required, aria: required });
    }
  }

  function hint(block: string): HTMLElement | null {
    return el().querySelector(`[data-optional-block-hint="${block}"]`);
  }

  function fillVehicle(): void {
    api().form.patchValue({
      plate: 'ABC1D23',
      brand: 'Fiat',
      model: 'Mobi',
      yearManufacture: 2022,
      yearModel: 2022,
      hodometer: '1.000',
    });
  }

  function typeInto(selector: string, value: string): void {
    const input = el().querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  it('formulário principal: cada * corresponde a um validador que recusa o vazio, e vice-versa', async () => {
    await setup(false);
    // O proprietário só aparece com "De outra pessoa ou empresa" — e continua opcional.
    api().onOwnerChoice('THIRD_PARTY');
    fixture.detectChanges();
    expectMarksMatchValidators(api().form, MAIN_FIELDS);
  });

  it('proprietário: aparece sem * e vazio não trava o salvar (o carro fica com o chip)', async () => {
    await setup(false);
    expect(find('#veiculo-owner-select')).toBeNull();
    api().onOwnerChoice('THIRD_PARTY');
    fixture.detectChanges();
    const field = find('#veiculo-owner-select')!;
    expect(marked(field)).toEqual({ star: false, aria: false });

    fillVehicle();
    api().submit();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({ documentOwnerIsCompany: false });
  });

  describe('blocos opcionais que, abertos, exigem os campos marcados', () => {
    it('financiamento: aberto mostra a linha de ajuda e os *; fechado, nada', async () => {
      await setup(false);
      expect(hint('financing')).toBeNull();

      api().toggleFinancing();
      fixture.detectChanges();
      expect(hint('financing')?.textContent?.trim()).toBe(HINT);
      expectMarksMatchValidators(api().financingForm, FINANCING_FIELDS);
      expect(marked(find('#financiamento-contract-date')!).star).toBe(true);

      api().toggleFinancing();
      fixture.detectChanges();
      expect(hint('financing')).toBeNull();
      expect(find('#financiamento-contract-date')).toBeNull();
    });

    it('seguro: aberto mostra a linha de ajuda e os *; fechado, nada', async () => {
      await setup(false);
      expect(hint('insurance')).toBeNull();

      api().toggleInsurance();
      fixture.detectChanges();
      expect(hint('insurance')?.textContent?.trim()).toBe(HINT);
      expectMarksMatchValidators(api().insuranceForm, INSURANCE_FIELDS);

      api().toggleInsurance();
      fixture.detectChanges();
      expect(hint('insurance')).toBeNull();
      expect(el().querySelector('#seguro-insurer')).toBeNull();
    });

    it('IPVA: aberto mostra a linha de ajuda e os *; fechado, nada', async () => {
      await setup(false);
      expect(hint('ipva')).toBeNull();

      api().toggleIpva();
      fixture.detectChanges();
      expect(hint('ipva')?.textContent?.trim()).toBe(HINT);
      expectMarksMatchValidators(api().ipvaSeries, IPVA_FIELDS);

      api().toggleIpva();
      fixture.detectChanges();
      expect(hint('ipva')).toBeNull();
      expect(el().querySelector('#veiculo-ipva-amount')).toBeNull();
    });

    it('IPVA com fila pendente (retry): os * somem porque o grupo deixou de travar o salvar', async () => {
      await setup(false);
      fillVehicle();
      api().toggleIpva();
      fixture.detectChanges();
      typeInto('#veiculo-ipva-amount', '100,00');
      typeInto('#veiculo-ipva-installments', '2');
      typeInto('#veiculo-ipva-start', '2026-03');
      typeInto('#veiculo-ipva-due-day', '10');
      ipvaAdd
        .mockImplementationOnce(() => of({ installments: [] }))
        .mockImplementationOnce(() =>
          throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Travado.' } })),
        );

      api().submit();
      fixture.detectChanges();
      expect(ipvaAdd).toHaveBeenCalledTimes(2);

      // Bloco segue aberto, mas a fila é quem vai no retry: sem * e sem a linha de ajuda.
      const amount = el().querySelector<HTMLElement>('#veiculo-ipva-amount')!;
      expect(amount).not.toBeNull();
      expect(marked(amount)).toEqual({ star: false, aria: false });
      expect(hint('ipva')).toBeNull();

      // E de fato não trava: com o campo apagado, o retry reenvia só a parcela que faltou.
      ipvaAdd.mockReturnValue(of({ installments: [] }));
      typeInto('#veiculo-ipva-amount', '');
      api().submit();
      expect(ipvaAdd).toHaveBeenCalledTimes(3);
      expect(ipvaAdd.mock.calls[2][2]).toMatchObject({ dueDate: '2026-04-10' });
    });
  });

  describe('1º carro (?ativacao=1): nada que trava o salvar fica em "Mais detalhes depois"', () => {
    it('todo controle que recusa o vazio está na tela com o cartão fechado', async () => {
      await setup(true);
      expect(el().querySelector('[data-more-details]')).not.toBeNull();
      for (const [name, selector] of Object.entries(MAIN_FIELDS)) {
        if (!rejectsEmpty(api().form.controls[name])) continue;
        const field = el().querySelector<HTMLElement>(selector!);
        expect(field, `${name} visível no 1º carro`).not.toBeNull();
        expect(marked(field!), name).toEqual({ star: true, aria: true });
      }
    });

    it('campo escondido inválido: o submit abre o cartão e leva o foco a ele', async () => {
      await setup(true);
      fillVehicle();
      api().form.controls['chassis'].setValue('INVALIDO');
      // As classes ng-invalid do DOM só refletem o controle depois de uma detecção.
      fixture.detectChanges();
      api().submit();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(create).not.toHaveBeenCalled();
      expect(api().moreDetails()).toBe(true);
      expect(el().querySelector('[data-more-details]')).toBeNull();
      const chassis = el().querySelector('#veiculo-chassis');
      expect(chassis).not.toBeNull();
      expect(document.activeElement).toBe(chassis);
    });

    it('campo visível inválido: o foco vai a ele e o cartão continua fechado', async () => {
      await setup(true);
      fillVehicle();
      // Hodômetro é opcional (#14), mas um valor fora do formato ainda trava.
      api().form.controls['hodometer'].setValue('12a');
      // As classes ng-invalid do DOM só refletem o controle depois de uma detecção.
      fixture.detectChanges();
      api().submit();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(create).not.toHaveBeenCalled();
      expect(api().moreDetails()).toBe(false);
      expect(el().querySelector('[data-more-details]')).not.toBeNull();
      expect(document.activeElement).toBe(el().querySelector('#veiculo-hodometer'));
    });

    it('erro só do grupo (faixa de anos) não abre o cartão: a mensagem fica sob os anos', async () => {
      await setup(true);
      fillVehicle();
      api().form.patchValue({ yearManufacture: 2020, yearModel: 2024 });
      // As classes ng-invalid do DOM só refletem o controle depois de uma detecção.
      fixture.detectChanges();
      api().submit();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(create).not.toHaveBeenCalled();
      expect(api().moreDetails()).toBe(false);
      expect(el().querySelector('[data-more-details]')).not.toBeNull();
    });
  });

  describe('Ano fabricação / Ano modelo: * e mensagem de obrigatório na linha', () => {
    for (const ativacao of [false, true]) {
      it(ativacao ? 'no 1º carro' : 'no cadastro normal', async () => {
        await setup(ativacao);
        fillVehicle();
        fixture.detectChanges();
        for (const id of ['veiculo-year-manufacture', 'veiculo-year-model']) {
          expect(marked(el().querySelector<HTMLElement>(`#${id}`)!)).toEqual({ star: true, aria: true });
          expect(el().querySelector(`#${id}-error`)).toBeNull();
        }

        api().form.patchValue({ yearManufacture: null, yearModel: null });
        fixture.detectChanges();
        api().submit();
        fixture.detectChanges();

        expect(create).not.toHaveBeenCalled();
        const manufacture = el().querySelector<HTMLElement>('#veiculo-year-manufacture')!;
        const model = el().querySelector<HTMLElement>('#veiculo-year-model')!;
        const manufactureError = el().querySelector('#veiculo-year-manufacture-error');
        const modelError = el().querySelector('#veiculo-year-model-error');
        expect(manufactureError?.textContent?.trim()).toBe('Informe o ano de fabricação.');
        expect(modelError?.textContent?.trim()).toBe('Informe o ano do modelo.');
        // Na linha do próprio campo, ligada a ele.
        expect(manufacture.parentElement?.contains(manufactureError)).toBe(true);
        expect(manufacture.getAttribute('aria-invalid')).toBe('true');
        expect(manufacture.getAttribute('aria-describedby')).toBe('veiculo-year-manufacture-error');
        expect(model.getAttribute('aria-describedby')).toBe('veiculo-year-model-error');
        // Os anos estão sempre à vista: o 1º carro não abre "Mais detalhes depois" por eles.
        expect(api().moreDetails()).toBe(false);

        api().form.patchValue({ yearManufacture: 2022, yearModel: 1800 });
        fixture.detectChanges();
        expect(el().querySelector('#veiculo-year-manufacture-error')).toBeNull();
        expect(el().querySelector('#veiculo-year-model-error')?.textContent?.trim()).toBe(
          'Informe um ano entre 1900 e 2100.',
        );
      });
    }
  });
});
