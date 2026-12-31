import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerPayoutEditService } from '../../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnersService } from '../../../services/owners.service';
import { Owner, PayoutFrequency } from '../../../types/owner.types';
import { PayoutPeriodRef, PeriodOwnerRow, PeriodStatement, PeriodSummary } from '../../../types/owner-period.types';
import { periodContaining, periodFromKey } from '../../../utils/payout-periods';
import { PayoutPeriods } from './payout-periods';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

function owner(id: string, name: string, freq: PayoutFrequency | null): Owner {
  return {
    id,
    createdDate: null,
    fullName: name,
    cpfMasked: null,
    cnpjMasked: null,
    phone: null,
    email: null,
    pixKeyMasked: 'p***@x.com',
    feeType: 'PERCENT',
    feeValue: 1000,
    payoutFrequency: freq,
    administratorName: null,
    consentAt: null,
    vehicleCount: 1,
    complete: true,
  };
}

function summaryFor(frequency: PayoutFrequency, period: string | null): PeriodSummary {
  const p: PayoutPeriodRef = period ? periodFromKey(frequency, period) : periodContaining(frequency, '2026-12-14');
  return {
    period: p,
    pendingCents: 75180,
    pendingCount: 1,
    paidCents: 50000,
    paidCount: 1,
    ownerCount: 2,
    owners: [
      { ownerId: 'o1', ownerName: 'José Antônio', period: p, carCount: 1, totalCents: 62780, amountDueCents: 75180, status: 'PENDING', paidOn: null, markedAt: null, carriedFromEarlierCents: 12400 },
      { ownerId: 'o2', ownerName: 'Maria Lima', period: p, carCount: 2, totalCents: 50000, status: 'PAID', paidOn: '2026-12-15', markedAt: '2026-12-15T09:00:00', carriedFromEarlierCents: 0 },
    ],
  };
}

const WEEK: PayoutPeriodRef = { key: '2026-12-07', frequency: 'WEEKLY', start: '2026-12-07', end: '2026-12-13' };
/** O extrato soma o que veio de antes: 627,80 do período + 124,00. */
const statement = (extra: Partial<PeriodStatement> = {}) =>
  ({ ownerId: 'o1', ownerName: 'José Antônio', period: WEEK, status: 'PENDING', totalCents: 75180, pixKeyMasked: null, paidOn: null, ...extra }) as PeriodStatement;

describe('PayoutPeriods', () => {
  let periods: Record<'summary' | 'mark' | 'uploadReceipt' | 'statement' | 'periods', ReturnType<typeof vi.fn>>;
  let toast: Record<'success' | 'error' | 'warning', ReturnType<typeof vi.fn>>;

  function setup(
    owners: Owner[],
    query: Record<string, string> = {},
    answer: (f: PayoutFrequency, p: string | null) => Observable<PeriodSummary> = (f, p) => of(summaryFor(f, p)),
  ) {
    TestBed.resetTestingModule();
    periods = {
      summary: vi.fn(answer),
      mark: vi.fn().mockReturnValue(of({})),
      uploadReceipt: vi.fn(),
      statement: vi.fn(() => of(statement())),
      periods: vi.fn(() => of([{ period: WEEK }])),
    };
    toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
    TestBed.configureTestingModule({
      imports: [PayoutPeriods],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: OwnersService, useValue: { list: () => of(owners) } },
        { provide: OwnerPayoutPeriodsService, useValue: periods },
        { provide: OwnerPayoutEditService, useValue: { days: () => NEVER, previewDates: () => NEVER } },
        { provide: NotificationService, useValue: toast },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PayoutPeriods);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = (el: HTMLElement, sel: string) => (el.querySelector(sel) as HTMLButtonElement).click();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Quarta, 16/12/2026, meio-dia em São Paulo.
    vi.setSystemTime(new Date('2026-12-16T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('com os totais novos do back, o topo mostra o que falta com a diferença e o que foi pago de verdade', () => {
    const { el } = setup([owner('o2', 'Maria Lima', 'WEEKLY')], {}, (f, p) =>
      of({ ...summaryFor(f, p), complementDueCents: 8000, toPayCents: 83180, toPayCount: 2, paidAmountCents: 49000 }),
    );
    const top = text(el.querySelector('[data-periods-hero]'));
    expect(text(el.querySelector('[data-periods-pending]'))).toMatch(/^R\$\s831,80$/);
    expect(top).toMatch(/proprietários a pagar\s?2|2\s?proprietários a pagar/);
    expect(top).toMatch(/R\$\s490,00/);
  });

  it('marcar sem resposta: ao fechar a folha a lista é lida de novo', () => {
    const { fixture, el } = setup([owner('o1', 'José Antônio', 'WEEKLY')], { freq: 'WEEKLY', periodo: '2026-12-07' });
    periods.mark.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    click(el, '[data-period-mark]');
    fixture.detectChanges();
    (document.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const reads = periods.summary.mock.calls.length;
    (fixture.debugElement.query(By.directive(BottomSheet)).componentInstance as BottomSheet).closed.emit();
    fixture.detectChanges();
    expect(periods.summary.mock.calls.length).toBe(reads + 1);
    expect(document.querySelector('app-mark-payout-sheet')).toBeNull();
  });

  it('pago em parte: o que foi pago no valor e "falta R$ 80,00" na linha', () => {
    const { el } = setup([owner('o2', 'Maria Lima', 'WEEKLY')], {}, (f, p) => {
      const s = summaryFor(f, p);
      return of({ ...s, owners: [{ ...s.owners[1], totalCents: 45000, amountDueCents: 45000, differenceCents: 8000, paidAmountCents: 44000 }] });
    });
    const row = el.querySelector('[data-period-row]');
    expect(text(row!.querySelector('[data-period-total]'))).toMatch(/^R\$\s440,00$/);
    expect(text(row)).toMatch(/falta R\$\s80,00/);
  });

  it('abas só das frequências em uso; abre na com mais proprietários, no período corrente', () => {
    const { el } = setup([owner('o1', 'A', 'WEEKLY'), owner('o2', 'B', 'WEEKLY'), owner('o3', 'C', 'MONTHLY')]);
    expect(el.querySelector('[data-testid="freq-WEEKLY"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="freq-MONTHLY"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="freq-BIWEEKLY"]')).toBeNull();
    expect(periods.summary).toHaveBeenCalledWith('WEEKLY', '2026-12-14');
    expect(text(el.querySelector('[data-period-title]'))).toBe('Semana de 14/12 a 20/12');
    expect((el.querySelector('[data-period-next]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('semanal: setas andam uma semana', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('WEEKLY', '2026-12-07');
    expect(text(el.querySelector('[data-period-title]'))).toBe('Semana de 07/12 a 13/12');
    click(el, '[data-period-next]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('WEEKLY', '2026-12-14');
  });

  it('quinzenal: setas andam 14 dias', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'BIWEEKLY')]);
    expect(periods.summary).toHaveBeenLastCalledWith('BIWEEKLY', '2026-12-14');
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('BIWEEKLY', '2026-11-30');
    expect(text(el.querySelector('[data-period-title]'))).toBe('Quinzena de 30/11 a 13/12');
  });

  it('mensal (e sem frequência): setas andam um mês e trocar de aba volta ao corrente', () => {
    const { fixture, el } = setup([owner('o1', 'A', null), owner('o2', 'B', 'WEEKLY')], {
      freq: 'MONTHLY',
      periodo: '2026-10',
    });
    expect(periods.summary).toHaveBeenLastCalledWith('MONTHLY', '2026-10');
    expect(text(el.querySelector('[data-period-title]'))).toBe('Outubro de 2026');
    click(el, '[data-period-next]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('MONTHLY', '2026-11');
    click(el, '[data-testid="freq-WEEKLY"]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('WEEKLY', '2026-12-14');
  });

  it('chave da URL que o back recusa: "Período não encontrado", e o botão volta ao corrente', () => {
    const r = setup([owner('o1', 'A', 'MONTHLY')], { freq: 'MONTHLY', periodo: '2027-02' }, (f, p) =>
      p === '2027-02' ? throwError(() => new HttpErrorResponse({ status: 400 })) : of(summaryFor(f, p)),
    );
    expect(periods.summary).toHaveBeenCalledWith('MONTHLY', '2027-02');
    expect(text(r.el.querySelector('[data-period-not-found]'))).toContain('Período não encontrado');
    expect(r.el.querySelector('[data-periods-hero]')).toBeNull();
    click(r.el.querySelector('[data-period-not-found]') as HTMLElement, 'button');
    r.fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('MONTHLY', '2026-12');
    expect(r.el.querySelector('[data-period-not-found]')).toBeNull();
    expect(r.el.querySelector('[data-periods-hero]')).not.toBeNull();
  });

  it('chave da URL que não é a do período devolvido pelo back: não deduz nada, "Período não encontrado"', () => {
    const r = setup([owner('o1', 'A', 'WEEKLY')], { freq: 'WEEKLY', periodo: '2026-12-08' }, (f) =>
      of(summaryFor(f, '2026-12-07')),
    );
    expect(periods.summary).toHaveBeenCalledWith('WEEKLY', '2026-12-08');
    expect(r.el.querySelector('[data-period-not-found]')).not.toBeNull();
    expect(r.el.querySelector('[data-period-row]')).toBeNull();
  });

  it('período em andamento: sem atalho de marcar, com o aviso', () => {
    const { el } = setup([owner('o1', 'A', 'WEEKLY')]);
    expect(el.querySelector('[data-period-mark]')).toBeNull();
    expect(el.querySelector('[data-periods-open]')).not.toBeNull();
  });

  it('total a repassar pintado e lista com chip e atalho de marcar (período encerrado)', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    expect(el.querySelector('[data-periods-open]')).toBeNull();
    expect(text(el.querySelector('[data-periods-pending]'))).toBe('R$ 751,80');
    const rows = el.querySelectorAll('[data-period-row]');
    expect(rows.length).toBe(2);
    expect(text(rows[0].querySelector('[data-period-chip]'))).toBe('Pendente');
    expect(text(rows[1].querySelector('[data-period-chip]'))).toBe('Pago em 15/12');
    expect(rows[1].querySelector('[data-period-mark]')).toBeNull();
    // A linha mostra o valor a repassar, já com o que veio de antes.
    expect(text(rows[0].querySelector('[data-period-carried]'))).toBe('inclui R$ 124,00 de períodos anteriores');
    expect(text(rows[0].querySelector('[data-period-total]'))).toBe('R$ 751,80');
    expect(rows[1].querySelector('[data-period-carried]')).toBeNull();
    expect(rows[0].querySelector('[data-period-open]')?.getAttribute('href')).toContain('/proprietarios/o1/repasse?periodo=');
    click(rows[0] as HTMLElement, '[data-period-mark]');
    fixture.detectChanges();
    // A folha abre com o total do extrato (com o que veio de antes), igual à outra tela.
    expect(periods.statement).toHaveBeenCalledWith('o1', '2026-12-07');
    expect(text(document.querySelector('[data-mark-total]'))).toBe('R$ 751,80');
    expect((document.querySelector('[data-mark-amount]') as HTMLInputElement).value).toBe('751,80');
    (document.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(periods.mark).toHaveBeenCalledWith('o1', '2026-12-07', { paidOn: '2026-12-16', amountCents: 75180, end: '2026-12-13', expectedTotalCents: 75180 });
  });

  describe('o valor da linha', () => {
    /** A primeira linha da lista, com os campos dados. */
    function row(extra: Partial<PeriodOwnerRow>) {
      const { el } = setup([owner('o1', 'A', 'WEEKLY')], {}, (f, p) => {
        const s = summaryFor(f, p);
        return of({ ...s, owners: [{ ...s.owners[0], totalCents: 165500, carriedFromEarlierCents: 58500, ...extra }] });
      });
      return {
        total: text(el.querySelector('[data-period-total]')),
        carried: el.querySelector('[data-period-carried]') && text(el.querySelector('[data-period-carried]')),
      };
    }

    it('em aberto: o valor a repassar, que inclui o que veio de antes', () => {
      expect(row({ amountDueCents: 224000 })).toEqual({
        total: 'R$ 2.240,00',
        carried: 'inclui R$ 585,00 de períodos anteriores',
      });
    });

    it('valor a repassar zero é mostrado, sem cair no total do período', () => {
      expect(row({ amountDueCents: 0 }).total).toBe('R$ 0,00');
    });

    it('back sem o campo, em aberto: o total do período, sem dizer que inclui o de antes', () => {
      expect(row({ amountDueCents: undefined })).toEqual({ total: 'R$ 1.655,00', carried: null });
    });

    it('back sem o campo, já pago: o total gravado inclui o que veio de antes', () => {
      expect(row({ amountDueCents: undefined, status: 'PAID', paidOn: '2026-12-15', totalCents: 224000 })).toEqual({
        total: 'R$ 2.240,00',
        carried: 'inclui R$ 585,00 de períodos anteriores',
      });
    });
  });

  describe('marcar pela lista', () => {
    const message = 'As datas deste repasse mudaram.';
    const now = { ...WEEK, key: '2026-12-05', start: '2026-12-05', end: '2026-12-15' };

    /** Abre a folha e leva um 409; `periods.statement` responde a leitura seguinte. */
    function conflict(reply: Observable<PeriodStatement>, typed?: string) {
      const r = setup([owner('o1', 'A', 'WEEKLY')]);
      click(r.el, '[data-period-prev]');
      r.fixture.detectChanges();
      click(r.el, '[data-period-mark]');
      r.fixture.detectChanges();
      if (typed) {
        const amount = r.el.querySelector('[data-mark-amount]') as HTMLInputElement;
        amount.value = typed;
        amount.dispatchEvent(new Event('input'));
        r.fixture.detectChanges();
      }
      // A linha some desta página da lista: o repasse agora está em outra semana.
      periods.summary.mockReturnValue(of({ ...summaryFor('WEEKLY', '2026-12-07'), owners: [] }));
      periods.periods.mockReturnValue(of([{ period: now }]));
      periods.statement.mockReturnValue(reply);
      periods.mark.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: { message } })));
      click(r.el, '[data-mark-confirm]');
      r.fixture.detectChanges();
      return r;
    }
    const confirmButton = (el: HTMLElement) => el.querySelector('[data-mark-confirm]') as HTMLButtonElement;

    it('409: espera o extrato do proprietário, mesmo fora desta página, e confirma o de agora', () => {
      const reply = new Subject<PeriodStatement>();
      const { fixture, el } = conflict(reply);
      expect(text(el.querySelector('app-mark-payout-sheet app-alert-banner'))).toContain(message);
      expect(confirmButton(el).disabled).toBe(true);
      expect(text(confirmButton(el))).toBe('Atualizando…');
      expect(periods.statement).toHaveBeenLastCalledWith('o1', now.key);
      el.querySelector('#mark-payout-form')!.dispatchEvent(new Event('submit'));
      expect(periods.mark).toHaveBeenCalledTimes(1);
      reply.next(statement({ period: now, totalCents: 90000 }));
      fixture.detectChanges();
      expect(text(el.querySelector('[data-mark-total]'))).toBe('R$ 900,00');
      expect(confirmButton(el).disabled).toBe(false);
      click(el, '[data-mark-confirm]');
      expect(periods.mark).toHaveBeenLastCalledWith('o1', now.key, { paidOn: '2026-12-16', amountCents: 90000, end: '2026-12-15', expectedTotalCents: 90000 });
    });

    it('409 com valor digitado: o valor fica, com o total novo ao lado', () => {
      const { el } = conflict(of(statement({ period: now, totalCents: 90000 })), '700,00');
      expect((el.querySelector('[data-mark-amount]') as HTMLInputElement).value).toBe('700,00');
      expect(text(el.querySelector('[data-mark-total]'))).toBe('R$ 900,00');
      expect(text(el.querySelector('#mark-amount-hint'))).toContain('O total agora é R$ 900,00.');
      click(el, '[data-mark-confirm]');
      expect(periods.mark).toHaveBeenLastCalledWith('o1', now.key, { paidOn: '2026-12-16', amountCents: 70000, end: '2026-12-15', expectedTotalCents: 90000 });
    });

    it('409 e o repasse já está marcado: fecha e diz que alguém já marcou, sem o aviso de sucesso', () => {
      const { el } = conflict(of(statement({ status: 'PAID', paidOn: '2026-12-15' })));
      expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
      expect(toast.warning).toHaveBeenCalledWith(
        'Alguém já marcou este repasse como feito, com Pix em 15/12. Nada foi marcado agora.',
      );
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('409 e não dá para ler o repasse de agora: fecha com o motivo', () => {
      const reason = 'Proprietário não encontrado.';
      const { el } = conflict(throwError(() => new HttpErrorResponse({ status: 404, error: { message: reason } })));
      expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
      expect(toast.error).toHaveBeenCalledWith(reason);
    });

    /** Back que ainda não manda `amountDueCents`: o total vem do extrato, lido ao tocar. */
    const olderServer = (f: PayoutFrequency, p: string | null) => {
      const s = summaryFor(f, p);
      return of({ ...s, owners: s.owners.map((o) => ({ ...o, amountDueCents: undefined })) });
    };

    it('back sem o valor a repassar na linha: a folha abre com o total do extrato', () => {
      const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')], {}, olderServer);
      click(el, '[data-period-prev]');
      fixture.detectChanges();
      click(el, '[data-period-mark]');
      fixture.detectChanges();
      expect(periods.statement).toHaveBeenCalledWith('o1', '2026-12-07');
      expect(text(el.querySelector('[data-mark-total]'))).toBe('R$ 751,80');
    });

    it('a linha ficou velha: a folha mostra e manda o total do extrato lido no toque', () => {
      const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
      click(el, '[data-period-prev]');
      fixture.detectChanges();
      periods.statement.mockReturnValue(of(statement({ totalCents: 90000 })));
      click(el, '[data-period-mark]');
      fixture.detectChanges();
      expect(text(el.querySelector('[data-mark-total]'))).toBe('R$ 900,00');
      click(el, '[data-mark-confirm]');
      expect(periods.mark).toHaveBeenCalledWith('o1', WEEK.key, { paidOn: '2026-12-16', amountCents: 90000, end: WEEK.end, expectedTotalCents: 90000 });
    });

    it('saiu da página durante a leitura: nenhum aviso aparece depois', () => {
      const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
      click(el, '[data-period-prev]');
      fixture.detectChanges();
      const reply = new Subject<PeriodStatement>();
      periods.statement.mockReturnValue(reply);
      click(el, '[data-period-mark]');
      fixture.destroy();
      reply.next(statement({ status: 'PAID', paidOn: '2026-12-15' }));
      expect(toast.warning).not.toHaveBeenCalled();
    });

    it('o extrato não abre: diz o motivo e a folha não aparece', () => {
      const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')], {}, olderServer);
      click(el, '[data-period-prev]');
      fixture.detectChanges();
      periods.statement.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { message: 'Sumiu.' } })));
      click(el, '[data-period-mark]');
      fixture.detectChanges();
      expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
      expect(toast.error).toHaveBeenCalledWith('Sumiu.');
      expect((el.querySelector('[data-period-mark]') as HTMLButtonElement).disabled).toBe(false);
    });
  });

  it('datas escolhidas: a linha mostra o intervalo, e dois repasses do mesmo proprietário aparecem', () => {
    const long = { key: '2026-12-07', frequency: 'WEEKLY' as const, start: '2026-12-07', end: '2026-12-15' };
    const rest = { key: '2026-12-16', frequency: 'WEEKLY' as const, start: '2026-12-16', end: '2026-12-20' };
    const { el } = setup([owner('o1', 'A', 'WEEKLY')], {}, (f, p) => {
      const s = summaryFor(f, p);
      return of({ ...s, owners: [long, rest].map((period) => ({ ...s.owners[0], period })) });
    });
    const rows = el.querySelectorAll('[data-period-row]');
    expect(rows.length).toBe(2);
    expect(text(rows[0])).toContain('1 carro · 07/12 a 15/12');
    expect(text(rows[1])).toContain('1 carro · 16/12 a 20/12');
    expect(text(el)).not.toMatch(/datas escolhidas|período parcial/);
  });

  it('"Mudar" na folha de marcar troca para "Mudar datas" do mesmo repasse', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    click(el, '[data-period-mark]');
    fixture.detectChanges();
    click(el, '[data-mark-change-dates]');
    fixture.detectChanges();
    expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
    expect(el.querySelector('app-change-payout-dates-sheet')).not.toBeNull();
  });

  it('sem proprietários: estado vazio com o caminho do cadastro', () => {
    const { el } = setup([]);
    expect(text(el.querySelector('[data-periods-empty]'))).toContain('Nenhum proprietário ainda');
    expect(periods.summary).not.toHaveBeenCalled();
  });

  it('duas leituras do mesmo período: a velha que chega depois não desfaz o repassado', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
    const page = fixture.componentInstance as unknown as { load(soft: boolean): void };
    const [old, now] = [new Subject<PeriodSummary>(), new Subject<PeriodSummary>()];
    periods.summary.mockReturnValueOnce(old).mockReturnValueOnce(now);
    page.load(true);
    page.load(true);
    const pending = summaryFor('WEEKLY', '2026-12-07');
    now.next({ ...pending, owners: [{ ...pending.owners[0], status: 'PAID', paidOn: '2026-12-15' }] });
    old.next(pending);
    fixture.detectChanges();
    expect(text(el.querySelector('[data-period-chip]'))).toBe('Pago em 15/12');
  });

  it('link com período ainda carregando e a pessoa anda: fica no período para onde ela foi', () => {
    const asked = new Subject<PeriodSummary>();
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')], { freq: 'WEEKLY', periodo: '2026-10-05' }, (f, p) =>
      p === '2026-10-05' ? asked : of(summaryFor(f, p)),
    );
    click(el, '[data-period-prev]');
    asked.next(summaryFor('WEEKLY', '2026-10-05'));
    fixture.detectChanges();
    expect(text(el.querySelector('[data-period-title]'))).toBe('Semana de 07/12 a 13/12');
  });
});
