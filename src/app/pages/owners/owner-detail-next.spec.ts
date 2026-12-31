import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../components/core/dock/dock.store';
import { NotesService } from '../../services/notes.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerAccessService } from '../../services/owner-access.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnerStatementEmailService } from '../../services/owner-statement-email.service';
import { OwnersService } from '../../services/owners.service';
import { VehiclesService } from '../../services/vehicles.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { PeriodStatement } from '../../types/owner-period.types';
import type { OwnerDetail as Detail, OwnerPayoutRow, PeriodBreakdown } from '../../types/owner.types';
import { periodFromKey } from '../../utils/payout-periods';
import { OwnerDetail } from './owner-detail';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const DETAIL: Detail = {
  owner: {
    id: 'o1', createdDate: '2026-06-04T10:00:00', fullName: 'Olívia Exemplo', cpfMasked: '***.***.**X-00',
    cnpjMasked: null, phone: null, email: null, pixKeyMasked: 'p***@exemplo.test', feeType: 'PERCENT',
    feeValue: 1500, payoutFrequency: 'MONTHLY', administratorName: null, consentAt: null, vehicleCount: 2, complete: true,
  },
  vehicles: [
    { id: 'v1', plate: 'TST4E14', brand: 'Volkswagen', model: 'Polo', yearModel: 2024, status: 'RENTED' },
    { id: 'v2', plate: 'TST5F15', brand: 'Fiat', model: 'Cronos', yearModel: 2023, status: 'AVAILABLE' },
  ],
};

function part(key: string, status: PeriodBreakdown['status'], totalCents: number): PeriodBreakdown {
  const { start, end } = periodFromKey('MONTHLY', key);
  return {
    key, start, end, status, totalCents, paidOn: status === 'PAID' ? '2026-12-05' : null, carriedCents: 0,
    ownCents: totalCents, paidInKey: null, paidInStart: null, paidInEnd: null,
  };
}

function row(p: PeriodBreakdown): OwnerPayoutRow {
  return {
    ownerId: 'o1', ownerName: 'Olívia Exemplo', month: p.key, carCount: 2, totalCents: p.totalCents,
    status: p.status, paidAt: null, carriedFromEarlierCents: 0, openCents: 0, periods: [p],
  };
}

/** De propósito os números não fecham entre si: a tela mostra cada um como veio. */
function statement(key: string, status: PeriodStatement['status']): PeriodStatement {
  return {
    ownerId: 'o1', ownerName: 'Olívia Exemplo', administratorName: null, documentMasked: null,
    pixKeyMasked: 'p***@exemplo.test', period: periodFromKey('MONTHLY', key), status, feeType: 'PERCENT', feeValue: 1500,
    rentCents: 496000, feeCents: 74400, reimbursementsCents: 1000, deductionsCents: 2000, adjustmentsCents: 0,
    totalCents: 777700, feeRule: null, settledLater: false, paidOn: status === 'PAID' ? '2026-12-05' : null,
    paidAmountCents: null, hasReceipt: false, markedAt: null, markedByName: null,
    cars: [{ vehicleId: 'v1', totalCents: 216800 }] as PeriodStatement['cars'],
  };
}

describe('OwnerDetail no visual novo', () => {
  let history: ReturnType<typeof vi.fn>;
  let read: ReturnType<typeof vi.fn>;

  function setup(rows: PeriodBreakdown[], detail = DETAIL) {
    TestBed.resetTestingModule();
    // Objetos novos a cada leitura, como os do servidor.
    history = vi.fn(() => of(rows.map((p) => row({ ...p }))));
    read = vi.fn((_: string, key: string) => of(statement(key, (rows.find((r) => r.key === key)?.status ?? 'PENDING') as PeriodStatement['status'])));
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'o1' }), queryParamMap: convertToParamMap({}) } },
        },
        { provide: OwnersService, useValue: { get: () => of(detail), remove: () => NEVER } },
        { provide: OwnerPayoutPeriodsService, useValue: { history, statement: read, periods: () => NEVER, mark: () => NEVER } },
        { provide: OwnerPayoutEditService, useValue: { carsSince: () => of([]), days: () => NEVER, previewDates: () => NEVER } },
        { provide: OwnerAccessService, useValue: { status: () => of({ state: 'NONE' }) } },
        {
          provide: OwnerStatementEmailService,
          useValue: { owner: () => of({ companyEnabled: true, hasEmail: true, optedOut: false }) },
        },
        { provide: NotesService, useValue: { list: () => NEVER, version: () => 0, forEntity: () => NEVER } },
        { provide: VehiclesService, useValue: { getOne: () => of({ photoUrl: 'https://exemplo.test/foto.jpg', type: 'CAR' }) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerDetail);
    fixture.detectChanges();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = (sel: string) => (el.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const dock = TestBed.inject(DockStore);
    return { fixture, el, text, dock, navigate };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('período aberto: o valor, como chegou nele e a barra só para ver a prestação de contas', () => {
    const { text, dock, navigate, el } = setup([part('2026-12', 'PENDING', 777700)]);
    expect(text('#owner-payout-title')).toBe('Repasse de dezembro');
    expect(text('[data-payout-hero-value]')).toBe('R$ 7.777,00');
    expect(text('[data-owner-payout-line]')).toBe('Dá para marcar como repassado quando dezembro fechar.');
    expect(text('[data-owner-why-line="reimbursements"]')).toContain('+ R$ 10,00');
    expect(text('[data-owner-why-line="deductions"]')).toContain('− R$ 20,00');
    expect(text('[data-owner-why-total]')).toContain('R$ 7.777,00');
    expect(el.querySelector('app-kpi-card, [app-kpi-card]')).toBeNull();
    expect(dock.offer()?.label()).toBe('Ver prestação de contas');
    expect(dock.offer()?.quiet?.()).toBe(true);
    dock.offer()?.run();
    expect(navigate).toHaveBeenCalledWith(['/proprietarios', 'o1', 'repasse'], { queryParams: { periodo: '2026-12' } });
  });

  it('histórico: o mês pago em parte mostra o que foi pago e o que falta', () => {
    const paidInPart = { ...part('2026-11', 'PARTIAL', 53000), paidAmountCents: 45000, differenceCents: 8000 };
    // O mais antigo a pagar fica no cartão; o de novembro, no histórico.
    const { el } = setup([paidInPart, part('2026-10', 'PENDING', 60000)]);
    const line = (el.querySelector('[data-owner-month]')?.textContent ?? '').replace(/\s+/g, ' ');
    expect(line).toContain('R$ 450,00');
    expect(line).toContain('falta R$ 80,00');
    expect(line).not.toContain('530,00');
  });

  it('Endereço e Administradora só aparecem quando há algo gravado', () => {
    const empty = setup([]).el;
    expect(empty.querySelector('[data-owner-address-line]')).toBeNull();
    expect(empty.querySelector('[data-owner-administrator-line]')).toBeNull();
    const address = { cep: null, street: 'Rua A', number: '12', complement: null, district: null, city: 'Itapevi', uf: 'SP' };
    const { el } = setup([], { ...DETAIL, owner: { ...DETAIL.owner, address, administratorName: 'Lima Frotas' } });
    expect(el.querySelector('[data-owner-address-line]')!.textContent).toContain('Rua A, 12');
    expect(el.querySelector('[data-owner-administrator-line]')!.textContent).toContain('Lima Frotas');
  });

  it('remover endereço e administradora ficam no menu de 3 pontos, só com algo gravado, e pedem confirmação', () => {
    const menu = (page: ReturnType<typeof setup>) => {
      page.el.querySelector<HTMLButtonElement>('app-detail-actions button[aria-haspopup="menu"]')!.click();
      page.fixture.detectChanges();
      return [...document.querySelectorAll<HTMLElement>('[data-owner-menu-remove]')];
    };
    expect(menu(setup([]))).toEqual([]);
    const address = { cep: null, street: 'Rua A', number: '12', complement: null, district: null, city: 'Itapevi', uf: 'SP' };
    const page = setup([], { ...DETAIL, owner: { ...DETAIL.owner, address, administratorName: 'Lima Frotas' } });
    const items = menu(page);
    expect(items.map((i) => i.textContent?.trim())).toEqual(['Remover endereço', 'Remover administradora']);
    expect(page.el.querySelector('[data-owner-data] button')).toBeNull();
    items[1].click();
    page.fixture.detectChanges();
    expect(document.body.textContent).toContain('O nome da administradora de Olívia Exemplo sai do cadastro.');
  });

  it('o cartão de acesso diz só as entradas que este proprietário tem', () => {
    const scope = (cpfMasked: string | null) =>
      setup([], { ...DETAIL, owner: { ...DETAIL.owner, cpfMasked, cnpjMasked: '**.***.***/****-81' } }).text('[data-owner-access-scope]');
    expect(scope(null)).toContain('Ele entra com Google, e só consulta:');
    expect(scope('***.000.000-**')).toContain('Ele entra com Google ou com CPF e um código no e-mail, e só consulta:');
  });

  it('período fechado: o mais antigo a marcar vem primeiro e um toque abre a folha', () => {
    const { fixture, text, dock, el } = setup([
      part('2026-12', 'PENDING', 100),
      part('2026-11', 'PENDING', 777700),
      part('2026-10', 'PENDING', 500),
    ]);
    expect(text('#owner-payout-title')).toBe('Repasse de outubro');
    expect(text('[data-owner-payout-next]')).toBe('Falta marcar também novembro');
    expect(dock.offer()?.label()).toBe('Marcar como repassado');
    expect(dock.offer()?.quiet?.()).toBe(false);
    dock.offer()?.run();
    fixture.detectChanges();
    expect(el.ownerDocument.querySelector('app-mark-payout-sheet')).not.toBeNull();
    (el.querySelector('[data-owner-payout-next]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text('#owner-payout-title')).toBe('Repasse de novembro');
  });

  it('marcar lê o extrato de novo no toque: o total da folha é o de agora, não o da tela', () => {
    const { fixture, el, dock } = setup([part('2026-11', 'PENDING', 777700)]);
    const before = read.mock.calls.length;
    read.mockReturnValueOnce(of({ ...statement('2026-11', 'PENDING'), totalCents: 500000 }));
    dock.offer()?.run();
    fixture.detectChanges();
    expect(read.mock.calls.length).toBe(before + 1);
    expect(el.ownerDocument.querySelector('[data-mark-total]')?.textContent?.replace(/\s/g, ' ')).toContain('R$ 5.000,00');
  });

  it('tudo repassado: a ação é ver o documento', () => {
    const { text, dock, navigate } = setup([part('2026-11', 'PAID', 777700)]);
    expect(document.querySelector('[data-payout-hero="paid"] [data-payout-hero-check]')).not.toBeNull();
    expect(text('[data-owner-payout-line]')).toBe('Repassado em 05/12/2026.');
    expect(dock.offer()?.label()).toBe('Ver documento');
    dock.offer()?.run();
    expect(navigate).toHaveBeenCalledWith(['/proprietarios', 'o1', 'repasse'], {
      queryParams: { periodo: '2026-11' },
    });
  });

  it('cada carro: a foto, o que rendeu, e as ações de hoje', () => {
    const { el, text } = setup([part('2026-12', 'PENDING', 777700)]);
    const [polo, cronos] = [...el.querySelectorAll('[data-owner-car]')];
    expect(text('[data-cars-rented]')).toBe('1 alugado');
    expect(polo.querySelector('img')?.getAttribute('src')).toBe('https://exemplo.test/foto.jpg');
    expect(polo.querySelector('[data-car-amount]')?.textContent?.replace(/\s/g, ' ')).toBe('R$ 2.168,00');
    expect(cronos.querySelector('[data-car-amount]')).toBeNull();
    expect(cronos.textContent).toContain('Disponível');
    expect(el.querySelectorAll('[data-owner-car] app-actions-menu').length).toBe(2);
  });

  it('sem o extrato: o valor continua, e dá para tentar de novo', () => {
    const { fixture, el, text } = setup([part('2026-12', 'PENDING', 777700)]);
    read.mockReturnValueOnce(throwError(() => new Error('x')));
    history.mockReturnValueOnce(of([row(part('2026-11', 'PENDING', 4200))]));
    (fixture.componentInstance as unknown as { reloadHistory(): void }).reloadHistory();
    fixture.detectChanges();
    expect(text('[data-payout-hero-value]')).toBe('R$ 42,00');
    (el.querySelector('[data-owner-why] [role="alert"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text('[data-owner-why-total]')).toContain('R$ 7.777,00');
  });

  it('nenhum repasse ainda: diz isso e não oferece ação', () => {
    const { el, dock } = setup([]);
    expect(el.querySelector('[data-owner-payout-empty]')).not.toBeNull();
    expect(dock.offer()).toBeNull();
  });

  it('duas leituras do histórico: a velha que chega depois não volta o repassado para a marcar', () => {
    const { fixture, text, dock } = setup([part('2026-11', 'PENDING', 777700)]);
    const page = fixture.componentInstance as unknown as { reloadHistory(): void };
    const [old, now] = [new Subject<OwnerPayoutRow[]>(), new Subject<OwnerPayoutRow[]>()];
    history.mockReturnValueOnce(old).mockReturnValueOnce(now);
    page.reloadHistory();
    page.reloadHistory();
    now.next([row(part('2026-11', 'PAID', 777700))]);
    old.next([row(part('2026-11', 'PENDING', 777700))]);
    fixture.detectChanges();
    expect(text('[data-owner-payout-line]')).toBe('Repassado em 05/12/2026.');
    expect(dock.offer()?.label()).toBe('Ver documento');
  });

  it('tentar de novo e mudar de período: a resposta velha não entra embaixo do título novo', () => {
    const { fixture, el, text } = setup([part('2026-11', 'PENDING', 300), part('2026-10', 'PENDING', 500)]);
    const late = new Subject<PeriodStatement>();
    read.mockReturnValueOnce(throwError(() => new Error('x'))).mockReturnValueOnce(late);
    (fixture.componentInstance as unknown as { reloadHistory(): void }).reloadHistory();
    fixture.detectChanges();
    (el.querySelector('[data-owner-why] [role="alert"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('[data-owner-payout-next]') as HTMLButtonElement).click();
    fixture.detectChanges();
    late.next({ ...statement('2026-10', 'PENDING'), totalCents: 111 });
    fixture.detectChanges();
    expect(text('#owner-payout-title')).toBe('Repasse de novembro');
    expect(text('[data-payout-hero-value]')).toBe('R$ 7.777,00');
  });

  it('mudar de período enquanto a folha abre: a do período anterior não aparece', () => {
    const { fixture, el, dock } = setup([part('2026-11', 'PENDING', 300), part('2026-10', 'PENDING', 500)]);
    const late = new Subject<PeriodStatement>();
    read.mockReturnValueOnce(throwError(() => new Error('x'))).mockReturnValueOnce(late);
    (fixture.componentInstance as unknown as { reloadHistory(): void }).reloadHistory();
    fixture.detectChanges();
    dock.offer()?.run();
    (el.querySelector('[data-owner-payout-next]') as HTMLButtonElement).click();
    late.next(statement('2026-10', 'PENDING'));
    fixture.detectChanges();
    expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
  });

  it('mês fechado em R$ 0,00: sugere o mais antigo com valor e o vazio segue nos repasses', () => {
    const { text, el, dock } = setup([
      part('2026-12', 'PENDING', 100),
      part('2026-11', 'PENDING', 777700),
      part('2026-10', 'PENDING', 0),
    ]);
    expect(text('#owner-payout-title')).toBe('Repasse de novembro');
    expect(el.querySelector('[data-owner-payout-next]')).toBeNull();
    expect(dock.offer()?.label()).toBe('Marcar como repassado');
    const empty = [...el.querySelectorAll('[data-owner-month]')].find((a) => a.textContent?.includes('outubro'));
    expect(empty?.getAttribute('href')).toContain('periodo=2026-10');
    expect(empty?.querySelector('[data-period-chip]')?.textContent?.trim()).toBe('Sem repasse');
  });

  it('só meses fechados em R$ 0,00: diz que não há o que repassar, sem oferecer marcar', () => {
    const { text, el, dock } = setup([part('2026-11', 'PENDING', 0), part('2026-10', 'PENDING', 0)]);
    expect(text('[data-owner-payout-line]')).toBe('O total deste período é R$ 0,00, então não há o que repassar.');
    expect(el.querySelector('[data-payout-hero="none"]')).not.toBeNull();
    expect(dock.offer()?.label()).toBe('Ver prestação de contas');
    expect(dock.offer()?.quiet?.()).toBe(true);
  });
});
