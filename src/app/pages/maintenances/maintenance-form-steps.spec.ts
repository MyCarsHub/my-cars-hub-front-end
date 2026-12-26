import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MaintenanceForm } from './maintenance-form';
import { MaintenancesService } from '../../services/maintenances.service';
import { VehiclesService } from '../../services/vehicles.service';
import { SegmentedToggle } from '../../components/segmented-toggle/segmented-toggle';
import { stubMedia } from '../../components/core/bottom-sheet/sheet.testing';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import type { Maintenance } from '../../types/maintenance.types';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * Canvas de 08/12 ("Nova manutenção: fluxo com barra"): a ordem dos cards, a barra de etapas
 * (3 cards com campo obrigatório) e o "Quem pagou?" em card próprio, com a opção marcada em
 * laranja sólido nos dois temas.
 */

const EXISTING: Maintenance = {
  id: 'mnt-1',
  createdDate: '2026-01-01T00:00:00Z',
  modifyDate: null,
  companyId: 'co-1',
  vehicleId: 'veh-1',
  type: 'PREVENTIVE',
  description: 'Troca de óleo',
  serviceDate: '2026-01-01',
  hodometerReading: 45000,
  costCents: 20000,
  items: [],
  labourCostCents: 20000,
  discountCents: 0,
  surchargeCents: 0,
  surchargeNote: null,
  provider: null,
  invoiceNumber: null,
  nextServiceDate: null,
  nextServiceHodometer: null,
  status: 'DONE',
  notes: null,
};

function setup(existing: Maintenance | null = null, next = false) {
  TestBed.configureTestingModule({
    imports: [MaintenanceForm],
    providers: [
      ...lookProviders(next),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: { get: (key: string) => (key === 'id' && existing ? existing.id : null) },
          },
        },
      },
      {
        provide: MaintenancesService,
        useValue: {
          getOne: vi.fn().mockReturnValue(existing ? of(existing) : EMPTY),
          create: vi.fn().mockReturnValue(EMPTY),
          update: vi.fn().mockReturnValue(EMPTY),
          remove: vi.fn(),
        },
      },
      {
        provide: VehiclesService,
        useValue: {
          getOne: vi.fn(() => of({ id: 'veh-1', plate: 'ABC1D23', brand: 'Fiat', model: 'Argo' })),
          list: vi.fn().mockReturnValue(
            of({
              content: [{ id: 'veh-1', plate: 'ABC1D23', brand: 'Fiat', model: 'Argo' }],
              page: 0,
              size: 20,
              total: 1,
            }),
          ),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(MaintenanceForm);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host };
}

function typeInto(
  fixture: { detectChanges: () => void },
  el: HTMLInputElement | HTMLSelectElement,
  value: string,
): void {
  el.value = value;
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
  fixture.detectChanges();
}

function control(host: HTMLElement, name: string): HTMLInputElement | HTMLSelectElement {
  const el = host.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[formcontrolname="${name}"], [data-control="${name}"] input`,
  );
  expect(el, `campo ${name} não encontrado`).not.toBeNull();
  return el as HTMLInputElement | HTMLSelectElement;
}

/** Escolhe o veículo na lista com busca (a mesma do Novo aluguel), como a pessoa faria. */
function pickVehicle(fixture: { detectChanges: () => void }, host: HTMLElement, id: string): void {
  host.querySelector<HTMLButtonElement>('[data-testid="maint-vehicle"]')!.click();
  fixture.detectChanges();
  host.querySelector<HTMLElement>(`[data-testid="maint-vehicle-${id}"]`)!.click();
  fixture.detectChanges();
}

const cardTitles = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('section.rc-card > h2.rc-ch')).map((h) => h.textContent?.trim());

const bar = (host: HTMLElement) => host.querySelector<HTMLElement>('app-step-progress');

afterEach(() => {
  document.documentElement.classList.remove('dark');
});

describe('MaintenanceForm — cards do canvas (08/12)', () => {
  it('shows one subject per card, in the canvas order', () => {
    const { host } = setup();
    expect(cardTitles(host)).toEqual([
      'Veículo e data',
      'O que foi feito',
      'Quem pagou?',
      'Valores',
      'Fornecedor e comprovantes',
      'Próxima manutenção (opcional)',
      'Observações',
    ]);
  });

  it('puts each field in its card (odometer with status, parts with type, invoice with attachments)', () => {
    const { host } = setup();
    const card = (key: string) => host.querySelector<HTMLElement>(`[data-card="${key}"]`)!;
    const names = (key: string) =>
      Array.from(card(key).querySelectorAll('[formcontrolname], [data-control]')).map(
        (e) => e.getAttribute('formcontrolname') ?? e.getAttribute('data-control'),
      );

    expect(names('vehicle')).toEqual(['vehicleId', 'serviceDate', 'status', 'hodometerReading']);
    expect(names('work')).toEqual(['type', 'description']);
    expect(card('work').textContent).toContain('Peças');
    expect(card('work').textContent).toContain('+ Adicionar peça');
    expect(names('values')).toEqual([
      'labourReais',
      'discountReais',
      'surchargeReais',
      'surchargeNote',
    ]);
    expect(card('values').textContent).toContain('Custo total');
    expect(names('provider')).toEqual(['provider', 'invoiceNumber']);
    expect(card('provider').querySelector('[data-doc-slot="NOTA_FISCAL"]')).not.toBeNull();
    expect(card('provider').querySelector('[data-doc-slot="OTHER"]')).not.toBeNull();
    expect(names('next')).toEqual(['nextServiceDate', 'nextServiceHodometer']);
    expect(names('notes')).toEqual(['notes']);
  });

  it('names the status "Concluída" in the odometer hint, as the status list does', () => {
    const { host } = setup();
    const hodo = host.querySelector('[data-card="vehicle"]')!.textContent ?? '';
    expect(hodo).toContain('Só é exigido quando o status for “Concluída”.');
    expect(hodo).not.toContain('Realizada');
  });

  it('keeps the total off a tinted box (last line of Valores)', () => {
    const { host } = setup();
    const values = host.querySelector('[data-card="values"]')!;
    expect(values.querySelector('[class*="bg-primary-50"]')).toBeNull();
    expect(values.querySelector('[class*="border-t"]')).toBeNull();
  });
});

describe.each(LOOKS)('MaintenanceForm — datas ($look)', ({ next }) => {
  afterEach(() => vi.unstubAllGlobals());

  it('as duas datas são o campo de data do app no visual novo, e a digitada vai para o envio', () => {
    stubMedia('64rem');
    const { fixture, host } = setup(null, next);
    const dates = host.querySelectorAll('input[type="date"]');
    expect(dates).toHaveLength(2);
    for (const date of dates) expect(!!date.closest('app-date-field')).toBe(next);

    pickVehicle(fixture, host, 'veh-1');
    typeInto(fixture, control(host, 'serviceDate'), '2026-08-10');
    typeInto(fixture, control(host, 'nextServiceDate'), '2027-02-10');
    typeInto(fixture, control(host, 'description'), 'Troca de óleo');
    typeInto(fixture, control(host, 'labourReais'), '80,00');
    host.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(TestBed.inject(MaintenancesService).create).toHaveBeenCalledWith(
      expect.objectContaining({ serviceDate: '2026-08-10', nextServiceDate: '2027-02-10' }),
      expect.anything(),
    );
  });
});

describe('MaintenanceForm — barra de etapas', () => {
  it('counts the three cards with required fields and opens at 0%', () => {
    const { host } = setup();
    const b = bar(host)!;
    expect(b).not.toBeNull();
    expect(b.getAttribute('aria-label')).toBe('Progresso da manutenção');
    expect(b.getAttribute('aria-valuemax')).toBe('3');
    expect(b.getAttribute('aria-valuenow')).toBe('0');
    expect(b.getAttribute('aria-valuetext')).toBe('0 de 3 cards prontos');
    expect(b.textContent).toContain('Etapa 1 de 3');
    expect(b.textContent).toContain('0% concluído');
    expect(b.querySelectorAll('.rc-evb i').length).toBe(3);
  });

  it('advances card by card; Valores counts only once there is a cost', () => {
    const { fixture, host } = setup();

    pickVehicle(fixture, host, 'veh-1');
    typeInto(fixture, control(host, 'serviceDate'), '2026-08-10');
    expect(bar(host)!.getAttribute('aria-valuenow')).toBe('1');
    expect(bar(host)!.textContent).toContain('Etapa 2 de 3');
    expect(bar(host)!.textContent).toContain('33% concluído');

    typeInto(fixture, control(host, 'description'), 'Troca de óleo');
    expect(bar(host)!.getAttribute('aria-valuenow')).toBe('2');
    typeInto(fixture, control(host, 'labourReais'), '80,00');
    expect(bar(host)!.getAttribute('aria-valuenow')).toBe('3');
    expect(bar(host)!.textContent).toContain('100% concluído');
  });

  it('takes the first card back when Concluída makes the odometer required', () => {
    const { fixture, host } = setup();
    pickVehicle(fixture, host, 'veh-1');
    typeInto(fixture, control(host, 'serviceDate'), '2026-08-10');
    typeInto(fixture, control(host, 'description'), 'Troca de óleo');
    expect(bar(host)!.getAttribute('aria-valuenow')).toBe('2');
    typeInto(fixture, control(host, 'labourReais'), '80,00');
    expect(bar(host)!.getAttribute('aria-valuenow')).toBe('3');

    typeInto(fixture, control(host, 'status'), 'DONE');
    expect(bar(host)!.getAttribute('aria-valuenow')).toBe('2');
    expect(bar(host)!.textContent).toContain('Etapa 1 de 3');
  });

  it('is not shown when editing, and the provider card keeps only Fornecedor and Nota fiscal', async () => {
    const { fixture, host } = setup(EXISTING);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(bar(host)).toBeNull();
    const provider = host.querySelector('[data-card="provider"]')!;
    expect(provider.querySelector('[data-doc-slot]')).toBeNull();
    expect(
      Array.from(provider.querySelectorAll('[formcontrolname]')).map((e) =>
        e.getAttribute('formcontrolname'),
      ),
    ).toEqual(['provider', 'invoiceNumber']);
  });
});

describe('MaintenanceForm — "Quem pagou?"', () => {
  const radios = (host: HTMLElement) =>
    Array.from(
      host.querySelectorAll<HTMLButtonElement>('[data-card="paid-by"] [role="radio"]'),
    );
  const checked = (host: HTMLElement) =>
    radios(host).filter((r) => r.getAttribute('aria-checked') === 'true');

  it('is its own card, named by the card title, with the same three options and Locadora first', () => {
    const { host } = setup();
    const card = host.querySelector('[data-card="paid-by"]')!;
    const group = card.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute('aria-labelledby')).toBe('maint-card-paid-by');
    expect(card.querySelector('#maint-card-paid-by')?.textContent?.trim()).toBe('Quem pagou?');
    // O título do card é o rótulo: sem um segundo "Quem pagou?" dentro dele.
    expect(card.textContent?.split('Quem pagou?').length).toBe(2);
    expect(radios(host).map((r) => r.textContent?.trim())).toEqual([
      'Locadora',
      'Motorista',
      'Proprietário',
    ]);
    expect(checked(host).map((r) => r.textContent?.trim())).toEqual(['Locadora']);
    expect(card.textContent).toContain('Pago pela locadora: entra como despesa no faturamento.');
  });

  it('writes DRIVER / OWNER and swaps the hint, as today', () => {
    const { fixture, host } = setup();
    const form = (fixture.componentInstance as unknown as { form: { value: { paidBy: string } } })
      .form;
    const card = host.querySelector('[data-card="paid-by"]')!;

    radios(host)[1].click();
    fixture.detectChanges();
    expect(form.value.paidBy).toBe('DRIVER');
    expect(checked(host).map((r) => r.textContent?.trim())).toEqual(['Motorista']);
    expect(card.textContent).toContain(
      'Pago pelo motorista: não é descontado do faturamento da locadora.',
    );

    radios(host)[2].click();
    fixture.detectChanges();
    expect(form.value.paidBy).toBe('OWNER');
    expect(card.textContent).toContain(
      'Pago pelo proprietário do veículo: não é descontado do faturamento da locadora.',
    );
  });

  /**
   * O defeito: a opção marcada era pintada com `--color-surface`, que no escuro é a cor do
   * próprio card. Agora ela leva o laranja da marca (`--color-primary-500`, o mesmo token nos
   * dois temas) com texto branco. `var(--…)` não resolve no jsdom, então a prova é o NOME do
   * token entregue ao `app-segmented-toggle`, nos dois temas.
   */
  for (const theme of ['claro', 'escuro'] as const) {
    it(`paints the selected option solid orange with white text (tema ${theme})`, () => {
      if (theme === 'escuro') document.documentElement.classList.add('dark');
      const { fixture, host } = setup();

      radios(host)[1].click();
      fixture.detectChanges();

      const toggle = fixture.debugElement
        .query(By.css('[data-card="paid-by"]'))
        .query(By.directive(SegmentedToggle));
      const options = (toggle.componentInstance as SegmentedToggle<string>).options();
      for (const option of options) {
        expect(option.activeBackground).toBe('var(--color-primary-500)');
        expect(option.activeBackground).not.toContain('--color-surface');
      }

      const [selected] = checked(host);
      expect(selected.textContent?.trim()).toBe('Motorista');
      expect(selected.className).toContain('text-white');
      expect(selected.className).toContain('text-base');
      for (const other of radios(host).filter((r) => r !== selected)) {
        expect(other.className).toContain('text-fg-muted');
        expect(other.className).not.toContain('text-white');
        expect(other.style.background).toBe('transparent');
      }
    });
  }
});

describe('MaintenanceForm — Veículo com a lista do Novo aluguel', () => {
  it('uses app-search-select (plate + model) instead of the native select when creating', () => {
    const { fixture, host } = setup();
    const card = host.querySelector<HTMLElement>('[data-card="vehicle"]')!;
    expect(card.querySelector('select[formcontrolname="vehicleId"]')).toBeNull();
    expect(card.querySelector('app-search-select')).not.toBeNull();

    pickVehicle(fixture, host, 'veh-1');
    const trigger = host.querySelector<HTMLButtonElement>('[data-testid="maint-vehicle"]')!;
    expect(trigger.textContent).toContain('ABC-1D23 · Fiat Argo');
  });

  it('shows the required error once the list closes without a choice, and not before', () => {
    const { fixture, host } = setup();
    const trigger = () => host.querySelector<HTMLButtonElement>('[data-testid="maint-vehicle"]')!;
    expect(host.textContent).not.toContain('Selecione um veículo.');

    trigger().click();
    fixture.detectChanges();
    trigger().click();
    fixture.detectChanges();

    expect(host.textContent).toContain('Selecione um veículo.');
    expect(trigger().getAttribute('aria-invalid')).toBe('true');
    expect(bar(host)!.getAttribute('aria-valuenow')).toBe('0');
  });

  it('sends the chosen vehicleId in the create payload, unchanged', () => {
    const { fixture, host } = setup();
    pickVehicle(fixture, host, 'veh-1');
    typeInto(fixture, control(host, 'serviceDate'), '2026-08-10');
    typeInto(fixture, control(host, 'description'), 'Troca de óleo');
    typeInto(fixture, control(host, 'labourReais'), '10,00');

    host.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const create = TestBed.inject(MaintenancesService).create as ReturnType<typeof vi.fn>;
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({ vehicleId: 'veh-1' });
  });

  it('keeps the vehicle locked when editing (disabled native select with the hint)', async () => {
    const { fixture, host } = setup(EXISTING);
    await fixture.whenStable();
    fixture.detectChanges();
    const card = host.querySelector<HTMLElement>('[data-card="vehicle"]')!;
    expect(card.querySelector('app-search-select')).toBeNull();
    const select = card.querySelector<HTMLSelectElement>('select[formcontrolname="vehicleId"]')!;
    expect(select.disabled).toBe(true);
    expect(card.textContent).toContain('Veículo não pode ser alterado.');
  });
});
