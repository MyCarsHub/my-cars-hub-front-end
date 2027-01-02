import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnersService } from '../../services/owners.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { PeriodStatement, PeriodSummary } from '../../types/owner-period.types';
import type {
  Owner,
  OwnerMonthStatus,
  OwnerPayoutSummary,
  PayoutFrequency,
  PeriodBreakdown,
} from '../../types/owner.types';
import { periodFromKey } from '../../utils/payout-periods';
import { OwnersList } from './owners-list';
import { PayoutPeriods } from './payouts/payout-periods';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

function owner(id: string, name: string, freq: PayoutFrequency, extra: Partial<Owner> = {}): Owner {
  return {
    id,
    createdDate: null,
    fullName: name,
    cpfMasked: null,
    cnpjMasked: null,
    phone: null,
    email: `${id}@exemplo.test`,
    pixKeyMasked: 'p***@exemplo.test',
    feeType: 'PERCENT',
    feeValue: 1500,
    payoutFrequency: freq,
    administratorName: null,
    consentAt: null,
    vehicleCount: 2,
    complete: true,
    ...extra,
  };
}

function part(freq: PayoutFrequency, key: string, status: PeriodBreakdown['status'], cents: number) {
  const { start, end } = periodFromKey(freq, key);
  return {
    key, start, end, status, totalCents: cents, paidOn: null, carriedCents: 0, ownCents: cents,
    paidInKey: null, paidInStart: null, paidInEnd: null,
  } satisfies PeriodBreakdown;
}

const OWNERS = [
  owner('o', 'Olívia Exemplo', 'MONTHLY'),
  owner('s', 'Saulo Exemplo', 'WEEKLY', { vehicleCount: 1 }),
  owner('i', 'Iara Exemplo', 'MONTHLY', { complete: false, vehicleCount: 0 }),
];

function month(key: string): OwnerPayoutSummary {
  const now = key === '2026-12';
  const row = (ownerId: string, status: OwnerMonthStatus, totalCents: number, periods: PeriodBreakdown[]) => ({
    ownerId, ownerName: ownerId, month: key, carCount: 1, totalCents, status, paidAt: null,
    carriedFromEarlierCents: 0, openCents: totalCents, periods,
  });
  return {
    month: key,
    // De propósito diferente da soma das linhas: a tela mostra o total do back.
    pendingCents: now ? 999900 : 390000,
    pendingCount: 2,
    paidCents: 0,
    paidCount: 0,
    ownerCount: 3,
    owners: now
      ? [
          row('o', 'PENDING', 421600, [part('MONTHLY', '2026-12', 'PENDING', 421600)]),
          row('s', 'PARTIAL', 120000, [
            part('WEEKLY', '2026-12-07', 'PAID', 60000),
            part('WEEKLY', '2026-12-14', 'PENDING', 60000),
          ]),
        ]
      : [row('o', 'PENDING', 390000, [part('MONTHLY', '2026-11', 'PENDING', 390000)])],
  };
}

function week(key: string): PeriodSummary {
  const period = periodFromKey('WEEKLY', key);
  return {
    period, pendingCents: 60000, pendingCount: 1, paidCents: 0, paidCount: 0, ownerCount: 1,
    owners: [
      { ownerId: 's', ownerName: 'Saulo Exemplo', period, carCount: 1, totalCents: 50000, amountDueCents: 60000,
        status: 'PENDING', paidOn: null, markedAt: null, carriedFromEarlierCents: 10000 },
    ],
  };
}

const NOVEMBER = {
  ownerId: 'o', ownerName: 'Olívia Exemplo', period: periodFromKey('MONTHLY', '2026-11'), status: 'PENDING',
  totalCents: 410000, pixKeyMasked: null, paidOn: null,
} as PeriodStatement;

describe('OwnersOverview (Proprietários)', () => {
  let periods: Record<'due' | 'month' | 'summary' | 'statement' | 'periods' | 'mark' | 'uploadReceipt', ReturnType<typeof vi.fn>>;

  let toast: Record<'success' | 'error' | 'warning', ReturnType<typeof vi.fn>>;

  function setup(
    query: Record<string, string> = {},
    component: typeof OwnersList | typeof PayoutPeriods = OwnersList,
    list: () => Observable<Owner[]> = () => of(OWNERS),
  ) {
    TestBed.resetTestingModule();
    periods = {
      month: vi.fn((key: string) => of(month(key))),
      due: vi.fn(() => of([])),
      summary: vi.fn((_f: PayoutFrequency, key: string) => of(week(key))),
      statement: vi.fn(() => NEVER),
      periods: vi.fn(() => NEVER),
      mark: vi.fn(() => NEVER),
      uploadReceipt: vi.fn(),
    };
    toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: OwnersService, useValue: { list: vi.fn(list), remove: vi.fn(() => NEVER) } },
        { provide: OwnerPayoutPeriodsService, useValue: periods },
        { provide: OwnerPayoutEditService, useValue: { days: () => NEVER, previewDates: () => NEVER } },
        { provide: NotificationService, useValue: toast },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent<OwnersList | PayoutPeriods>(component);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = (sel: string, root: Element = el) =>
      (root.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const card = (name: string) =>
      [...el.querySelectorAll('[data-card]')].find((c) => c.textContent?.includes(name))!;
    const names = () => [...el.querySelectorAll('[data-card] [data-owner-open]')].map((a) => a.textContent?.trim());
    return { fixture, el, text, card, names, navigate };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Terça, 22/12/2026, meio-dia em São Paulo.
    vi.setSystemTime(new Date('2026-12-22T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('os quatro cartões mostram os totais do back, sem soma na tela', () => {
    const { text } = setup();
    expect(text('[data-kpi="pending"]')).toContain('9.999');
    expect(text('[data-kpi="pending"]')).toContain('Para 2 proprietários');
    expect(text('[data-kpi="owners"]')).toContain('3 carros');
    expect(text('[data-kpi="incomplete"]')).toContain('Falta completar');
  });

  it('o mês que fechou é marcado daqui mesmo, sem voltar uma página', () => {
    const { fixture, el, text, card } = setup();
    const olivia = card('Olívia');
    // O total de agora, lido no toque: a linha pode ter ficado velha.
    periods.statement.mockReturnValue(of(NOVEMBER));
    expect(text('[data-owner-ready]', olivia)).toBe('Falta marcar novembro, R$ 3.900,00');
    (olivia.querySelector('[data-owner-mark]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const sheet = el.ownerDocument.querySelector('app-mark-payout-sheet');
    expect(sheet?.textContent?.replace(/\s+/g, ' ')).toContain('Novembro');
    expect(periods.statement).toHaveBeenCalledWith('o', '2026-11');
    expect(text('[data-mark-total]')).toBe('R$ 4.100,00');
  });

  it.each([
    ['o mês de hoje', '2026-12', '2026-11'],
    ['o mês anterior', '2026-11', '2026-12'],
  ])('"Falta marcar" aparece mesmo quando %s responde primeiro', (_which, first, second) => {
    const { fixture, text, card } = setup();
    const page = fixture.debugElement.children[0].componentInstance as unknown as { load(): void };
    const answers: Record<string, Subject<OwnerPayoutSummary>> = { [first]: new Subject(), [second]: new Subject() };
    periods.month.mockImplementation((key: string) => answers[key]);
    page.load();
    for (const key of [first, second]) {
      // Como o HTTP: responde e termina.
      answers[key].next(month(key));
      answers[key].complete();
    }
    fixture.detectChanges();
    expect(text('[data-owner-ready]', card('Olívia'))).toBe('Falta marcar novembro, R$ 3.900,00');
    expect(card('Olívia').querySelector('[data-owner-mark]')).not.toBeNull();
  });

  it('período aberto não oferece marcar; a semana encerrada oferece', () => {
    const { card } = setup();
    expect(card('Iara').querySelector('[data-owner-mark]')).toBeNull();
    expect(card('Saulo').querySelector('[data-owner-ready]')?.textContent).toContain('14/12 a 20/12');
    const past = setup({ periodo: '2026-11' });
    expect(periods.month).toHaveBeenCalledTimes(1);
    // No próprio período a linha já diz o valor: sem repetir.
    expect(past.card('Olívia').querySelector('[data-owner-ready]')).toBeNull();
    expect(past.card('Olívia').querySelector('[data-owner-mark]')).not.toBeNull();
  });

  it('as abas filtram e contam', () => {
    const { fixture, el, names } = setup();
    const tabs = [...el.querySelectorAll('[role="radio"]')];
    expect(tabs.map((t) => t.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Todos 3', 'A repassar 2', 'Repassados 0', 'Cadastro incompleto 1',
    ]);
    (tabs[3] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(names()).toEqual(['Iara Exemplo']);
  });

  it('a busca filtra pelo nome, e sem ninguém diz que foi o filtro', () => {
    const { el, names } = setup({ busca: 'saulo' });
    expect(names()).toEqual(['Saulo Exemplo']);
    expect(el.querySelector('[data-owners-footer]')).toBeNull();
    const none = setup({ busca: 'zzz' });
    expect(none.names()).toEqual([]);
    expect(none.text('[data-empty-text], [data-empty-title]')).toContain('com esses filtros');
  });

  it('ordem: quem já dá para marcar, quem falta repassar, e o resto', () => {
    expect(setup().names()).toEqual(['Olívia Exemplo', 'Saulo Exemplo', 'Iara Exemplo']);
  });

  it('sem proprietários: diz o que aparece aqui e leva ao cadastro', () => {
    const { el } = setup({}, OwnersList, () => of([]));
    expect(el.textContent).toContain('Cadastre os donos dos carros que você administra.');
    expect(el.querySelector('a[dataListEmptyAction], a[href="/proprietarios/novo"]')).not.toBeNull();
  });

  it('enquanto outro mês carrega, a lista espera: nem linhas velhas, nem "nenhum encontrado"', () => {
    const { fixture, el, names } = setup({ status: 'PENDING' });
    periods.month.mockReturnValue(NEVER);
    (el.querySelector('[data-period-prev]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(periods.month).toHaveBeenLastCalledWith('2026-11');
    expect(names()).toEqual([]);
    expect(el.querySelector('app-data-list [data-loading]')).not.toBeNull();
    expect(el.textContent).not.toContain('com esses filtros');
  });

  it('por semana e por quinzena as setas andam o período inteiro', () => {
    for (const [ritmo, periodo, before] of [
      ['WEEKLY', '2026-12-14', '2026-12-07'],
      ['BIWEEKLY', '2026-12-14', '2026-11-30'],
    ]) {
      const { fixture, el } = setup({ ritmo, periodo });
      periods.summary.mockClear();
      (el.querySelector('[data-period-prev]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(periods.summary).toHaveBeenCalledWith(ritmo, before);
    }
  });

  it('link antigo da aba Repasses: a página é esta, e o ?aba sai do endereço', () => {
    const { navigate, names } = setup({ aba: 'repasses' });
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({
      queryParams: expect.objectContaining({ aba: null }), replaceUrl: true,
    }));
    expect(names()).toHaveLength(3);
  });

  it('por semana: só os semanais, o valor a repassar do back e o que veio de antes', () => {
    const { names, card, text } = setup({ ritmo: 'WEEKLY', periodo: '2026-12-14' });
    expect(periods.summary).toHaveBeenCalledWith('WEEKLY', '2026-12-14');
    expect(periods.month).not.toHaveBeenCalled();
    expect(names()).toEqual(['Saulo Exemplo']);
    expect(text('[data-card-end]', card('Saulo'))).toContain('600,00');
    expect(text('[data-owner-note]', card('Saulo'))).toContain('inclui R$ 100,00');
  });

  it.each([
    ['valor a repassar zero: é mostrado, sem cair no total do período', { amountDueCents: 0 }, '0,00', true],
    ['back sem o campo, em aberto: o total do período, sem dizer que inclui o de antes', { amountDueCents: undefined }, '500,00', false],
    ['back sem o campo, já pago: o total gravado inclui o que veio de antes',
      { amountDueCents: undefined, status: 'PAID' as const, paidOn: '2026-12-21' }, '500,00', true],
  ])('por semana, %s', (_, extra, value, carried) => {
    const { fixture, card, text } = setup({ ritmo: 'WEEKLY', periodo: '2026-12-14' });
    const page = week('2026-12-14');
    periods.summary.mockReturnValue(of({ ...page, owners: [{ ...page.owners[0], ...extra }] }));
    (fixture.debugElement.children[0].componentInstance as unknown as { load(): void }).load();
    fixture.detectChanges();
    expect(text('[data-card-end]', card('Saulo'))).toMatch(new RegExp(`R\\$\\s${value}$`));
    expect(text('[data-owner-note]', card('Saulo')).includes('inclui R$ 100,00')).toBe(carried);
  });

  it('por semana, datas escolhidas: dois repasses do mesmo proprietário são duas linhas, cada uma com o intervalo', () => {
    const { fixture, el, names } = setup({ ritmo: 'WEEKLY', periodo: '2026-12-14' });
    const page = week('2026-12-14');
    const split = [['2026-12-14', '2026-12-16'], ['2026-12-17', '2026-12-20']].map(([start, end]) => ({
      ...page.owners[0], period: { ...page.period, key: start, start, end },
    }));
    periods.summary.mockReturnValue(of({ ...page, owners: split }));
    (fixture.debugElement.children[0].componentInstance as unknown as { load(): void }).load();
    fixture.detectChanges();
    expect(names()).toEqual(['Saulo Exemplo', 'Saulo Exemplo']);
    const notes = [...el.querySelectorAll('[data-card] [data-owner-note]')].map((n) => n.textContent);
    expect(notes[0]).toContain('14/12 a 16/12');
    expect(notes[1]).toContain('17/12 a 20/12');
  });

  it('o endereço antigo de Repasses cai aqui, com o ritmo e o período', () => {
    const { el, navigate } = setup({ freq: 'WEEKLY', periodo: '2026-12-07' }, PayoutPeriods);
    expect(navigate).toHaveBeenCalledWith(['/proprietarios'], {
      queryParams: { ritmo: 'WEEKLY', periodo: '2026-12-07', status: null },
      replaceUrl: true,
    });
    expect(el.textContent?.trim()).toBe('');
    expect(periods.summary).not.toHaveBeenCalled();
  });

  it('erro: a mensagem no lugar das linhas e tentar de novo', () => {
    const { fixture, el, names } = setup();
    periods.month.mockReturnValueOnce(throwError(() => new Error('x')));
    (el.querySelector('[data-period-prev]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-error]')).not.toBeNull();
    (el.querySelector('[data-error] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(names().length).toBe(3);
  });

  it('duas leituras do mesmo mês: a velha que chega depois não volta o repassado para "A repassar"', () => {
    const { fixture, text, card } = setup({ periodo: '2026-11' });
    const page = (fixture.debugElement.children[0].componentInstance) as unknown as { load(soft: boolean): void };
    const [old, now] = [new Subject<OwnerPayoutSummary>(), new Subject<OwnerPayoutSummary>()];
    periods.month.mockReturnValueOnce(old).mockReturnValueOnce(now);
    page.load(true);
    page.load(true);
    const pending = month('2026-11');
    now.next({ ...pending, owners: [{ ...pending.owners[0], status: 'PAID', periods: [part('MONTHLY', '2026-11', 'PAID', 390000)] }] });
    old.next(pending);
    fixture.detectChanges();
    expect(text('app-status-chip', card('Olívia'))).toBe('Repassado');
    expect(card('Olívia').querySelector('[data-owner-mark]')).toBeNull();
  });

  it('mês fechado em R$ 0,00: não é "Falta marcar" nem ação, e a linha dele diz "Sem repasse"', () => {
    const { fixture, el, text, card } = setup();
    const zero = { ...month('2026-11').owners[0], totalCents: 0, periods: [part('MONTHLY', '2026-11', 'PENDING', 0)] };
    periods.month.mockImplementation((key: string) =>
      of(key === '2026-11' ? { ...month(key), pendingCents: 0, pendingCount: 1, owners: [zero] } : month(key)),
    );
    (fixture.debugElement.children[0].componentInstance as unknown as { load(): void }).load();
    fixture.detectChanges();
    expect(card('Olívia').querySelector('[data-owner-ready], [data-owner-mark]')).toBeNull();
    (el.querySelector('[data-period-prev]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(card('Olívia').querySelector('[data-owner-mark]')).toBeNull();
    expect(text('app-status-chip', card('Olívia'))).toBe('Sem repasse');
    expect(text('[data-kpi="pending"]')).toContain('Ninguém a pagar');
  });

  it('marcar um e já tocar em outro: a recarga da lista não cancela a folha que está abrindo', () => {
    const { fixture, el, card } = setup();
    const page = fixture.debugElement.children[0].componentInstance as unknown as { load(soft: boolean): void };
    const reply = new Subject<PeriodStatement>();
    periods.statement.mockReturnValue(reply);
    (card('Olívia').querySelector('[data-owner-mark]') as HTMLButtonElement).click();
    // O que a página faz em `changed`, quando o repasse anterior acabou de ser marcado.
    page.load(true);
    reply.next(NOVEMBER);
    fixture.detectChanges();
    expect(el.ownerDocument.querySelector('app-mark-payout-sheet')).not.toBeNull();
  });

  it('mudar de período ou de ritmo cancela a folha que está abrindo', () => {
    const { fixture, el, card } = setup();
    const reply = new Subject<PeriodStatement>();
    periods.statement.mockReturnValue(reply);
    (card('Olívia').querySelector('[data-owner-mark]') as HTMLButtonElement).click();
    (el.querySelector('[data-period-prev]') as HTMLButtonElement).click();
    reply.next(NOVEMBER);
    fixture.detectChanges();
    expect(el.ownerDocument.querySelector('app-mark-payout-sheet')).toBeNull();
  });

  it('saiu da página durante a leitura do extrato: nenhum aviso aparece depois', () => {
    const { fixture, card } = setup();
    const reply = new Subject<PeriodStatement>();
    periods.statement.mockReturnValue(reply);
    (card('Olívia').querySelector('[data-owner-mark]') as HTMLButtonElement).click();
    fixture.destroy();
    reply.next({ ...NOVEMBER, status: 'PAID', paidOn: '2026-12-05' });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('endereço antigo com período e sem ritmo: abre na frequência com mais proprietários', () => {
    const weekly = [owner('a', 'A', 'WEEKLY'), owner('b', 'B', 'WEEKLY'), owner('c', 'C', 'MONTHLY')];
    const { navigate } = setup({ periodo: '2026-12-07' }, PayoutPeriods, () => of(weekly));
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/proprietarios'], {
      queryParams: { ritmo: 'WEEKLY', periodo: '2026-12-07', status: null },
      replaceUrl: true,
    });
  });

  it('endereço antigo: se os proprietários não vêm, abre a lista assim mesmo; se a pessoa saiu, não a puxa de volta', () => {
    const failed = setup({ periodo: '2026-12-07' }, PayoutPeriods, () => throwError(() => new Error('x')));
    expect(failed.navigate).toHaveBeenCalledTimes(1);
    const reply = new Subject<Owner[]>();
    const left = setup({ periodo: '2026-12-07' }, PayoutPeriods, () => reply);
    left.fixture.destroy();
    reply.next(OWNERS);
    expect(left.navigate).not.toHaveBeenCalled();
  });
});
