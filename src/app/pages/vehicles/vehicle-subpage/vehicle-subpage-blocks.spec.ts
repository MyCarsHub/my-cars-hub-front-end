import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiErrorService } from '../../../services/api-error.service';
import { VehiclesService } from '../../../services/vehicles.service';
import type { GerenciaFinanceChunk, GerenciaSummary } from '../../../types/gerencia-summary.types';
import type { Vehicle } from '../../../types/vehicle.types';
import type {
  VehiclePendencia,
  VehiclePendenciaType,
} from '../../../types/vehicle-pendencia.types';
import { VehicleSubpage } from './vehicle-subpage';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

/**
 * O cartão do dinheiro e a lista de pendências saíram da aba Gerência (FEAT-0700): os testes
 * que moravam na página do carro seguem aqui, nas sub-páginas Retorno do carro e Pendências.
 */
const VEHICLE_ID = 'veh-1';

const vehicle = {
  id: VEHICLE_ID,
  plate: 'RTA4B21',
  brand: 'Fiat',
  model: 'Argo',
  sale: null,
} as unknown as Vehicle;

const finance: GerenciaFinanceChunk = {
  purchaseCostCents: 7_200_000,
  totalMaintenanceExpenseCents: 184_000,
  totalFinancingPaidCents: 1_160_000,
  totalRentalRevenueCents: 1_885_000,
  totalRentalReceivedCents: 1_365_000,
  totalInvestedCents: 3_344_000,
  saleValueCents: null,
  saleDate: null,
  resultCents: -1_459_000,
  resultReceivedCents: -1_979_000,
  financingDataIncomplete: false,
  financingPayoffUnknown: false,
  financed: true,
  downPaymentCents: 2_000_000,
  purchasePriceMissing: false,
};

const summaryOf = (f: Partial<GerenciaFinanceChunk> = {}): GerenciaSummary =>
  ({
    vehicle: {},
    fines: { openCount: 0, openAmountCents: 0 },
    maintenances: { openCount: 9, nextServiceDate: null },
    activeFinancing: null,
    licensing: { expiration: null, expiringSoon: false, expired: false },
    finance: { ...finance, ...f },
    dates: {},
  }) as unknown as GerenciaSummary;

const pendencia = (over: Partial<VehiclePendencia> = {}): VehiclePendencia => ({
  type: 'FINE',
  id: `p-${Math.random()}`,
  targetId: 't-1',
  description: 'Excesso de velocidade',
  dueDate: '2026-10-24',
  amountCents: 19_523,
  daysUntilDue: -6,
  urgency: 'OVERDUE',
  dueHodometer: null,
  ...over,
});

interface Options {
  summary?: Observable<GerenciaSummary>;
  pendencias?: Observable<VehiclePendencia[]>;
}

let fixture: ComponentFixture<VehicleSubpage>;
const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
const text = (el: Element | null = host()): string =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const row = (type: VehiclePendenciaType) =>
  host().querySelector<HTMLAnchorElement>(`a[appListRow][data-pendencia="${type}"]`)!;

async function mount(kind: 'retorno' | 'pendencias', options: Options): Promise<void> {
  TestBed.resetTestingModule();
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
            paramMap: convertToParamMap({ id: VEHICLE_ID }),
            queryParamMap: convertToParamMap({}),
            data: { subpage: kind },
          },
          queryParamMap: NEVER,
          paramMap: of(convertToParamMap({ id: VEHICLE_ID })),
        },
      },
      {
        provide: VehiclesService,
        useValue: {
          getOne: () => of(vehicle),
          getGerenciaSummary: () => options.summary ?? of(summaryOf()),
          getPendencias: () => options.pendencias ?? of([]),
        },
      },
      {
        provide: ApiErrorService,
        useValue: { claim: vi.fn(), messageFor: (_: unknown, fallback?: string) => fallback ?? '' },
      },
    ],
  });
  fixture = TestBed.createComponent(VehicleSubpage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('Retorno do carro (o cartão que saiu da Gerência)', () => {
  beforeEach(() => vi.restoreAllMocks());
  const setup = (options: Options) => mount('retorno', options);

  // ---------------------------------------------------------------- dinheiro

  it('financiado compõe Investido com Entrada, Parcelas pagas e Manutenções', async () => {
    await setup({});
    const stats = text(host().querySelector('app-vehicle-money-hero dl'));
    expect(stats).toContain('investido');
    expect(stats).toContain('33.440,00');
    expect(stats).toContain('entrada');
    expect(stats).toContain('20.000,00');
    expect(stats).toContain('parcelas pagas');
    expect(stats).toContain('11.600,00');
    expect(stats).toContain('manutenções');
    expect(stats).not.toContain('compra');
  });

  it('à vista compõe Investido com Compra e Manutenções', async () => {
    await setup({
      summary: of(
        summaryOf({
          financed: false,
          downPaymentCents: null,
          totalFinancingPaidCents: null,
          totalInvestedCents: 7_384_000,
        }),
      ),
    });
    const stats = text(host().querySelector('app-vehicle-money-hero dl'));
    expect(stats).toContain('compra');
    expect(stats).toContain('72.000,00');
    expect(stats).not.toContain('entrada');
    expect(stats).not.toContain('parcelas pagas');
  });

  it('Recebido e Contratado têm o mesmo peso, com resultado e % do investido', async () => {
    await setup({});
    const recebido = text(host().querySelector('[data-column="Recebido"]'));
    const contratado = text(host().querySelector('[data-column="Contratado"]'));
    expect(recebido).toContain('13.650,00');
    expect(recebido).toContain('41% do investido');
    expect(recebido).toContain('−R$ 19.790,00');
    expect(contratado).toContain('18.850,00');
    expect(contratado).toContain('56% do investido');
    expect(contratado).toContain('−R$ 14.590,00');
    expect(host().querySelectorAll('[data-track]')).toHaveLength(2);
  });

  it('o anel diz "72% recebido", a fração do contratado', async () => {
    await setup({});
    const ring = host().querySelector('app-vehicle-money-hero app-painted-ring');
    expect(ring?.textContent).toContain('72%');
    expect(ring?.textContent).toContain('recebido');
    expect(ring?.textContent).not.toContain('pago');
    expect(ring?.getAttribute('aria-label')).toBe('72% do contratado recebido');
  });

  it('laranja até se pagar, verde depois', async () => {
    await setup({});
    const card = () => host().querySelector('[data-money-hero]');
    expect(card()?.getAttribute('data-tone')).toBe('orange');
    expect(text(card())).toContain('Ainda não se pagou');

    await setup({ summary: of(summaryOf({ resultReceivedCents: 816_000 })) });
    expect(card()?.getAttribute('data-tone')).toBe('green');
    expect(text(card())).toContain('Já se pagou');
  });

  it('sem valor de compra: mantém Recebido e Contratado, some track, %, Resultado e Investido', async () => {
    await setup({
      summary: of(
        summaryOf({
          purchasePriceMissing: true,
          financed: false,
          totalInvestedCents: null,
          resultCents: null,
          resultReceivedCents: null,
        }),
      ),
    });
    const hero = host().querySelector('[data-money-hero]');

    expect(text(hero)).toContain('Falta o valor de compra');
    expect(text(hero)).toContain('13.650,00');
    expect(text(hero)).toContain('18.850,00');
    expect(hero?.querySelector('[data-track]')).toBeNull();
    const columns = text(hero?.querySelector('[data-duo]') ?? null);
    expect(columns).not.toContain('resultado');
    expect(columns).not.toContain('investido');
    expect(text(hero)).not.toContain('investido');
    expect(hero?.querySelector('dl')).toBeNull();
    expect(hero?.getAttribute('data-tone')).toBe('orange');
    expect(hero?.querySelector('[data-money-empty-action]')?.getAttribute('href')).toBe(
      '/veiculos/veh-1/editar',
    );
  });

  it('o vazio sai da flag, nunca de purchaseCostCents nulo', async () => {
    await setup({ summary: of(summaryOf({ purchaseCostCents: null })) });
    expect(host().querySelector('[data-money-empty]')).toBeNull();
    expect(host().querySelector('app-vehicle-money-hero dl')).not.toBeNull();
  });

  it('financiamento sem entrada: vazio próprio, sem vermelho e sem prometer edição', async () => {
    await setup({
      summary: of(
        summaryOf({
          financingDataIncomplete: true,
          downPaymentCents: null,
          totalInvestedCents: null,
          resultCents: null,
          resultReceivedCents: null,
        }),
      ),
    });
    const hero = host().querySelector('[data-money-hero]');

    expect(text(hero)).toContain('Falta a entrada do financiamento');
    expect(text(hero)).toContain('não dá para calcular o Investido');
    expect(text(hero)).not.toContain('Editar');
    expect(text(hero)).not.toContain('Informar');
    expect(hero?.innerHTML).not.toContain('rose');
    expect(hero?.innerHTML).not.toContain('red-');
    expect(hero?.getAttribute('data-tone')).toBe('orange');
    const action = hero?.querySelector('[data-money-empty-action]');
    expect(text(action)).toBe('Ver financiamento');
    expect(action?.getAttribute('href')).toBe('/veiculos/veh-1/gerencia/financiamentos');
  });

  it('financiamento com entrada mas sem parcelas diz o que falta de verdade', async () => {
    await setup({
      summary: of(
        summaryOf({
          financingDataIncomplete: true,
          totalFinancingPaidCents: null,
          totalInvestedCents: null,
          resultCents: null,
          resultReceivedCents: null,
        }),
      ),
    });
    const empty = text(host().querySelector('[data-money-empty]'));
    expect(empty).toContain('Faltam as parcelas');
    expect(empty).toContain('Sem elas não dá');
  });

  it('venda de valor zero ainda é venda, e o resultado diz que a inclui', async () => {
    await setup({
      summary: of(summaryOf({ saleValueCents: 0, saleDate: '2026-08-20' })),
    });
    expect(text(host().querySelector('[data-sale-line]'))).toBe(
      'Resultado inclui a venda de R$ 0,00 em 20/08/2026.',
    );
  });

  it('sem venda não há linha de venda', async () => {
    await setup({});
    expect(host().querySelector('[data-sale-line]')).toBeNull();
  });

  it('Recebido sem Contratado: nunca "Nenhum contrato", e sem anel', async () => {
    await setup({
      summary: of(summaryOf({ totalRentalRevenueCents: 0, totalRentalReceivedCents: 130_000 })),
    });
    const hero = host().querySelector('[data-money-hero]');
    expect(text(hero)).not.toContain('Nenhum contrato');
    expect(text(hero)).toContain('O recebido inclui aluguéis encerrados antes do fim.');
    expect(hero?.querySelector('app-painted-ring')).toBeNull();
  });

  it('Recebido acima de Contratado: sem anel e nenhum percentual acima de 100 nele', async () => {
    await setup({
      summary: of(
        summaryOf({ totalRentalRevenueCents: 100_000, totalRentalReceivedCents: 130_000 }),
      ),
    });
    const hero = host().querySelector('[data-money-hero]');
    expect(hero?.querySelector('app-painted-ring')).toBeNull();
    expect(text(hero)).toContain('O recebido inclui aluguéis encerrados antes do fim.');
    expect(text(hero)).not.toContain('130%');
  });

  it('nada contratado e nada recebido continua "Nenhum contrato"', async () => {
    await setup({
      summary: of(summaryOf({ totalRentalRevenueCents: 0, totalRentalReceivedCents: 0 })),
    });
    expect(text(host().querySelector('[data-money-hero]'))).toContain('Nenhum contrato');
  });

  it('backend sem os campos novos não imprime NaN', async () => {
    const old = { resultReceivedCents: undefined, downPaymentCents: undefined };
    await setup({
      summary: of(summaryOf(old as unknown as Partial<GerenciaFinanceChunk>)),
    });
    expect(host().querySelector('[data-money-hero]')?.textContent).not.toContain('NaN');
    expect(text(host().querySelector('[data-column="Contratado"]'))).toContain('−R$ 14.590,00');
    expect(text(host().querySelector('[data-column="Recebido"]'))).not.toContain('resultado');
  });

  it('venda sem Resultado na tela não fala de Resultado', async () => {
    await setup({
      summary: of(
        summaryOf({
          saleValueCents: 4_500_000,
          saleDate: '2026-08-20',
          financingDataIncomplete: true,
          totalInvestedCents: null,
          resultCents: null,
          resultReceivedCents: null,
        }),
      ),
    });
    expect(text(host().querySelector('[data-sale-line]'))).toBe(
      'Vendido por R$ 45.000,00 em 20/08/2026.',
    );
  });

  it('quitação sem valor: vazio próprio, sem vermelho e sem prometer edição', async () => {
    await setup({
      summary: of(
        summaryOf({
          financingPayoffUnknown: true,
          totalInvestedCents: null,
          resultCents: null,
          resultReceivedCents: 900_000 as unknown as null,
        }),
      ),
    });
    const hero = host().querySelector('[data-money-hero]');

    expect(text(hero)).toContain('Falta o valor da quitação');
    expect(text(hero)).toContain('não foi registrado');
    expect(text(hero)).toContain('não dá para calcular o Investido');
    expect(text(hero)).not.toContain('Editar');
    expect(text(hero)).not.toContain('Informar');
    expect(hero?.getAttribute('data-tone')).toBe('orange');
    expect(hero?.querySelector('[data-track]')).toBeNull();
    expect(hero?.querySelector('dl')).toBeNull();
    expect(hero?.innerHTML).not.toContain('rose');
    const action = hero?.querySelector('[data-money-empty-action]');
    expect(text(action)).toBe('Ver financiamento');
    expect(action?.getAttribute('href')).toBe('/veiculos/veh-1/gerencia/financiamentos');
  });

  it('quitação sem valor e financiamento incompleto juntos: a quitação fala primeiro', async () => {
    await setup({
      summary: of(
        summaryOf({
          financingPayoffUnknown: true,
          financingDataIncomplete: true,
          downPaymentCents: null,
          totalInvestedCents: null,
          resultCents: null,
          resultReceivedCents: null,
        }),
      ),
    });
    const hero = text(host().querySelector('[data-money-hero]'));
    expect(hero).toContain('Quitação sem valor');
    expect(hero).toContain('Falta o valor da quitação');
    expect(hero).not.toContain('Falta a entrada');
    expect(hero).not.toContain('Financiamento incompleto');
  });

  it('o vazio do cartão pintado não tem linha divisória: separa com espaço', async () => {
    await setup({ summary: of(summaryOf({ purchasePriceMissing: true, financed: false })) });
    const empty = host().querySelector('[data-money-empty]');
    expect(empty).not.toBeNull();
    expect(empty?.getAttribute('class')).not.toMatch(/border/);
  });
});

describe('Pendências (a lista que saiu da Gerência)', () => {
  beforeEach(() => vi.restoreAllMocks());
  const setup = (options: Options) => mount('pendencias', options);

  // -------------------------------------------------------------- pendências

  const routes: [VehiclePendenciaType, string | null, string][] = [
    ['FINE', 'x', '/multas/x'],
    ['MAINTENANCE', 'x', '/manutencoes/x'],
    ['INSURANCE', 'x', '/seguros/x'],
    ['INSURANCE_INSTALLMENT', 'x', '/seguros/x'],
    ['FINANCING_INSTALLMENT', 'x', '/financiamentos/x'],
    ['LICENSING', 'veh-1', '/veiculos/veh-1/editar'],
    ['IPVA', 'veh-1', '/veiculos/veh-1/editar'],
    ['INSPECTION', 'x', '/vistorias/x'],
    ['INSPECTION', null, '/vistorias'],
  ];

  it.each(routes)('a linha %s (alvo %s) abre %s', async (type, targetId, href) => {
    await setup({ pendencias: of([pendencia({ type, targetId })]) });
    expect(row(type).getAttribute('href')).toBe(href);
  });

  it('a tabela leva ao mesmo destino da lista', async () => {
    await setup({ pendencias: of([pendencia({ targetId: 'x' })]) });
    const link = host().querySelector('table a');
    expect(link?.getAttribute('href')).toBe('/multas/x');
  });

  it.each([
    [{ urgency: 'OVERDUE', daysUntilDue: -6 }, 'Atrasada há 6 dias', 'bg-primary-50'],
    [{ urgency: 'OVERDUE', daysUntilDue: -1 }, 'Atrasada há 1 dia', 'bg-primary-50'],
    [{ urgency: 'DUE_SOON', daysUntilDue: 0 }, 'Vence hoje', 'bg-amber-100'],
    [{ urgency: 'DUE_SOON', daysUntilDue: 1 }, 'Em 1 dia', 'bg-amber-100'],
    [{ urgency: 'DUE_SOON', daysUntilDue: 11 }, 'Em 11 dias', 'bg-amber-100'],
    [{ urgency: 'LATER', daysUntilDue: 29 }, 'Em 29 dias', 'bg-surface-sunken'],
    [{ urgency: 'NO_DATE', daysUntilDue: null, dueDate: null }, 'Sem data', 'bg-surface-sunken'],
  ] as const)('o chip lê urgency e daysUntilDue: %j', async (over, label, tone) => {
    await setup({ pendencias: of([pendencia({ ...over })]) });
    const chip = row('FINE').querySelector('app-status-chip');
    expect(text(chip)).toBe(label);
    expect(chip?.className).toContain(tone);
    expect(chip?.children).toHaveLength(0);
  });

  it('a urgência vem do backend: dias positivos com OVERDUE não viram "Em N dias"', async () => {
    await setup({
      pendencias: of([
        pendencia({
          type: 'MAINTENANCE',
          urgency: 'OVERDUE',
          daysUntilDue: 20,
          dueHodometer: 50_000,
        }),
      ]),
    });
    expect(text(row('MAINTENANCE').querySelector('app-status-chip'))).toBe('Km atingido');
  });

  it('concorda em gênero com o que atrasou', async () => {
    await setup({ pendencias: of([pendencia({ type: 'LICENSING' })]) });
    expect(text(row('LICENSING').querySelector('app-status-chip'))).toBe('Atrasado há 6 dias');
  });

  it('"1 atrasada" no singular, "2 atrasadas" no plural', async () => {
    await setup({ pendencias: of([pendencia()]) });
    expect(text(host().querySelector('[data-pendencias-note]'))).toBe('1 atrasada, 1 no total');

    await setup({
      pendencias: of([
        pendencia(),
        pendencia({ type: 'IPVA' }),
        pendencia({ type: 'INSPECTION', urgency: 'LATER', daysUntilDue: 20 }),
      ]),
    });
    expect(text(host().querySelector('[data-pendencias-note]'))).toBe('2 atrasadas, 3 no total');
  });

  it('o quadro é sólido atrasado, tingido perto e neutro depois', async () => {
    await setup({
      pendencias: of([
        pendencia(),
        pendencia({ type: 'IPVA', urgency: 'DUE_SOON', daysUntilDue: 5 }),
        pendencia({ type: 'INSPECTION', urgency: 'LATER', daysUntilDue: 20 }),
      ]),
    });
    expect(row('FINE').querySelector('.tile.hot')).not.toBeNull();
    expect(row('IPVA').querySelector('.tile.tint')).not.toBeNull();
    const later = row('INSPECTION').querySelector('.tile');
    expect(later?.className).not.toContain('hot');
    expect(later?.className).not.toContain('tint');
  });

  it('mantém a ordem que o backend mandou', async () => {
    await setup({
      pendencias: of([
        pendencia({ type: 'IPVA' }),
        pendencia({ type: 'FINE' }),
        pendencia({ type: 'INSPECTION' }),
      ]),
    });
    const order = Array.from(host().querySelectorAll('a[appListRow][data-pendencia]')).map((a) =>
      a.getAttribute('data-pendencia'),
    );
    expect(order).toEqual(['IPVA', 'FINE', 'INSPECTION']);
  });

  it('lista vazia diz "Nada a resolver"', async () => {
    await setup({});
    expect(text(host().querySelector('[data-pendencias-empty]'))).toContain('Nada a resolver');
  });
});
