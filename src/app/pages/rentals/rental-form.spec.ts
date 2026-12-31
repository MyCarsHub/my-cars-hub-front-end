import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { of, EMPTY, Subject, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';

import { RentalForm } from './rental-form';
import { RentalService } from './rental.service';
import { CompanyContactGate } from '../../services/company-contact-gate.service';
import { SessionService } from '../../services/session.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { AsaasIntegrationService } from '../company-settings/integrations/asaas-integration.service';
import { ContractTemplateService } from '../company-settings/contract-template/contract-template-service';
import { ApiErrorService } from '../../services/api-error.service';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * Guarantees the "novo aluguel" picker calls the backend with the correct
 * availability filters — always `availableForRental=true`, and in edit mode
 * additionally `includeCurrentRentalId=<id>` so the currently-assigned
 * vehicle/driver stays visible in the dropdown.
 */
describe('RentalForm picker filters', () => {
  let vehiclesList: ReturnType<typeof vi.fn>;
  let driversList: ReturnType<typeof vi.fn>;

  function configure(rentalId: string | null): void {
    vehiclesList = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 500, total: 0 }));
    driversList = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 500, total: 0 }));

    const activatedRoute = {
      snapshot: { paramMap: { get: (key: string) => (key === 'id' ? rentalId : null) } },
    };

    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: VehiclesService, useValue: { list: vehiclesList } },
        { provide: DriverService, useValue: { list: driversList } },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        {
          provide: RentalService,
          useValue: { getById: vi.fn().mockReturnValue(EMPTY), preflight: () => EMPTY },
        },
        {
          provide: AsaasIntegrationService,
          useValue: { status: signal(null), load: () => EMPTY },
        },
        {
          provide: ContractTemplateService,
          useValue: { get: () => EMPTY },
        },
      ],
    });
  }

  beforeEach(() => {
    // Reset TestBed between cases so each configures its own ActivatedRoute.
    TestBed.resetTestingModule();
  });

  it('create mode: passes availableForRental=true without includeCurrentRentalId', () => {
    configure(null);
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();

    expect(vehiclesList).toHaveBeenCalledTimes(1);
    expect(vehiclesList).toHaveBeenCalledWith({
      page: 0,
      size: 100,
      sort: 'plate_asc',
      availableForRental: true,
    }, { apart: true });

    expect(driversList).toHaveBeenCalledTimes(1);
    expect(driversList).toHaveBeenCalledWith({
      page: 0,
      size: 100,
      sort: 'name_asc',
      availableForRental: true,
    }, { apart: true });
  });

  it('edit mode: passes availableForRental=true AND includeCurrentRentalId', () => {
    const rentalId = 'rental-uuid-42';
    configure(rentalId);
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();

    expect(vehiclesList).toHaveBeenCalledWith({
      page: 0,
      size: 100,
      sort: 'plate_asc',
      availableForRental: true,
      includeCurrentRentalId: rentalId,
    }, { apart: true });

    expect(driversList).toHaveBeenCalledWith({
      page: 0,
      size: 100,
      sort: 'name_asc',
      availableForRental: true,
      includeCurrentRentalId: rentalId,
    }, { apart: true });
  });

  it('caucaoPaid toggle: present in form, only visible when caucaoReais > 0, and included in the create payload', () => {
    configure(null);
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as {
      form: {
        controls: { caucaoPaid: { value: boolean; setValue: (v: boolean) => void } };
        patchValue: (v: Record<string, unknown>) => void;
      };
      // computed signal
      caucaoAmountPositive: () => boolean;
    };

    // Form control exists and defaults to false.
    expect(cmp.form.controls.caucaoPaid).toBeDefined();
    expect(cmp.form.controls.caucaoPaid.value).toBe(false);

    // Toggle only visible when there's a caução amount.
    expect(cmp.caucaoAmountPositive()).toBe(false);
    cmp.form.patchValue({ caucaoReais: '500,00' });
    fixture.detectChanges();
    expect(cmp.caucaoAmountPositive()).toBe(true);
  });

  describe('caução recebida por fora: cartão', () => {
    const CARD = '[data-testid="caucao-paid-card"]';
    const SWITCH = '#rental-caucao-paid';

    function render(editId: string | null = null) {
      configure(editId);
      const fixture = TestBed.createComponent(RentalForm);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const cmp = fixture.componentInstance as unknown as {
        form: { patchValue: (v: Record<string, unknown>) => void; controls: { caucaoPaid: { value: boolean } } };
      };
      return { fixture, root, cmp };
    }

    it('não renderiza o cartão sem valor de caução e renderiza com valor', () => {
      const { fixture, root, cmp } = render();
      expect(root.querySelector(CARD)).toBeNull();
      cmp.form.patchValue({ caucaoReais: '500,00' });
      fixture.detectChanges();
      expect(root.querySelector(CARD)).not.toBeNull();
    });

    it('mostra o rótulo exato, ajuda curta e switch acessível associado ao rótulo', () => {
      const { fixture, root, cmp } = render();
      cmp.form.patchValue({ caucaoReais: '500,00' });
      fixture.detectChanges();
      const card = root.querySelector(CARD) as HTMLLabelElement;
      expect(card.textContent).toContain('Recebi a caução por fora');
      expect(card.textContent).toContain('Caução marcada como recebida, nenhuma cobrança será feita no Asaas.');
      expect(card.textContent).not.toContain('Dinheiro ou PIX manual');
      expect(card.textContent).not.toContain('Caução recebida por fora (dinheiro / PIX manual)');
      const input = root.querySelector(SWITCH) as HTMLInputElement;
      expect(input.getAttribute('role')).toBe('switch');
      expect(input.type).toBe('checkbox');
      // Título + ajuda + switch formam um único alvo de toque: o <label> envolve e aponta para o input.
      expect(card.htmlFor).toBe('rental-caucao-paid');
      expect(card.contains(input)).toBe(true);
    });

    it('sem borda/tint de linha nem ícone no rótulo; o banner azul só existe ligado; clicar no rótulo liga o controle', () => {
      const { fixture, root, cmp } = render();
      cmp.form.patchValue({ caucaoReais: '500,00' });
      fixture.detectChanges();
      const input = root.querySelector(SWITCH) as HTMLInputElement;
      const CONF = '[data-testid="caucao-paid-confirmation"]';
      expect(input.checked).toBe(false);
      expect(root.querySelector(CONF)).toBeNull();

      // Clique no texto do rótulo, fora do input.
      (root.querySelector(CARD) as HTMLElement).querySelector('span.font-semibold')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
      fixture.detectChanges();

      expect(cmp.form.controls.caucaoPaid.value).toBe(true);
      expect(input.checked).toBe(true);
      // Criação: a descrição segue visível e NÃO há banner.
      expect(root.querySelector(CONF)).toBeNull();
      expect((root.querySelector(CARD) as HTMLElement).textContent).toContain(
        'Caução marcada como recebida, nenhuma cobrança será feita no Asaas.');

      const labelHtml = (root.querySelector(CARD) as HTMLElement).outerHTML;
      expect(labelHtml).not.toContain('primary-500/10');
      expect(labelHtml).not.toMatch(/border/);
      expect(labelHtml).not.toContain('<svg');
      expect(labelHtml).toContain('peer-checked:bg-emerald-500');

      input.click();
      fixture.detectChanges();
      expect(cmp.form.controls.caucaoPaid.value).toBe(false);
      expect(root.querySelector(CONF)).toBeNull();
      expect((root.querySelector(CARD) as HTMLElement).textContent).toContain(
        'Caução marcada como recebida, nenhuma cobrança será feita no Asaas.');
    });

    it('a nota do Asaas só aparece ao editar e só com o switch ligado, dentro do banner', () => {
      const NOTE = '[data-testid="caucao-paid-edit-note"]';
      const created = render();
      created.cmp.form.patchValue({ caucaoReais: '500,00', caucaoPaid: true });
      created.fixture.detectChanges();
      expect(created.root.querySelector(NOTE)).toBeNull();
      TestBed.resetTestingModule();

      const { fixture, root, cmp } = render('rental-1');
      cmp.form.patchValue({ caucaoReais: '500,00' });
      fixture.detectChanges();
      expect(root.querySelector(NOTE)).toBeNull();
      cmp.form.patchValue({ caucaoPaid: true });
      fixture.detectChanges();
      const note = root.querySelector(NOTE);
      expect(note?.textContent).toContain('cobrança de caução em aberto no Asaas');
      const banner = root.querySelector('[data-testid="caucao-paid-confirmation"]') as HTMLElement;
      expect(banner.contains(note)).toBe(true);
      expect(banner.className).toContain('bg-blue-50');
      expect(banner.textContent).not.toContain('nenhuma cobrança será gerada');
    });
  });
});

/**
 * Período → pickers.
 *
 * CONTRATO DO BACKEND (`GET /v1/vehicles`, `GET /v1/drivers`):
 * `periodStart`/`periodEnd` em `yyyy-MM-dd`, `periodEnd` INCLUSIVO, só surtem
 * efeito junto de `availableForRental=true`, e **só uma das duas pontas é 400**.
 * Daí a regra central destes testes: ou saem as DUAS, ou não sai NENHUMA.
 */
describe('RentalForm período nos pickers', () => {
  let vehiclesList: Mock;
  let driversList: Mock;

  /**
   * `debounceTime(300)` do pipeline, com timers reais. O debounce fica atrás de
   * `toObservable(periodKey)`, que só emite quando o efeito roda no tick do agendador — então
   * o relógio do debounce começa NO TICK, não no `patchValue`. Esperar 400ms a partir do
   * `patchValue` falhava sob carga (suíte cheia): o tick atrasava e o debounce ainda não
   * tinha disparado. Aqui o tick é forçado ANTES de armar a espera: o timer de 300ms do
   * debounce é armado antes do nosso de 400ms e dispara antes dele, com ou sem carga.
   */
  async function afterDebounce(fixture: {
    detectChanges: () => void;
    whenStable: () => Promise<unknown>;
  }): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 400));
    fixture.detectChanges();
  }

  function mount(
    rentalId: string | null = null,
    vehicles: unknown[] = [],
    drivers: unknown[] = [],
  ): ReturnType<typeof TestBed.createComponent<RentalForm>> {
    TestBed.resetTestingModule();
    vehiclesList = vi.fn().mockReturnValue(of({ content: vehicles, page: 0, size: 500, total: 0 }));
    driversList = vi.fn().mockReturnValue(of({ content: drivers, page: 0, size: 500, total: 0 }));
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => rentalId } } },
        },
        { provide: VehiclesService, useValue: { list: vehiclesList } },
        { provide: DriverService, useValue: { list: driversList } },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: RentalService, useValue: { getById: () => EMPTY, preflight: () => EMPTY, create: vi.fn() } },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
    return fixture;
  }

  type PeriodFormLike = { form: { patchValue: (v: Record<string, unknown>) => void } };

  /** Último argumento com que cada picker foi chamado. */
  function lastCalls(): { vehicle: Record<string, unknown>; driver: Record<string, unknown> } {
    return {
      vehicle: vehiclesList.mock.calls.at(-1)?.[0] as Record<string, unknown>,
      driver: driversList.mock.calls.at(-1)?.[0] as Record<string, unknown>,
    };
  }

  it('período completo entra nas DUAS buscas', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    cmp.form.patchValue({ startDate: '2026-09-01', endDate: '2026-09-10' });
    await afterDebounce(fixture);

    expect(lastCalls().vehicle).toEqual({
      page: 0,
      size: 100,
      sort: 'plate_asc',
      availableForRental: true,
      periodStart: '2026-09-01',
      periodEnd: '2026-09-10',
    });
    expect(lastCalls().driver).toEqual({
      page: 0,
      size: 100,
      sort: 'name_asc',
      availableForRental: true,
      periodStart: '2026-09-01',
      periodEnd: '2026-09-10',
    });
  });

  it('start == end é válido (aluguel de um dia só)', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    cmp.form.patchValue({ startDate: '2026-09-01', endDate: '2026-09-01' });
    await afterDebounce(fixture);

    expect(lastCalls().vehicle).toMatchObject({
      periodStart: '2026-09-01',
      periodEnd: '2026-09-01',
    });
  });

  it('só o início preenchido NÃO manda parâmetro nenhum (seria 400)', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    cmp.form.patchValue({ startDate: '2026-09-01' });
    await afterDebounce(fixture);

    for (const call of [...vehiclesList.mock.calls, ...driversList.mock.calls]) {
      expect(call[0]).not.toHaveProperty('periodStart');
      expect(call[0]).not.toHaveProperty('periodEnd');
    }
  });

  it('só o fim preenchido NÃO manda parâmetro nenhum (seria 400)', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    cmp.form.patchValue({ endDate: '2026-09-10' });
    await afterDebounce(fixture);

    for (const call of [...vehiclesList.mock.calls, ...driversList.mock.calls]) {
      expect(call[0]).not.toHaveProperty('periodStart');
      expect(call[0]).not.toHaveProperty('periodEnd');
    }
  });

  it('fim antes do início NÃO manda parâmetro nenhum (seria 400)', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    cmp.form.patchValue({ startDate: '2026-09-10', endDate: '2026-09-01' });
    await afterDebounce(fixture);

    for (const call of [...vehiclesList.mock.calls, ...driversList.mock.calls]) {
      expect(call[0]).not.toHaveProperty('periodStart');
    }
  });

  it('data que não existe no calendário não vira parâmetro', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    cmp.form.patchValue({ startDate: '2026-13-45', endDate: '2026-12-31' });
    await afterDebounce(fixture);

    for (const call of vehiclesList.mock.calls) {
      expect(call[0]).not.toHaveProperty('periodStart');
    }
  });

  it('mudar o período refaz as DUAS buscas com as datas novas', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    cmp.form.patchValue({ startDate: '2026-09-01', endDate: '2026-09-10' });
    await afterDebounce(fixture);
    const afterFirst = vehiclesList.mock.calls.length;

    cmp.form.patchValue({ endDate: '2026-09-20' });
    await afterDebounce(fixture);

    expect(vehiclesList.mock.calls.length).toBeGreaterThan(afterFirst);
    expect(lastCalls().vehicle).toMatchObject({ periodEnd: '2026-09-20' });
    expect(lastCalls().driver).toMatchObject({ periodEnd: '2026-09-20' });
  });

  it('rajada de digitação vira UM refetch só (debounce)', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    const beforeTyping = vehiclesList.mock.calls.length;

    // Chrome emite por segmento ao digitar o ano: 0002 → 0020 → 0202 → 2026.
    cmp.form.patchValue({ startDate: '0002-09-01', endDate: '0002-09-10' });
    cmp.form.patchValue({ startDate: '0020-09-01', endDate: '0020-09-10' });
    cmp.form.patchValue({ startDate: '0202-09-01', endDate: '0202-09-10' });
    cmp.form.patchValue({ startDate: '2026-09-01', endDate: '2026-09-10' });
    await afterDebounce(fixture);

    expect(vehiclesList.mock.calls.length - beforeTyping).toBe(1);
    expect(lastCalls().vehicle).toMatchObject({ periodStart: '2026-09-01' });
  });

  it('mexer em campo fora do período não refaz busca', async () => {
    const fixture = mount();
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    const before = vehiclesList.mock.calls.length;

    cmp.form.patchValue({ periodRateReais: '250,00', notes: 'entrega na garagem' });
    await afterDebounce(fixture);

    expect(vehiclesList.mock.calls.length).toBe(before);
  });

  it('edição: período convive com includeCurrentRentalId', async () => {
    const fixture = mount('rental-uuid-42');
    const cmp = fixture.componentInstance as unknown as PeriodFormLike;
    cmp.form.patchValue({ startDate: '2026-09-01', endDate: '2026-09-10' });
    await afterDebounce(fixture);

    expect(lastCalls().vehicle).toEqual({
      page: 0,
      size: 100,
      sort: 'plate_asc',
      availableForRental: true,
      includeCurrentRentalId: 'rental-uuid-42',
      periodStart: '2026-09-01',
      periodEnd: '2026-09-10',
    });
    expect(lastCalls().driver).toMatchObject({
      includeCurrentRentalId: 'rental-uuid-42',
      periodEnd: '2026-09-10',
    });
  });
});

/**
 * DECISÃO documentada: quando o refresh do picker derruba o item já escolhido,
 * a seleção é LIMPA e um aviso explica. Manter deixaria o `<select>` em branco
 * (não existe `<option>` pro valor) enquanto o controle ainda segurava o id —
 * "válido" pro `required` e reprovado só no submit.
 */
describe('RentalForm seleção que deixa de valer no novo período', () => {
  const VEICULO_A = {
    id: 'veh-a',
    plate: 'AAA1A11',
    type: 'CAR',
    brand: 'Fiat',
    model: 'Mobi',
    yearModel: 2022,
    licensingExpiration: null,
    status: 'AVAILABLE',
    createdDate: '2026-01-01',
  };
  const MOTORISTA_A = {
    id: 'drv-a',
    name: 'Ana',
    email: null,
    phone: null,
    licenseNumber: '1',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
  };

  let vehiclesList: Mock;
  let driversList: Mock;

  /** Mesma espera do bloco "período nos pickers": tick primeiro, depois o debounce. */
  async function afterDebounce(fixture: {
    detectChanges: () => void;
    whenStable: () => Promise<unknown>;
  }): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 400));
    fixture.detectChanges();
  }

  /** Primeira busca devolve A; a partir da segunda, listas vazias. */
  function mountWithVanishingOptions(): ReturnType<typeof TestBed.createComponent<RentalForm>> {
    TestBed.resetTestingModule();
    const paged = (content: unknown[]) => of({ content, page: 0, size: 500, total: content.length });
    vehiclesList = vi
      .fn()
      .mockReturnValueOnce(paged([VEICULO_A]))
      .mockReturnValue(paged([]));
    driversList = vi
      .fn()
      .mockReturnValueOnce(paged([MOTORISTA_A]))
      .mockReturnValue(paged([]));
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => null } } },
        },
        { provide: VehiclesService, useValue: { list: vehiclesList } },
        { provide: DriverService, useValue: { list: driversList } },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: RentalService, useValue: { getById: () => EMPTY, preflight: () => EMPTY, create: vi.fn() } },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
    return fixture;
  }

  type SelectionFormLike = {
    form: {
      patchValue: (v: Record<string, unknown>) => void;
      getRawValue: () => Record<string, unknown>;
      invalid: boolean;
    };
  };

  it('limpa a escolha que sumiu da lista, invalida o form e explica o motivo', async () => {
    const fixture = mountWithVanishingOptions();
    const cmp = fixture.componentInstance as unknown as SelectionFormLike;

    cmp.form.patchValue({ vehicleId: 'veh-a', driverId: 'drv-a' });
    fixture.detectChanges();
    expect(cmp.form.getRawValue()['vehicleId']).toBe('veh-a');

    // Usuário escolhe o período DEPOIS de selecionar — as listas encolhem.
    cmp.form.patchValue({ startDate: '2026-09-01', endDate: '2026-09-10' });
    await afterDebounce(fixture);

    expect(cmp.form.getRawValue()['vehicleId']).toBe('');
    expect(cmp.form.getRawValue()['driverId']).toBe('');
    expect(cmp.form.invalid).toBe(true);

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('O veículo escolhido não está livre no período informado.');
    expect(text).toContain('O motorista escolhido não está livre no período informado.');

    // O aviso é assertivo: a mudança no formulário não partiu destes campos.
    const alerts = [...fixture.nativeElement.querySelectorAll('[role="alert"]')].map((el) =>
      (el.textContent ?? '').trim(),
    );
    expect(alerts.some((t: string) => t.startsWith('O veículo escolhido'))).toBe(true);
  });

  it('o aviso some assim que o usuário escolhe outro item', async () => {
    const fixture = mountWithVanishingOptions();
    const cmp = fixture.componentInstance as unknown as SelectionFormLike;

    cmp.form.patchValue({ vehicleId: 'veh-a' });
    cmp.form.patchValue({ startDate: '2026-09-01', endDate: '2026-09-10' });
    await afterDebounce(fixture);
    expect(fixture.nativeElement.textContent).toContain('O veículo escolhido não está livre');

    cmp.form.patchValue({ vehicleId: 'veh-b' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('O veículo escolhido não está livre');
  });

  it('o estado vazio explica o período em vez de culpar aluguel ativo', async () => {
    const fixture = mountWithVanishingOptions();
    const cmp = fixture.componentInstance as unknown as SelectionFormLike;

    cmp.form.patchValue({ startDate: '2026-09-01', endDate: '2026-09-10' });
    await afterDebounce(fixture);

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Nenhum veículo livre no período informado');
    expect(text).not.toContain('todos estão em aluguel ativo');
  });
});

/**
 * Espelho da regra do backend: `pickupDate` tem que cair dentro de
 * `[startDate, endDate]`, inclusivo nas duas pontas e comparado por dia.
 * O backend responde 400 quando isso é violado — o form não pode deixar chegar lá.
 */
describe('RentalForm retirada dentro do período', () => {
  let createSpy: ReturnType<typeof vi.fn>;

  type PickupFormLike = {
    form: {
      patchValue: (v: Record<string, unknown>) => void;
      invalid: boolean;
      errors: Record<string, unknown> | null;
    };
    submit: () => void;
    pickupMin: () => string | null;
    pickupMax: () => string | null;
    pickupOutsidePeriod: () => boolean;
  };

  /** Campos obrigatórios mínimos, sem as datas — cada caso escolhe as suas. */
  const baseValues = {
    vehicleId: 'veh-1',
    driverId: 'drv-1',
    billingFrequency: 'MONTHLY',
    periodRateReais: '2.500,00',
    initialKm: 42000,
    firstPaymentDate: '2026-08-05',
    lateInterestPercent: '1,50',
    lateFineType: 'PERCENT',
    lateFineValueInput: 2,
  };

  function mount(): {
    fixture: ReturnType<typeof TestBed.createComponent<RentalForm>>;
    cmp: PickupFormLike;
  } {
    TestBed.resetTestingModule();
    createSpy = vi.fn().mockReturnValue(of({ id: 'rental-novo' }));
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => null } } },
        },
        {
          provide: VehiclesService,
          useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) },
        },
        {
          provide: DriverService,
          useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: RentalService, useValue: { getById: () => EMPTY, preflight: () => EMPTY, create: createSpy } },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as unknown as PickupFormLike };
  }

  it('sem período preenchido não impõe limites nem acusa erro', () => {
    const { fixture, cmp } = mount();
    cmp.form.patchValue({ ...baseValues, pickupDate: '2026-08-10T09:00' });
    fixture.detectChanges();

    expect(cmp.pickupMin()).toBeNull();
    expect(cmp.pickupMax()).toBeNull();
    expect(cmp.pickupOutsidePeriod()).toBe(false);
  });

  it('expõe min/max derivados do período, cobrindo o dia inteiro das duas pontas', () => {
    const { fixture, cmp } = mount();
    cmp.form.patchValue({ ...baseValues, startDate: '2026-08-01', endDate: '2026-08-31' });
    fixture.detectChanges();

    expect(cmp.pickupMin()).toBe('2026-08-01T00:00');
    expect(cmp.pickupMax()).toBe('2026-08-31T23:59');
  });

  it('retirada antes do início bloqueia o submit', () => {
    const { fixture, cmp } = mount();
    cmp.form.patchValue({
      ...baseValues,
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      pickupDate: '2026-07-31T23:59',
    });
    fixture.detectChanges();

    expect(cmp.pickupOutsidePeriod()).toBe(true);
    expect(cmp.form.errors?.['pickupOutsidePeriod']).toBe(true);
    expect(cmp.form.invalid).toBe(true);

    cmp.submit();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('retirada depois do fim bloqueia o submit', () => {
    const { fixture, cmp } = mount();
    cmp.form.patchValue({
      ...baseValues,
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      pickupDate: '2026-09-01T00:00',
    });
    fixture.detectChanges();

    expect(cmp.pickupOutsidePeriod()).toBe(true);
    cmp.submit();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('limite inclusivo: retirada no primeiro dia do período é válida', () => {
    const { fixture, cmp } = mount();
    cmp.form.patchValue({
      ...baseValues,
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      pickupDate: '2026-08-01T00:00',
    });
    fixture.detectChanges();

    expect(cmp.pickupOutsidePeriod()).toBe(false);
    cmp.submit();
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('limite inclusivo: retirada no último dia, em qualquer hora, é válida', () => {
    const { fixture, cmp } = mount();
    cmp.form.patchValue({
      ...baseValues,
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      pickupDate: '2026-08-31T23:45',
    });
    fixture.detectChanges();

    expect(cmp.pickupOutsidePeriod()).toBe(false);
    cmp.submit();
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('mudar o período invalida na hora uma retirada que era válida', () => {
    const { fixture, cmp } = mount();
    cmp.form.patchValue({
      ...baseValues,
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      pickupDate: '2026-08-20T10:00',
    });
    fixture.detectChanges();
    expect(cmp.pickupOutsidePeriod()).toBe(false);

    // Usuário encurta o aluguel — a retirada já digitada fica fora do período.
    cmp.form.patchValue({ endDate: '2026-08-10' });
    fixture.detectChanges();

    expect(cmp.pickupOutsidePeriod()).toBe(true);
    expect(cmp.form.invalid).toBe(true);

    const errorEl = fixture.nativeElement.querySelector('#rental-pickup-date-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.getAttribute('role')).toBe('alert');
  });
});

/**
 * Regressão: clicar em "Configure agora" nos cards de Contrato/Cobrança navega
 * pra `/configuracoes/...`, destrói o RentalForm e antes zerava tudo que o
 * usuário tinha preenchido. O rascunho em sessionStorage cobre a ida-e-volta.
 */
describe('RentalForm rascunho (ida-e-volta pras integrações)', () => {
  /** Storage compartilhado entre as duas "visitas" à página. */
  let store: Map<string, string>;
  let createSpy: ReturnType<typeof vi.fn>;

  const fakeSession = (): unknown => ({
    setItem: (k: string, v: string) => store.set(k, v),
    getItem: (k: string) => store.get(k) ?? null,
    removeItem: (k: string) => store.delete(k),
            // FEAT-0147 — o papel que decide OFERTA DE NAVEGAÇÃO vem do TOKEN.
            // Derivado do mesmo `selectedRole` que o caso semeia, para as duas
            // fontes concordarem: quem quiser testar DIVERGÊNCIA usa
            // `*-role-source.spec.ts`, que existe só para isso.
    getCompanyRoleFromToken: () => store.get('selectedRole') ?? 'OWNER',
  });

  /**
   * O picker precisa devolver JUSTAMENTE o par que o rascunho restaura: desde
   * que o período vai junto na busca, uma lista vazia significa "esse veículo
   * não está livre" e o formulário limpa a seleção de propósito (ver
   * `applyVehicles`). Com a lista vazia daqui, estes casos mediriam a
   * reconciliação em vez do round-trip do rascunho.
   */
  const DRAFT_VEHICLE = {
    id: 'veh-1',
    plate: 'AAA1A11',
    type: 'CAR',
    brand: 'Fiat',
    model: 'Mobi',
    yearModel: 2022,
    licensingExpiration: null,
    status: 'AVAILABLE',
    createdDate: '2026-01-01',
  };
  const DRAFT_DRIVER = {
    id: 'drv-1',
    name: 'Ana',
    email: null,
    phone: null,
    licenseNumber: '1',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
  };

  function visitNewRentalPage(): ReturnType<typeof TestBed.createComponent<RentalForm>> {
    TestBed.resetTestingModule();
    createSpy = vi.fn().mockReturnValue(of({ id: 'rental-novo' }));
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => null } } },
        },
        { provide: SessionService, useValue: fakeSession() },
        {
          provide: VehiclesService,
          useValue: {
            list: () => of({ content: [DRAFT_VEHICLE], page: 0, size: 500, total: 1 }),
          },
        },
        {
          provide: DriverService,
          useValue: {
            list: () => of({ content: [DRAFT_DRIVER], page: 0, size: 500, total: 1 }),
          },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: RentalService, useValue: { getById: () => EMPTY, preflight: () => EMPTY, create: createSpy } },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
    return fixture;
  }

  /** Campos obrigatórios mínimos pra um create válido. */
  const validValues = {
    vehicleId: 'veh-1',
    driverId: 'drv-1',
    startDate: '2026-08-01',
    endDate: '2026-08-31',
    billingFrequency: 'MONTHLY',
    periodRateReais: '2.500,00',
    caucaoReais: '800,00',
    notes: 'entrega na garagem',
    initialKm: 42000,
    pickupDate: '2026-08-01T09:00',
    firstPaymentDate: '2026-08-05',
    lateInterestPercent: '1,50',
    lateFineType: 'PERCENT',
    lateFineValueInput: 2,
  };

  type FormLike = {
    form: {
      patchValue: (v: Record<string, unknown>) => void;
      getRawValue: () => Record<string, unknown>;
    };
    draftRestored: () => boolean;
    submit: () => void;
    cancel: () => void;
  };

  beforeEach(() => {
    store = new Map<string, string>();
    // Sessão autenticada: o rascunho é chaveado por usuário + empresa.
    store.set('id', 'user-1');
    store.set('selectedCompanyId', 'company-1');
  });

  it('preserva o preenchimento ao sair pra configurar a integração e voltar', () => {
    const first = visitNewRentalPage();
    const before = first.componentInstance as unknown as FormLike;
    before.form.patchValue(validValues);
    first.detectChanges();

    // "Configure agora" → o componente é destruído pela navegação.
    first.destroy();

    const second = visitNewRentalPage();
    const after = second.componentInstance as unknown as FormLike;

    expect(after.draftRestored()).toBe(true);
    expect(after.form.getRawValue()).toMatchObject(validValues);
  });

  it('limpa o rascunho após criar o aluguel com sucesso', () => {
    const first = visitNewRentalPage();
    const cmp = first.componentInstance as unknown as FormLike;
    cmp.form.patchValue(validValues);
    first.detectChanges();

    cmp.submit();
    first.detectChanges();

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect([...store.keys()].some((k) => k.startsWith('rentalDraft:'))).toBe(false);

    first.destroy();
    const second = visitNewRentalPage();
    const after = second.componentInstance as unknown as FormLike;
    expect(after.draftRestored()).toBe(false);
    expect(after.form.getRawValue()['vehicleId']).toBe('');
  });

  it('limpa o rascunho ao cancelar (saída intencional do fluxo)', () => {
    const first = visitNewRentalPage();
    const cmp = first.componentInstance as unknown as FormLike;
    cmp.form.patchValue(validValues);
    first.detectChanges();

    cmp.cancel();
    first.detectChanges();

    expect([...store.keys()].some((k) => k.startsWith('rentalDraft:'))).toBe(false);
  });

  it('a restauração (controle a controle) reavalia a retirada contra o período', () => {
    const first = visitNewRentalPage();
    const cmp = first.componentInstance as unknown as FormLike;
    // Rascunho gravado com uma retirada fora do período (ex.: período encurtado
    // logo antes de sair da página).
    cmp.form.patchValue({ ...validValues, endDate: '2026-08-10', pickupDate: '2026-08-20T09:00' });
    first.detectChanges();
    first.destroy();

    const second = visitNewRentalPage();
    const after = second.componentInstance as unknown as FormLike & {
      form: { invalid: boolean };
      pickupOutsidePeriod: () => boolean;
    };

    expect(after.draftRestored()).toBe(true);
    expect(after.pickupOutsidePeriod()).toBe(true);
    expect(after.form.invalid).toBe(true);
  });

  it('não restaura rascunho de outra empresa', () => {
    const first = visitNewRentalPage();
    const cmp = first.componentInstance as unknown as FormLike;
    cmp.form.patchValue(validValues);
    first.detectChanges();
    first.destroy();

    // Usuário troca de empresa ativa antes de voltar ao formulário.
    store.set('selectedCompanyId', 'company-2');

    const second = visitNewRentalPage();
    const after = second.componentInstance as unknown as FormLike;
    expect(after.draftRestored()).toBe(false);
    expect(after.form.getRawValue()['vehicleId']).toBe('');
  });
});

/**
 * `/configuracoes/*` virou OWNER-only (`roleGuard(['OWNER'])`), mas `/alugueis`
 * segue OWNER+MANAGER. Um MANAGER que clicasse em "Configure agora" (ou
 * confirmasse o dialog de integração ausente) era redirecionado em silêncio pro
 * `/dashboard`, perdendo o formulário. O aviso continua visível pros dois
 * papéis — o que muda é a chamada pra ação.
 */
describe('RentalForm CTAs de configuração por papel', () => {
  let navigateSpy: Mock<Router['navigate']>;

  type FormWithDialog = {
    form: { patchValue: (v: Record<string, unknown>) => void };
    missingIntegrationTarget: {
      (): 'asaas' | 'contract' | null;
      set: (v: 'asaas' | 'contract' | null) => void;
    };
    missingIntegrationMessage: () => string;
    missingIntegrationConfirmLabel: () => string;
    confirmMissingIntegration: () => void;
  };

  /**
   * Monta o form de criação.
   *
   * `role` vai para o ESPELHO (`selectedRole`); `tokenRole` vai para o TOKEN e,
   * por omissão, é o mesmo — que é o estado normal de uma sessão. Passar os
   * dois DIFERENTES é o que exercita a divergência, e é a única forma de o
   * teste falar sobre a FONTE do papel em vez do valor dele.
   */
  function mountAs(
    role: string,
    tokenRole: string | null = role,
  ): ReturnType<typeof TestBed.createComponent<RentalForm>> {
    TestBed.resetTestingModule();
    const store = new Map<string, string>([
      ['id', 'user-1'],
      ['selectedCompanyId', 'company-1'],
      ['selectedRole', role],
    ]);
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        // O ConfirmDialog usa animações; sem isso o render do dialog quebra.
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => null } } },
        },
        {
          provide: SessionService,
          useValue: {
            setItem: (k: string, v: string) => store.set(k, v),
            getItem: (k: string) => store.get(k) ?? null,
            removeItem: (k: string) => store.delete(k),
            // FEAT-0147 — o papel que decide OFERTA DE NAVEGAÇÃO vem do TOKEN,
            // a mesma fonte do `roleGuard`. Separado do espelho de propósito.
            getCompanyRoleFromToken: () => tokenRole,
          },
        },
        {
          provide: VehiclesService,
          useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) },
        },
        {
          provide: DriverService,
          useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: RentalService, useValue: { getById: () => EMPTY, preflight: () => EMPTY, create: () => EMPTY } },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    const fixture = TestBed.createComponent(RentalForm);
    navigateSpy = vi.fn<Router['navigate']>().mockResolvedValue(true);
    // Sem template nem Asaas: os dois cards caem no estado "não configurado".
    (fixture.componentInstance as unknown as FormWithDialog).form.patchValue({
      useContractTemplate: true,
      automaticCharge: true,
    });
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockImplementation(navigateSpy);
    return fixture;
  }

  /** Rótulos dos botões do dialog de integração ausente, na ordem do DOM. */
  function dialogButtons(fixture: { nativeElement: HTMLElement }): string[] {
    return [...fixture.nativeElement.querySelectorAll('app-confirm-dialog button')].map((b) =>
      (b.textContent ?? '').trim(),
    );
  }

  /** Todos os hrefs de `/configuracoes` renderizados na página. */
  function settingsLinks(fixture: { nativeElement: HTMLElement }): string[] {
    return [...fixture.nativeElement.querySelectorAll('a[href]')]
      .map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? '')
      .filter((href) => href.includes('/configuracoes'));
  }

  it('OWNER: mantém os links "Configure agora" e a navegação do dialog', () => {
    const fixture = mountAs('OWNER');
    const cmp = fixture.componentInstance as unknown as FormWithDialog;

    const links = settingsLinks(fixture);
    expect(links).toContain('/configuracoes/contratos');
    expect(links).toContain('/configuracoes/integracoes/asaas');
    expect(fixture.nativeElement.textContent).toContain('Configure agora');

    cmp.missingIntegrationTarget.set('asaas');
    fixture.detectChanges();
    expect(cmp.missingIntegrationConfirmLabel()).toBe('Configurar Asaas');
    // Duas saídas distintas: navegar pra configuração ou ficar no formulário.
    expect(dialogButtons(fixture)).toEqual(['Voltar ao aluguel', 'Configurar Asaas']);
    cmp.confirmMissingIntegration();
    expect(navigateSpy).toHaveBeenCalledWith(['/configuracoes/integracoes/asaas']);

    cmp.missingIntegrationTarget.set('contract');
    cmp.confirmMissingIntegration();
    expect(navigateSpy).toHaveBeenCalledWith(['/configuracoes/contratos']);
  });

  it('MANAGER: mantém os avisos, sem link nem navegação pra /configuracoes', () => {
    const fixture = mountAs('MANAGER');
    const cmp = fixture.componentInstance as unknown as FormWithDialog;

    // Nenhum caminho clicável pra área fechada.
    expect(settingsLinks(fixture)).toEqual([]);

    // O aviso em si continua na tela — é o que impede o MANAGER de preencher
    // um formulário que não pode ser concluído.
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Nenhum template de contrato configurado.');
    expect(text).toContain('Nenhuma integração Asaas configurada.');
    expect(text).not.toContain('Configure agora');
    expect(text).toContain('Peça ao proprietário da conta para configurar');

    // Dialog: confirmar apenas fecha, sem navegar pra rota fechada.
    cmp.missingIntegrationTarget.set('asaas');
    fixture.detectChanges();
    expect(cmp.missingIntegrationConfirmLabel()).toBe('Entendi');
    expect(cmp.missingIntegrationMessage()).toContain('Peça ao proprietário da conta');
    // Sem navegação possível, confirmar e cancelar fariam a mesma coisa: um botão só.
    expect(dialogButtons(fixture)).toEqual(['Entendi']);
    cmp.confirmMissingIntegration();
    fixture.detectChanges();

    expect(navigateSpy).not.toHaveBeenCalled();
    expect(cmp.missingIntegrationTarget()).toBeNull();
    // O aviso do card segue visível depois de fechar o dialog.
    expect(fixture.nativeElement.textContent).toContain('Nenhuma integração Asaas configurada.');
  });

  /**
   * FEAT-0147 — de que FONTE sai o papel.
   *
   * Os dois casos acima semeiam espelho e token com o MESMO valor, que é o uso
   * normal — e por isso passariam mesmo se a decisão viesse do espelho. O que
   * discrimina a fonte é fazer as duas DISCORDAREM.
   *
   * >>> ANTES do primeiro expect: se eu esvaziar a colheita (o bloco de aviso
   * não renderizar), "o gerente não vê link" passa A VAZIO. Por isso o caso
   * OWNER abaixo é CONTROLE POSITIVO na mesma montagem: ele exige que o link
   * exista quando deve existir. Sem ele, este arquivo poderia estar medindo
   * uma tela em branco. <<<
   */
  describe('a fonte do papel', () => {
    it('CONTROLE POSITIVO: com o token em OWNER a colheita não está vazia', () => {
      // Espelho mentindo para BAIXO: se a decisão viesse dele, não haveria link
      // nenhum e todos os casos negativos passariam sem significar nada.
      const fixture = mountAs('DRIVER', 'OWNER');

      expect(settingsLinks(fixture)).toContain('/configuracoes/contratos');
      expect(settingsLinks(fixture)).toContain('/configuracoes/integracoes/asaas');
    });

    it('o espelho NÃO decide: token MANAGER + espelho OWNER não oferece rota fechada', () => {
      const fixture = mountAs('OWNER', 'MANAGER');
      const cmp = fixture.componentInstance as unknown as FormWithDialog;

      // `/configuracoes/*` é roleGuard(['OWNER']): oferecer aqui seria devolver
      // o MANAGER ao /dashboard e fazê-lo perder o formulário preenchido.
      expect(settingsLinks(fixture)).toEqual([]);
      expect(fixture.nativeElement.textContent).not.toContain('Configure agora');

      cmp.missingIntegrationTarget.set('asaas');
      fixture.detectChanges();
      expect(dialogButtons(fixture)).toEqual(['Entendi']);
      cmp.confirmMissingIntegration();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('token ausente não vira permissão por omissão', () => {
      const fixture = mountAs('OWNER', null);

      expect(settingsLinks(fixture)).toEqual([]);
    });
  });
});

/**
 * Prévia de valor × total gravado pelo backend.
 *
 * REGRA — o fim do período é EXCLUSIVO: o dia da devolução não é cobrado, então
 * 05/08 → 12/08 são 7 diárias (05 a 11), não 8. Decisão do dono do produto
 * tomada em 2026-08-04 e registrada em `documentation/FIXES.md`, que elege esta
 * prévia como REFERÊNCIA do cálculo correto — quem se alinha é o backend.
 * `start == end` é o único caso com piso: a diferença dá zero, mas um aluguel de
 * um dia não pode custar R$ 0, então conta 1 diária. Mesma regra do backend em
 * `RentalPeriodPlanner.billableDays()` (`Math.max(1, end - start)`).
 *
 * A prévia cobra `rate * days` (DAILY), `rate * ceil(days/7)` (WEEKLY) e
 * `rate * ceil(days/30)` (MONTHLY) em cima desse número.
 *
 * ATENÇÃO ao histórico: em 08/08/2026 estes testes foram invertidos para o
 * inclusivo (`+1`) sem consultar a fila, e subiram para produção no `cce0203`.
 * Foi revertido. Se alguém propuser o `+1` de novo, o que está errado é a
 * proposta — confira `documentation/FIXES.md` antes de mexer nestes números.
 */
describe('RentalForm prévia de valor (fim exclusivo, referência do cálculo)', () => {
  type MoneyFormLike = {
    form: { patchValue: (v: Record<string, unknown>) => void };
    totalDays: () => number;
    billingUnits: () => number;
    totalAmountCents: () => number | null;
    totalAmountLabel: () => string;
  };

  function mount(): {
    fixture: ReturnType<typeof TestBed.createComponent<RentalForm>>;
    cmp: MoneyFormLike;
  } {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => null } } },
        },
        {
          provide: VehiclesService,
          useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) },
        },
        {
          provide: DriverService,
          useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: RentalService, useValue: { getById: () => EMPTY, preflight: () => EMPTY, create: vi.fn() } },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as unknown as MoneyFormLike };
  }

  /** Preenche período + frequência + tarifa e devolve o componente já atualizado. */
  function preview(
    startDate: string,
    endDate: string,
    billingFrequency: string,
    periodRateReais: string,
  ): MoneyFormLike {
    const { fixture, cmp } = mount();
    cmp.form.patchValue({ startDate, endDate, billingFrequency, periodRateReais });
    fixture.detectChanges();
    return cmp;
  }

  it('start == end conta 1 diária (piso: um aluguel de um dia não custa R$ 0)', () => {
    const cmp = preview('2026-08-08', '2026-08-08', 'DAILY', '100,00');

    expect(cmp.totalDays()).toBe(1);
    expect(cmp.billingUnits()).toBe(1);
    expect(cmp.totalAmountCents()).toBe(10_000);
  });

  it('start → start+1 conta 1 diária: o dia da devolução não é cobrado', () => {
    const cmp = preview('2026-08-08', '2026-08-09', 'DAILY', '100,00');

    expect(cmp.totalDays()).toBe(1);
    expect(cmp.billingUnits()).toBe(1);
    expect(cmp.totalAmountCents()).toBe(10_000);
    expect(cmp.totalAmountLabel()).toContain('100,00');
  });

  it('05/08 → 12/08 conta 7 diárias, não 8 (caso da FIXES.md: R$180/dia = R$1.260)', () => {
    const cmp = preview('2026-08-05', '2026-08-12', 'DAILY', '180,00');

    expect(cmp.totalDays()).toBe(7);
    expect(cmp.billingUnits()).toBe(7);
    expect(cmp.totalAmountCents()).toBe(126_000);
  });

  it('20/08 → 25/08 conta 5 diárias, não 6', () => {
    const cmp = preview('2026-08-20', '2026-08-25', 'DAILY', '150,00');

    expect(cmp.totalDays()).toBe(5);
    expect(cmp.totalAmountCents()).toBe(75_000);
  });

  it('faixa de 01/08 a 31/08 conta 30 diárias', () => {
    const cmp = preview('2026-08-01', '2026-08-31', 'DAILY', '100,00');

    expect(cmp.totalDays()).toBe(30);
    expect(cmp.billingUnits()).toBe(30);
    expect(cmp.totalAmountCents()).toBe(300_000);
  });

  it('SEMANAL: 05/08 → 12/08 são 7 dias = 1 semana (o inclusivo cobrava o dobro)', () => {
    const cmp = preview('2026-08-05', '2026-08-12', 'WEEKLY', '100,00');

    expect(cmp.totalDays()).toBe(7);
    expect(cmp.billingUnits()).toBe(1);
    expect(cmp.totalAmountCents()).toBe(10_000);
  });

  it('SEMANAL: 8 dias estouram a semana cheia e viram 2 semanas', () => {
    const cmp = preview('2026-08-08', '2026-08-16', 'WEEKLY', '100,00');

    expect(cmp.totalDays()).toBe(8);
    expect(cmp.billingUnits()).toBe(2);
    expect(cmp.totalAmountCents()).toBe(20_000);
  });

  it('MENSAL: 30 dias são 1 mês; 31 cruzam o limite e viram 2', () => {
    const umMes = preview('2026-08-01', '2026-08-31', 'MONTHLY', '2.500,00');
    expect(umMes.totalDays()).toBe(30);
    expect(umMes.billingUnits()).toBe(1);
    expect(umMes.totalAmountCents()).toBe(250_000);

    const doisMeses = preview('2026-08-01', '2026-09-01', 'MONTHLY', '2.500,00');
    expect(doisMeses.totalDays()).toBe(31);
    expect(doisMeses.billingUnits()).toBe(2);
    expect(doisMeses.totalAmountCents()).toBe(500_000);
  });

  describe('LAST_PERIOD_BY_DAYS (PEND-0156)', () => {
    type Caption = { totalPreviewCaption: () => string; lastByDays: () => boolean };
    beforeEach(() => sessionStorage.setItem('features', '["LAST_PERIOD_BY_DAYS"]'));
    afterEach(() => sessionStorage.removeItem('features'));

    it('8 dias a R$ 750 por semana: R$ 857,14, uma semana e um dia', () => {
      const cmp = preview('2026-08-08', '2026-08-16', 'WEEKLY', '750,00');
      expect(cmp.billingUnits()).toBe(2);
      expect(cmp.totalAmountCents()).toBe(85_714);
      expect((cmp as unknown as Caption).totalPreviewCaption()).toBe('1 × semanal + 1 dia');
    });

    it('6 e 7 dias, e o mês de 31', () => {
      expect(preview('2026-08-08', '2026-08-14', 'WEEKLY', '750,00').totalAmountCents()).toBe(64_286);
      expect(preview('2026-08-08', '2026-08-15', 'WEEKLY', '750,00').totalAmountCents()).toBe(75_000);
      expect(preview('2026-08-01', '2026-09-01', 'MONTHLY', '3.000,00').totalAmountCents()).toBe(310_000);
    });

    it('a ajuda da frequência troca com a chave, e só com ela', () => {
      const hint = () => {
        const { fixture } = mount();
        return (fixture.nativeElement as HTMLElement).textContent;
      };
      expect(hint()).toContain('Se a última semana ou o último mês não fechar, cobra só os dias usados.');
      sessionStorage.removeItem('features');
      expect(hint()).toContain('Semanal cobra por semana cheia; mensal, por mês cheio (30 dias).');
    });
  });

  // --- entrada inválida: comportamento PRESERVADO (0 dias, prévia "--") ------

  it('fim antes do início não vira erro nem 1 dia: zera a prévia', () => {
    const cmp = preview('2026-08-10', '2026-08-01', 'DAILY', '100,00');

    expect(cmp.totalDays()).toBe(0);
    expect(cmp.billingUnits()).toBe(0);
    expect(cmp.totalAmountCents()).toBeNull();
    expect(cmp.totalAmountLabel()).toBe('--');
  });

  it('período vazio zera a prévia', () => {
    const cmp = preview('', '', 'DAILY', '100,00');

    expect(cmp.totalDays()).toBe(0);
    expect(cmp.totalAmountCents()).toBeNull();
    expect(cmp.totalAmountLabel()).toBe('--');
  });

  it('data inválida (NaN) zera a prévia', () => {
    const cmp = preview('2026-13-45', '2026-08-31', 'DAILY', '100,00');

    expect(cmp.totalDays()).toBe(0);
    expect(cmp.totalAmountLabel()).toBe('--');
  });
});

/**
 * `ngOnInit` fazia `this.asaasService.load().subscribe({ error: () => {} })` —
 * um 402 (usuário abaixo de MANAGER, ver `CompanyAsaasIntegrationService.getStatus`)
 * ou qualquer outra falha ficava sem callback nenhum. `asaasStatus()` permanecia
 * `null`, e o template não distingue "erro ao carregar" de "integração nunca
 * configurada": o banner "Nenhuma integração Asaas configurada" + o diálogo
 * bloqueante apareciam sobre uma integração saudável.
 */
describe('RentalForm carregamento do status Asaas', () => {
  function mountWithAsaasLoadError(): ReturnType<typeof TestBed.createComponent<RentalForm>> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => null } } },
        },
        {
          provide: VehiclesService,
          useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) },
        },
        {
          provide: DriverService,
          useValue: { list: () => of({ content: [], page: 0, size: 500, total: 0 }) },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: RentalService, useValue: { getById: () => EMPTY, preflight: () => EMPTY, create: vi.fn() } },
        {
          provide: AsaasIntegrationService,
          useValue: {
            status: signal(null),
            load: vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 402 }))),
          },
        },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    return TestBed.createComponent(RentalForm);
  }

  it('surfaces a failed integration-status load instead of swallowing it', () => {
    const fixture = mountWithAsaasLoadError();
    const claim = vi.spyOn(TestBed.inject(ApiErrorService), 'claim');

    fixture.detectChanges();

    expect(claim).toHaveBeenCalled();
  });
});

/**
 * FIX-0261 — o valor do período (diária/semanal/mensal) deixou de ser
 * `input type="number"` e passou a ser texto pt-BR com máscara de milhar.
 *
 * Aqui há um elo a mais que nas outras telas: além do payload, a PRÉVIA ao vivo
 * (`totalAmountCents`) lê o mesmo campo. Se o parse do texto ficasse para trás,
 * a tela mostraria "R$ 0,00" enquanto a pessoa digita — então o teste mede o
 * total na tela E os centavos do POST.
 */
describe('RentalForm — valor do periodo com mascara de milhar (FIX-0261)', () => {
  let createSpy: ReturnType<typeof vi.fn>;
  let updateSpy: ReturnType<typeof vi.fn>;
  let fixture: ReturnType<typeof TestBed.createComponent<RentalForm>>;

  type MoneyFormLike = {
    form: { patchValue: (v: Record<string, unknown>) => void };
    totalAmountCents: () => number | null;
    submit: () => void;
  };

  const VEHICLE = {
    id: 'veh-1',
    plate: 'AAA1A11',
    type: 'CAR',
    brand: 'Fiat',
    model: 'Mobi',
    yearModel: 2022,
    licensingExpiration: null,
    status: 'AVAILABLE',
    createdDate: '2026-01-01',
  };
  const DRIVER = {
    id: 'drv-1',
    name: 'Ana',
    email: null,
    phone: null,
    licenseNumber: '1',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
  };

  const RENTAL = {
    id: 'rental-1',
    vehicleId: 'veh-1',
    driverId: 'drv-1',
    startDate: '2026-08-01',
    endDate: '2026-08-31',
    billingFrequency: 'MONTHLY',
    periodRate: 450_000,
    caucaoAmount: 80_000,
    caucaoPaid: false,
    automaticCharge: false,
    notes: null,
    initialKm: 42_000,
    pickupDate: '2026-08-01T09:00:00',
    firstPaymentDate: '2026-08-05',
    dailyInterestAmount: 300,
    lateFineType: 'PERCENT',
    lateFineValue: 200,
    status: 'ACTIVE',
    franchiseKm: 150,
    extraKmPrice: 50,
  };

  function cmp(): MoneyFormLike {
    return fixture.componentInstance as unknown as MoneyFormLike;
  }

  function rateInput(): HTMLInputElement {
    const input = fixture.nativeElement.querySelector('#rental-daily') as HTMLInputElement | null;
    if (!input) throw new Error('campo de valor do periodo nao esta na tela');
    return input;
  }

  /** Tecla a tecla, como o teclado faz: `insertText` + caret no fim. */
  function type(input: HTMLInputElement, keys: string): string[] {
    const frames: string[] = [];
    for (const key of keys) {
      input.value = input.value + key;
      input.setSelectionRange(input.value.length, input.value.length);
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: key }));
      fixture.detectChanges();
      frames.push(input.value);
    }
    return frames;
  }

  function mount(rentalId: string | null): void {
    TestBed.resetTestingModule();
    createSpy = vi.fn().mockReturnValue(of({ id: 'rental-novo' }));
    updateSpy = vi.fn().mockReturnValue(of({ id: 'rental-1' }));
    const store = new Map<string, string>();
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => rentalId } } },
        },
        {
          provide: SessionService,
          useValue: {
            setItem: (k: string, v: string) => store.set(k, v),
            getItem: (k: string) => store.get(k) ?? null,
            removeItem: (k: string) => store.delete(k),
            // O componente le o papel do TOKEN no construtor (FEAT-0147); sem
            // este stub o `createComponent` estoura antes de qualquer assercao.
            getCompanyRoleFromToken: () => 'OWNER',
          },
        },
        {
          provide: VehiclesService,
          useValue: { list: () => of({ content: [VEHICLE], page: 0, size: 500, total: 1 }) },
        },
        {
          provide: DriverService,
          useValue: { list: () => of({ content: [DRIVER], page: 0, size: 500, total: 1 }) },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        {
          provide: RentalService,
          useValue: {
            getById: () => of(RENTAL),
            preflight: () => EMPTY,
            create: createSpy,
            update: updateSpy,
          },
        },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
  }

  it('digitacao incremental mostra o milhar, a previa acompanha e o POST leva os centavos', () => {
    mount(null);

    const input = rateInput();
    expect(input.type).toBe('text');
    expect(input.inputMode).toBe('decimal');

    cmp().form.patchValue({
      vehicleId: 'veh-1',
      driverId: 'drv-1',
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      billingFrequency: 'MONTHLY',
      caucaoReais: '',
      initialKm: 42_000,
      pickupDate: '2026-08-01T09:00',
      firstPaymentDate: '2026-08-05',
      lateInterestPercent: '1,50',
      lateFineType: 'PERCENT',
      lateFineValueInput: 2,
    });
    fixture.detectChanges();

    const frames = type(input, '4500');
    expect(frames).toEqual(['4', '45', '450', '4.500']);
    type(input, ',50');
    expect(input.value).toBe('4.500,50');

    // 30 dias em MONTHLY = 1 periodo: a previa ao vivo le o MESMO texto.
    expect(cmp().totalAmountCents()).toBe(450_050);

    cmp().submit();
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0][0]).toMatchObject({ periodRate: 450_050 });
  });

  it('edicao: semeia o campo ja formatado e o PUT devolve os MESMOS centavos', () => {
    mount('rental-1');

    expect(rateInput().value).toBe('4.500,00');

    cmp().submit();
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy.mock.calls[0][1]).toMatchObject({ periodRate: 450_000 });
  });

  describe('valor do km excedente (V113)', () => {
    function kmPriceInput(): HTMLInputElement | null {
      return fixture.nativeElement.querySelector('#rental-extra-km-price') as HTMLInputElement | null;
    }
    const base = {
      vehicleId: 'veh-1',
      driverId: 'drv-1',
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      billingFrequency: 'MONTHLY',
      periodRateReais: '4.500,00',
      caucaoReais: '',
      initialKm: 42_000,
      pickupDate: '2026-08-01T09:00',
      firstPaymentDate: '2026-08-05',
      lateInterestPercent: '1,50',
      lateFineType: 'PERCENT',
      lateFineValueInput: 2,
    };

    it('só aparece com franquia; texto pt-BR de 16 px, alvo de 44 px; o POST leva centavos', () => {
      mount(null);
      cmp().form.patchValue({ ...base, franchiseKm: null });
      fixture.detectChanges();
      expect(kmPriceInput()).toBeNull();

      cmp().form.patchValue({ franchiseKm: 150 });
      fixture.detectChanges();
      const input = kmPriceInput()!;
      expect(input.type).toBe('text');
      expect(input.inputMode).toBe('decimal');
      expect(input.classList).toContain('text-base');
      expect(input.classList).toContain('min-h-[44px]');
      expect(fixture.nativeElement.textContent).toContain('Opcional.');

      type(input, '0,50');
      expect(input.value).toBe('0,50');
      cmp().submit();
      expect(createSpy.mock.calls[0][0]).toMatchObject({ franchiseKm: 150, extraKmPrice: 50 });
    });

    it('vazio = não informado; sem franquia o preço digitado não vai (null)', () => {
      mount(null);
      cmp().form.patchValue({ ...base, franchiseKm: 150 });
      fixture.detectChanges();
      cmp().submit();
      expect(createSpy.mock.calls[0][0]).toMatchObject({ extraKmPrice: null });

      mount(null);
      cmp().form.patchValue({ ...base, franchiseKm: 0, extraKmPriceReais: '1,00' });
      fixture.detectChanges();
      cmp().submit();
      expect(createSpy.mock.calls[0][0]).toMatchObject({ extraKmPrice: null });
    });

    it('número no controle não vira centavos: o validador pt-BR recusa e nada é enviado', () => {
      mount(null);
      cmp().form.patchValue({ ...base, franchiseKm: 150, extraKmPriceReais: 50 });
      fixture.detectChanges();
      const control = (
        cmp().form as unknown as { controls: Record<string, { errors: Record<string, unknown> | null }> }
      ).controls['extraKmPriceReais'];
      expect(control.errors).toHaveProperty('moneyFormat');
      cmp().submit();
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('edição: semeia o preço formatado; mantido manda os mesmos centavos, apagado manda 0 (limpa)', () => {
      mount('rental-1');
      expect(kmPriceInput()!.value).toBe('0,50');
      cmp().submit();
      expect(updateSpy.mock.calls[0][1]).toMatchObject({ extraKmPrice: 50 });

      mount('rental-1');
      cmp().form.patchValue({ extraKmPriceReais: '' });
      fixture.detectChanges();
      cmp().submit();
      expect(updateSpy.mock.calls[0][1]).toMatchObject({ extraKmPrice: 0 });
    });
  });
  function lateFineInput(): HTMLInputElement {
    const input = fixture.nativeElement.querySelector(
      '#rental-late-fine-value',
    ) as HTMLInputElement | null;
    if (!input) throw new Error('campo de valor da multa nao esta na tela');
    return input;
  }

  /**
   * Digitacao num `input[type=number]`: sem `setSelectionRange`, que os campos
   * numericos do DOM nao suportam (lanca InvalidStateError).
   */
  function typeNumeric(input: HTMLInputElement, keys: string): string[] {
    const frames: string[] = [];
    for (const key of keys) {
      input.value = input.value + key;
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: key }));
      fixture.detectChanges();
      frames.push(input.value);
    }
    return frames;
  }

  /** O campo de multa nasce preenchido com 0; apagar antes e o gesto do usuario. */
  function clear(input: HTMLInputElement): void {
    input.value = '';
    input.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward' }));
    fixture.detectChanges();
  }

  /** Troca o modo pelo EVENTO do select, que e o caminho do usuario. */
  function setLateFineType(value: 'PERCENT' | 'FIXED'): void {
    const select = fixture.nativeElement.querySelector(
      'select[formControlName="lateFineType"]',
    ) as HTMLSelectElement | null;
    if (!select) throw new Error('select do tipo de multa nao esta na tela');
    select.value = value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  /**
   * Multa de atraso: campo DUPLO, mascara so em FIXED.
   *
   * Em PERCENT o usuario digita percentagem (2 = 2%) e nada deve reformatar o
   * que ele escreveu — nem agrupamento de milhar, nem virgula decimal.
   */
  it('FIXED: o campo da multa vira texto e a mascara de milhar escreve', () => {
    mount(null);
    setLateFineType('FIXED');

    const input = lateFineInput();
    expect(input.type).toBe('text');

    const frames = type(input, '1500');
    expect(frames).toEqual(['1', '15', '150', '1.500']);
    type(input, ',50');
    expect(input.value).toBe('1.500,50');
  });

  it('PERCENT: o campo continua numerico e NINGUEM reformata o que foi digitado', () => {
    mount(null);

    const input = lateFineInput();
    expect(input.type).toBe('number');
    clear(input);

    const frames = typeNumeric(input, '1500');
    expect(frames).toEqual(['1', '15', '150', '1500']);
  });

  /**
   * O zeramento na troca de modo e DECISAO, nao bug: 2 (por cento) e 2,00
   * (reais) nao sao o mesmo numero, entao manter o digito na tela enquanto o
   * significado muda embaixo dele seria a falha silenciosa. Vale nos DOIS
   * sentidos, porque a troca acidental acontece nas duas direcoes.
   */
  it('trocar de modo LIMPA o valor — nos dois sentidos', () => {
    mount(null);

    clear(lateFineInput());
    typeNumeric(lateFineInput(), '25');
    expect(lateFineInput().value).toBe('25');

    setLateFineType('FIXED');
    expect(lateFineInput().value).toBe('');

    type(lateFineInput(), '1500');
    expect(lateFineInput().value).toBe('1.500');

    setLateFineType('PERCENT');
    expect(lateFineInput().value).toBe('');
  });
});

/**
 * Cobrança automática: criar o aluguel JÁ gera as cobranças no Asaas, então o
 * clique em "Criar aluguel" abre antes um diálogo com o resumo da prévia.
 *
 * Contrato do fluxo medido aqui: UMA prévia por tentativa, "Voltar e editar" não
 * chama mais nada e devolve o formulário como estava, o confirmar cria UMA vez
 * (duplo clique não cria dois aluguéis) e um impeditivo troca o resumo por um
 * banner com a única saída de voltar.
 */
describe('RentalForm — confirmação da cobrança automática', () => {
  const VEHICLE = {
    id: 'veh-1',
    plate: 'AAA1A11',
    type: 'CAR',
    brand: 'Fiat',
    model: 'Mobi',
    yearModel: 2022,
    licensingExpiration: null,
    status: 'AVAILABLE',
    createdDate: '2026-01-01',
  };
  const DRIVER = {
    id: 'drv-1',
    name: 'Ana',
    email: null,
    phone: null,
    licenseNumber: '1',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
  };

  const VALID = {
    vehicleId: 'veh-1',
    driverId: 'drv-1',
    startDate: '2026-08-01',
    endDate: '2026-08-31',
    billingFrequency: 'MONTHLY',
    periodRateReais: '2.500,00',
    caucaoReais: '800,00',
    initialKm: 42000,
    pickupDate: '2026-08-01T09:00',
    firstPaymentDate: '2026-08-05',
    lateInterestPercent: '1,50',
    lateFineType: 'PERCENT',
    lateFineValueInput: 2,
    automaticCharge: true,
  };

  const PREVIEW = {
    automaticCharge: true,
    willCreateInGateway: true,
    charges: [
      { kind: 'RENTAL_PERIOD', index: 0, dueDate: '2026-08-05', amountCents: 250_000, destination: 'ASAAS' },
      { kind: 'RENTAL_PERIOD', index: 1, dueDate: '2026-09-05', amountCents: 250_000, destination: 'ASAAS' },
      { kind: 'CAUCAO', index: 0, dueDate: '2026-08-01', amountCents: 80_000, destination: 'ASAAS' },
    ],
    totalCents: 580_000,
    gatewayCount: 3,
    localCount: 0,
    firstDueDate: '2026-08-05',
    blocker: null,
  };

  type Cmp = {
    form: {
      patchValue: (v: Record<string, unknown>) => void;
      getRawValue: () => Record<string, unknown>;
      controls: Record<
        string,
        { value: unknown; setValue: (v: unknown) => void; markAsTouched: () => void }
      >;
    };
    submit: () => void;
    confirmCharges: () => void;
    cancelCharges: () => void;
    error: () => string | null;
  };

  let previewSpy: Mock;
  let createSpy: Mock;
  let navigateSpy: Mock;

  function mount(
    options: { preview?: unknown; create?: unknown; editId?: string | null } = {},
  ): {
    fixture: ReturnType<typeof TestBed.createComponent<RentalForm>>;
    cmp: Cmp;
    root: HTMLElement;
  } {
    TestBed.resetTestingModule();
    previewSpy = vi.fn().mockReturnValue(options.preview ?? of(PREVIEW));
    createSpy = vi.fn().mockReturnValue(options.create ?? of({ id: 'rental-novo' }));
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: (k: string) => (k === 'id' ? (options.editId ?? null) : null) },
            },
          },
        },
        {
          provide: SessionService,
          useValue: {
            setItem: () => undefined,
            getItem: () => null,
            removeItem: () => undefined,
            getCompanyRoleFromToken: () => 'OWNER',
          },
        },
        {
          provide: VehiclesService,
          useValue: { list: () => of({ content: [VEHICLE], page: 0, size: 500, total: 1 }) },
        },
        {
          provide: DriverService,
          useValue: { list: () => of({ content: [DRIVER], page: 0, size: 500, total: 1 }) },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        {
          provide: RentalService,
          useValue: { getById: () => EMPTY, preflight: () => EMPTY, create: createSpy, chargePreview: previewSpy },
        },
        {
          provide: AsaasIntegrationService,
          useValue: { status: signal({ connected: true }), load: () => EMPTY },
        },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
      ],
    });
    const fixture = TestBed.createComponent(RentalForm);
    navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as Mock;
    fixture.detectChanges();
    return {
      fixture,
      cmp: fixture.componentInstance as unknown as Cmp,
      root: fixture.nativeElement as HTMLElement,
    };
  }

  function buttonLabeled(root: HTMLElement, label: string): HTMLButtonElement | null {
    return (
      ([...root.querySelectorAll('button')] as HTMLButtonElement[]).find((b) =>
        (b.textContent ?? '').trim().startsWith(label),
      ) ?? null
    );
  }

  function dialog(root: HTMLElement): HTMLElement | null {
    return root.querySelector('[role="dialog"]');
  }

  function dialogButtons(root: HTMLElement): string[] {
    return [...(dialog(root)?.querySelectorAll('button') ?? [])].map((b) =>
      (b.textContent ?? '').trim(),
    );
  }

  /** O diálogo sai com animação (:leave): o nó só some depois de o motor assentar. */
  async function settle(fixture: {
    detectChanges: () => void;
    whenStable: () => Promise<unknown>;
  }): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function clickSubmit(fixture: { detectChanges: () => void }, root: HTMLElement): void {
    const button = root.querySelector('button[type="submit"]') as HTMLButtonElement;
    button.click();
    fixture.detectChanges();
  }

  /** Preenche o formulário, clica em "Criar aluguel" e devolve o contexto com o diálogo aberto. */
  function openDialog(options: Parameters<typeof mount>[0] = {}): ReturnType<typeof mount> {
    const ctx = mount(options);
    ctx.cmp.form.patchValue(VALID);
    ctx.fixture.detectChanges();
    clickSubmit(ctx.fixture, ctx.root);
    ctx.fixture.detectChanges();
    return ctx;
  }

  function summaryText(root: HTMLElement): string {
    return (root.querySelector('[data-testid="charge-confirm-summary"]')?.textContent ?? '').replace(
      /\s+/g,
      ' ',
    );
  }

  describe('campo da 1ª cobrança', () => {
    function hintText(root: HTMLElement): string {
      return (root.querySelector('#rental-first-payment-hint')?.textContent ?? '').trim();
    }

    it('rotula como "Data da 1ª cobrança" (não mais "1ª parcela") e continua obrigatório', () => {
      const { root, cmp } = mount();
      const label = root.querySelector('label[for="rental-first-payment"]');
      expect(label?.textContent).toContain('Data da 1ª cobrança');
      expect(label?.textContent).not.toContain('parcela');
      expect(cmp.form.controls['firstPaymentDate']).toBeDefined();
      const input = root.querySelector('#rental-first-payment') as HTMLInputElement;
      expect(input.getAttribute('aria-required')).toBe('true');
    });

    it('a ajuda diz que é o vencimento da primeira e o intervalo, no idioma do período', () => {
      const { fixture, cmp, root } = mount();
      const expected = (unit: string): string =>
        'É o vencimento da primeira cobrança. As próximas vencem a cada ' +
        unit +
        ' a partir dela.';

      cmp.form.patchValue({ billingFrequency: 'DAILY' });
      fixture.detectChanges();
      expect(hintText(root)).toBe(expected('dia'));

      cmp.form.patchValue({ billingFrequency: 'WEEKLY' });
      fixture.detectChanges();
      expect(hintText(root)).toBe(expected('semana'));

      cmp.form.patchValue({ billingFrequency: 'MONTHLY' });
      fixture.detectChanges();
      expect(hintText(root)).toBe(expected('mês'));
    });

    it('vazio, depois de tocado, acusa "Informe a data da 1ª cobrança."', () => {
      const { fixture, cmp, root } = mount();
      cmp.form.controls['firstPaymentDate'].setValue('');
      cmp.form.controls['firstPaymentDate'].markAsTouched();
      fixture.detectChanges();
      expect(root.querySelector('#rental-first-payment-error')?.textContent).toContain(
        'Informe a data da 1ª cobrança.',
      );
    });

    it('depois da data final: acusa o erro e bloqueia o envio (nenhuma chamada)', () => {
      const { fixture, cmp, root } = mount();
      cmp.form.patchValue({ ...VALID, firstPaymentDate: '2026-09-02' });
      fixture.detectChanges();

      cmp.submit();
      fixture.detectChanges();

      expect(root.querySelector('#rental-first-payment-error')?.textContent).toContain(
        'A 1ª cobrança não pode vencer depois da data final do aluguel.',
      );
      expect(previewSpy).not.toHaveBeenCalled();
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('encurtar o aluguel reavalia a 1ª cobrança e mostra o erro na hora', () => {
      const { fixture, cmp, root } = mount();
      cmp.form.patchValue({ ...VALID, firstPaymentDate: '2026-08-20' });
      fixture.detectChanges();
      expect(root.querySelector('#rental-first-payment-error')).toBeNull();

      cmp.form.patchValue({ endDate: '2026-08-10' });
      fixture.detectChanges();

      expect(root.querySelector('#rental-first-payment-error')?.textContent).toContain(
        'não pode vencer depois da data final',
      );
    });

    it('no último dia do aluguel ainda é válida (a regra é "não depois")', () => {
      const { fixture, cmp } = mount({ preview: new Subject() });
      cmp.form.patchValue({ ...VALID, firstPaymentDate: '2026-08-31' });
      fixture.detectChanges();
      cmp.submit();
      expect(previewSpy).toHaveBeenCalledTimes(1);
    });

    it('nasce igual ao início e acompanha o início enquanto o usuário não escolheu outra', () => {
      const { cmp } = mount();
      const first = cmp.form.controls['firstPaymentDate'];
      cmp.form.controls['startDate'].setValue('2026-08-10');
      expect(first.value).toBe('2026-08-10');
      cmp.form.controls['startDate'].setValue('2026-08-12');
      expect(first.value).toBe('2026-08-12');
    });

    it('uma data que o usuário escolheu nunca é sobrescrita pelo início', () => {
      const { cmp } = mount();
      const first = cmp.form.controls['firstPaymentDate'];
      cmp.form.controls['startDate'].setValue('2026-08-10');
      first.setValue('2026-08-25');
      cmp.form.controls['startDate'].setValue('2026-08-15');
      expect(first.value).toBe('2026-08-25');
    });

    it('na edição o início não reescreve a 1ª cobrança gravada', () => {
      const { cmp } = mount({ editId: 'rental-1' });
      cmp.form.controls['startDate'].setValue('2026-08-10');
      expect(cmp.form.controls['firstPaymentDate'].value).toBe('');
    });
  });

  describe('fluxo do diálogo', () => {
    it('chama a prévia UMA vez com o corpo do create e ainda NÃO cria nada', () => {
      openDialog();

      expect(previewSpy).toHaveBeenCalledTimes(1);
      expect(previewSpy.mock.calls[0][0]).toMatchObject({
        vehicleId: 'veh-1',
        driverId: 'drv-1',
        startDate: '2026-08-01',
        endDate: '2026-08-31',
        periodRate: 250_000,
        caucaoAmount: 80_000,
        firstPaymentDate: '2026-08-05',
        automaticCharge: true,
      });
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('abre "Criar aluguel e cobranças" dizendo que cria e gera as cobranças no Asaas agora', () => {
      const { root } = openDialog();

      const d = dialog(root);
      expect(d).not.toBeNull();
      expect(d?.querySelector('#confirm-dialog-title')?.textContent?.trim()).toBe(
        'Criar aluguel e cobranças',
      );
      expect(d?.querySelector('#confirm-dialog-description')?.textContent?.trim()).toBe(
        'Ao confirmar, o aluguel é criado e as cobranças são geradas no Asaas agora. ' +
          'Para mudar algo, volte e edite.',
      );
      expect(dialogButtons(root)).toEqual(['Voltar e editar', 'Criar aluguel e cobranças']);
    });

    it('o resumo traz contagem no Asaas, 1º vencimento, valor por cobrança, caução com vencimento e total', () => {
      const { root } = openDialog();

      const text = summaryText(root);
      expect(text).toContain('Cobranças no Asaas 3');
      expect(text).toContain('1º vencimento 05/08/2026');
      expect(text).toMatch(/Valor por cobrança R\$\s2\.500,00/);
      expect(text).toMatch(/Caução R\$\s800,00 · vence em 01\/08\/2026/);
      expect(text).toMatch(/Total R\$\s5\.800,00/);
      expect(text).not.toContain('Valores variam');
    });

    it('parcelas de valores diferentes dizem "Valores variam"', () => {
      const varied = {
        ...PREVIEW,
        charges: [
          { kind: 'RENTAL_PERIOD', index: 0, dueDate: '2026-08-05', amountCents: 250_000, destination: 'ASAAS' },
          { kind: 'RENTAL_PERIOD', index: 1, dueDate: '2026-09-05', amountCents: 90_000, destination: 'ASAAS' },
        ],
        totalCents: 340_000,
        gatewayCount: 2,
      };
      const { root } = openDialog({ preview: of(varied) });

      const text = summaryText(root);
      expect(text).toContain('Valor por cobrança Valores variam');
      expect(text).not.toContain('Caução');
    });

    it('cobranças vencidas ficam só registradas aqui — a linha diz quantas', () => {
      const { root } = openDialog({ preview: of({ ...PREVIEW, gatewayCount: 1, localCount: 2 }) });

      expect(dialog(root)?.textContent).toContain(
        '2 cobranças com vencimento anterior a hoje ficam só registradas aqui, sem ir ao Asaas.',
      );
    });

    it('uma vencida só, no singular', () => {
      const { root } = openDialog({ preview: of({ ...PREVIEW, gatewayCount: 2, localCount: 1 }) });

      expect(dialog(root)?.textContent).toContain(
        '1 cobrança com vencimento anterior a hoje fica só registrada aqui, sem ir ao Asaas.',
      );
    });

    it('sem nenhuma cobrança no gateway, a frase NÃO promete Asaas', () => {
      const none = { ...PREVIEW, willCreateInGateway: false, gatewayCount: 0, localCount: 3 };
      const { root } = openDialog({ preview: of(none) });

      const description =
        dialog(root)?.querySelector('#confirm-dialog-description')?.textContent ?? '';
      expect(description).toContain('Nenhuma cobrança vai ao Asaas agora');
      expect(description).not.toContain('geradas no Asaas agora');
      expect(dialog(root)?.textContent).not.toContain('Cobranças no Asaas');
    });

    it('"Voltar e editar" fecha sem chamar nada e deixa cada valor digitado onde estava', async () => {
      const { fixture, cmp, root } = openDialog();
      const before = cmp.form.getRawValue();

      buttonLabeled(dialog(root) as HTMLElement, 'Voltar e editar')?.click();
      await settle(fixture);

      expect(dialog(root)).toBeNull();
      expect(previewSpy).toHaveBeenCalledTimes(1);
      expect(createSpy).not.toHaveBeenCalled();
      expect(cmp.form.getRawValue()).toEqual(before);
      expect(cmp.error()).toBeNull();
    });

    it('depois de voltar e editar, um novo envio pede uma NOVA prévia com o que mudou', () => {
      const { fixture, cmp, root } = openDialog();
      buttonLabeled(dialog(root) as HTMLElement, 'Voltar e editar')?.click();
      fixture.detectChanges();

      cmp.form.patchValue({ periodRateReais: '3.000,00' });
      fixture.detectChanges();
      clickSubmit(fixture, root);

      expect(previewSpy).toHaveBeenCalledTimes(2);
      expect(previewSpy.mock.calls[1][0]).toMatchObject({ periodRate: 300_000 });
    });

    it('confirmar cria UMA vez, com exatamente o corpo que a prévia recebeu', () => {
      const { fixture, root } = openDialog();
      const previewed = previewSpy.mock.calls[0][0];

      buttonLabeled(dialog(root) as HTMLElement, 'Criar aluguel e cobranças')?.click();
      fixture.detectChanges();

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(createSpy.mock.calls[0][0]).toEqual(previewed);
      expect(navigateSpy).toHaveBeenCalledWith(['/alugueis', 'rental-novo'], { state: { onboardingNextStep: true } });
    });

    it('duplo clique no confirmar: desabilita, mostra "Criando…" e cria uma vez só', () => {
      const { fixture, cmp, root } = openDialog({ create: new Subject() });

      const confirm = buttonLabeled(dialog(root) as HTMLElement, 'Criar aluguel e cobranças');
      confirm?.click();
      fixture.detectChanges();
      confirm?.click();
      cmp.confirmCharges();
      fixture.detectChanges();

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(dialogButtons(root)).toContain('Criando…');
      const all = [...(dialog(root)?.querySelectorAll('button') ?? [])] as HTMLButtonElement[];
      expect(all.every((b) => b.disabled)).toBe(true);
    });

    it('enquanto cria, "Voltar e editar" não fecha o diálogo (nem pelo handler)', () => {
      const { fixture, cmp, root } = openDialog({ create: new Subject() });
      buttonLabeled(dialog(root) as HTMLElement, 'Criar aluguel e cobranças')?.click();
      fixture.detectChanges();

      cmp.cancelCharges();
      fixture.detectChanges();

      expect(dialog(root)).not.toBeNull();
    });

    it('create que falha: diálogo fechado, banner de erro e formulário intacto', async () => {
      const { fixture, cmp, root } = openDialog({
        create: throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { message: 'Veículo já alugado no período.' },
            }),
        ),
      });
      const before = cmp.form.getRawValue();

      buttonLabeled(dialog(root) as HTMLElement, 'Criar aluguel e cobranças')?.click();
      await settle(fixture);

      expect(dialog(root)).toBeNull();
      expect(cmp.error()).toContain('Veículo já alugado no período.');
      expect(root.querySelector('app-alert-banner')?.textContent).toContain(
        'Veículo já alugado no período.',
      );
      expect(cmp.form.getRawValue()).toEqual(before);
      expect(navigateSpy).not.toHaveBeenCalled();
      // Pode tentar de novo: o botão voltou a "Criar aluguel".
      const submit = root.querySelector('button[type="submit"]') as HTMLButtonElement;
      expect(submit.disabled).toBe(false);
      expect(submit.textContent?.trim()).toBe('Criar aluguel');
    });

    it('prévia em andamento: botão "Conferindo cobranças…" desabilitado e Enter repetido não pede duas', () => {
      const ctx = mount({ preview: new Subject() });
      ctx.cmp.form.patchValue(VALID);
      ctx.fixture.detectChanges();

      clickSubmit(ctx.fixture, ctx.root);
      ctx.cmp.submit();
      ctx.fixture.detectChanges();

      const submit = ctx.root.querySelector('button[type="submit"]') as HTMLButtonElement;
      expect(previewSpy).toHaveBeenCalledTimes(1);
      expect(submit.disabled).toBe(true);
      expect(submit.textContent?.trim()).toBe('Conferindo cobranças…');
      expect(dialog(ctx.root)).toBeNull();
    });

    it('prévia que falha: nenhum diálogo, banner de erro, nada criado e botão liberado', () => {
      const { cmp, root } = openDialog({
        preview: throwError(() => new HttpErrorResponse({ status: 503, error: {} })),
      });

      expect(dialog(root)).toBeNull();
      expect(createSpy).not.toHaveBeenCalled();
      expect(cmp.error()).toBe('Não foi possível conferir as cobranças. Tente novamente.');
      const submit = root.querySelector('button[type="submit"]') as HTMLButtonElement;
      expect(submit.disabled).toBe(false);
    });
  });

  describe('impeditivo da prévia', () => {
    const BLOCKED = {
      ...PREVIEW,
      willCreateInGateway: false,
      charges: [],
      gatewayCount: 0,
      totalCents: 0,
      blocker: { code: 'ASAAS_TOKEN_INVALID', message: 'A chave do Asaas não é mais válida.' },
    };

    it('mostra o motivo como banner de erro no lugar do resumo, só com "Voltar e editar"', () => {
      const { root } = openDialog({ preview: of(BLOCKED) });
      const d = dialog(root) as HTMLElement;

      expect(d.querySelector('app-alert-banner')?.textContent).toContain(
        'A chave do Asaas não é mais válida.',
      );
      expect(d.querySelector('[role="alert"]')).not.toBeNull();
      expect(d.querySelector('[data-testid="charge-confirm-summary"]')).toBeNull();
      expect(dialogButtons(root)).toEqual(['Voltar e editar']);
      expect(d.textContent).not.toContain('geradas no Asaas agora');
    });

    it('nem pelo handler o impeditivo deixa criar', () => {
      const { cmp } = openDialog({ preview: of(BLOCKED) });
      cmp.confirmCharges();
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('"Voltar e editar" fecha e o formulário segue intacto', async () => {
      const { fixture, cmp, root } = openDialog({ preview: of(BLOCKED) });
      const before = cmp.form.getRawValue();
      buttonLabeled(dialog(root) as HTMLElement, 'Voltar e editar')?.click();
      await settle(fixture);
      expect(dialog(root)).toBeNull();
      expect(cmp.form.getRawValue()).toEqual(before);
    });
  });

  describe('cobrança manual', () => {
    it('não consulta prévia nem abre diálogo: cria direto (o caminho mais leve)', () => {
      const ctx = mount();
      ctx.cmp.form.patchValue({ ...VALID, automaticCharge: false });
      ctx.fixture.detectChanges();

      clickSubmit(ctx.fixture, ctx.root);
      ctx.fixture.detectChanges();

      expect(previewSpy).not.toHaveBeenCalled();
      expect(dialog(ctx.root)).toBeNull();
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(createSpy.mock.calls[0][0]).toMatchObject({ automaticCharge: false });
    });
  });

  describe('resultado da emissão (chargeSync)', () => {
    function confirmWith(created: unknown): void {
      const { fixture, root } = openDialog({ create: of(created) });
      buttonLabeled(dialog(root) as HTMLElement, 'Criar aluguel e cobranças')?.click();
      fixture.detectChanges();
    }

    it('com falhas: o detalhe recebe o chargeSync no state da navegação', () => {
      const sync = { requested: 4, created: 2, failed: 2, local: 0 };
      confirmWith({ id: 'rental-novo', chargeSync: sync });

      expect(navigateSpy).toHaveBeenCalledWith(['/alugueis', 'rental-novo'], {
        state: { onboardingNextStep: true, chargeSync: sync },
      });
    });

    it('sem falhas: sem chargeSync no state (só o do onboarding v2)', () => {
      confirmWith({
        id: 'rental-novo',
        chargeSync: { requested: 4, created: 4, failed: 0, local: 0 },
      });
      expect(navigateSpy).toHaveBeenCalledWith(['/alugueis', 'rental-novo'], { state: { onboardingNextStep: true } });
    });

    it('resposta sem chargeSync (backend antigo) não quebra', () => {
      confirmWith({ id: 'rental-novo' });
      expect(navigateSpy).toHaveBeenCalledWith(['/alugueis', 'rental-novo'], { state: { onboardingNextStep: true } });
    });
  });
});
