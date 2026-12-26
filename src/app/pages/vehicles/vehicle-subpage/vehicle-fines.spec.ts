import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiErrorService } from '../../../services/api-error.service';
import { staffNoAccess } from '../../../services/api-error.testing';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FinesService } from '../../../services/fines.service';
import { AccessService } from '../../../services/access.service';
import { SessionService } from '../../../services/session.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { DriverService } from '../../../services/driver.service';
import type { FineFilters, FineListItem } from '../../../types/fine.types';
import type { GerenciaSummary } from '../../../types/gerencia-summary.types';
import type { PagedResponse } from '../../../types/paged.types';
import { lookupUsage, vehicleStatus } from '../../fines/lookup/fine-lookup.testing';
import { VEHICLE_FINES_PAGE, VehicleFines } from './vehicle-fines';
import { filterOptions, finesByMonth } from './vehicle-fines.model';

const fine = (over: Partial<FineListItem> = {}): FineListItem => ({
  id: 'f-1',
  vehicleId: 'veh-1',
  driverId: null,
  description: 'Avançar sinal vermelho',
  infractionDate: '2026-12-14T10:00:00',
  amountCents: 29_347,
  severity: 'GRAVISSIMA',
  status: 'PENDING',
  dueDate: '2099-01-10',
  createdDate: '2026-12-15T10:00:00',
  ...over,
});

describe('vehicle-fines.model (VdMultas)', () => {
  it('os chips da prancha, com a contagem do servidor ou sem número', () => {
    expect(filterOptions(null).map((o) => [o.label, o.count])).toEqual([
      ['Todas', null],
      ['Em aberto', null],
      ['Em recurso', null],
      ['Pagas', null],
    ]);
    const counts = { ALL: 8, PENDING: 2, CONTESTED: 1, PAID: 5 };
    expect(filterOptions(counts).map((o) => o.count)).toEqual([8, 2, 1, 5]);
  });

  it('a linha é a da lista de Multas: motorista e vencimento, valor do servidor, mesmo chip', () => {
    const names = new Map([['d-1', 'ANA SOUZA']]);
    const [month] = finesByMonth([fine({ driverId: 'd-1' })], names, '2026-12-20');
    const row = month.items[0];
    expect(row.meta).toBe('Ana Souza · vence 10/01');
    expect(row.amount).toContain('293,47');
    expect(row.status.label).toBe('Em aberto');
    const late = finesByMonth([fine({ dueDate: '2026-12-01' })], new Map(), '2026-12-20');
    expect(late[0].items[0].status.label).toBe('Vencida');
    expect(late[0].items[0].meta).toBe('Sem motorista · vence 01/12');
  });

  it('agrupa por mês da infração e conta, sem somar dinheiro na tela', () => {
    const months = finesByMonth(
      [
        fine({ id: 'a' }),
        fine({ id: 'b', infractionDate: '2026-12-02T08:00:00' }),
        fine({ id: 'c', infractionDate: '2026-11-07T08:00:00' }),
      ],
      new Map(),
      '2026-12-20',
    );
    expect(months.map((m) => [m.month, m.note, m.items.length])).toEqual([
      ['2026-12', '2 multas', 2],
      ['2026-11', '1 multa', 1],
    ]);
  });
});

/** Vê as multas e mais nada: sem o resultado do carro e sem mexer. */
const seesFinesOnly = {
  admits: () => false,
  canSee: () => true,
  canChange: () => false,
  can: () => false,
  meets: () => false,
  isTeam: () => true,
};

describe('VehicleFines (sub-página Multas)', () => {
  let fixture: ComponentFixture<VehicleFines>;
  let query: ReturnType<typeof vi.fn<(f: FineFilters) => Observable<PagedResponse<FineListItem>>>>;
  let lookupNow: ReturnType<typeof vi.fn>;
  const TOTALS: Record<string, number> = { ALL: 8, PENDING: 2, CONTESTED: 1, PAID: 5 };
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const page = (content: FineListItem[], total = content.length): PagedResponse<FineListItem> => ({
    content,
    page: 0,
    size: content.length,
    total,
  });
  const listCalls = () => query.mock.calls.map((c) => c[0]).filter((f) => f.size !== 1);

  const summaryOf = (openAmountCents: number): GerenciaSummary =>
    ({ fines: { openCount: 2, openAmountCents } }) as unknown as GerenciaSummary;
  /** O resumo do carro; um teste troca por leituras que respondem fora de ordem. */
  let summaryRead: () => Observable<GerenciaSummary>;

  async function setup(
    list: () => Observable<PagedResponse<FineListItem>>,
    summary: () => Observable<GerenciaSummary> = () => of(summaryOf(42_363)),
    seesResult = true,
  ): Promise<void> {
    summaryRead = summary;
    query = vi.fn((f: FineFilters) =>
      f.size === 1 ? of(page([], TOTALS[f.status || 'ALL'])) : list(),
    );
    lookupNow = vi.fn(() => NEVER);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [VehicleFines],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: FinesService, useValue: { query } },
        {
          provide: DriverService,
          useValue: {
            list: () =>
              of({ content: [{ id: 'd-1', name: 'ANA SOUZA' }], page: 0, size: 1, total: 1 }),
          },
        },
        {
          provide: VehiclesService,
          useValue: {
            getGerenciaSummary: () => summaryRead(),
          },
        },
        {
          provide: FineLookupService,
          useValue: {
            vehicle: () => of(vehicleStatus({ priceCents: 536 })),
            usage: () => of(lookupUsage()),
            lookupNow,
          },
        },
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => 'OWNER' } },
        ...(seesResult ? [] : [{ provide: AccessService, useValue: seesFinesOnly }]),
        {
          provide: ApiErrorService,
          useValue: {
            claim: vi.fn(),
            messageFor: (_: unknown, fallback?: string) => fallback ?? '',
          },
        },
      ],
    });
    fixture = TestBed.createComponent(VehicleFines);
    fixture.componentRef.setInput('vehicleId', 'veh-1');
    fixture.componentRef.setInput('plate', 'RTA-4B21');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => vi.restoreAllMocks());

  it('o cartão da busca mostra o preço e só busca depois da confirmação', async () => {
    await setup(() => of(page([fine()])));
    const now = host().querySelector<HTMLButtonElement>('button[data-vehicle-lookup-now]')!;
    expect(text(now)).toContain('5,36');
    now.click();
    fixture.detectChanges();
    expect(lookupNow).not.toHaveBeenCalled();
    host().querySelector<HTMLButtonElement>('[data-now-run]')!.click();
    fixture.detectChanges();
    expect(lookupNow).toHaveBeenCalledWith('veh-1');
  });

  it('os dois números vêm do servidor: em aberto do resumo, pagas do total da situação', async () => {
    await setup(() => of(page([fine()])));
    const open = host().querySelector('[data-kpi="open"]');
    expect(text(open)).toContain('423,63');
    expect(text(open)).toContain('2 multas');
    expect(text(host().querySelector('[data-kpi="paid"]'))).toContain('5');
  });

  it('chips com a contagem; escolher uma situação pede a lista dela ao servidor', async () => {
    await setup(() => of(page([fine()])));
    const chips = Array.from(
      host().querySelectorAll<HTMLButtonElement>('app-filter-chip-group button'),
    );
    expect(chips.map((c) => text(c))).toEqual([
      'Todas 8',
      'Em aberto 2',
      'Em recurso 1',
      'Pagas 5',
    ]);
    expect(listCalls()[0]).toMatchObject({ vehicleId: 'veh-1', size: VEHICLE_FINES_PAGE });
    expect(listCalls()[0].status).toBeUndefined();

    chips[3].click();
    fixture.detectChanges();
    expect(listCalls().at(-1)).toMatchObject({ vehicleId: 'veh-1', status: 'PAID' });
  });

  it('a lista vem por mês e cada linha abre a multa', async () => {
    await setup(() =>
      of(
        page([fine(), fine({ id: 'f-2', infractionDate: '2026-11-07T08:00:00', status: 'PAID' })]),
      ),
    );
    const groups = host().querySelectorAll('app-month-group');
    expect(groups).toHaveLength(2);
    expect(text(groups[0])).toContain('1 multa');
    expect(host().querySelector('a[data-fine="f-2"]')?.getAttribute('href')).toBe('/multas/f-2');
  });

  it('vazio diz que não há multa; mais que uma leitura leva à lista completa', async () => {
    await setup(() => of(page([])));
    expect(text(host().querySelector('[data-fines-empty]'))).toBe('Nenhuma multa neste carro.');

    await setup(() => of(page([fine()], VEHICLE_FINES_PAGE + 1)));
    expect(host().querySelector('a[data-fines-all]')?.getAttribute('href')).toBe(
      '/veiculos/veh-1/multas/lista',
    );
  });

  it('a linha mostra o nome do motorista, como na lista de Multas', async () => {
    await setup(() => of(page([fine({ driverId: 'd-1' })])));
    expect(text(host().querySelector('a[data-fine="f-1"]'))).toContain('Ana Souza · vence 10/01');
  });

  it('resposta velha nunca chega por último: trocar de chip cancela a leitura anterior', async () => {
    const first = new Subject<PagedResponse<FineListItem>>();
    const second = new Subject<PagedResponse<FineListItem>>();
    const reads = [first, second];
    await setup(() => reads.shift() ?? NEVER);
    const chips = Array.from(
      host().querySelectorAll<HTMLButtonElement>('app-filter-chip-group button'),
    );
    chips[3].click();
    fixture.detectChanges();

    second.next(page([fine({ id: 'paga', status: 'PAID' })]));
    first.next(page([fine({ id: 'velha' })]));
    fixture.detectChanges();

    expect(host().querySelector('a[data-fine="paga"]')).not.toBeNull();
    expect(host().querySelector('a[data-fine="velha"]')).toBeNull();
  });

  it('recarregar duas vezes: os números da leitura mais nova ganham, mesmo respondendo antes', async () => {
    const older = new Subject<GerenciaSummary>();
    const newer = new Subject<GerenciaSummary>();
    const reads = [of(summaryOf(42_363)), older, newer];
    await setup(
      () => of(page([fine()])),
      () => reads.shift() ?? NEVER,
    );
    const reload = () => (fixture.componentInstance as unknown as { reload: () => void }).reload();
    reload();
    reload();

    newer.next(summaryOf(10_000));
    newer.complete();
    older.next(summaryOf(99_900));
    older.complete();
    fixture.detectChanges();

    const open = text(host().querySelector('[data-kpi="open"]'));
    expect(open).toContain('100,00');
    expect(open).not.toContain('999,00');
  });

  it('sem acesso ao resumo do carro: some só "Em aberto"; pagas e chips seguem', async () => {
    await setup(() => of(page([fine()])), staffNoAccess);
    expect(host().querySelector('[data-kpi="open"]')).toBeNull();
    expect(text(host().querySelector('[data-kpi="paid"]'))).toContain('5');
    expect(text(host().querySelector('app-filter-chip-group'))).toContain('Em aberto 2');
    expect(host().querySelector('a[data-fine="f-1"]')).not.toBeNull();
  });

  it('o resumo falha sem ser falta de acesso: "Em aberto" espera, não some como escondido', async () => {
    await setup(
      () => of(page([fine()])),
      () => throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    const open = host().querySelector('[data-kpi="open"]');
    expect(open).not.toBeNull();
    expect(text(open)).not.toContain('R$');
    expect(host().querySelector('a[data-fine="f-1"]')).not.toBeNull();
  });

  it('o acesso voltou: ler de novo tira a recusa e mostra a lista', async () => {
    let refused = true;
    await setup(() => (refused ? staffNoAccess() : of(page([fine()]))));
    expect(host().querySelector('[data-fines-denied]')).not.toBeNull();
    refused = false;
    (fixture.componentInstance as unknown as { reload: () => void }).reload();
    fixture.detectChanges();
    expect(host().querySelector('[data-fines-denied]')).toBeNull();
    expect(host().querySelector('a[data-fine="f-1"]')).not.toBeNull();
  });

  it('sem acesso às multas: diz só isso, sem falha, números nem filtros', async () => {
    await setup(staffNoAccess);
    expect(text(host().querySelector('[data-fines-denied]'))).toBe(
      'Seu acesso não mostra as multas.',
    );
    for (const mark of ['[data-fines-error]', '[data-fines-money]', 'app-filter-chip-group'])
      expect(host().querySelector(mark), mark).toBeNull();
  });

  it('quem não vê o resultado do carro: o resumo nem é pedido, e a lista segue', async () => {
    const summary = vi.fn(() => of(summaryOf(42_363)));
    await setup(() => of(page([fine()])), summary, false);
    expect(summary).not.toHaveBeenCalled();
    expect(host().querySelector('[data-kpi="open"]')).toBeNull();
    expect(host().querySelector('[data-kpi="paid"]')).not.toBeNull();
    expect(listCalls()).toHaveLength(1);
  });

  it('403 sem o código da equipe é falha, com tentar de novo', async () => {
    await setup(() => throwError(() => new HttpErrorResponse({ status: 403 })));
    expect(host().querySelector('[data-fines-denied]')).toBeNull();
    expect(text(host().querySelector('[data-fines-error]'))).toContain('Tentar novamente');
  });

  it('trocar de chip depois de uma falha tira o aviso de erro', async () => {
    let fail = true;
    await setup(() =>
      fail ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(page([fine()])),
    );
    expect(host().querySelector('[data-fines-error]')).not.toBeNull();
    fail = false;
    host().querySelectorAll<HTMLButtonElement>('app-filter-chip-group button')[1].click();
    fixture.detectChanges();
    expect(host().querySelector('[data-fines-error]')).toBeNull();
    expect(host().querySelector('a[data-fine="f-1"]')).not.toBeNull();
  });

  it('falha ao ler a lista mostra o erro e tentar de novo relê', async () => {
    let fail = true;
    await setup(() =>
      fail ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(page([fine()])),
    );
    const banner = host().querySelector('[data-fines-error]');
    expect(text(banner)).toContain('Não foi possível carregar as multas.');
    fail = false;
    banner?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(host().querySelector('[data-fines-error]')).toBeNull();
    expect(host().querySelector('a[data-fine="f-1"]')).not.toBeNull();
  });
});
