import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STAFF_SETS, everyTestAsOwner, signInStaff } from '../../services/staff-access.testing';

import { ApiErrorService } from '../../services/api-error.service';
import { staffNoAccess } from '../../services/api-error.testing';
import { NotesService } from '../../services/notes.service';
import { NotificationService } from '../../services/notification.service';
import { UiNext } from '../../services/ui-next.service';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { GerenciaSummary } from '../../types/gerencia-summary.types';
import type { VehiclePendencia } from '../../types/vehicle-pendencia.types';
import type { Vehicle } from '../../types/vehicle.types';
import { RentalService } from '../rentals/rental.service';
import { VehicleDetail } from './vehicle-detail';

const VEHICLE = {
  id: 'veh-1',
  companyId: 'co-1',
  plate: 'TST0A10',
  plateUf: 'SP',
  type: 'CAR',
  brand: 'Chevrolet',
  model: 'Onix 1.0 LT',
  yearManufacture: 2022,
  yearModel: 2023,
  chassis: '9BWTESTE000000000',
  renavam: '00000000000',
  hodometer: 49_200,
  licensingExpiration: null,
  color: 'Branco',
  purchaseDate: '2026-01-10',
  purchasePrice: 6_200_000,
  ipvaAmount: null,
  ipvaDueDate: null,
  ipvaStatus: null,
  ipvaExpired: false,
  status: 'AVAILABLE',
  fuel: 'FLEX',
  activeFinancing: null,
  sale: null,
  createdDate: '2026-03-02',
  modifyDate: null,
} as unknown as Vehicle;

const SUMMARY = {
  fines: { openCount: 1, openAmountCents: 13_016 },
  maintenances: { openCount: 0, nextServiceDate: null },
  dates: { nextMaintenanceDate: null },
  finance: {
    totalRentalRevenueCents: 100,
    totalRentalReceivedCents: 100,
    purchasePriceMissing: false,
    financed: true,
    resultReceivedCents: 0,
    totalInvestedCents: 100,
  },
} as unknown as GerenciaSummary;

const FINE: VehiclePendencia = {
  type: 'FINE',
  id: 'p-1',
  targetId: 'f-1',
  description: 'Excesso de velocidade até 20%',
  dueDate: '2026-12-19',
  amountCents: 13_016,
  daysUntilDue: -4,
  urgency: 'OVERDUE',
  dueHodometer: null,
};

const failure = (status: number) => throwError(() => new HttpErrorResponse({ status }));

interface Options {
  getOne?: (id: string) => Observable<Vehicle>;
  summary?: (id: string) => Observable<GerenciaSummary>;
  pendencias?: VehiclePendencia[];
  pendenciasRead?: () => Observable<VehiclePendencia[]>;
  /** O detalhe do aluguel ativo; sem ele o carro está parado. */
  rental?: Record<string, unknown>;
}

const ACTIVE = {
  id: 'r-1',
  vehicleId: 'veh-1',
  driverName: 'Anderson Exemplo',
  startDate: '2026-10-10',
  endDate: '2027-01-16',
  status: 'ACTIVE',
  billingFrequency: 'WEEKLY',
};

everyTestAsOwner();

describe.each([
  ['visual de hoje', false],
  ['visual novo', true],
])('VehicleDetail, a visita a um carro (%s)', (_name, on) => {
  let fixture: ComponentFixture<VehicleDetail>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  const host = () => fixture.nativeElement as HTMLElement;
  const text = (el: Element | null = host()) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const page = () =>
    fixture.componentInstance as unknown as {
      deleteOpen: ReturnType<typeof signal<boolean>>;
      askSell(): void;
      sellOpen(): boolean;
      undoOpen(): boolean;
      askUndoSale(): void;
      confirmDelete(): void;
      confirmUndoSale(): void;
      refreshGerencia(id: string): void;
    };

  async function setup(options: Options = {}): Promise<void> {
    const { getOne, summary, pendencias = [], pendenciasRead, rental } = options;
    const rentals = (status: string) => (rental && status === 'ACTIVE' ? [ACTIVE] : []);
    params = new BehaviorSubject(convertToParamMap({ id: 'veh-1' }));
    api = {
      getOne: vi.fn(getOne ?? ((id: string) => of({ ...VEHICLE, id }))),
      getGerenciaSummary: vi.fn(summary ?? (() => of(SUMMARY))),
      getPendencias: vi.fn(pendenciasRead ?? (() => of(pendencias))),
      listRentals: vi.fn((_id: string, status: string) =>
        of({ content: rentals(status), page: 0, size: 1, total: 0 }),
      ),
      listDocuments: vi.fn(() => of([])),
      remove: vi.fn(() => new Subject<void>()),
      undoSale: vi.fn(() => new Subject<Vehicle>()),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: UiNext,
          useValue: { on: signal(on).asReadonly(), enterShell: () => () => undefined },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get paramMap() {
                return params.value;
              },
              queryParamMap: convertToParamMap({}),
            },
            paramMap: params.asObservable(),
            queryParamMap: of(convertToParamMap({})),
          },
        },
        { provide: VehiclesService, useValue: api },
        { provide: RentalService, useValue: { getById: () => of(rental) } },
        { provide: VehicleIncidentsService, useValue: { latestOpenForVehicle: () => of(null) } },
        {
          provide: NotesService,
          useValue: { forEntity: () => of({ content: [], page: 0, size: 5, total: 0 }) },
        },
        {
          provide: NotificationService,
          useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
        },
        {
          provide: ApiErrorService,
          useValue: {
            claim: vi.fn(),
            messageFor: (_: unknown, fallback?: string) => fallback ?? '',
          },
        },
      ],
    });
    fixture = TestBed.createComponent(VehicleDetail);
    await settle();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function goTo(id: string): Promise<void> {
    params.next(convertToParamMap({ id }));
    await settle();
  }

  beforeEach(() => TestBed.resetTestingModule());

  it('quem não vê o dinheiro do carro: o resumo e as pendências nem são pedidos', async () => {
    signInStaff(STAFF_SETS.Oficina);
    await setup();
    expect(api['getOne']).toHaveBeenCalledTimes(1);
    expect(api['getGerenciaSummary']).not.toHaveBeenCalled();
    expect(api['getPendencias']).not.toHaveBeenCalled();
    expect(fixture.componentInstance['summaryRead']()).toBe('denied');
    expect(fixture.componentInstance['pendenciasDenied']()).toBe(true);
  });

  it('quem vê cobranças e gastos lê os dois', async () => {
    signInStaff(STAFF_SETS.Administrativo);
    await setup();
    expect(api['getGerenciaSummary']).toHaveBeenCalledTimes(1);
    expect(api['getPendencias']).toHaveBeenCalledTimes(1);
  });

  it('de um carro para outro: lê o novo e fecha o que estava aberto', async () => {
    await setup();
    page().deleteOpen.set(true);
    page().askSell();
    await goTo('veh-2');
    expect(api['getOne']).toHaveBeenLastCalledWith('veh-2', { includePhoto: true });
    expect(api['getPendencias']).toHaveBeenLastCalledWith('veh-2');
    expect(page().deleteOpen()).toBe(false);
    expect(page().sellOpen()).toBe(false);
  });

  it('resposta atrasada do primeiro carro não cai na tela do segundo', async () => {
    const late = new Subject<Vehicle>();
    await setup({
      getOne: (id) => (id === 'veh-1' ? late : of({ ...VEHICLE, id, model: 'Segundo' })),
    });
    await goTo('veh-2');
    late.next({ ...VEHICLE, model: 'Primeiro' });
    await settle();
    expect(text()).toContain('Segundo');
    expect(text()).not.toContain('Primeiro');
  });

  it('exclusão do primeiro carro, respondida depois, não tira a pessoa do segundo', async () => {
    await setup();
    const gone = new Subject<void>();
    api['remove'].mockReturnValue(gone);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page().confirmDelete();
    await goTo('veh-2');
    gone.next();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('confirmar duas vezes exclui uma vez só', async () => {
    await setup();
    page().confirmDelete();
    page().confirmDelete();
    expect(api['remove']).toHaveBeenCalledTimes(1);
  });

  it('desfazer a venda em andamento trava os botões do diálogo', async () => {
    const sale = { id: 's', buyerName: 'Nestor', saleDate: '2026-12-17', saleValueCents: 1 };
    await setup({ getOne: (id) => of({ ...VEHICLE, id, sale } as unknown as Vehicle) });
    page().askUndoSale();
    page().confirmUndoSale();
    await settle();
    const busy = [
      ...document.querySelectorAll<HTMLButtonElement>('app-confirm-dialog button'),
    ].filter((b) => /^(Desfazendo|Desfazer venda|Voltar)/.test(text(b)));
    expect(busy.length).toBeGreaterThan(0);
    // O botão compartilhado, em andamento, fica focável e avisa por `aria-disabled`.
    const locked = (b: HTMLButtonElement) =>
      b.disabled || b.getAttribute('aria-disabled') === 'true';
    expect(busy.every(locked)).toBe(true);
    expect(page().undoOpen()).toBe(true);
  });

  it('só o 404 diz que o carro não existe', async () => {
    await setup({ getOne: () => failure(404) });
    expect(text()).toContain('Veículo não encontrado.');
    await setup({ getOne: () => failure(500) });
    expect(text()).not.toContain('Veículo não encontrado.');
    expect(text()).toContain('Não foi possível abrir o veículo.');
    api['getOne'].mockReturnValue(of(VEHICLE));
    host().querySelector<HTMLButtonElement>('[data-load-retry]')!.click();
    await settle();
    expect(host().querySelector('[data-vehicle-page]')).not.toBeNull();
  });

  describe('membro da equipe sem Cobranças nem Gastos', () => {
    const denied = {
      // O servidor tira do JSON o que a pessoa não vê: os campos faltam, não vêm nulos.
      getOne: (id: string) => {
        const { ipvaAmount, ipvaDueDate, ipvaStatus, ...seen } = { ...VEHICLE, id };
        void [ipvaAmount, ipvaDueDate, ipvaStatus];
        return of(seen as unknown as Vehicle);
      },
      summary: staffNoAccess,
      pendenciasRead: staffNoAccess,
      rental: { id: 'r-1' },
    };
    const rowText = (key: string) => text(host().querySelector(`[data-row="${key}"]`));

    it('403 é falta de acesso: sem aviso de falha, sem tentar de novo e sem inventar vazio', async () => {
      await setup(denied);
      for (const mark of [
        '[data-summary-failed]',
        '[data-summary-retry]',
        '[data-pendencias-failed]',
        '[data-attention-empty]',
        '[data-attention-all]',
      ])
        expect(host().querySelector(mark), mark).toBeNull();
      expect(text(host().querySelector('[data-attention-denied]'))).toContain('Pendências');
      expect(text()).not.toContain('Tentar novamente');
      expect(text()).not.toContain('Não foi possível');
    });

    it('sem valor e sem cobranças no aluguel, o cartão esconde os dois', async () => {
      await setup(denied);
      const hero = host().querySelector('[data-rental-hero]')!;
      expect(text(hero)).toContain('Anderson Exemplo');
      expect(text(hero)).not.toMatch(/NaN|por semana|Nenhuma cobrança/i);
      expect(hero.querySelector('[data-hero-line]')).toBeNull();
      expect(hero.querySelectorAll('dt')).toHaveLength(3);
      expect(text()).not.toContain('NaN');
    });

    it('403 sem o código da equipe continua falha, com o aviso e o tentar de novo', async () => {
      await setup({ summary: () => failure(403), pendenciasRead: () => failure(403) });
      expect(host().querySelector('[data-attention-denied]')).toBeNull();
      expect(text()).toContain('Tentar novamente');
      expect(host().querySelector('[data-summary-failed]') !== null).toBe(on);
    });

    it('IPVA e próxima manutenção dizem o que há na linha, nunca que falta ou que não há', async () => {
      await setup(denied);
      expect(rowText('ipva')).toContain('Valor e vencimento por ano');
      expect(rowText('next-maintenance')).toContain('Agenda de manutenção do carro');
      await setup();
      expect(rowText('ipva')).toContain('Sem valor informado');
      expect(rowText('next-maintenance')).toContain('Nenhuma agendada');
    });

    it('perdeu o acesso com a página aberta: o que já tinha sido lido sai da tela', async () => {
      await setup({ pendencias: [FINE] });
      expect(rowText('fines')).toContain('1 em aberto');
      api['getGerenciaSummary'].mockImplementation(staffNoAccess);
      api['getPendencias'].mockImplementation(staffNoAccess);
      page().refreshGerencia('veh-1');
      await settle();
      expect(rowText('fines')).toContain('Todas as multas do carro');
      expect(text()).not.toContain('Excesso de velocidade');
      expect(host().querySelector('[data-attention-all]')).toBeNull();
    });

    it('sem ver as cobranças, o cartão do aluguel é neutro: laranja diria que há problema', async () => {
      const tone = () =>
        host().querySelector('app-painted-card[data-rental-hero]')?.getAttribute('data-tone');
      await setup(denied);
      expect(tone()).toBe('dark');
      await setup({ rental: { id: 'r-1', periodRate: 65_000, charges: [] } });
      expect(tone()).toBe('orange');
    });

    // No visual de hoje fica como está: sem a quebra, o valor do IPVA cobriria a etiqueta em 1024.
    it('só no visual novo o "R$" não se separa do número quando a frase quebra', async () => {
      const charge = { id: 'c', kind: 'RENT', status: 'PAST_DUE', dueDate: '2026-12-06' };
      const charges = [{ ...charge, amount: 62_000 }];
      await setup({
        getOne: (id) => of({ ...VEHICLE, id, ipvaAmount: 210_000 }),
        rental: { id: 'r-1', periodRate: 62_000, charges },
      });
      const line = host().querySelector('[data-hero-line]')!.textContent;
      expect(line).toContain(on ? 'R$\u00a0620,00' : 'R$ 620,00');
      const ipva = host().querySelector('[data-row="ipva"]')!.textContent;
      expect(ipva).toContain(on ? 'R$\u00a02.100,00' : 'R$ 2.100,00');
    });

    it('com o acesso, o valor e as cobranças continuam lá', async () => {
      await setup({ rental: { id: 'r-1', periodRate: 65_000, charges: [] } });
      const hero = host().querySelector('[data-rental-hero]')!;
      expect(text(hero)).toContain('R$ 650,00');
      expect(text(hero)).toContain('Nenhuma cobrança registrada neste aluguel.');
    });
  });

  if (!on) return;

  describe('o que só o visual novo tem', () => {
    it('sem acesso ao resumo, as linhas dele dizem o que são, sem número nem falha', async () => {
      await setup({ summary: staffNoAccess });
      const row = (key: string) => text(host().querySelector(`[data-row="${key}"]`));
      expect(row('fines')).toContain('Todas as multas do carro');
      expect(row('next-maintenance')).toContain('Agenda de manutenção do carro');
      expect(row('maintenances')).toContain('Serviços registrados');
      expect(row('return')).toContain('Quanto o carro já devolveu');
      expect(row('revenue')).toContain('Cobranças pagas');
      expect(host().querySelector('[data-row="revenue"] .v')).toBeNull();
      expect(text()).not.toContain('Carregando');
    });

    it('vendido: só a etiqueta "Vendido", sem a situação de antes', async () => {
      const sale = { id: 's', buyerName: 'Nestor', saleDate: '2026-12-17', saleValueCents: 1 };
      await setup({ getOne: (id) => of({ ...VEHICLE, id, sale } as unknown as Vehicle) });
      const chips = [...host().querySelectorAll('header app-status-chip')].map((c) => text(c));
      expect(chips).toEqual(['Vendido']);
    });

    it('carro que não existe: só a volta para a lista', async () => {
      await setup({ getOne: () => failure(404) });
      expect(host().querySelector('[data-load-retry]')).toBeNull();
      expect(text()).toContain('Voltar para a lista');
    });

    it('cabeçalho: nome no título, placa em texto, ano e cor na linha de baixo, um menu só', async () => {
      await setup();
      expect(text(host().querySelector('h1'))).toBe('Chevrolet Onix 1.0 LT');
      expect(host().querySelectorAll('h1')).toHaveLength(1);
      expect(text(host().querySelector('header'))).toContain('TST-0A10, 2023, branco');
      expect(host().querySelector('app-plate-chip')).toBeNull();
      expect(host().querySelectorAll('app-vehicle-actions-menu')).toHaveLength(1);
    });

    it('dados pendentes abre "Precisa de atenção", diz o que falta e leva ao cadastro', async () => {
      await setup({
        getOne: (id) => of({ ...VEHICLE, id, renavam: null, chassis: null, plateUf: null }),
        pendencias: [FINE],
      });
      const row = host().querySelector<HTMLAnchorElement>('[data-missing-data]')!;
      expect(text(row)).toContain('Dados pendentes');
      expect(text(row)).toContain('Falta RENAVAM, chassi e UF da placa');
      expect(row.getAttribute('href')).toBe('/veiculos/veh-1/editar');
      expect(host().querySelector('[data-section="Precisa de atenção"] a[applistrow]')).toBe(row);
    });

    it('só com dados pendentes a seção não diz "Nada a resolver"', async () => {
      await setup({ getOne: (id) => of({ ...VEHICLE, id, renavam: null }) });
      expect(text()).toContain('Falta RENAVAM');
      expect(host().querySelector('[data-attention-empty]')).toBeNull();
    });

    it('carro vendido ou completo não tem dados pendentes', async () => {
      await setup();
      expect(host().querySelector('[data-missing-data]')).toBeNull();
      const sale = { id: 's', buyerName: 'Nestor', saleDate: '2026-12-17', saleValueCents: 1 };
      await setup({
        getOne: (id) => of({ ...VEHICLE, id, renavam: null, sale } as unknown as Vehicle),
      });
      expect(host().querySelector('[data-missing-data]')).toBeNull();
    });

    it('cada item de atenção diz o motivo, e "Ver todas" leva às pendências', async () => {
      await setup({ pendencias: [FINE] });
      const row = host().querySelector('[data-attention-row]');
      expect(text(row)).toContain('Excesso de velocidade até 20%');
      expect(text(row)).toContain('Atrasada há 4 dias');
      expect(host().querySelector('[data-attention-all]')?.getAttribute('href')).toBe(
        '/veiculos/veh-1/pendencias',
      );
    });

    it('resumo que falhou: avisa, não finge vazio, e tenta de novo', async () => {
      await setup({ summary: () => failure(500) });
      expect(host().querySelector('[data-summary-failed]')).not.toBeNull();
      expect(text(host().querySelector('[data-row="next-maintenance"]'))).not.toContain('Nenhuma');
      api['getGerenciaSummary'].mockReturnValue(of(SUMMARY));
      host().querySelector<HTMLButtonElement>('[data-summary-retry]')!.click();
      await settle();
      expect(host().querySelector('[data-summary-failed]')).toBeNull();
      expect(text(host().querySelector('[data-row="fines"]'))).toContain('1 em aberto, R$ 130,16');
    });

    it('as seções seguem a ordem do desenho, uma coluna depois da outra', async () => {
      await setup();
      const names = [...host().querySelectorAll('[data-section]')].map((s) =>
        s.getAttribute('data-section'),
      );
      expect(names).toEqual([
        'Precisa de atenção',
        'Operação',
        'Dinheiro',
        'Manutenção',
        'Documentos e obrigações',
        'Proprietário',
        'Ficha do veículo',
        'Anotações',
      ]);
    });

    it('nenhum texto separa dados com ponto no meio', async () => {
      await setup({ pendencias: [FINE] });
      expect(text(host().querySelector('[data-vehicle-page]'))).not.toContain('·');
    });
  });
});
